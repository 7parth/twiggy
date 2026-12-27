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
    is_more: bool
    pick_index: int


MORE_PHRASES = {
    "more",
    "show more",
    "show more options",
    "more please",
    "more options",
    "more choices",
    "any more",
    "other options",
    "any other options",
    "another",
    "another one",
    "next",
    "next option",
    "next ones",
    "something else",
    "what else",
    "else",
    "different",
    "different option",
    "different options",
}

PICK_PATTERNS = (
    (1, ("add #1", "add 1", "order #1", "order 1", "pick 1", "first one", "add the first one", "the first one")),
    (2, ("add #2", "add 2", "order #2", "order 2", "pick 2", "second one", "add the second one", "the second one")),
    (3, ("add #3", "add 3", "order #3", "order 3", "pick 3", "third one", "add the third one", "the third one")),
)


def answer(reply, kind="message", **changes):
    return {"reply": reply, "kind": kind, **changes}


GENERIC_QUERY_WORDS = {
    "veg",
    "vegetarian",
    "pure",
    "jain",
    "eggetarian",
    "nonveg",
    "non-veg",
    "food",
    "meal",
    "meals",
    "dish",
    "dishes",
    "item",
    "items",
    "option",
    "options",
    "choice",
    "choices",
    "best",
    "something",
    "anything",
}


