"""Each invocation handles one user turn. Only exact human approvals reach the commit node."""

from collections.abc import Callable
from contextlib import AbstractAsyncContextManager
from typing import TypedDict

from langgraph.config import get_stream_writer
from langgraph.graph import END, START, StateGraph

from ..contracts import Restrictions
from ..services.catalogue import combine
from .gateway import Gateway, ToolRejected
from .planner import Plan, plan


class Turn(TypedDict, total=False):
    text: str
    history: list
    memory: dict
    open_gateway: Callable[[], AbstractAsyncContextManager[Gateway]]
    intent: Plan
    route: str
    reply: str
    kind: str


def answer(reply, kind="message", **changes):
    return {"reply": reply, "kind": kind, **changes}


async def understand(s):
    text = s["text"].lower().strip().rstrip(".!")
    memory = s["memory"].copy()
    pending = memory.pop("pending", None)
    if text in ("hi", "hello", "hey", "hey genie", "hi genie", "hello genie", "namaste"):
        return answer("Hi! What are you craving today?", memory=memory, route="stop")
    if text in ("yes", "confirm", "yes please", "yes, please", "place it", "confirm order"):
        if pending:
            return {"route": "approve"}
        return answer(
            "There’s no pending approval. Would you like a fresh cart preview?",
            "clarify",
            route="stop",
        )
    if text in ("no", "cancel", "never mind", "nevermind", "stop"):
        return answer("I’ve stopped here. Your cart is unchanged.", memory=memory, route="stop")
    try:
        intent, usage = await plan(s["text"], s["history"])
    except ValueError:
        return answer(
            "What quantity, budget or time limit should I use?",
            "clarify",
            memory=memory,
            route="stop",
        )
    # New dietary exclusions persist for this conversation, including clarification turns.
    intent.constraints = combine(
        Restrictions.model_validate(memory.get("dietary", {})), intent.constraints
    )
    memory["dietary"] = intent.constraints.model_dump(include={"allergens", "diet"})
    get_stream_writer()({"event": "usage", "attempts": usage})
    if intent.action == "clarify":
        return answer(
            "Which dish or cuisine are you in the mood for?", "clarify", memory=memory, route="stop"
        )
    if intent.action in ("track", "cancel") and not memory.get("order_id"):
        return answer(
            "Which order would you like to check?", "clarify", memory=memory, route="stop"
        )
    return {"intent": intent, "route": "act", "memory": memory}


def show_preview(preview, memory, again=False):
    cart = preview["cart"]
    pending = {"action": "place", "confirmation_id": preview["confirmation_id"]}
    items = ", ".join(
        f"{i['quantity']} × {i['name']} (₹{i['unit_price']} each)" for i in cart["items"]
    )
    note = " This exceeds your default budget." if cart["over_budget"] else ""
    if again:
        note += " Please confirm this amount again."
    elif preview["needs_second_confirmation"]:
        note += " I’ll ask for a second confirmation."
    get_stream_writer()(
        {"event": "preview", "cart": cart, "expires_at": preview["expires_at"], "again": again}
    )
    return answer(
        f"{items}. Total ₹{cart['total']} · {cart['eta_minutes']} min to {preview['locality']}, {preview['city']}.{note} Place this order?",
        "preview",
        memory=memory | {"pending": pending},
    )


async def after_edit(gateway, memory, edit):
    cart = await gateway.call("add_to_cart", **edit)
    get_stream_writer()({"event": "cart", "cart": cart})
    if not cart["items"]:
        return answer("Your cart is empty.", memory=memory)
    get_stream_writer()({"event": "text_delta", "text": f"Cart updated to ₹{cart['total']}. "})
    return show_preview(await gateway.call("preview_order"), memory)


async def approve(s, g):
    memory = s["memory"].copy()
    pending = memory.pop("pending")
    try:
        if pending["action"] == "switch":
            return await after_edit(g, memory, pending["edit"])
        if pending["action"] == "cancel":
            result = await g.call("cancel_order", order_id=pending["order_id"])
            get_stream_writer()({"event": "order", "order": result})
            return answer("Your order was cancelled.", "cancelled", memory=memory)
        result = await g.call("place_order", confirmation_id=pending["confirmation_id"])
        if result["status"] == "SECOND_CONFIRMATION_REQUIRED":
            return show_preview(result["preview"], memory, True)
        order = result["order"]
        get_stream_writer()({"event": "order", "order": order})
        return answer(
            f"Order placed for ₹{order['total']}. Estimated delivery in {order['eta_minutes']} minutes.",
            "placed",
            memory=memory | {"order_id": order["order_id"]},
        )
    except ToolRejected:
        return answer(
            "I couldn’t confirm that action. Please check the current cart or order and try again.",
            "blocked",
            memory=memory,
        )


def target_item(cart, target):
    items = cart["items"]
    matches = [i for i in items if target.lower() in i["name"].lower() or target == i["dish_id"]]
    return matches[0] if len(matches) == 1 else None


