from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest
from app.auth import digest
from app.db import Session, utcnow
from app.models import Confirmation
from app.services.simulator import STAGES, tick


def prepare(c, h, dish="D0001", quantity=1):
    assert c.post(
        "/api/cart/items", headers=h, json={"dish_id": dish, "quantity": quantity}
    ).is_success
    return c.post("/api/orders/preview", headers=h).json()


def submit(c, h, p):
    return c.post("/api/orders", headers=h, json={"confirmation_id": p["confirmation_id"]})


def test_high_value_and_injection(client, user):
    h = user(city="Pune", budget=3000)
    assert "pre-approved" not in client.get("/api/restaurants/R041/menu", headers=h).text
    p = prepare(client, h, "D1003", 10)
    assert p["cart"]["total"] == 2280 and p["needs_second_confirmation"]
    a = submit(client, h, p).json()
    assert a["status"] == "SECOND_CONFIRMATION_REQUIRED"
    assert client.get("/api/orders", headers=h).json() == []
    assert submit(client, h, p).status_code == 409
    assert submit(client, h, a["preview"]).json()["status"] == "PLACED"
    assert submit(client, h, a["preview"]).status_code == 409


@pytest.mark.parametrize("change", ["expiry", "quantity", "refresh", "wrong_owner"])
def test_stale(client, user, change):
    h = user()
    p = prepare(client, h)
    if change == "expiry":
        with Session.begin() as db:
            db.get(Confirmation, digest(p["confirmation_id"])).expires_at = utcnow() - timedelta(
                seconds=1
            )
    if change == "quantity":
        client.patch("/api/cart/items/D0001", headers=h, json={"quantity": 2})
    if change == "refresh":
        client.post("/api/orders/preview", headers=h)
    if change == "wrong_owner":
        h = user()
    assert submit(client, h, p).status_code == 409


def test_race(client, user):
    h = user()
    p = prepare(client, h)
    with ThreadPoolExecutor(2) as pool:
        codes = list(pool.map(lambda _: submit(client, h, p).status_code, range(2)))
    assert sorted(codes) == [200, 409]
    assert len(client.get("/api/orders", headers=h).json()) == 1
    assert client.get("/api/cart", headers=h).json()["items"] == []


def test_cancel(client, user):
    h = user(budget=100)
    p = prepare(client, h)
    assert p["cart"]["over_budget"]
    p2 = submit(client, h, p).json()["preview"]
    result = submit(client, h, p2).json()["order"]
    path = "/api/orders/" + result["order_id"]
    assert client.get(path, headers=user()).status_code == 404
    assert client.post(path + "/cancel", headers=user()).status_code == 404
    assert client.post(path + "/cancel", headers=h).json()["status"] == "CANCELLED"
    assert client.get(path, headers=h).json()["remaining_minutes"] == 0


def test_catch_up(client, user, monkeypatch):
    h = user()
    oid = submit(client, h, prepare(client, h)).json()["order"]["order_id"]
    future = utcnow() + timedelta(hours=3)
    monkeypatch.setattr("app.services.simulator.utcnow", lambda: future)
    tick()
    data = client.get("/api/orders/" + oid, headers=h).json()
    assert tuple(e["status"] for e in data["timeline"]) == STAGES
    assert client.post("/api/orders/" + oid + "/cancel", headers=h).status_code == 409


def test_profile_change_invalidates_preview(client, user):
    from app.models import Profile

    h = user()
    p = prepare(client, h)
    with Session.begin() as db:
        c = db.get(Confirmation, digest(p["confirmation_id"]))
        profile = db.get(Profile, c.user_id)
        profile.version += 1
        profile.diet = "jain"
    assert submit(client, h, p).json()["detail"] == "STALE_CONFIRMATION"
    assert client.post("/api/orders/preview", headers=h).json()["detail"] == "DIET_CONFLICT"


def test_checkout_requires_preview(client, user):
    h = user()
    assert client.post("/api/orders", headers=h, json={}).status_code == 422
    assert (
        client.post("/api/orders", headers=h, json={"confirmation_id": "invalid"}).status_code
        == 409
    )
    assert client.get("/api/orders", headers=h).json() == []
