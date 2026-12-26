import asyncio
import logging
from contextlib import asynccontextmanager, suppress
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from ..db import Session, utcnow
from ..models import Order, OrderEvent
from .locations import purge_locations

STAGES = ("PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED")
FRACTIONS = (0, 0.06, 0.15, 0.7, 1)


def scheduled(order, index):
    return order.created_at + timedelta(seconds=order.eta_minutes * order.scale * FRACTIONS[index])


def record(db, order, status, at):
    order.status = status
    db.add(OrderEvent(order_id=order.id, status=status, at=at))
    order.next_event_at = (
        None if status in ("CANCELLED", "DELIVERED") else scheduled(order, STAGES.index(status) + 1)
    )


def advance(db, order, now):
    while order.next_event_at and order.next_event_at <= now:
        record(db, order, STAGES[STAGES.index(order.status) + 1], order.next_event_at)


def tick():
    purge_locations()
    with Session.begin() as db:
        now = utcnow()
        due = (
            select(Order)
            .where(Order.next_event_at <= now)
            .limit(100)
            .with_for_update(skip_locked=True)
        )
        for order in db.scalars(due):
            advance(db, order, now)


async def simulate():
    while True:
        try:
            await asyncio.to_thread(tick)
        except SQLAlchemyError:
            logging.getLogger(__name__).exception("Order simulation failed. Will retry.")
        await asyncio.sleep(5)


@asynccontextmanager
async def lifespan(app):
    task = asyncio.create_task(simulate())
    try:
        yield
    finally:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task
