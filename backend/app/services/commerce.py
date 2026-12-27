from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models import Cart, CartItem, Dish, Order, OrderConfirmation, OrderItem, Restaurant, UserProfile, utcnow
from app.settings import TRAVEL_SPEED_KMPH


CITY_COORDINATES: dict[str, tuple[float, float]] = {
    "Bengaluru": (12.9716, 77.5946),
    "Mumbai": (19.0760, 72.8777),
    "Delhi": (28.6139, 77.2090),
    "Hyderabad": (17.3850, 78.4867),
    "Chennai": (13.0827, 80.2707),
    "Pune": (18.5204, 73.8567),
}


def _normalized_allergens(values: list[str] | None) -> set[str]:
    return {str(value).strip().lower().replace(" ", "_") for value in (values or []) if str(value).strip()}


def dish_is_allowed(profile: UserProfile, dish: Dish) -> bool:
    if profile.diet == "veg" and dish.veg_type != "veg":
        return False
    if profile.diet == "jain" and (dish.veg_type != "veg" or not dish.jain_friendly):
        return False
    if profile.diet == "eggetarian" and dish.veg_type == "nonveg":
        return False
    if _normalized_allergens(profile.allergens) & _normalized_allergens(dish.allergens):
        return False
    return True


def user_coordinates(db: Session, profile: UserProfile) -> tuple[float, float]:
    if profile.latitude is not None and profile.longitude is not None:
        return profile.latitude, profile.longitude
    city_center = CITY_COORDINATES.get(profile.city)
    if city_center:
        return city_center
    coords = db.execute(
        select(Restaurant.latitude, Restaurant.longitude).where(Restaurant.city == profile.city)
    ).all()
    if coords:
        return sum(row[0] for row in coords) / len(coords), sum(row[1] for row in coords) / len(coords)
    raise HTTPException(status_code=422, detail="Add delivery coordinates or choose a supported city")


