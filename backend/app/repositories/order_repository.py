from sqlalchemy import select, update
from sqlalchemy.orm import Session, joinedload, selectinload

from app.models.menu import Menu
from app.models.order import Order, OrderStatus, PaymentMethod, PaymentStatus
from app.models.order_item import OrderItem


class OrderRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def get_menus_for_update(self, menu_ids: list[int]) -> list[Menu]:
        """Mengunci baris menu terurut berdasarkan ID untuk mencegah deadlock & race condition."""
        if not menu_ids:
            return []

        unique_sorted_ids = sorted(set(menu_ids))
        stmt = (
            select(Menu)
            .where(Menu.id.in_(unique_sorted_ids))
            .order_by(Menu.id.asc())
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return list(self.db.execute(stmt).scalars().all())

    def atomic_deduct_stock(self, menu_id: int, qty: int) -> bool:
        """Mengurangi stok secara atomic hanya jika menu aktif dan stok mencukupi."""
        stmt = (
            update(Menu)
            .where(
                Menu.id == menu_id,
                Menu.is_available.is_(True),
                Menu.stock >= qty,
            )
            .values(stock=Menu.stock - qty)
            .execution_options(synchronize_session=False)
        )
        result = self.db.execute(stmt)
        return result.rowcount == 1

    def atomic_restore_stock(self, menu_id: int, qty: int) -> bool:
        """Mengembalikan stok secara atomic saat pesanan dibatalkan."""
        stmt = (
            update(Menu)
            .where(Menu.id == menu_id)
            .values(stock=Menu.stock + qty)
            .execution_options(synchronize_session=False)
        )
        result = self.db.execute(stmt)
        return result.rowcount == 1

    def add_order(self, order: Order) -> Order:
        self.db.add(order)
        self.db.flush()
        return order

    def get_by_id(self, order_id: int) -> Order | None:
        stmt = (
            select(Order)
            .options(selectinload(Order.items).joinedload(OrderItem.menu))
            .where(Order.id == order_id)
        )
        return self.db.execute(stmt).scalar_one_or_none()

    def get_by_uuid(self, order_uuid: str) -> Order | None:
        stmt = (
            select(Order)
            .options(selectinload(Order.items).joinedload(OrderItem.menu))
            .where(Order.order_uuid == order_uuid)
        )
        return self.db.execute(stmt).scalar_one_or_none()

    def get_by_id_for_update(self, order_id: int) -> Order | None:
        """Mengunci baris order berdasarkan ID sebelum perubahan status/stok."""
        stmt = (
            select(Order)
            .where(Order.id == order_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return self.db.execute(stmt).scalar_one_or_none()

    def get_by_uuid_for_update(self, order_uuid: str) -> Order | None:
        """Mengunci baris order berdasarkan UUID sebelum pembatalan pembeli."""
        stmt = (
            select(Order)
            .where(Order.order_uuid == order_uuid)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return self.db.execute(stmt).scalar_one_or_none()

    def get_items_by_order_id(self, order_id: int) -> list[OrderItem]:
        """Mengambil daftar item pada satu pesanan tanpa join luar pada query FOR UPDATE."""
        stmt = select(OrderItem).where(OrderItem.order_id == order_id)
        return list(self.db.execute(stmt).scalars().all())

    def list_orders(
        self,
        status: OrderStatus | None = None,
        payment_status: PaymentStatus | None = None,
        payment_method: PaymentMethod | None = None,
        limit: int = 50,
    ) -> list[Order]:
        stmt = select(Order).options(
            selectinload(Order.items).joinedload(OrderItem.menu)
        )

        if status is not None:
            stmt = stmt.where(Order.status == status)
        if payment_status is not None:
            stmt = stmt.where(Order.payment_status == payment_status)
        if payment_method is not None:
            stmt = stmt.where(Order.payment_method == payment_method)

        stmt = stmt.order_by(Order.id.desc()).limit(limit)
        return list(self.db.execute(stmt).scalars().all())