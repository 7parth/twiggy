from datetime import timedelta
from types import SimpleNamespace
from uuid import uuid4

import jwt
from app import auth
from app.config import Settings
from app.db import utcnow
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey


def test_managed_auth_branch_settings():
    base = "https://twiggy.example.test/neondb/auth"
    settings = Settings(
        neon_auth_base_url=base,
        neon_auth_jwks_url="",
        neon_jwks_url="",
        neon_issuer="",
        neon_audience="",
    )
    assert settings.neon_issuer == settings.neon_audience == "https://twiggy.example.test"
    assert settings.neon_jwks_url == f"{base}/.well-known/jwks.json"


def test_eval(client, user):
    assert user() != user()
    assert client.get("/api/profile").status_code == 401
    assert (
        client.post(
            "/api/internal/exchange", headers={"fingerprint": "x", "x-service-key": "no"}
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/eval/token", json={"diet": "veg", "city": "Pune", "allergens": ["unknown"]}
        ).status_code
        == 422
    )


def test_neon_identity(client, monkeypatch):
    key = Ed25519PrivateKey.generate()
    for attr in ("neon_jwks_url", "neon_issuer", "neon_audience"):
        monkeypatch.setattr(auth.settings, attr, "test")
    monkeypatch.setattr(
        auth,
        "jwks",
        lambda: SimpleNamespace(
            get_signing_key_from_jwt=lambda _: SimpleNamespace(key=key.public_key())
        ),
    )

    def headers(aud="test", **overrides):
        raw = jwt.encode(
            {
                "aud": aud,
                "iss": "test",
                "sub": str(uuid4()),
                "exp": utcnow() + timedelta(minutes=5),
                **overrides,
            },
            key,
            algorithm="EdDSA",
        )
        return {"Authorization": "Bearer " + raw}

    a, b = headers(), headers()
    assert client.get("/api/profile", headers=headers("other")).status_code == 401
    for invalid in ({"iss": "another-branch"}, {"sub": ""}, {"role": "anonymous"}, {"exp": 0}):
        assert client.get("/api/profile", headers=headers(**invalid)).status_code == 401
    data = dict(diet="eggetarian", allergens=["peanuts"], city="Delhi")
    assert client.patch("/api/profile", headers=a, json=data).json()["allergens"] == ["peanut"]
    assert client.get("/api/profile", headers=b).status_code == 409
    assert client.patch("/api/profile", headers=a, json={"budget": 300}).json()["budget"] == 300
    key_id = client.post("/api/tokens", headers=a).json()["id"]
    assert client.delete("/api/tokens/" + key_id, headers=b).status_code == 404
    assert client.delete("/api/tokens/" + key_id, headers=a).is_success


def test_places_and_local_fallback(monkeypatch, client):
    from app.services import locations

    calls = []

    def fake(method, path, mask, **options):
        calls.append(path)
        if method == "POST":
            return {
                "suggestions": [
                    {"placePrediction": {"placeId": "google_place", "text": {"text": "Office"}}}
                ]
            }
        return {"location": {"latitude": 12.93, "longitude": 77.62}}

    monkeypatch.setattr(locations, "google", fake)
    request = locations.PlaceSearch(city="Bengaluru", query="Office", session_token=uuid4())
    assert locations.autocomplete(request)[0]["place_id"] == "google_place"
    assert locations.lookup("Bengaluru", "google_place", request.session_token) == (12.93, 77.62)
    assert locations.lookup("Bengaluru", "google_place") == (12.93, 77.62)
    assert len(calls) == 2
    data = {"diet": "veg", "city": "Bengaluru", "allergens": [], "place_id": "google_place"}
    assert client.post("/api/eval/token", json=data).status_code == 422
