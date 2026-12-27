import pytest
from fastapi import HTTPException
from mcp.server.mcpserver.exceptions import ToolError

from app import security, settings
from app.api import _meal_period
from app.mcp_server import _run_tool
from app.agent import (
    is_confirmation_of_pending_preview,
    is_discovery_request,
    is_explicit_confirmation,
    resolve_user_confirmation,
)
from app.schemas import EvalTokenInput, RestaurantToolOutput


@pytest.mark.parametrize(
    "message",
    [
        "yes",
        "Yes, place it",
        "please place the order",
        "confirm order",
        "confirm the order",
        "go ahead",
        "ok",
        "place order",
        "order it",
        "yes order it",
        "go ahead and order",
        "confirm and place",
        "book it",
        "I acknowledge the total",
        "haan",
        "haan ji",
        "theek hai",
        "place kar do",
        "haan place kar do",
        "order kar do",
        "confirm karo",
        "haan kardo",
    ],
)
def test_explicit_confirmations(message):
    assert is_explicit_confirmation(message)


@pytest.mark.parametrize(
    "message",
    [
        "no",
        "add more",
        "make it two",
        "yes but change the dish",
        "order chole bhature",
        "order something spicy",
        "mujhe spicy veg khana chahiye",
        "kuch accha khao",
    ],
)
def test_non_confirmations(message):
    assert not is_explicit_confirmation(message)


def test_pending_confirmation_is_required_to_confirm():
    assert resolve_user_confirmation("confirmation-id", "yes") is True
    assert resolve_user_confirmation("confirmation-id", "order it") is True
    assert resolve_user_confirmation("confirmation-id", "I acknowledge the total") is True
    assert resolve_user_confirmation("confirmation-id", "order chole bhature") is False
    assert resolve_user_confirmation(None, "yes") is False


def test_confirmation_requires_previous_prompt_reference():
    assert is_confirmation_of_pending_preview("yes", "Shall I place this order?")
    assert is_confirmation_of_pending_preview("yes", "Your cart preview is ready. Reply yes to place the order.")
    assert not is_confirmation_of_pending_preview("yes", "What cuisine would you like?")
    assert not is_confirmation_of_pending_preview("add a drink", "Shall I place this order?")


def test_eval_token_input_normalizes_and_maps_budget():
    data = EvalTokenInput(diet="veg", city="Pune", allergens=[" Tree Nut ", "peanut", ""], budget=750)
    profile = data.profile_input()
    assert data.allergens == ["peanut", "tree_nut"]
    assert profile.default_budget == 750
    assert profile.address is None


def test_eval_token_input_accepts_optional_address():
    data = EvalTokenInput(diet="veg", city="Pune", allergens=[], budget=500, address="12 Test Road")
    assert data.profile_input().address == "12 Test Road"


@pytest.mark.parametrize(
    "message",
    [
        "A popular Jain-friendly meal",
        "something nice",
        "order from Spice House 7, whatever they recommend",
        "surprise me",
        "kuch accha khao",
        "kya khaun aaj",
    ],
)
def test_discovery_requests(message):
    assert is_discovery_request(message)


@pytest.mark.parametrize(
    "message",
    [
        "jain food, gluten free",
        "get me a light jain lunch",
        "order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian",
        "chicken biryani for two",
        "Make it two",
    ],
)
def test_non_discovery_requests(message):
    assert not is_discovery_request(message)


def test_mcp_restaurant_output_hides_injected_description():
    assert "description" not in RestaurantToolOutput.model_fields


def test_time_of_day_meal_periods():
    assert _meal_period(8) == "breakfast time"
    assert _meal_period(13) == "lunch time"
    assert _meal_period(17) == "evening snacks time"
    assert _meal_period(21) == "dinner time"
    assert _meal_period(2) == "dinner time"


def test_mcp_tool_errors_preserve_guardrail_detail():
    def rejected():
        raise HTTPException(status_code=409, detail="Dish violates the user's diet or allergen profile")

    with pytest.raises(ToolError) as exc:
        _run_tool(rejected)
    assert "Dish violates the user's diet or allergen profile" in str(exc.value)


def test_eval_tokens_work_for_rest_and_mcp(monkeypatch):
    if not settings.EVAL_TOKEN_SECRET:
        pytest.skip("EVAL_TOKEN_SECRET is not configured")
    monkeypatch.setattr(security, "_clerk_user_id", lambda *args, **kwargs: None)
    token = security.make_eval_token("eval-user")
    assert security.verify_user_token(token) == "eval-user"
    assert security.verify_mcp_user_token(token) == "eval-user"

    internal = security.make_internal_mcp_token("eval-user")
    assert security.verify_mcp_user_token(internal) == "eval-user"
    assert security.verify_user_token("not-a-token") is None
    assert security.verify_mcp_user_token("not-a-token") is None
