from typing import Annotated

from fastapi import APIRouter, Query
from sqlalchemy import func, select

from ..auth import DB, UID, fail
from ..contracts import DishInfo, Filters, Menu, RestaurantId, Restrictions, Results
from ..models import Address, Dish, Profile, Restaurant
from .locations import travel_minutes

router = APIRouter(prefix="/api/restaurants")
# The accepted sets are nested, so the first diet is always the strictest.
DIETS = ("jain", "veg", "eggetarian", "nonveg")


def combine(a: Restrictions, b: Restrictions):
    def tighter(x, y):
        return min(x, y) if x and y else x or y

    diets = [d for d in DIETS if d in (a.diet, b.diet)]
    return Restrictions(
        diet=diets[0] if diets else None,
        allergens=a.allergens + b.allergens,
        max_total=tighter(a.max_total, b.max_total),
        max_eta=tighter(a.max_eta, b.max_eta),
    )


def context(db, uid, lock=False):
    p = db.get(Profile, uid, with_for_update=lock)
    if not p:
        fail("PROFILE_REQUIRED")
    return p, db.get(Address, uid)


def unsafe(d, p, r):
    if set(d.allergens).intersection(p.allergens + r.allergens):
        return "ALLERGEN_CONFLICT"
    for diet in (p.diet, r.diet):
        if diet == "jain" and not d.jain_friendly:
            return "DIET_CONFLICT"
        if diet in ("jain", "veg") and d.veg_type != "veg":
            return "DIET_CONFLICT"
        if diet == "eggetarian" and d.veg_type == "nonveg":
            return "DIET_CONFLICT"
    return None


def catalogue(db, uid, f, restaurant_id=None):
    p, a = context(db, uid)
    stmt = (
        select(Restaurant, Dish)
        .join(Dish)
        .where(
            Restaurant.city == a.city,
            Dish.spice_level.between(f.min_spice, f.max_spice),
            Restaurant.rating >= f.min_rating,
        )
    )
    if restaurant_id:
        stmt = stmt.where(Restaurant.id == restaurant_id)
    else:
        stmt = stmt.where(Restaurant.is_open)
    if f.cuisine:
        stmt = stmt.where(Restaurant.cuisine.icontains(f.cuisine, autoescape=True))
    if f.query:
        # A multi-word dish must match one field. A restaurant named Biryani
        # Express must not turn a chicken roll into a chicken biryani.
        phrase = " ".join(f.query.split())
        if phrase[-1:].isdigit():
            stmt = stmt.where(func.lower(Restaurant.name) == phrase.lower())
        else:
            stmt = stmt.where(
                Restaurant.name.icontains(phrase, autoescape=True)
                | Restaurant.cuisine.icontains(phrase, autoescape=True)
                | Dish.name.icontains(phrase, autoescape=True)
            )
    for price in (f.max_price, f.max_total):
        if price:
            stmt = stmt.where(Dish.price_paise <= price * 100)
    menus = {}
    for rest, d in db.execute(
        stmt.order_by(Restaurant.rating.desc(), Restaurant.id, Dish.rating.desc(), Dish.id)
    ):
        if unsafe(d, p, f):
            continue
        eta = d.prep_minutes + travel_minutes(rest, a)
        if f.max_eta and eta > f.max_eta:
            continue
        if rest.id not in menus:
            menus[rest.id] = menu_header(rest)
        menus[rest.id].dishes.append(
            DishInfo(
                id=d.id,
                name=d.name,
                price=d.price_paise // 100,
                veg_type=d.veg_type,
                jain_friendly=d.jain_friendly,
                spice_level=d.spice_level,
                rating=d.rating,
                allergens=d.allergens,
                prep_minutes=d.prep_minutes,
                eta_minutes=eta,
            )
        )
    return menus


def menu_header(r):
    # Explicit allowlist deliberately excludes untrusted free text.
    return Menu(
        id=r.id,
        name=r.name,
        city=r.city,
        cuisine=r.cuisine,
        rating=r.rating,
        is_open=r.is_open,
        dishes=[],
    )


@router.get("")
def search(db: DB, uid: UID, filters: Annotated[Filters, Query()]) -> Results:
    menus = list(catalogue(db, uid, filters).values())[: filters.limit]
    for menu in menus:
        menu.dishes = menu.dishes[:3]
    return Results(restaurants=menus)


@router.get("/{restaurant_id}/menu")
def menu(
    restaurant_id: RestaurantId, db: DB, uid: UID, filters: Annotated[Filters, Query()]
) -> Menu:
    _, a = context(db, uid)
    rest = db.get(Restaurant, restaurant_id)
    if not rest or rest.city != a.city:
        fail("RESTAURANT_NOT_FOUND", 404)
    return catalogue(db, uid, filters, restaurant_id).get(restaurant_id, menu_header(rest))
