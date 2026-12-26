from datetime import datetime
from uuid import uuid4

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped
from sqlalchemy.orm import mapped_column as column

from .db import utcnow


def new_id():
    return str(uuid4())


class Base(DeclarativeBase):
    type_annotation_map = {datetime: DateTime(timezone=True), dict: JSONB, list[str]: ARRAY(String)}


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = column(primary_key=True, default=new_id)
    neon_id: Mapped[str | None] = column(unique=True)
    created_at: Mapped[datetime] = column(default=utcnow)


class Profile(Base):
    __tablename__ = "profiles"
    user_id: Mapped[str] = column(ForeignKey("users.id"), primary_key=True)
    diet: Mapped[str]
    allergens: Mapped[list[str]]
    budget_paise: Mapped[int]
    version: Mapped[int] = column(default=1)
    __table_args__ = (CheckConstraint("budget_paise > 0"),)


class Address(Base):
    """One active delivery address per profile in v1."""

    __tablename__ = "addresses"
    user_id: Mapped[str] = column(ForeignKey("users.id"), primary_key=True)
    city: Mapped[str]
    locality: Mapped[str]
    address: Mapped[str]
    place_id: Mapped[str | None]


class Token(Base):
    __tablename__ = "mcp_tokens"
    digest: Mapped[str] = column(primary_key=True)
    id: Mapped[str] = column(default=new_id, unique=True)
    user_id: Mapped[str] = column(ForeignKey("users.id"), index=True)
    expires_at: Mapped[datetime] = column(index=True)
    revoked: Mapped[bool] = column(default=False)
    purpose: Mapped[str]


class Restaurant(Base):
    __tablename__ = "restaurants"
    id: Mapped[str] = column(primary_key=True)
    name: Mapped[str]
    city: Mapped[str] = column(index=True)
    cuisine: Mapped[str]
    description: Mapped[str]
    lat: Mapped[float]
    lng: Mapped[float]
    rating: Mapped[float]
    open_hours: Mapped[str]
    is_open: Mapped[bool]
    price_band: Mapped[int]


class Dish(Base):
    __tablename__ = "dishes"
    id: Mapped[str] = column(primary_key=True)
    restaurant_id: Mapped[str] = column(ForeignKey("restaurants.id"), index=True)
    name: Mapped[str]
    veg_type: Mapped[str]
    jain_friendly: Mapped[bool]
    spice_level: Mapped[int]
    allergens: Mapped[list[str]]
    price_paise: Mapped[int]
    prep_minutes: Mapped[int]
    rating: Mapped[float]
    __table_args__ = (CheckConstraint("price_paise > 0 AND prep_minutes > 0"),)


class Cart(Base):
    __tablename__ = "carts"
    id: Mapped[str] = column(primary_key=True, default=new_id)
    user_id: Mapped[str] = column(ForeignKey("users.id"), unique=True)
    restaurant_id: Mapped[str | None] = column(ForeignKey("restaurants.id"))
    version: Mapped[int] = column(default=0)
    constraints: Mapped[dict] = column(default=dict)


class CartItem(Base):
    __tablename__ = "cart_items"
    cart_id: Mapped[str] = column(ForeignKey("carts.id"), primary_key=True)
    dish_id: Mapped[str] = column(ForeignKey("dishes.id"), primary_key=True)
    quantity: Mapped[int]
    __table_args__ = (CheckConstraint("quantity BETWEEN 1 AND 100"),)


class Confirmation(Base):
    __tablename__ = "confirmations"
    digest: Mapped[str] = column(primary_key=True)
    user_id: Mapped[str] = column(ForeignKey("users.id"), index=True)
    cart_id: Mapped[str] = column(ForeignKey("carts.id"))
    version: Mapped[int]
    profile_version: Mapped[int]
    total_paise: Mapped[int]
    snapshot: Mapped[dict]
    stage: Mapped[int]
    expires_at: Mapped[datetime]
    consumed: Mapped[bool] = column(default=False)


class Order(Base):
    __tablename__ = "orders"
    id: Mapped[str] = column(primary_key=True, default=new_id)
    user_id: Mapped[str] = column(ForeignKey("users.id"), index=True)
    restaurant_id: Mapped[str] = column(ForeignKey("restaurants.id"))
    total_paise: Mapped[int]
    address: Mapped[dict]
    eta_minutes: Mapped[int]
    status: Mapped[str]
    created_at: Mapped[datetime] = column(default=utcnow)
    next_event_at: Mapped[datetime | None] = column(index=True)
    scale: Mapped[float]


class OrderItem(Base):
    __tablename__ = "order_items"
    order_id: Mapped[str] = column(ForeignKey("orders.id"), primary_key=True)
    dish_id: Mapped[str] = column(ForeignKey("dishes.id"), primary_key=True)
    name: Mapped[str]
    price_paise: Mapped[int]
    quantity: Mapped[int]


class OrderEvent(Base):
    __tablename__ = "order_events"
    order_id: Mapped[str] = column(ForeignKey("orders.id"), primary_key=True)
    status: Mapped[str] = column(primary_key=True)
    at: Mapped[datetime]


class Conversation(Base):
    __tablename__ = "conversations"
    id: Mapped[str] = column(primary_key=True, default=new_id)
    user_id: Mapped[str] = column(ForeignKey("users.id"), index=True)
    state: Mapped[dict] = column(default=dict)
    revision: Mapped[int] = column(default=0)


class Message(Base):
    __tablename__ = "messages"
    id: Mapped[int] = column(primary_key=True)
    conversation_id: Mapped[str] = column(ForeignKey("conversations.id"), index=True)
    role: Mapped[str]
    content: Mapped[str]
    created_at: Mapped[datetime] = column(default=utcnow)
