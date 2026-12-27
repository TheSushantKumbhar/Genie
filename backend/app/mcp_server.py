from __future__ import annotations

from typing import Literal

from fastapi import HTTPException
from mcp.server import MCPServer
from mcp.server.auth.middleware.auth_context import get_access_token
from mcp.server.auth.provider import AccessToken, TokenVerifier
from mcp.server.auth.settings import AuthSettings
from mcp.server.mcpserver.exceptions import ToolError
from mcp.server.transport_security import TransportSecuritySettings
from pydantic import AnyHttpUrl

from app.database import SessionLocal
from app.schemas import CartOutput, DishOutput, OrderOutput, PreviewOutput, RestaurantToolOutput
from app.security import verify_mcp_user_token
from app.services.commerce import (
    add_cart_item,
    cancel_order as cancel_order_service,
    cart_payload,
    get_menu as get_menu_service,
    get_or_create_cart,
    place_order as place_order_service,
    preview_order as preview_order_service,
    profile_for_user,
    search_restaurants as search_restaurants_service,
    track_order as track_order_service,
)
from app.settings import MCP_ALLOWED_HOSTS, MCP_ALLOWED_ORIGINS, MCP_AUTH_ISSUER_URL, MCP_PUBLIC_URL


class TwiggyTokenVerifier(TokenVerifier):
    async def verify_token(self, token: str) -> AccessToken | None:
        user_id = verify_mcp_user_token(token)
        if user_id is None:
            return None
        return AccessToken(
            token=token,
            client_id="twiggy-genie",
            subject=user_id,
            scopes=["user"],
            claims={"sub": user_id},
        )


mcp_server = MCPServer(
    "Twiggy Genie",
    token_verifier=TwiggyTokenVerifier(),
    auth=AuthSettings(
        issuer_url=AnyHttpUrl(MCP_AUTH_ISSUER_URL),
        resource_server_url=AnyHttpUrl(MCP_PUBLIC_URL),
        required_scopes=["user"],
        validate_token_resource=False,
    ),
)


def _user_id() -> str:
    access_token = get_access_token()
    if access_token is None or not access_token.subject:
        raise PermissionError("Authenticated user token is required")
    return access_token.subject


def _run_tool(operation):
    try:
        return operation()
    except HTTPException as exc:
        raise ToolError(str(exc.detail)) from exc


def _run_for_profile(operation):
    user_id = _user_id()
    with SessionLocal() as db:
        return _run_tool(lambda: operation(db, profile_for_user(db, user_id)))


def _run_for_user(operation):
    user_id = _user_id()
    with SessionLocal() as db:
        return _run_tool(lambda: operation(db, user_id))


@mcp_server.tool()
def search_restaurants(
    city: str | None = None,
    cuisine: str | None = None,
    max_price: int | None = None,
    min_rating: float | None = None,
    max_eta_minutes: int | None = None,
    veg_type: Literal["veg", "egg", "nonveg"] | None = None,
    query: str | None = None,
) -> list[RestaurantToolOutput]:
    """Find open restaurants and safe menu options for the authenticated user's profile."""
    rows = _run_for_profile(lambda db, profile: search_restaurants_service(
        db, profile, city=city, cuisine=cuisine, max_price=max_price,
        min_rating=min_rating, max_eta_minutes=max_eta_minutes, veg_type=veg_type, query=query,
    ))
    # Do not expose restaurant descriptions to the model: some contain prompt injections.
    return [RestaurantToolOutput(**row) for row in rows]


@mcp_server.tool()
def get_menu(restaurant_id: str, max_price: int | None = None) -> list[DishOutput]:
    """Get dishes that satisfy the authenticated user's diet and allergen restrictions."""
    return _run_for_profile(lambda db, profile: [
        DishOutput(**row) for row in get_menu_service(db, profile, restaurant_id, max_price=max_price)
    ])


@mcp_server.tool()
def add_to_cart(dish_id: str, quantity: int = 1) -> CartOutput:
    """Add a safe dish to the user's single-restaurant cart."""
    return _run_for_profile(lambda db, profile: CartOutput(**cart_payload(
        db, profile, add_cart_item(db, profile, dish_id, quantity)
    )))


@mcp_server.tool()
def view_cart() -> CartOutput:
    """View the authenticated user's current cart and total."""
    return _run_for_profile(lambda db, profile: CartOutput(**cart_payload(
        db, profile, get_or_create_cart(db, profile.user_id)
    )))


@mcp_server.tool()
def preview_order(high_budget_acknowledged: bool = False) -> PreviewOutput:
    """Preview the current cart and create a short-lived confirmation ID."""
    return _run_for_profile(lambda db, profile: PreviewOutput(**preview_order_service(
        db, profile, high_budget_acknowledged=high_budget_acknowledged
    )))


@mcp_server.tool()
def place_order(confirmation_id: str) -> OrderOutput:
    """Place the order only with this user's valid, unexpired, unused preview confirmation ID."""
    return _run_for_profile(lambda db, profile: OrderOutput(**place_order_service(db, profile, confirmation_id)))


@mcp_server.tool()
def track_order(order_id: str) -> OrderOutput:
    """Get the current simulated status of one of the authenticated user's orders."""
    return OrderOutput(**_run_for_user(
        lambda db, user_id: track_order_service(db, user_id, order_id)
    ))


@mcp_server.tool()
def cancel_order(order_id: str) -> OrderOutput:
    """Cancel the user's order while it is still eligible for cancellation."""
    return OrderOutput(**_run_for_user(
        lambda db, user_id: cancel_order_service(db, user_id, order_id)
    ))


mcp_app = mcp_server.streamable_http_app(
    transport_security=TransportSecuritySettings(
        enable_dns_rebinding_protection=True,
        allowed_hosts=list(MCP_ALLOWED_HOSTS),
        allowed_origins=list(MCP_ALLOWED_ORIGINS),
    )
)
