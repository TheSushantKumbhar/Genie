from __future__ import annotations

import json
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert

BACKEND_DIR = Path(__file__).resolve().parents[1]
load_dotenv(BACKEND_DIR / ".env")

from app.database import Base, SessionLocal, engine
from app.models import Dish, Restaurant

DATA_DIR = BACKEND_DIR / "data"


def load_json(name: str) -> list[dict]:
    with (DATA_DIR / name).open(encoding="utf-8") as source:
        return json.load(source)


def upsert(db, model, rows: list[dict], key: str) -> None:
    if not rows:
        return
    stmt = insert(model).values(rows)
    updates = {column.name: getattr(stmt.excluded, column.name) for column in model.__table__.columns if column.name != key}
    stmt = stmt.on_conflict_do_update(index_elements=[getattr(model, key)], set_=updates)
    db.execute(stmt)


Base.metadata.create_all(engine)
restaurants = [
    {
        "id": row["id"],
        "name": row["name"],
        "city": row["city"],
        "cuisine": row["cuisine"],
        "description": row.get("description", ""),
        "latitude": row["lat"],
        "longitude": row["lng"],
        "rating": row["rating"],
        "open_hours": row["open_hours"],
        "is_open": row["is_open"],
        "price_band": row["price_band"],
    }
    for row in load_json("restaurants.json")
]
dishes = load_json("dishes.json")

with SessionLocal.begin() as db:
    upsert(db, Restaurant, restaurants, "id")
    upsert(db, Dish, dishes, "id")
    restaurant_count = db.scalar(select(func.count()).select_from(Restaurant))
    dish_count = db.scalar(select(func.count()).select_from(Dish))

print(f"Seeded {restaurant_count} restaurants and {dish_count} dishes from {DATA_DIR}")