def clean_query(query: str) -> str:
    tokens = [t for t in query.strip().split() if t.lower() not in GENERIC_QUERY_WORDS]
    return " ".join(tokens)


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
    if text.rstrip("?").strip() in MORE_PHRASES:
        if not memory.get("last_search"):
            return answer(
                "Which dish or cuisine should I look for?", "clarify", memory=memory, route="stop"
            )
        saved = memory["last_search"]
        intent = Plan(
            action="search",
            query=saved.get("query", ""),
            quantity=saved.get("quantity", 1),
            min_spice=saved.get("min_spice", 1),
            max_spice=saved.get("max_spice", 5),
            constraints=combine(
                Restrictions.model_validate(memory.get("dietary", {})),
                Restrictions.model_validate(saved.get("rules") or {}),
            ),
        )
        get_stream_writer()({"event": "usage", "attempts": [{"provider": "session_memory"}]})
        return {"intent": intent, "route": "act", "memory": memory, "is_more": True, "pick_index": 0}
    if text in ("add that", "add it", "order that", "order it") and memory.get("suggested"):
        chosen = memory["suggested"]
        intent = Plan(
            action="order",
            query=chosen["name"],
            constraints=combine(
                Restrictions.model_validate(memory.get("dietary", {})),
                Restrictions.model_validate(chosen.get("rules") or {}),
            ),
        )
        get_stream_writer()({"event": "usage", "attempts": [{"provider": "session_memory"}]})
        return {
            "intent": intent,
            "route": "act",
            "memory": memory,
            "is_more": False,
            "pick_index": 0,
        }
    options = memory.get("suggested_options") or []
    for idx, phrases in PICK_PATTERNS:
        if text in phrases:
            if len(options) < idx:
                return answer(
                    "Which of the available dishes would you like to add?",
                    "clarify",
                    memory=memory,
                    route="stop",
                )
            chosen = options[idx - 1]
            intent = Plan(
                action="order",
                query=chosen["name"],
                constraints=combine(
                    Restrictions.model_validate(memory.get("dietary", {})),
                    Restrictions.model_validate(chosen.get("rules") or {}),
                ),
            )
            get_stream_writer()({"event": "usage", "attempts": [{"provider": "session_memory"}]})
            return {
                "intent": intent,
                "route": "act",
                "memory": memory,
                "is_more": False,
                "pick_index": idx,
            }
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
    intent.query = clean_query(intent.query)
    if intent.action == "search":
        # A fresh search supersedes earlier cards even if it finds no results.
        for key in ("shown_ids", "suggested_options", "suggested", "last_search"):
            memory.pop(key, None)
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
    return {"intent": intent, "route": "act", "memory": memory, "is_more": False, "pick_index": 0}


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
        clean_memory = {
            k: v for k, v in memory.items()
            if k not in ("shown_ids", "suggested_options", "suggested", "last_search")
        }
        return answer(
            f"Order placed for ₹{order['total']}. Estimated delivery in {order['eta_minutes']} minutes.",
            "placed",
            memory=clean_memory | {"order_id": order["order_id"]},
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
    options = memory.get("suggested_options") or []
    pick_index = s.get("pick_index") or 0
    selected_option = options[pick_index - 1] if 1 <= pick_index <= len(options) else None
    use_suggestion = bool(selected_option) or (
        suggested
        and (
            (
                action == "order"
                and s["text"].lower().strip().rstrip(".!")
                in ("add that", "add it", "order that", "order it")
            )
            or (action == "set" and not cart["items"] and not intent.target)
        )
    )
    if use_suggestion:
        chosen = selected_option or suggested
        action = "order"
        intent.query = chosen["name"]
        intent.constraints = combine(
            intent.constraints, Restrictions.model_validate(chosen["rules"])
        )
        rules = intent.constraints.model_dump(exclude_none=True)
        requested_id = chosen["id"]
    else:
        requested_id = None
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
            "limit": 25 if action == "search" or use_suggestion else 10,
            **rules,
        }
        if intent.constraints.max_total:
            remaining = intent.constraints.max_total - cart["total"]
            if remaining < intent.quantity:
                return answer("Your cart leaves too little room within that limit.", "blocked")
            filters["max_price"] = remaining // intent.quantity
        menus = (await g.call("search_restaurants", **filters))["restaurants"]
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
    is_more = bool(s.get("is_more")) and action == "search"
    prior_shown = list(memory.get("shown_ids") or []) if is_more else []
    if is_more and prior_shown:
        seen = set(prior_shown)
        candidates = [(m, d) for m, d in candidates if d["id"] not in seen]
    if not candidates:
        if is_more:
            return answer(
                "That’s all the matching options I found right now. Try widening your budget, spice level, or cuisine for more choices.",
                "unavailable",
                memory=memory,
            )
        return answer(
            "I couldn’t find a match that meets your preferences. Would you like a different dish?",
            "unavailable",
        )
    candidates.sort(
        key=lambda pair: (
            pair[0]["id"] != cart["restaurant_id"],
            -pair[1]["rating"],
            pair[1]["eta_minutes"],
            pair[1]["price"],
            pair[1]["id"],
        )
    )
    if action == "search":
        # Pick up to 3 diverse options, preferring distinct kitchens first.
        picks = []
        picked_restaurants = set()
        picked_ids = set()
        for pair in candidates:
            if pair[0]["id"] not in picked_restaurants:
                picks.append(pair)
                picked_restaurants.add(pair[0]["id"])
                picked_ids.add(pair[1]["id"])
                if len(picks) == 3:
                    break
        if len(picks) < 3:
            for pair in candidates:
                if pair[1]["id"] not in picked_ids:
                    picks.append(pair)
                    picked_ids.add(pair[1]["id"])
                    if len(picks) == 3:
                        break
        has_more = len(candidates) > len(picks)
        menu, dish = picks[0]
        get_stream_writer()({"event": "suggestion", "restaurant": menu["name"], "dish": dish})
        get_stream_writer()(
            {
                "event": "suggestions",
                "items": [{"restaurant": m["name"], "dish": d} for m, d in picks],
                "has_more": has_more,
            }
        )
        saved_options = [
            {"id": d["id"], "name": d["name"], "restaurant": m["name"], "rules": rules}
            for m, d in picks
        ]
        new_memory = memory | {
            "suggested": {"id": dish["id"], "name": dish["name"], "rules": rules},
            "suggested_options": saved_options,
            "last_search": {
                "query": intent.query,
                "quantity": intent.quantity,
                "min_spice": intent.min_spice,
                "max_spice": intent.max_spice,
                "rules": rules,
            },
            "shown_ids": prior_shown + [d["id"] for _, d in picks],
        }
        if len(picks) == 1:
            suffix = " Say “more” for another option." if has_more else ""
            return answer(
                f"{dish['name']} from {menu['name']} is ₹{dish['price']} and takes about {dish['eta_minutes']} minutes.{suffix}",
                "suggestion",
                memory=new_memory,
            )
        lines = [
            f"{i}. {d['name']} from {m['name']} — ₹{d['price']} · {d['eta_minutes']} min"
            for i, (m, d) in enumerate(picks, 1)
        ]
        footer = (
            "Tap one to add it, or say “more” for additional options."
            if has_more
            else "Tap one to add it."
        )
        return answer(
            f"Here are {len(picks)} matching options:\n" + "\n".join(lines) + f"\n{footer}",
            "suggestion",
            memory=new_memory,
        )
    menu, dish = candidates[0]
    get_stream_writer()({"event": "suggestion", "restaurant": menu["name"], "dish": dish})
    memory.pop("suggested", None)
    memory.pop("suggested_options", None)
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
