import pytest


def test_search(client, user):
    h = user(allergens=["peanut"])
    r = client.get(
        "/api/restaurants", headers=h, params={"min_spice": 4, "max_total": 300, "max_eta": 30}
    )
    assert r.is_success, r.text
    menus = r.json()["restaurants"]
    assert menus
    for menu in menus:
        assert "description" not in menu and menu["city"] == "Bengaluru" and menu["is_open"]
        for d in menu["dishes"]:
            assert d["veg_type"] == "veg" and "peanut" not in d["allergens"]
            assert d["price"] <= 300 and d["spice_level"] >= 4 and d["eta_minutes"] <= 30


@pytest.mark.parametrize(
    ("profile", "dish", "reason"),
    [
        ({}, "D0002", "DIET_CONFLICT"),
        ({"diet": "jain"}, "D0001", "DIET_CONFLICT"),
        ({"diet": "eggetarian"}, "D0002", "DIET_CONFLICT"),
        ({"allergens": ["tree nut"]}, "D0003", "ALLERGEN_CONFLICT"),
        ({}, "D0301", "RESTAURANT_CLOSED"),
        ({}, "D0076", "OUTSIDE_DELIVERY_CITY"),
    ],
)
def test_protection(client, user, profile, dish, reason):
    h = user(**profile)
    assert (
        client.post("/api/cart/items", headers=h, json={"dish_id": dish}).json()["detail"] == reason
    )
    assert client.get("/api/cart", headers=h).json()["total"] == 0


def test_cart(client, user):
    a, b = user(), user()

    def edit(**kwargs):
        return client.post("/api/cart/items", json={"dish_id": "D0001"} | kwargs, headers=a).json()

    assert edit(constraints={"max_total": 400})["total"] == 343
    assert edit(quantity=2, operation="set")["detail"] == "EXPLICIT_BUDGET_EXCEEDED"
    assert edit(dish_id="D0601")["detail"] == "RESTAURANT_SWITCH_REQUIRES_APPROVAL"
    assert (
        edit(dish_id="D0002", operation="replace", replace_dish_id="D0001")["detail"]
        == "DIET_CONFLICT"
    )
    assert client.get("/api/cart", headers=a).json()["total"] == 343
    assert client.get("/api/cart", headers=b).json()["items"] == []
    assert edit(dish_id="D0601", operation="replace_restaurant")["total"] == 272
    assert client.delete("/api/cart", headers=a).json()["total"] == 0


@pytest.mark.parametrize("city", ["Delhi", "Hyderabad"])
def test_search_does_not_mix_restaurant_and_dish_names(city, client, user):
    h = user(city=city, diet="nonveg")
    matches = client.get("/api/restaurants", params={"query": "chicken biryani"}, headers=h).json()[
        "restaurants"
    ]
    assert bool(matches) == (city == "Hyderabad")
    assert all("chicken biryani" in d["name"].lower() for m in matches for d in m["dishes"])
