from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models.menu import Menu
from app.models.order_item import OrderItem


class MenuRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_id(self, menu_id: int) -> Menu | None:
        stmt = (
            select(Menu)
            .options(joinedload(Menu.category))
            .where(Menu.id == menu_id)
        )
        return self.db.execute(stmt).scalar_one_or_none()

    def list_menus(
        self,
        category_id: int | None = None,
        search: str | None = None,
        only_available: bool = False,
    ) -> list[Menu]:
        stmt = select(Menu).options(joinedload(Menu.category))

        if category_id is not None:
            stmt = stmt.where(Menu.category_id == category_id)

        if search:
            stmt = stmt.where(func.lower(Menu.name).like(f"%{search.lower()}%"))

        if only_available:
            stmt = stmt.where(Menu.is_available.is_(True), Menu.stock > 0)

        stmt = stmt.order_by(Menu.id.asc())
        return list(self.db.execute(stmt).scalars().all())

    def has_order_items(self, menu_id: int) -> bool:
        stmt = select(OrderItem.id).where(OrderItem.menu_id == menu_id).limit(1)
        return self.db.execute(stmt).first() is not None

    def add(self, menu: Menu) -> Menu:
        self.db.add(menu)
        self.db.flush()
        return menu

    def delete(self, menu: Menu) -> None:
        self.db.delete(menu)
        self.db.flush()