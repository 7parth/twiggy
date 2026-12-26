import secrets
from datetime import timedelta
from math import ceil

from fastapi import APIRouter
from sqlalchemy import select, update

from ..auth import DB, UID, digest, fail
from ..config import settings
from ..contracts import Checkout, Line, OrderView, Placement, Preview, Restrictions
from ..db import utcnow
from ..models import Confirmation, Order, OrderEvent, OrderItem
from .cart import Basket
from .catalogue import combine
from .simulator import advance, record, scheduled

router = APIRouter(prefix="/api/orders")


def generate(b, view, stage=1, expires_at=None):
    # A new preview supersedes every older approval, even for an unchanged cart.
    b.db.execute(
        update(Confirmation)
        .where(Confirmation.cart_id == b.cart.id, ~Confirmation.consumed)
        .values(consumed=True)
    )
    key = secrets.token_urlsafe(32)
    expiry = expires_at or utcnow() + timedelta(minutes=5)
    b.db.add(
        Confirmation(
            digest=digest(key),
            cart_id=b.cart.id,
            user_id=b.profile.user_id,
            version=b.cart.version,
            profile_version=b.profile.version,
            total_paise=view.total * 100,
            snapshot=view.model_dump(),
            stage=stage,
            expires_at=expiry,
        )
    )
    return Preview(
        cart=view,
        confirmation_id=key,
        expires_at=expiry.isoformat(),
        city=b.address.city,
        locality=b.address.locality,
        needs_second_confirmation=stage == 1 and needs_extra(view),
    )


def needs_extra(view):
    return view.total > 2000 or view.over_budget


@router.post("/preview")
def preview(db: DB, uid: UID, constraints: Restrictions | None = None) -> Preview:
    b = Basket(db, uid)
    if not b.items:
        fail("EMPTY_CART")
    if constraints:
        combined = combine(b.rules, constraints)
        if combined != b.rules:
            b.rules = combined
            b.cart.constraints = combined.model_dump()
            b.cart.version += 1
    return generate(b, b.view())


@router.post("")
def place(body: Checkout, db: DB, uid: UID) -> Placement:
    b = Basket(db, uid)
    c = db.scalar(
        select(Confirmation)
        .filter_by(digest=digest(body.confirmation_id), user_id=uid, cart_id=b.cart.id)
        .with_for_update()
    )
    if not c or c.consumed or c.expires_at <= utcnow():
        fail("INVALID_OR_EXPIRED_CONFIRMATION")
    if c.version != b.cart.version or c.profile_version != b.profile.version:
        fail("STALE_CONFIRMATION")
    view = b.view()
    if c.snapshot != view.model_dump() or not view.items:
        fail("STALE_CONFIRMATION")
    c.consumed = True
    if c.stage == 1 and needs_extra(view):
        return Placement(
            status="SECOND_CONFIRMATION_REQUIRED", preview=generate(b, view, 2, c.expires_at)
        )
    order = Order(
        user_id=uid,
        restaurant_id=b.cart.restaurant_id,
        total_paise=c.total_paise,
        eta_minutes=view.eta_minutes,
        scale=settings.simulation_scale,
        status="PLACED",
        address={
            "city": b.address.city,
            "locality": b.address.locality,
            "address": b.address.address,
            "place_id": b.address.place_id,
        },
    )
    db.add(order)
    db.flush()
    record(db, order, "PLACED", order.created_at)
    for line in view.items:
        db.add(
            OrderItem(
                order_id=order.id,
                dish_id=line.dish_id,
                name=line.name,
                price_paise=line.unit_price * 100,
                quantity=line.quantity,
            )
        )
    b.items.clear()
    b.save()
    return Placement(status="PLACED", order=serialize(db, order))


def serialize(db, order):
    events = db.scalars(select(OrderEvent).filter_by(order_id=order.id).order_by(OrderEvent.at))
    items = db.scalars(select(OrderItem).filter_by(order_id=order.id).order_by(OrderItem.dish_id))
    remaining = (
        max(0, ceil((scheduled(order, 4) - utcnow()).total_seconds() / order.scale))
        if order.next_event_at
        else 0
    )
    return OrderView(
        order_id=order.id,
        status=order.status,
        total=order.total_paise // 100,
        eta_minutes=order.eta_minutes,
        remaining_minutes=remaining,
        items=[
            Line(
                dish_id=i.dish_id, name=i.name, unit_price=i.price_paise // 100, quantity=i.quantity
            )
            for i in items
        ],
        timeline=[{"status": e.status, "at": e.at.isoformat()} for e in events],
    )


def owned(db, uid, order_id):
    order = db.scalar(select(Order).filter_by(user_id=uid, id=order_id).with_for_update())
    if not order:
        fail("ORDER_NOT_FOUND", 404)
    advance(db, order, utcnow())
    return order


@router.get("")
def history(db: DB, uid: UID) -> list[OrderView]:
    orders = db.scalars(
        select(Order).filter_by(user_id=uid).order_by(Order.created_at.desc()).limit(50)
    )
    return [serialize(db, o) for o in orders]


@router.get("/{order_id}")
def track(order_id: str, db: DB, uid: UID) -> OrderView:
    return serialize(db, owned(db, uid, order_id))


@router.post("/{order_id}/cancel")
def cancel(order_id: str, db: DB, uid: UID) -> OrderView:
    order = owned(db, uid, order_id)
    if order.status not in ("PLACED", "ACCEPTED"):
        fail("CANNOT_CANCEL")
    record(db, order, "CANCELLED", utcnow())
    return serialize(db, order)
