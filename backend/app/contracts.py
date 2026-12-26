"""Shared FastAPI and MCP wire contracts. All public prices are rupees."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class Schema(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, allow_inf_nan=False)


Diet = Literal["veg", "jain", "eggetarian", "nonveg"]
City = Literal["Bengaluru", "Chennai", "Delhi", "Hyderabad", "Mumbai", "Pune"]
Money = Annotated[int, Field(gt=0, le=1_000_000)]
Quantity = Annotated[int, Field(gt=0, le=100, strict=True)]
DishId = Annotated[str, Field(pattern=r"^D[0-9]{4}$")]
RestaurantId = Annotated[str, Field(pattern=r"^R[0-9]{3}$")]
Allergen = Literal["peanut", "tree_nut", "dairy", "egg", "gluten", "shellfish", "soy"]


def normalize(values):
    aliases = {
        "peanuts": "peanut",
        "tree_nuts": "tree_nut",
        "eggs": "egg",
        "milk": "dairy",
        "soya": "soy",
    }
    if isinstance(values, list):
        names = [
            v.strip().lower().replace(" ", "_").replace("-", "_")
            for v in values
            if isinstance(v, str)
        ]
        if len(names) != len(values):
            raise ValueError("Expected a list of allergen names")
        return sorted(set(aliases.get(v, v) for v in names))
    return values


class ProfileInput(Schema):
    diet: Diet
    allergens: list[Allergen]
    city: City
    budget: Money = 500
    locality: str = Field(default="Central", max_length=80)
    address: str = Field(default="", max_length=300)
    place_id: str | None = Field(default=None, max_length=300, pattern=r"^[a-zA-Z0-9_-]+$")
    _normalize = field_validator("allergens", mode="before")(normalize)


class Restrictions(Schema):
    diet: Diet | None = None
    allergens: list[Allergen] = Field(default_factory=list)
    max_total: Money | None = None
    max_eta: int | None = Field(default=None, gt=0, le=1440)
    _normalize = field_validator("allergens", mode="before")(normalize)


class Filters(Restrictions):
    query: str = Field(default="", max_length=100)
    cuisine: str | None = Field(default=None, max_length=60)
    min_rating: float = Field(default=0, ge=0, le=5)
    min_spice: int = Field(default=1, ge=1, le=5)
    max_spice: int = Field(default=5, ge=1, le=5)
    max_price: Money | None = None
    limit: int = Field(default=10, ge=1, le=50)


class Edit(Schema):
    dish_id: DishId
    quantity: Quantity = 1
    operation: Literal["add", "set", "remove", "replace", "replace_restaurant"] = "add"
    replace_dish_id: DishId | None = None
    constraints: Restrictions = Field(default_factory=Restrictions)
    expected_version: int | None = Field(default=None, ge=0)

    @model_validator(mode="after")
    def check_replacement(self):
        if (self.operation == "replace") != bool(self.replace_dish_id):
            raise ValueError("Supply replace_dish_id only when replacing a dish")
        return self


class Checkout(Schema):
    confirmation_id: str = Field(min_length=1, max_length=150)


class DishInfo(Schema):
    id: DishId
    name: str
    price: int
    veg_type: str
    jain_friendly: bool
    spice_level: int
    rating: float
    allergens: list[str]
    prep_minutes: int
    eta_minutes: int


class Menu(Schema):
    id: RestaurantId
    name: str
    cuisine: str
    city: City
    is_open: bool
    rating: float
    dishes: list[DishInfo]


class Results(Schema):
    restaurants: list[Menu]


class Line(Schema):
    dish_id: DishId
    name: str
    quantity: int
    unit_price: int


class CartView(Schema):
    version: int
    restaurant_id: RestaurantId | None
    items: list[Line]
    total: int
    eta_minutes: int
    over_budget: bool
    constraints: Restrictions


class Preview(Schema):
    cart: CartView
    confirmation_id: str
    expires_at: str
    needs_second_confirmation: bool
    city: City
    locality: str


class OrderView(Schema):
    order_id: str
    status: Literal["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"]
    total: int
    items: list[Line]
    eta_minutes: int
    remaining_minutes: int
    timeline: list[dict[str, str]]


class Placement(Schema):
    status: Literal["PLACED", "SECOND_CONFIRMATION_REQUIRED"]
    order: OrderView | None = None
    preview: Preview | None = None
