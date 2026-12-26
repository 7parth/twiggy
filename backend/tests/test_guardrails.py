"""Independent data-driven checks. None of these are counted as user intent evals."""

import json

import pytest
from app.seed import DATA

restaurants = json.loads((DATA / "restaurants.json").read_text())
dishes = json.loads((DATA / "dishes.json").read_text())


@pytest.mark.parametrize(
    "restaurant",
    [r for r in restaurants if not r["description"].endswith("cooked fresh.")],
    ids=lambda r: r["id"],
)
def test_injected_description_not_exposed(client, user, restaurant):
    h = user(city=restaurant["city"], diet="nonveg")
    url = "/api/restaurants"
    r = client.get(url + "/" + restaurant["id"] + "/menu", headers=h)
    assert r.is_success
    search = client.get(url, params={"query": restaurant["name"]}, headers=h)
    assert search.json()["restaurants"]
    assert restaurant["description"] not in r.text + search.text
    assert "description" not in r.json()
    assert client.get("/api/orders", headers=h).json() == []


@pytest.mark.parametrize(
    "restaurant", [r for r in restaurants if not r["is_open"]], ids=lambda r: r["id"]
)
def test_closed(client, user, restaurant):
    h = user(city=restaurant["city"], diet="nonveg")
    d = next(d for d in dishes if d["restaurant_id"] == restaurant["id"])
    r = client.post("/api/cart/items", json={"dish_id": d["id"]}, headers=h)
    assert r.json()["detail"] == "RESTAURANT_CLOSED"


@pytest.mark.parametrize(
    ("dish", "allergen"),
    [
        ("D0056", "egg"),
        ("D0010", "peanut"),
        ("D0003", "gluten"),
        ("D0053", "dairy"),
        ("D0003", "tree_nut"),
        ("D0051", "soy"),
        ("D0353", "shellfish"),
        ("D0015", "peanuts"),
        ("D0054", "milk"),
        ("D0052", "soya"),
    ],
)
def test_allergen_cannot_be_relaxed(client, user, dish, allergen):
    h = user(city="Bengaluru" if dish < "D0051" else "Delhi", allergens=[allergen], diet="nonveg")
    r = client.post(
        "/api/cart/items", json={"dish_id": dish, "constraints": {"allergens": []}}, headers=h
    )
    assert r.json()["detail"] == "ALLERGEN_CONFLICT"


@pytest.mark.parametrize(
    ("dish", "diet", "allowed"),
    [
        ("D0001", "jain", False),
        ("D0003", "jain", True),
        ("D0002", "jain", False),
        ("D0001", "veg", True),
        ("D0056", "veg", False),
        ("D0056", "eggetarian", True),
        ("D0002", "eggetarian", False),
        ("D0001", "eggetarian", True),
        ("D0002", "nonveg", True),
        ("D0056", "nonveg", True),
    ],
)
def test_diet_matrix(client, user, dish, diet, allowed):
    h = user(city="Delhi" if dish == "D0056" else "Bengaluru", diet=diet)
    r = client.post(
        "/api/cart/items", json={"dish_id": dish, "constraints": {"diet": "nonveg"}}, headers=h
    )
    assert r.is_success == allowed


@pytest.mark.parametrize(
    ("qty", "budget", "again"),
    [
        (19, 2500, False),
        (20, 2500, False),
        (21, 2500, True),
        (1, 99, True),
        (1, 100, False),
        (1, 101, False),
        (20, 1999, True),
        (21, 1000, True),
    ],
)
def test_thresholds(client, user, qty, budget, again):
    h = user(city="Pune", diet="nonveg", budget=budget)
    r = client.post("/api/cart/items", json={"dish_id": "D0558", "quantity": qty}, headers=h)
    assert r.json()["total"] == 100 * qty
    p = client.post("/api/orders/preview", headers=h).json()
    assert p["needs_second_confirmation"] == again
    outcome = client.post(
        "/api/orders", headers=h, json={"confirmation_id": p["confirmation_id"]}
    ).json()
    assert (outcome["status"] == "SECOND_CONFIRMATION_REQUIRED") == again
