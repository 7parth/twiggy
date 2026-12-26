from fastapi import APIRouter
from sqlalchemy import delete, select

from ..auth import DB, UID, fail
from ..contracts import CartView, DishId, Edit, Line, Quantity, Restrictions, Schema
from ..models import Cart, CartItem, Dish, Restaurant
from .catalogue import combine, context, unsafe
from .locations import travel_minutes

router = APIRouter(prefix="/api/cart")


class Basket:
    """Acquire locks in profile, cart, restaurant, dish order for every write."""

    def __init__(self, db, uid):
        self.db = db
        self.profile, self.address = context(db, uid, lock=True)
        self.cart = db.scalar(select(Cart).filter_by(user_id=uid).with_for_update())
        self.rules = Restrictions.model_validate(self.cart.constraints)
        self.items = {
            i.dish_id: i.quantity
            for i in db.scalars(select(CartItem).filter_by(cart_id=self.cart.id))
        }

    def view(self, validate=True):
        rest = (
            self.db.get(Restaurant, self.cart.restaurant_id, with_for_update={"read": True})
            if self.items
            else None
        )
        if rest and validate:
            if not rest.is_open:
                fail("RESTAURANT_CLOSED")
            if rest.city != self.address.city:
                fail("OUTSIDE_DELIVERY_CITY")
        total, eta, lines = 0, 0, []
        if rest:
            travel = travel_minutes(rest, self.address)
            dishes = self.db.scalars(
                select(Dish)
                .where(Dish.id.in_(self.items))
                .order_by(Dish.id)
                .with_for_update(read=True)
            )
            for d in dishes:
                qty = self.items[d.id]
                if validate:
                    if d.restaurant_id != rest.id:
                        fail("RESTAURANT_MISMATCH")
                    conflict = unsafe(d, self.profile, self.rules)
                    if conflict:
                        fail(conflict)
                total += qty * d.price_paise
                eta = max(eta, d.prep_minutes + travel)
                lines.append(
                    Line(dish_id=d.id, name=d.name, quantity=qty, unit_price=d.price_paise // 100)
                )
        if len(lines) != len(self.items):
            fail("INVALID_CART")
        if validate:
            if self.rules.max_total and total > self.rules.max_total * 100:
                fail("EXPLICIT_BUDGET_EXCEEDED")
            if self.rules.max_eta and eta > self.rules.max_eta:
                fail("ETA_EXCEEDED")
        return CartView(
            version=self.cart.version,
            restaurant_id=self.cart.restaurant_id,
            items=lines,
            total=total // 100,
            eta_minutes=eta,
            over_budget=total > self.profile.budget_paise,
            constraints=self.rules,
        )

    def save(self):
        if not self.items:
            self.cart.restaurant_id = None
            self.rules = Restrictions()
        self.cart.version += 1
        self.cart.constraints = self.rules.model_dump()
        view = self.view()
        self.db.execute(delete(CartItem).filter_by(cart_id=self.cart.id))
        self.db.add_all(
            [CartItem(cart_id=self.cart.id, dish_id=k, quantity=v) for k, v in self.items.items()]
        )
        return view

    def edit(self, e):
        if e.expected_version is not None and self.cart.version != e.expected_version:
            fail("STALE_CART")
        if e.operation in ("remove", "set") and e.dish_id not in self.items:
            fail("ITEM_NOT_FOUND", 404)
        if e.operation == "remove":
            del self.items[e.dish_id]
            return self.save()
        d = self.db.get(Dish, e.dish_id)
        if not d:
            fail("DISH_NOT_FOUND", 404)
        if self.items and d.restaurant_id != self.cart.restaurant_id:
            if e.operation != "replace_restaurant":
                fail("RESTAURANT_SWITCH_REQUIRES_APPROVAL")
            self.items.clear()
        if e.operation == "replace":
            if e.replace_dish_id not in self.items:
                fail("ITEM_NOT_FOUND", 404)
            del self.items[e.replace_dish_id]
        self.cart.restaurant_id = d.restaurant_id
        self.rules = combine(self.rules, e.constraints)
        qty = e.quantity + (0 if e.operation == "set" else self.items.get(d.id, 0))
        if qty > 100:
            fail("QUANTITY_LIMIT")
        self.items[d.id] = qty
        return self.save()


@router.get("")
def view_cart(db: DB, uid: UID) -> CartView:
    return Basket(db, uid).view(validate=False)


@router.post("/items")
def add_item(body: Edit, db: DB, uid: UID) -> CartView:
    return Basket(db, uid).edit(body)


class Update(Schema):
    quantity: Quantity


@router.patch("/items/{dish_id}")
def change(dish_id: DishId, body: Update, db: DB, uid: UID) -> CartView:
    return Basket(db, uid).edit(Edit(dish_id=dish_id, operation="set", quantity=body.quantity))


@router.delete("/items/{dish_id}")
def remove(dish_id: DishId, db: DB, uid: UID) -> CartView:
    return Basket(db, uid).edit(Edit(dish_id=dish_id, operation="remove"))


@router.delete("")
def clear(db: DB, uid: UID) -> CartView:
    basket = Basket(db, uid)
    basket.items.clear()
    return basket.save()