async def execute(s, g):
    intent, memory = s["intent"], s["memory"]
    action = intent.action
    if action in ("track", "cancel"):
        oid = memory["order_id"]
        order = await g.call("track_order", order_id=oid)
        get_stream_writer()({"event": "order", "order": order})
        if action == "cancel":
            return answer(
                "Cancel this order?",
                "clarify",
                memory=memory | {"pending": {"action": "cancel", "order_id": oid}},
            )
        return answer(
            f"Your order is {order['status'].lower().replace('_', ' ')}. {order['remaining_minutes']} minutes remaining.",
            "tracked",
        )
    rules = intent.constraints.model_dump(exclude_none=True)
    if action == "preview":
        return show_preview(await g.call("preview_order", constraints=rules), memory)
    cart = await g.call("view_cart")
    suggested = memory.get("suggested")
    use_suggestion = suggested and (
        (
            action == "order"
            and s["text"].lower().strip() in ("add that", "add it", "order that", "order it")
        )
        or (action == "set" and not cart["items"] and not intent.target)
    )
    if use_suggestion:
        action = "order"
        intent.query = suggested["name"]
        intent.constraints = combine(
            intent.constraints, Restrictions.model_validate(suggested["rules"])
        )
        rules = intent.constraints.model_dump(exclude_none=True)
    if action == "cart":
        get_stream_writer()({"event": "cart", "cart": cart})
        return answer(f"Your cart total is ₹{cart['total']}.", "cart")
    edit = {"quantity": intent.quantity, "constraints": rules, "expected_version": cart["version"]}
    if action in ("remove", "set", "replace"):
        target = target_item(cart, intent.target)
        if not target:
            return answer("Which dish should I change?", "clarify")
        if action in ("remove", "set"):
            return await after_edit(
                g, memory, edit | {"operation": action, "dish_id": target["dish_id"]}
            )
        menu = await g.call("get_menu", restaurant_id=cart["restaurant_id"])
        current = next((d for d in menu["dishes"] if d["id"] == target["dish_id"]), None)
        if not current:
            return answer(
                "That item is no longer available. Would you like to remove it?", "clarify"
            )
        if "less spicy" in s["text"].lower():
            intent.max_spice = current["spice_level"] - 1
            intent.min_spice = 1
        edit.update(
            operation="replace", replace_dish_id=target["dish_id"], quantity=target["quantity"]
        )
        menus = [menu]
    else:
        filters = {
            "query": intent.query,
            "min_spice": intent.min_spice,
            "max_spice": intent.max_spice,
            **rules,
        }
        if intent.constraints.max_total:
            remaining = intent.constraints.max_total - cart["total"]
            if remaining < intent.quantity:
                return answer("Your cart leaves too little room within that limit.", "blocked")
            filters["max_price"] = remaining // intent.quantity
        menus = (await g.call("search_restaurants", **filters))["restaurants"]
    requested_id = suggested["id"] if use_suggestion else None
    query = intent.query.casefold()
    candidates = [
        (m, d)
        for m in menus
        for d in m["dishes"]
        if d["id"] != edit.get("replace_dish_id")
        and (not requested_id or d["id"] == requested_id)
        and (
            query in d["name"].casefold()
            or (
                action != "replace"
                and (query in m["cuisine"].casefold() or query == m["name"].casefold())
            )
        )
        and not set(intent.constraints.allergens).intersection(d["allergens"])
        and intent.min_spice <= d["spice_level"] <= intent.max_spice
    ]
    if not candidates:
        return answer(
            "I couldn’t find a match that meets your preferences. Would you like a different dish?",
            "unavailable",
        )
    menu, dish = min(
        candidates,
        key=lambda pair: (
            pair[0]["id"] != cart["restaurant_id"],
            -pair[1]["rating"],
            pair[1]["eta_minutes"],
            pair[1]["price"],
            pair[1]["id"],
        ),
    )
    get_stream_writer()({"event": "suggestion", "restaurant": menu["name"], "dish": dish})
    if action == "search":
        return answer(
            f"{dish['name']} from {menu['name']} is ₹{dish['price']} and takes about {dish['eta_minutes']} minutes.",
            "suggestion",
            memory=memory | {"suggested": {"id": dish["id"], "name": dish["name"], "rules": rules}},
        )
    memory.pop("suggested", None)
    edit["dish_id"] = dish["id"]
    if cart["items"] and cart["restaurant_id"] != menu["id"]:
        edit["operation"] = "replace_restaurant"
        return answer(
            f"Replace the current cart with {edit['quantity']} × {dish['name']} from {menu['name']}?",
            "clarify",
            memory=memory | {"pending": {"action": "switch", "edit": edit}},
        )
    return await after_edit(g, memory, edit)


async def run_tools(s):
    # Only turns that need tools open a session. Keep its entire lifetime in one task.
    async with s["open_gateway"]() as gateway:
        if s["route"] == "approve":
            return await approve(s, gateway)
        return await act(s, gateway)


async def act(s, gateway):
    try:
        return await execute(s, gateway)
    except ToolRejected as error:
        reason = "I couldn’t apply that change with your current preferences."
        if "BUDGET" in str(error):
            reason = "That would exceed the spending limit for this cart."
        if "EMPTY_CART" in str(error):
            reason = "Your cart is empty."
        return answer(reason, "blocked")


builder = StateGraph(Turn)
builder.add_node("understand", understand)
builder.add_node("tools", run_tools)
builder.add_edge(START, "understand")
builder.add_conditional_edges(
    "understand", lambda s: s["route"], {"stop": END, "act": "tools", "approve": "tools"}
)
builder.add_edge("tools", END)
graph = builder.compile()
