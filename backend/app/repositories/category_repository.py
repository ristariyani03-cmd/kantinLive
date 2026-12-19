from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.category import Category
from app.models.menu import Menu


class CategoryRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_id(self, category_id: int) -> Category | None:
        return self.db.get(Category, category_id)

    def get_by_name(self, name: str) -> Category | None:
        stmt = select(Category).where(func.lower(Category.name) == name.lower())
        return self.db.execute(stmt).scalar_one_or_none()

    def list_all(self) -> list[Category]:
        stmt = select(Category).order_by(Category.id.asc())
        return list(self.db.execute(stmt).scalars().all())

    def count_menus(self, category_id: int) -> int:
        stmt = select(func.count(Menu.id)).where(Menu.category_id == category_id)
        return int(self.db.execute(stmt).scalar_one())

    def add(self, category: Category) -> Category:
        self.db.add(category)
        self.db.flush()
        return category

    def delete(self, category: Category) -> None:
        self.db.delete(category)
        self.db.flush()