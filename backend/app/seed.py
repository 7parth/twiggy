"""Load the original IDs and prices without disturbing user-created records."""

import json
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert

from .db import Session
from .models import Dish, Restaurant

DATA = Path(__file__).resolve().parents[2] / "twiggy_genie_v1"


def seed(db):
    for model, count in [(Restaurant, 120), (Dish, 3000)]:
        rows = json.loads((DATA / f"{model.__tablename__}.json").read_text())
        if len(rows) != count or len({r["id"] for r in rows}) != count:
            raise ValueError(f"Invalid {model.__tablename__} dataset")
        if model is Dish:
            for row in rows:
                row["price_paise"] = row.pop("price") * 100
        stmt = insert(model)
        db.execute(
            stmt.on_conflict_do_update(
                index_elements=["id"],
                set_={
                    col.name: stmt.excluded[col.name]
                    for col in model.__table__.columns
                    if col.name != "id"
                },
            ),
            rows,
        )
    return dict(
        restaurants=db.scalar(select(func.count()).select_from(Restaurant)),
        dishes=db.scalar(select(func.count()).select_from(Dish)),
        cities=db.scalar(select(func.count(func.distinct(Restaurant.city)))),
    )


if __name__ == "__main__":
    with Session.begin() as session:
        print(seed(session))
