"""Stateless MCP adapter. Only the commerce service has database access."""

import hashlib
import os
from typing import Literal
from urllib.parse import urljoin
from uuid import UUID

import httpx
from app.contracts import (
    Allergen,
    CartView,
    Diet,
    DishId,
    Menu,
    OrderView,
    Placement,
    Preview,
    Quantity,
    RestaurantId,
    Restrictions,
    Results,
)
from mcp.server.fastmcp import Context, FastMCP
from mcp.server.fastmcp.exceptions import ToolError
from mcp.server.transport_security import TransportSecuritySettings
from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from starlette.requests import Request
from starlette.responses import JSONResponse


class Config(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", hide_input_in_errors=True)
    commerce_url: str = "http://127.0.0.1:8000"
    service_secret: SecretStr = Field(min_length=32)
    mcp_allowed_hosts: list[str] = ["localhost:*", "127.0.0.1:*", "[::1]:*"]
    mcp_allowed_origins: list[str] = ["http://localhost:*", "http://127.0.0.1:*"]


config = Config()
_INITIAL_COMMERCE_URL = config.commerce_url


def resolve_commerce_url() -> str:
    # Read runtime-injected COMMERCE_URL binding on Vercel while preserving
    # direct config.commerce_url overrides used in evals/tests.
    raw = (
        config.commerce_url
        if config.commerce_url != _INITIAL_COMMERCE_URL
        else (os.getenv("COMMERCE_URL") or config.commerce_url)
    )
    return raw.rstrip("/") + "/"


def _transport_security(cfg: Config) -> TransportSecuritySettings:
    hosts = list(cfg.mcp_allowed_hosts)
    origins = list(cfg.mcp_allowed_origins)
    # TransportSecurityMiddleware checks exact host matches or `host:*`, not `*.vercel.app`.
    for var in ("VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL"):
        raw = (os.getenv(var) or "").strip()
        if not raw:
            continue
        host = raw.split("://", 1)[-1].split("/", 1)[0]
        if host and host not in hosts:
            hosts.append(host)
        origin = f"https://{host}"
        if host and origin not in origins:
            origins.append(origin)
    return TransportSecuritySettings(
        enable_dns_rebinding_protection=True,
        allowed_hosts=hosts,
        allowed_origins=origins,
    )


server = FastMCP(
    "Twiggy",
    stateless_http=True,
    json_response=True,
    transport_security=_transport_security(config),
)


class Authentication:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        request = Request(scope)
        scheme, _, token = request.headers.get("authorization", "").partition(" ")
        if scheme.lower() == "bearer" and token.startswith("tw_") and len(token) < 128:
            headers = {
                "fingerprint": hashlib.sha256(token.encode()).hexdigest(),
                "x-service-key": config.service_secret.get_secret_value(),
            }
            try:
                async with httpx.AsyncClient(timeout=20.0, trust_env=False) as client:
                    response = await client.post(
                        urljoin(resolve_commerce_url(), "api/internal/exchange"),
                        headers=headers,
                    )
                    if response.is_success:
                        request.state.access_token = response.json()["access_token"]
                        return await self.app(scope, receive, send)
            except httpx.HTTPError:
                return await JSONResponse({"error": "Commerce unavailable"}, 503)(
                    scope, receive, send
                )
        return await JSONResponse(
            {"error": "Bearer token required"}, 401, headers={"WWW-Authenticate": "Bearer"}
        )(scope, receive, send)


async def call(ctx, method, path, **kwargs):
    token = ctx.request_context.request.state.access_token
    async with httpx.AsyncClient(timeout=20.0, trust_env=False) as client:
        try:
            target = urljoin(resolve_commerce_url(), f"api/{path.lstrip('/')}")
            response = await client.request(
                method, target, headers={"Authorization": "Bearer " + token}, **kwargs
            )
        except httpx.HTTPError as e:
            raise ToolError("Commerce unavailable. Check current state before retrying.") from e
    if not response.is_success:
        detail = response.json().get("detail") if response.status_code < 500 else None
        raise ToolError(
            detail
            if isinstance(detail, str)
            else "Request failed validation or service unavailable"
        )
    return response.json()


@server.tool()
async def search_restaurants(
    ctx: Context,
    query: str = "",
    cuisine: str | None = None,
    diet: Diet | None = None,
    allergens: list[Allergen] | None = None,
    max_price: int | None = None,
    max_total: int | None = None,
    max_eta: int | None = None,
    min_rating: float = 0,
    min_spice: int = 1,
    max_spice: int = 5,
    limit: int = 10,
) -> Results:
    """Find open local restaurants and up to three safe dishes each. Prices in rupees, ETA in minutes, spice 1-5. Profile restrictions always apply."""
    params = {k: v for k, v in locals().items() if k != "ctx" and v is not None}
    return Results.model_validate(await call(ctx, "GET", "/restaurants", params=params))


@server.tool()
async def get_menu(
    ctx: Context, restaurant_id: RestaurantId, query: str = "", filters: Restrictions | None = None
) -> Menu:
    """Get a local restaurant's menu, filtered for this user. Closed restaurants cannot accept orders."""
    params = filters.model_dump(exclude_none=True) if filters else {}
    return Menu.model_validate(
        await call(
            ctx, "GET", f"/restaurants/{restaurant_id}/menu", params={"query": query, **params}
        )
    )


@server.tool()
async def add_to_cart(
    ctx: Context,
    dish_id: DishId,
    quantity: Quantity = 1,
    operation: Literal["add", "set", "remove", "replace", "replace_restaurant"] = "add",
    replace_dish_id: DishId | None = None,
    constraints: Restrictions | None = None,
    expected_version: int | None = None,
) -> CartView:
    """Edit one item. For replace, dish_id is new and replace_dish_id is old. Ask before replacing restaurants. Include explicit constraints."""
    data = {k: v for k, v in locals().items() if k not in ("ctx", "constraints") and v is not None}
    if constraints:
        data["constraints"] = constraints.model_dump()
    return CartView.model_validate(await call(ctx, "POST", "/cart/items", json=data))


@server.tool()
async def view_cart(ctx: Context) -> CartView:
    """Read the authenticated user's current cart and revision."""
    return CartView.model_validate(await call(ctx, "GET", "/cart"))


@server.tool()
async def preview_order(ctx: Context, constraints: Restrictions | None = None) -> Preview:
    """Show this exact preview to the user. Wait for explicit approval before calling place_order."""
    return Preview.model_validate(
        await call(
            ctx, "POST", "/orders/preview", json=constraints.model_dump() if constraints else {}
        )
    )


@server.tool()
async def place_order(ctx: Context, confirmation_id: str) -> Placement:
    """Use a single-use preview ID only after user approval. SECOND_CONFIRMATION_REQUIRED means ask again and use the new ID only after another approval."""
    return Placement.model_validate(
        await call(ctx, "POST", "/orders", json={"confirmation_id": confirmation_id})
    )


@server.tool()
async def track_order(ctx: Context, order_id: UUID) -> OrderView:
    """Show status, remaining time and timeline of an owned order."""
    return OrderView.model_validate(await call(ctx, "GET", f"/orders/{order_id}"))


@server.tool()
async def cancel_order(ctx: Context, order_id: UUID) -> OrderView:
    """Cancel an owned order before preparation after the user requests cancellation."""
    return OrderView.model_validate(await call(ctx, "POST", f"/orders/{order_id}/cancel"))


app = server.streamable_http_app()
app.add_middleware(Authentication)