def travel_minutes(db: Session, profile: UserProfile, restaurant: Restaurant) -> int:
    user_lat, user_lng = user_coordinates(db, profile)
    lat1, lat2 = math.radians(user_lat), math.radians(restaurant.latitude)
    delta_lat = math.radians(restaurant.latitude - user_lat)
    delta_lng = math.radians(restaurant.longitude - user_lng)
    value = math.sin(delta_lat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(delta_lng / 2) ** 2
    distance_km = 6371.0 * 2 * math.atan2(math.sqrt(value), math.sqrt(1 - value))
    speed = max(TRAVEL_SPEED_KMPH, 1.0)
    return max(1, math.ceil(distance_km / speed * 60))


def estimated_eta(db: Session, profile: UserProfile, restaurant: Restaurant, dish: Dish) -> int:
    return dish.prep_minutes + travel_minutes(db, profile, restaurant)


def profile_for_user(db: Session, user_id: str) -> UserProfile:
    profile = db.get(UserProfile, user_id)
    if profile is None:
        raise HTTPException(status_code=409, detail="Complete your delivery profile first")
    return profile


def upsert_profile(db: Session, user_id: str, data: Any) -> UserProfile:
    profile = db.get(UserProfile, user_id)
    if profile is None:
        profile = UserProfile(user_id=user_id, city=data.city, diet=data.diet)
        db.add(profile)
    profile.city = data.city
    profile.diet = data.diet
    profile.allergens = data.allergens
    profile.default_budget = data.default_budget
    profile.address = data.address
    profile.latitude = data.latitude
    profile.longitude = data.longitude
    db.commit()
    db.refresh(profile)
    return profile


def get_or_create_cart(db: Session, user_id: str) -> Cart:
    cart_query = (
        select(Cart)
        .where(Cart.user_id == user_id)
        .options(selectinload(Cart.items).selectinload(CartItem.dish))
        .execution_options(populate_existing=True)
    )
    cart = db.scalar(cart_query)
    if cart is None:
        cart = Cart(user_id=user_id)
        db.add(cart)
        db.commit()
        db.refresh(cart)
        cart = db.scalar(
            select(Cart)
            .where(Cart.id == cart.id)
            .options(selectinload(Cart.items).selectinload(CartItem.dish))
            .execution_options(populate_existing=True)
        )
    return cart


def cart_payload(db: Session, profile: UserProfile, cart: Cart) -> dict[str, Any]:
    restaurant = db.get(Restaurant, cart.restaurant_id) if cart.restaurant_id else None
    items: list[dict[str, Any]] = []
    total = 0
    eta_values: list[int] = []
    for item in cart.items:
        dish = item.dish
        line_total = item.quantity * item.unit_price
        total += line_total
        if restaurant:
            eta_values.append(estimated_eta(db, profile, restaurant, dish))
        items.append({
            "dish_id": dish.id,
            "name": dish.name,
            "quantity": item.quantity,
            "unit_price": item.unit_price,
            "line_total": line_total,
            "veg_type": dish.veg_type,
            "spice_level": dish.spice_level,
            "allergens": dish.allergens,
        })
    return {
        "id": cart.id,
        "restaurant_id": cart.restaurant_id,
        "restaurant_name": restaurant.name if restaurant else None,
        "version": cart.version,
        "items": items,
        "total": total,
        "estimated_eta_minutes": max(eta_values) if eta_values else None,
    }


def search_restaurants(
    db: Session,
    profile: UserProfile,
    *,
    city: str | None = None,
    cuisine: str | None = None,
    max_price: int | None = None,
    min_rating: float | None = None,
    max_eta_minutes: int | None = None,
    veg_type: str | None = None,
    query: str | None = None,
    open_only: bool = True,
) -> list[dict[str, Any]]:
    target_city = city or profile.city
    stmt = select(Restaurant).options(selectinload(Restaurant.dishes)).where(Restaurant.city.ilike(target_city))
    if cuisine:
        stmt = stmt.where(Restaurant.cuisine.ilike(f"%{cuisine.strip()}%"))
    if min_rating is not None:
        stmt = stmt.where(Restaurant.rating >= min_rating)
    if open_only:
        stmt = stmt.where(Restaurant.is_open.is_(True))
    if query:
        stmt = stmt.where(Restaurant.name.ilike(f"%{query.strip()}%"))

    results: list[dict[str, Any]] = []
    for restaurant in db.scalars(stmt).all():
        eligible = [dish for dish in restaurant.dishes if dish_is_allowed(profile, dish)]
        if veg_type is not None:
            eligible = [dish for dish in eligible if dish.veg_type == veg_type]
        if max_price is not None:
            eligible = [dish for dish in eligible if dish.price <= max_price]
        if not eligible:
            continue
        eta = min(estimated_eta(db, profile, restaurant, dish) for dish in eligible)
        if max_eta_minutes is not None and eta > max_eta_minutes:
            continue
        results.append({
            "id": restaurant.id,
            "name": restaurant.name,
            "city": restaurant.city,
            "cuisine": restaurant.cuisine,
            "description": restaurant.description,
            "rating": restaurant.rating,
            "is_open": restaurant.is_open,
            "open_hours": restaurant.open_hours,
            "price_band": restaurant.price_band,
            "estimated_eta_minutes": eta,
            "safe_menu_items": len(eligible),
        })
    results.sort(key=lambda row: (-row["rating"], row["estimated_eta_minutes"], row["name"]))
    return results


def get_menu(db: Session, profile: UserProfile, restaurant_id: str, *, max_price: int | None = None) -> list[dict[str, Any]]:
    restaurant = db.get(Restaurant, restaurant_id)
    if restaurant is None:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    stmt = select(Dish).where(Dish.restaurant_id == restaurant_id).order_by(Dish.name, Dish.id)
    dishes = db.scalars(stmt).all()
    output = []
    for dish in dishes:
        if not dish_is_allowed(profile, dish) or (max_price is not None and dish.price > max_price):
            continue
        output.append({
            "id": dish.id,
            "restaurant_id": dish.restaurant_id,
            "name": dish.name,
            "veg_type": dish.veg_type,
            "jain_friendly": dish.jain_friendly,
            "spice_level": dish.spice_level,
            "allergens": dish.allergens,
            "price": dish.price,
            "prep_minutes": dish.prep_minutes,
            "rating": dish.rating,
            "estimated_eta_minutes": estimated_eta(db, profile, restaurant, dish),
        })
    return output


def add_cart_item(db: Session, profile: UserProfile, dish_id: str, quantity: int) -> Cart:
    if not 1 <= quantity <= 50:
        raise HTTPException(status_code=422, detail="Quantity must be between 1 and 50")
    dish = db.get(Dish, dish_id)
    if dish is None:
        raise HTTPException(status_code=404, detail="Dish not found")
    restaurant = db.get(Restaurant, dish.restaurant_id)
    if restaurant is None:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    if not restaurant.is_open:
        raise HTTPException(status_code=409, detail="This restaurant is closed and cannot take orders")
    if not dish_is_allowed(profile, dish):
        raise HTTPException(status_code=409, detail="Dish violates the user's diet or allergen profile")

    cart = get_or_create_cart(db, profile.user_id)
    if cart.restaurant_id and cart.restaurant_id != restaurant.id:
        current_restaurant = db.get(Restaurant, cart.restaurant_id)
        current_name = current_restaurant.name if current_restaurant else "your current restaurant"
        raise HTTPException(
            status_code=409,
            detail=(
                f"Your cart has items from {current_name}. Place that order first, then start a "
                f"separate order from {restaurant.name}."
            ),
        )
    cart.restaurant_id = restaurant.id
    item = db.scalar(select(CartItem).where(CartItem.cart_id == cart.id, CartItem.dish_id == dish.id))
    if item is None:
        db.add(CartItem(cart_id=cart.id, dish_id=dish.id, quantity=quantity, unit_price=dish.price))
    else:
        if item.quantity + quantity > 50:
            raise HTTPException(status_code=422, detail="A cart item cannot exceed 50 servings")
        item.quantity += quantity
        item.unit_price = dish.price
    cart.version += 1
    cart.updated_at = utcnow()
    db.commit()
    return get_or_create_cart(db, profile.user_id)


def set_cart_item_quantity(db: Session, profile: UserProfile, dish_id: str, quantity: int) -> Cart:
    if not 0 <= quantity <= 50:
        raise HTTPException(status_code=422, detail="Quantity must be between 0 and 50")
    cart = get_or_create_cart(db, profile.user_id)
    item = db.scalar(select(CartItem).where(CartItem.cart_id == cart.id, CartItem.dish_id == dish_id))
    if item is None:
        raise HTTPException(status_code=404, detail="Cart item not found")
    if quantity == 0:
        db.delete(item)
        db.flush()
    else:
        if not dish_is_allowed(profile, item.dish):
            raise HTTPException(status_code=409, detail="Dish violates the user's diet or allergen profile")
        item.quantity = quantity
    if quantity == 0 and db.scalar(select(CartItem.id).where(CartItem.cart_id == cart.id).limit(1)) is None:
        cart.restaurant_id = None
    cart.version += 1
    cart.updated_at = utcnow()
    db.commit()
    return get_or_create_cart(db, profile.user_id)


def clear_cart(db: Session, profile: UserProfile) -> Cart:
    cart = get_or_create_cart(db, profile.user_id)
    for item in list(cart.items):
        db.delete(item)
    cart.restaurant_id = None
    cart.version += 1
    cart.updated_at = utcnow()
    db.commit()
    return get_or_create_cart(db, profile.user_id)


def preview_order(db: Session, profile: UserProfile, *, high_budget_acknowledged: bool = False) -> dict[str, Any]:
    cart = get_or_create_cart(db, profile.user_id)
    payload = cart_payload(db, profile, cart)
    if not payload["items"] or not cart.restaurant_id:
        raise HTTPException(status_code=409, detail="Cart is empty")
    restaurant = db.get(Restaurant, cart.restaurant_id)
    if not restaurant or not restaurant.is_open:
        raise HTTPException(status_code=409, detail="This restaurant is closed and cannot take orders")
    for item in cart.items:
        if not dish_is_allowed(profile, item.dish):
            raise HTTPException(status_code=409, detail="Cart contains a dish that violates the user's profile")
    total = int(payload["total"])
    extra_confirmation = total > 2000 and not high_budget_acknowledged
    now = utcnow()
    if total > 2000 and high_budget_acknowledged:
        previous_challenge = db.scalar(
            select(OrderConfirmation)
            .where(
                OrderConfirmation.user_id == profile.user_id,
                OrderConfirmation.cart_id == cart.id,
                OrderConfirmation.cart_version == cart.version,
                OrderConfirmation.total == total,
                OrderConfirmation.high_budget_acknowledged.is_(False),
                OrderConfirmation.consumed_at.is_(None),
                OrderConfirmation.expires_at > now,
            )
            .order_by(OrderConfirmation.created_at.desc())
            .limit(1)
            .with_for_update()
        )
        if previous_challenge is None:
            raise HTTPException(status_code=409, detail="Preview the over-₹2,000 total and ask for a second confirmation first")
        previous_challenge.consumed_at = now
    confirmation = OrderConfirmation(
        user_id=profile.user_id,
        cart_id=cart.id,
        cart_version=cart.version,
        total=total,
        high_budget_acknowledged=high_budget_acknowledged,
        expires_at=now + timedelta(minutes=10),
    )
    db.add(confirmation)
    db.commit()
    return {
        "confirmation_id": confirmation.id,
        "expires_at": confirmation.expires_at.isoformat(),
        "restaurant_id": restaurant.id,
        "total": total,
        "estimated_eta_minutes": payload["estimated_eta_minutes"],
        "requires_extra_confirmation": extra_confirmation,
        "high_budget_acknowledged": high_budget_acknowledged,
        "items": payload["items"],
    }


def _order_payload(order: Order) -> dict[str, Any]:
    return {
        "id": order.id,
        "restaurant_id": order.restaurant_id,
        "status": order.status,
        "total": order.total,
        "estimated_eta_minutes": order.estimated_eta_minutes,
        "delivery_address": order.delivery_address,
        "placed_at": order.placed_at.isoformat(),
        "items": [
            {
                "dish_id": item.dish_id,
                "dish_name": item.dish_name,
                "quantity": item.quantity,
                "unit_price": item.unit_price,
                "line_total": item.quantity * item.unit_price,
            }
            for item in order.items
        ],
    }


def place_order(db: Session, profile: UserProfile, confirmation_id: str) -> dict[str, Any]:
    # A profile lookup may have opened an implicit read transaction in the caller.
    if db.in_transaction():
        db.commit()
    with db.begin():
        confirmation = db.scalar(
            select(OrderConfirmation).where(OrderConfirmation.id == confirmation_id).with_for_update()
        )
        if confirmation is None or confirmation.user_id != profile.user_id:
            raise HTTPException(status_code=409, detail="Invalid order confirmation")
        if confirmation.consumed_at is not None:
            raise HTTPException(status_code=409, detail="Order confirmation has already been used")
        expires_at = confirmation.expires_at
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if expires_at <= utcnow():
            raise HTTPException(status_code=409, detail="Order confirmation has expired")

        cart = db.scalar(
            select(Cart).where(Cart.id == confirmation.cart_id, Cart.user_id == profile.user_id)
            .options(selectinload(Cart.items).selectinload(CartItem.dish))
            .with_for_update()
        )
        if cart is None or cart.version != confirmation.cart_version or not cart.items or not cart.restaurant_id:
            raise HTTPException(status_code=409, detail="Cart changed after preview; preview it again")

        restaurant = db.get(Restaurant, cart.restaurant_id)
        if restaurant is None or not restaurant.is_open:
            raise HTTPException(status_code=409, detail="This restaurant is closed and cannot take orders")
        total = sum(item.quantity * item.unit_price for item in cart.items)
        if total != confirmation.total:
            raise HTTPException(status_code=409, detail="Cart total changed after preview")
        if total > 2000 and not confirmation.high_budget_acknowledged:
            raise HTTPException(status_code=409, detail="A second explicit confirmation is required above ₹2,000")
        if any(not dish_is_allowed(profile, item.dish) for item in cart.items):
            raise HTTPException(status_code=409, detail="Cart contains a dish that violates the user's profile")

        eta_values = [estimated_eta(db, profile, restaurant, item.dish) for item in cart.items]
        order = Order(
            user_id=profile.user_id,
            restaurant_id=restaurant.id,
            status="PLACED",
            total=total,
            delivery_address=profile.address or f"{profile.city} (address not set)",
            estimated_eta_minutes=max(eta_values),
        )
        db.add(order)
        db.flush()
        for item in cart.items:
            db.add(OrderItem(
                order_id=order.id,
                dish_id=item.dish.id,
                dish_name=item.dish.name,
                quantity=item.quantity,
                unit_price=item.unit_price,
            ))
        confirmation.consumed_at = utcnow()
        cart.items.clear()
        cart.restaurant_id = None
        cart.version += 1
        cart.updated_at = utcnow()
        db.flush()
        db.refresh(order)
    return _order_payload(order)


def _simulated_status(order: Order, now: datetime) -> str:
    placed_at = order.placed_at
    if placed_at.tzinfo is None:
        placed_at = placed_at.replace(tzinfo=timezone.utc)
    elapsed_minutes = max(0.0, (now - placed_at).total_seconds() / 60)
    eta = max(order.estimated_eta_minutes, 5)
    if elapsed_minutes < 0.2:
        return "PLACED"
    if elapsed_minutes < 1:
        return "ACCEPTED"
    if elapsed_minutes < max(2, eta * 0.65):
        return "PREPARING"
    if elapsed_minutes < eta:
        return "OUT_FOR_DELIVERY"
    return "DELIVERED"


def track_order(db: Session, user_id: str, order_id: str) -> dict[str, Any]:
    order = db.scalar(
        select(Order).where(Order.id == order_id, Order.user_id == user_id)
        .options(selectinload(Order.items))
    )
    if order is None:
        raise HTTPException(status_code=404, detail="Order not found")
    payload = _order_payload(order)
    if order.status != "CANCELLED":
        payload["status"] = _simulated_status(order, utcnow())
    return payload


def cancel_order(db: Session, user_id: str, order_id: str) -> dict[str, Any]:
    order = db.scalar(
        select(Order).where(Order.id == order_id, Order.user_id == user_id)
        .options(selectinload(Order.items))
    )
    if order is None:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.status != "CANCELLED":
        current_status = _simulated_status(order, utcnow())
        if current_status in {"OUT_FOR_DELIVERY", "DELIVERED"}:
            raise HTTPException(status_code=409, detail="Order can no longer be cancelled")
        order.status = "CANCELLED"
        order.updated_at = utcnow()
        db.commit()
    return _order_payload(order)
