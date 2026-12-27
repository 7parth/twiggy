import hashlib
import secrets
from datetime import timedelta
from functools import lru_cache
from typing import Annotated
from uuid import UUID

import jwt
from fastapi import APIRouter, Depends, Header, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from .config import settings
from .contracts import ProfileInput
from .db import database, utcnow
from .models import Address, Cart, Profile, Token, User
from .services import locations
from .services.locations import LOCALITIES, coordinates

router = APIRouter(prefix="/api")
DB = Annotated[Session, Depends(database, scope="function")]
Credentials = Annotated[HTTPAuthorizationCredentials | None, Depends(HTTPBearer(auto_error=False))]


def fail(code: str, status=409):
    raise HTTPException(status_code=status, detail=code)


def digest(value: str):
    return hashlib.sha256(value.encode()).hexdigest()


def issue(db, uid, purpose, ttl):
    raw = "tw_" + secrets.token_urlsafe(32)
    token = Token(digest=digest(raw), user_id=uid, purpose=purpose, expires_at=utcnow() + ttl)
    db.add(token)
    db.flush()
    return raw, token.id


def valid_token(db, fingerprint):
    rec = db.get(Token, fingerprint)
    if not rec or rec.revoked or rec.expires_at <= utcnow():
        fail("INVALID_TOKEN", 401)
    return rec


@router.post("/internal/exchange")
def exchange(
    db: DB, fingerprint: Annotated[str, Header()], x_service_key: Annotated[str, Header()]
):
    """Only the MCP service can exchange an opaque token fingerprint for delegation."""
    if not secrets.compare_digest(x_service_key, settings.service_secret.get_secret_value()):
        fail("INVALID_SERVICE", 401)
    token = valid_token(db, fingerprint)
    claims = {
        "sub": token.user_id,
        "aud": "commerce",
        "iss": "twiggy",
        "token": fingerprint,
        "exp": min(token.expires_at, utcnow() + timedelta(seconds=60)),
    }
    return {
        "access_token": jwt.encode(
            claims, settings.delegation_secret.get_secret_value(), algorithm="HS256"
        )
    }


@lru_cache
def jwks():
    return jwt.PyJWKClient(settings.neon_jwks_url, timeout=5)


def web_user(db, raw):
    if not (settings.neon_jwks_url and settings.neon_issuer and settings.neon_audience):
        fail("NEON_AUTH_NOT_CONFIGURED", 503)
    try:
        key = jwks().get_signing_key_from_jwt(raw).key
        claims = jwt.decode(
            raw,
            key,
            algorithms=["RS256", "EdDSA", "ES256"],
            issuer=settings.neon_issuer,
            audience=settings.neon_audience,
            options={"require": ["exp", "sub"]},
        )
    except jwt.PyJWKClientConnectionError:
        fail("AUTH_UNAVAILABLE", 503)
    except jwt.PyJWTError:
        fail("INVALID_SESSION", 401)
    sub = claims["sub"]
    if not isinstance(sub, str) or not sub.strip() or claims.get("role") in ("anonymous", "anon"):
        fail("INVALID_SESSION", 401)
    db.execute(insert(User).values(neon_id=sub).on_conflict_do_nothing(index_elements=["neon_id"]))
    return db.scalar(select(User.id).where(User.neon_id == sub))


def web(db: DB, credentials: Credentials):
    if not credentials:
        fail("UNAUTHENTICATED", 401)
    return web_user(db, credentials.credentials)


def current(db: DB, credentials: Credentials):
    if not credentials:
        fail("UNAUTHENTICATED", 401)
    raw = credentials.credentials
    if jwt_header(raw) == "HS256":
        try:
            claims = jwt.decode(
                raw,
                settings.delegation_secret.get_secret_value(),
                algorithms=["HS256"],
                audience="commerce",
                issuer="twiggy",
                options={"require": ["exp", "sub", "token"]},
            )
        except jwt.PyJWTError:
            fail("INVALID_DELEGATION", 401)
        rec = valid_token(db, claims["token"])
        if rec.user_id != claims["sub"]:
            fail("INVALID_DELEGATION", 401)
        return rec.user_id
    return web_user(db, raw)


