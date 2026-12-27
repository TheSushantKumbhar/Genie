from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException

from app.models import Order, OrderConfirmation, utcnow
from app.services.commerce import (
    _simulated_status,
    add_cart_item,
    cancel_order,
    cart_payload,
    clear_cart,
    dish_is_allowed,
    get_menu,
    get_or_create_cart,
    place_order,
    preview_order,
    search_restaurants,
)
from conftest import make_profile


def test_dish_is_allowed_enforces_diet_and_allergens(db, profile, catalog):
    dishes = catalog["dishes"]
    assert dish_is_allowed(profile, dishes["D1"]) is True
    assert dish_is_allowed(profile, dishes["D2"]) is False
    assert dish_is_allowed(profile, dishes["D4"]) is False

    jain = make_profile(db, "u-jain", diet="jain", allergens=[])
    assert dish_is_allowed(jain, dishes["D3"]) is True
    assert dish_is_allowed(jain, dishes["D1"]) is False

    eggetarian = make_profile(db, "u-egg", diet="eggetarian", allergens=[])
    assert dish_is_allowed(eggetarian, dishes["D2"]) is False

    tree_nut = make_profile(db, "u-nut", diet="veg", allergens=["Tree Nut"])
    nut_dish = catalog["dishes"]["D1"]
    nut_dish.allergens = ["tree_nut"]
    assert dish_is_allowed(tree_nut, nut_dish) is False


def test_search_filters_and_eta(db, profile, catalog):
    rows = search_restaurants(db, profile, city="Pune")
    assert [row["id"] for row in rows] == ["R1"]
    assert rows[0]["estimated_eta_minutes"] == 11
    assert rows[0]["safe_menu_items"] == 2

    closed = search_restaurants(db, profile, city="Pune", open_only=False)
    assert {row["id"] for row in closed} == {"R1", "R2"}

    assert search_restaurants(db, profile, city="Pune", max_eta_minutes=5) == []
    assert search_restaurants(db, profile, city="Pune", cuisine="South Indian") == []
    assert [row["id"] for row in search_restaurants(db, profile, city="Pune", veg_type="veg")] == ["R1"]
    assert search_restaurants(db, profile, city="Pune", veg_type="nonveg") == []


def test_menu_respects_profile(db, profile, catalog):
    menu_ids = [dish["id"] for dish in get_menu(db, profile, "R1")]
    assert menu_ids == ["D3", "D1"]
    jain = make_profile(db, "u-jain", diet="jain", allergens=["peanut"])
    assert [dish["id"] for dish in get_menu(db, jain, "R1")] == ["D3"]


def test_cart_guardrails(db, profile, catalog):
    with pytest.raises(HTTPException) as exc:
        add_cart_item(db, profile, "D2", 1)
    assert exc.value.status_code == 409

    with pytest.raises(HTTPException) as exc:
        add_cart_item(db, profile, "D4", 1)
    assert exc.value.status_code == 409

    with pytest.raises(HTTPException) as exc:
        add_cart_item(db, profile, "D5", 1)
    assert exc.value.status_code == 409

    add_cart_item(db, profile, "D1", 1)
    with pytest.raises(HTTPException) as exc:
        add_cart_item(db, profile, "D6", 1)
    assert exc.value.status_code == 409


def test_cart_payload_names_restaurant_and_conflict_message(db, profile, catalog):
    add_cart_item(db, profile, "D1", 1)
    payload = cart_payload(db, profile, get_or_create_cart(db, profile.user_id))
    assert payload["restaurant_name"] == "Spice House"

    with pytest.raises(HTTPException) as exc:
        add_cart_item(db, profile, "D6", 1)
    assert exc.value.status_code == 409
    assert "Spice House" in exc.value.detail
    assert "Mumbai Cafe" in exc.value.detail
    assert "Place that order first" in exc.value.detail


def test_preview_and_place_confirmation_flow(db, profile, catalog):
    add_cart_item(db, profile, "D3", 1)
    preview = preview_order(db, profile)
    assert preview["total"] == 180
    assert preview["requires_extra_confirmation"] is False

    order = place_order(db, profile, preview["confirmation_id"])
    assert order["status"] == "PLACED"
    assert order["total"] == 180
    assert order["delivery_address"] == "1 Test Street"
    assert order["items"][0]["dish_name"] == "Jain Dal"
    assert db.query(OrderConfirmation).filter(
        OrderConfirmation.id == preview["confirmation_id"],
        OrderConfirmation.consumed_at.is_not(None),
    ).count() == 1

    with pytest.raises(HTTPException) as exc:
        place_order(db, profile, preview["confirmation_id"])
    assert exc.value.status_code == 409