def jwt_header(raw):
    try:
        return jwt.get_unverified_header(raw).get("alg")
    except jwt.PyJWTError:
        fail("INVALID_TOKEN", 401)


UID = Annotated[str, Depends(current)]
Web = Annotated[str, Depends(web)]


def save_profile(db, uid, p: ProfileInput):
    coordinates(p.city, p.locality)
    profile = db.get(Profile, uid, with_for_update=True)
    if profile is None:
        profile = Profile(user_id=uid)
        db.add_all([profile, Cart(user_id=uid)])
    else:
        profile.version += 1
    profile.diet, profile.allergens, profile.budget_paise = p.diet, p.allergens, p.budget * 100
    db.merge(
        Address(
            user_id=uid, city=p.city, address=p.address, locality=p.locality, place_id=p.place_id
        )
    )
    db.flush()


def profile_dict(db, uid):
    p = db.get(Profile, uid)
    if not p:
        fail("PROFILE_REQUIRED", 409)
    a = db.get(Address, uid)
    return dict(
        city=a.city,
        locality=a.locality,
        address=a.address,
        place_id=a.place_id,
        diet=p.diet,
        allergens=p.allergens,
        budget=p.budget_paise // 100,
    )


@router.post("/eval/token")
def evaluation(p: ProfileInput, db: DB):
    if p.place_id:
        fail("USE_LOCALITY_FOR_EVALUATION", 422)
    user = User()
    db.add(user)
    db.flush()
    save_profile(db, user.id, p)
    return {"token": issue(db, user.id, "eval", timedelta(hours=24))[0]}


@router.get("/localities")
def localities():
    return LOCALITIES


@router.get("/profile")
def get_profile(db: DB, uid: Web):
    return profile_dict(db, uid)


@router.patch("/profile")
def patch_profile(body: dict, db: DB, uid: Web, session_token: UUID | None = None):
    # Serialize partial profile updates, including the first onboarding request.
    db.get(User, uid, with_for_update=True)
    existing = profile_dict(db, uid) if db.get(Profile, uid, with_for_update=True) else {}
    if existing and "city" in body and body["city"] != existing["city"]:
        existing.update(locality="Central", address="", place_id=None)
    elif {"locality", "address"}.intersection(body):
        existing["place_id"] = None
    try:
        data = ProfileInput.model_validate(existing | body)
    except ValueError:
        fail("INVALID_PROFILE", 422)
    if data.place_id and (
        session_token
        or data.place_id != existing.get("place_id")
        or data.city != existing.get("city")
    ):
        locations.lookup(data.city, data.place_id, session_token)
    save_profile(db, uid, data)
    return profile_dict(db, uid)


@router.post("/tokens")
def generate_token(db: DB, uid: Web):
    profile_dict(db, uid)
    raw, token_id = issue(db, uid, "personal", timedelta(days=30))
    return {"token": raw, "id": token_id}


@router.get("/tokens")
def list_tokens(db: DB, uid: Web):
    return [
        dict(id=t.id, expires_at=t.expires_at)
        for t in db.scalars(
            select(Token).where(
                Token.user_id == uid,
                Token.purpose == "personal",
                ~Token.revoked,
                Token.expires_at > utcnow(),
            )
        )
    ]


@router.delete("/tokens/{token_id}")
def revoke(token_id: str, db: DB, uid: Web):
    token = db.scalar(
        select(Token).where(Token.user_id == uid, Token.id == token_id, Token.purpose == "personal")
    )
    if not token:
        fail("TOKEN_NOT_FOUND", 404)
    token.revoked = True
    return {"revoked": True}


@router.post("/locations/autocomplete")
def autocomplete(body: locations.PlaceSearch, uid: Web):
    return locations.autocomplete(body)