def test_confirmation_is_user_bound(db, profile, catalog):
    add_cart_item(db, profile, "D3", 1)
    preview = preview_order(db, profile)
    other = make_profile(db, "u2", city="Pune")
    with pytest.raises(HTTPException) as exc:
        place_order(db, other, preview["confirmation_id"])
    assert exc.value.status_code == 409


def test_confirmation_expiry_and_cart_change(db, profile, catalog):
    add_cart_item(db, profile, "D3", 1)
    preview = preview_order(db, profile)
    confirmation = db.get(OrderConfirmation, preview["confirmation_id"])
    confirmation.expires_at = utcnow() - timedelta(minutes=1)
    db.commit()
    with pytest.raises(HTTPException) as exc:
        place_order(db, profile, preview["confirmation_id"])
    assert exc.value.status_code == 409

    preview = preview_order(db, profile)
    add_cart_item(db, profile, "D1", 1)
    with pytest.raises(HTTPException) as exc:
        place_order(db, profile, preview["confirmation_id"])
    assert exc.value.status_code == 409

    clear_cart(db, profile)
    with pytest.raises(HTTPException) as exc:
        preview_order(db, profile)
    assert exc.value.status_code == 409


def test_closed_restaurant_rejected_after_preview(db, profile, catalog):
    add_cart_item(db, profile, "D1", 1)
    catalog["restaurants"]["R1"].is_open = False
    db.commit()
    with pytest.raises(HTTPException) as exc:
        preview_order(db, profile)
    assert exc.value.status_code == 409


def test_over_2000_requires_second_confirmation(db, catalog):
    nonveg = make_profile(db, "u-nv", diet="nonveg", allergens=[])
    add_cart_item(db, nonveg, "D2", 9)
    challenge = preview_order(db, nonveg)
    assert challenge["total"] == 2250
    assert challenge["requires_extra_confirmation"] is True

    with pytest.raises(HTTPException) as exc:
        place_order(db, nonveg, challenge["confirmation_id"])
    assert exc.value.status_code == 409

    acknowledged = preview_order(db, nonveg, high_budget_acknowledged=True)
    assert acknowledged["requires_extra_confirmation"] is False
    order = place_order(db, nonveg, acknowledged["confirmation_id"])
    assert order["total"] == 2250


def test_order_without_address_uses_city_fallback(db, catalog):
    profile = make_profile(db, "u-no-address", address=None)
    add_cart_item(db, profile, "D3", 1)
    preview = preview_order(db, profile)
    order = place_order(db, profile, preview["confirmation_id"])
    assert order["delivery_address"] == "Pune (address not set)"


def test_order_simulator_thresholds():
    now = datetime(2026, 1, 1, 12, 0, tzinfo=timezone.utc)

    def status_at(minutes, eta=30):
        order = Order(
            id="o1",
            user_id="u1",
            restaurant_id="R1",
            status="PLACED",
            total=100,
            estimated_eta_minutes=eta,
            placed_at=now - timedelta(minutes=minutes),
        )
        return _simulated_status(order, now)

    assert status_at(0) == "PLACED"
    assert status_at(0.5) == "ACCEPTED"
    assert status_at(5) == "PREPARING"
    assert status_at(20) == "OUT_FOR_DELIVERY"
    assert status_at(31) == "DELIVERED"


def test_cancel_order_rules(db, profile, catalog):
    add_cart_item(db, profile, "D3", 1)
    preview = preview_order(db, profile)
    order = place_order(db, profile, preview["confirmation_id"])
    cancelled = cancel_order(db, profile.user_id, order["id"])
    assert cancelled["status"] == "CANCELLED"
    assert cancel_order(db, profile.user_id, order["id"])["status"] == "CANCELLED"

    delivered = Order(
        user_id=profile.user_id,
        restaurant_id="R1",
        status="PLACED",
        total=100,
        estimated_eta_minutes=30,
        placed_at=utcnow() - timedelta(hours=2),
    )
    db.add(delivered)
    db.commit()
    with pytest.raises(HTTPException) as exc:
        cancel_order(db, profile.user_id, delivered.id)
    assert exc.value.status_code == 409
