from collections import defaultdict
from decimal import Decimal

from fastapi import status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.cache import catalog_cache
from app.core.exceptions import AppException, ErrorType
from app.core.socket_manager import (
    broadcast_stock_updated,
    notify_new_order,
    notify_order_updated,
)
from app.integrations.qris_gateway import qris_gateway
from app.models.order import Order, OrderStatus, PaymentMethod, PaymentStatus
from app.models.order_item import OrderItem
from app.models.user import User
from app.repositories.order_repository import OrderRepository
from app.schemas.order import (
    OrderCreateRequest,
    OrderCreateResponse,
    OrderItemResponse,
    OrderPaymentUpdateRequest,
    OrderResponse,
    OrderStatusUpdateRequest,
    PaymentInfoResponse,
)
from app.services.audit_service import AuditService

MENU_CACHE_PREFIX = "menus:"

ALLOWED_STATUS_TRANSITIONS: dict[OrderStatus, set[OrderStatus]] = {
    OrderStatus.MENUNGGU: {OrderStatus.DIPROSES, OrderStatus.DIBATALKAN},
    OrderStatus.DIPROSES: {
        OrderStatus.DIANTAR,
        OrderStatus.SELESAI,
        OrderStatus.DIBATALKAN,
    },
    OrderStatus.DIANTAR: {OrderStatus.SELESAI},
    OrderStatus.SELESAI: set(),
    OrderStatus.DIBATALKAN: set(),
}


class OrderService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.order_repo = OrderRepository(db)
        self.audit = AuditService(db)

    @staticmethod
    def _to_response(order: Order) -> OrderResponse:
        items_resp = [
            OrderItemResponse(
                id=item.id,
                menu_id=item.menu_id,
                menu_name=item.menu.name if item.menu else "",
                quantity=item.quantity,
                unit_price=item.unit_price,
                subtotal=item.unit_price * item.quantity,
                notes=item.notes,
            )
            for item in order.items
        ]
        return OrderResponse(
            id=order.id,
            order_uuid=order.order_uuid,
            customer_name=order.customer_name,
            table_number=order.table_number,
            status=order.status,
            payment_method=order.payment_method,
            payment_status=order.payment_status,
            is_fallback=order.is_fallback,
            total_amount=order.total_amount,
            items=items_resp,
            created_at=order.created_at,
            updated_at=order.updated_at,
        )

    def _restore_stock_for_order(self, order_id: int) -> list[tuple[int, int, bool]]:
        """Mengembalikan stok seluruh item pesanan secara atomic (asumsi order sudah di-lock)."""
        items = self.order_repo.get_items_by_order_id(order_id)
        qty_by_menu: dict[int, int] = defaultdict(int)
        for item in items:
            qty_by_menu[item.menu_id] += item.quantity

        if not qty_by_menu:
            return []

        stock_updates: list[tuple[int, int, bool]] = []
        locked_menus = self.order_repo.get_menus_for_update(list(qty_by_menu.keys()))
        menu_map = {menu.id: menu for menu in locked_menus}

        for menu_id in sorted(qty_by_menu.keys()):
            restore_qty = qty_by_menu[menu_id]
            menu = menu_map.get(menu_id)
            if menu is not None:
                previous_stock = menu.stock
                is_available = menu.is_available
                self.order_repo.atomic_restore_stock(menu_id, restore_qty)
                stock_updates.append(
                    (menu_id, previous_stock + restore_qty, is_available)
                )
        return stock_updates

    def create_order(self, payload: OrderCreateRequest) -> OrderCreateResponse:
        clean_name = payload.customer_name.strip()
        clean_table = payload.table_number.strip()
        if len(clean_name) < 2:
            raise AppException(
                message="Nama pembeli minimal 2 karakter.",
                status_code=status.HTTP_400_BAD_REQUEST,
                error_type=ErrorType.VALIDATION_ERROR,
            )
        if not clean_table:
            raise AppException(
                message="Nomor meja tidak boleh kosong.",
                status_code=status.HTTP_400_BAD_REQUEST,
                error_type=ErrorType.VALIDATION_ERROR,
            )

        # Gabungkan total qty per menu_id agar stok tervalidasi penuh meski menu dipesan 2 baris berbeda catatan
        qty_by_menu: dict[int, int] = defaultdict(int)
        for item in payload.items:
            qty_by_menu[item.menu_id] += item.quantity

        stock_updates: list[tuple[int, int, bool]] = []
        order_id: int
        order_uuid: str
        total_amount = Decimal("0.00")

        try:
            # --- Transaksi atomic singkat: kunci baris terurut, validasi, kurangi stok, simpan pesanan ---
            locked_menus = self.order_repo.get_menus_for_update(list(qty_by_menu.keys()))
            menu_map = {menu.id: menu for menu in locked_menus}

            for menu_id in sorted(qty_by_menu.keys()):
                requested_qty = qty_by_menu[menu_id]
                menu = menu_map.get(menu_id)
                if menu is None:
                    raise AppException(
                        message=f"Menu dengan ID {menu_id} tidak ditemukan.",
                        status_code=status.HTTP_404_NOT_FOUND,
                        error_type=ErrorType.BUSINESS_ERROR,
                    )
                if not menu.is_available:
                    raise AppException(
                        message=f"Menu '{menu.name}' sedang tidak tersedia.",
                        status_code=status.HTTP_409_CONFLICT,
                        error_type=ErrorType.BUSINESS_ERROR,
                    )
                if menu.stock < requested_qty:
                    raise AppException(
                        message=(
                            f"Stok menu '{menu.name}' tidak mencukupi "
                            f"(tersisa {menu.stock}, diminta {requested_qty})."
                        ),
                        status_code=status.HTTP_409_CONFLICT,
                        error_type=ErrorType.BUSINESS_ERROR,
                    )

            for menu_id in sorted(qty_by_menu.keys()):
                requested_qty = qty_by_menu[menu_id]
                menu = menu_map[menu_id]
                previous_stock = menu.stock
                is_available = menu.is_available

                deducted = self.order_repo.atomic_deduct_stock(menu_id, requested_qty)
                if not deducted:
                    raise AppException(
                        message=f"Stok menu '{menu.name}' berubah. Silakan coba lagi.",
                        status_code=status.HTTP_409_CONFLICT,
                        error_type=ErrorType.BUSINESS_ERROR,
                    )
                stock_updates.append(
                    (menu_id, previous_stock - requested_qty, is_available)
                )

            order_items: list[OrderItem] = []
            for item in payload.items:
                menu = menu_map[item.menu_id]
                clean_notes = (
                    item.notes.strip() or None if item.notes is not None else None
                )
                line_price = menu.price * item.quantity
                total_amount += line_price
                order_items.append(
                    OrderItem(
                        menu_id=menu.id,
                        quantity=item.quantity,
                        unit_price=menu.price,
                        notes=clean_notes,
                    )
                )

            order = Order(
                customer_name=clean_name,
                table_number=clean_table,
                status=OrderStatus.MENUNGGU,
                payment_method=payload.payment_method,
                payment_status=PaymentStatus.BELUM_LUNAS,
                is_fallback=False,
                total_amount=total_amount,
            )
            order.items.extend(order_items)
            self.order_repo.add_order(order)

            order_id = order.id
            order_uuid = order.order_uuid

            self.audit.record(
                action="ORDER_CREATED",
                entity_type="order",
                entity_id=order_id,
                user_id=None,
                details={
                    "order_uuid": order_uuid,
                    "customer_name": clean_name,
                    "table_number": clean_table,
                    "payment_method": payload.payment_method.value,
                    "total_amount": str(total_amount),
                    "item_count": len(order_items),
                },
            )
            self.db.commit()
        except AppException:
            self.db.rollback()
            raise
        except IntegrityError:
            self.db.rollback()
            raise AppException(
                message="Pesanan gagal diproses karena konflik data/stok. Silakan coba ulang.",
                status_code=status.HTTP_409_CONFLICT,
                error_type=ErrorType.BUSINESS_ERROR,
            )
        except Exception:
            self.db.rollback()
            raise

        # Segarkan cache katalog karena stok sudah berkurang di DB
        catalog_cache.invalidate_prefix(MENU_CACHE_PREFIX)

        # --- Pemanggilan QRIS dilakukan DI LUAR DB lock agar retry tidak memblokir pembeli lain ---
        payment_info: PaymentInfoResponse | None = None
        if payload.payment_method == PaymentMethod.QRIS:
            qris_result = qris_gateway.generate_qris(
                order_code=order_uuid,
                amount=total_amount,
                simulate_transient_failures=payload.simulate_qris_failures,
                simulate_outage=payload.simulate_qris_outage,
            )
            if qris_result.success:
                payment_info = PaymentInfoResponse(
                    provider=qris_result.provider,
                    success=True,
                    attempts=qris_result.attempts,
                    reference_id=qris_result.reference_id,
                    qr_string=qris_result.qr_string,
                    expires_at=qris_result.expires_at,
                    fallback_triggered=False,
                    fallback_method=None,
                    message=(
                        f"Kode QRIS siap dibayar (berhasil pada percobaan ke-{qris_result.attempts})."
                    ),
                )
            else:
                # Server QRIS gangguan -> otomatis fallback ke pembayaran di KASIR
                order_row = self.order_repo.get_by_id(order_id)
                if order_row is not None:
                    order_row.payment_method = PaymentMethod.KASIR
                    order_row.is_fallback = True
                    self.audit.record(
                        action="ORDER_QRIS_FALLBACK",
                        entity_type="order",
                        entity_id=order_id,
                        user_id=None,
                        details={
                            "order_uuid": order_uuid,
                            "from_method": PaymentMethod.QRIS.value,
                            "to_method": PaymentMethod.KASIR.value,
                            "attempts": qris_result.attempts,
                            "error_message": qris_result.error_message,
                        },
                    )
                    self.db.commit()

                payment_info = PaymentInfoResponse(
                    provider=qris_result.provider,
                    success=False,
                    attempts=qris_result.attempts,
                    reference_id=None,
                    qr_string=None,
                    expires_at=None,
                    fallback_triggered=True,
                    fallback_method=PaymentMethod.KASIR.value,
                    message=(
                        "Layanan QRIS sedang mengalami gangguan. Pesanan Anda tetap "
                        "diamankan dan dialihkan otomatis ke pembayaran di KASIR."
                    ),
                )

        fresh_order = self.order_repo.get_by_id(order_id)
        if fresh_order is None:
            raise AppException(
                message="Pesanan berhasil dibuat namun gagal dimuat ulang.",
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                error_type=ErrorType.INTERNAL_SERVER_ERROR,
            )

        order_resp = self._to_response(fresh_order)

        # Broadcast real-time ke seluruh pembeli (stok) & dashboard pengelola (pesanan baru)
        for menu_id, new_stock, is_available in stock_updates:
            broadcast_stock_updated(menu_id, new_stock, is_available)
        notify_new_order(order_resp.model_dump(mode="json"))

        return OrderCreateResponse(order=order_resp, payment_info=payment_info)

    def track_order_by_uuid(self, order_uuid: str) -> OrderResponse:
        clean_uuid = order_uuid.strip()
        order = self.order_repo.get_by_uuid(clean_uuid)
        if order is None:
            raise AppException(
                message="Pesanan dengan kode UUID tersebut tidak ditemukan.",
                status_code=status.HTTP_404_NOT_FOUND,
                error_type=ErrorType.BUSINESS_ERROR,
            )
        return self._to_response(order)

    def cancel_order_by_customer(self, order_uuid: str) -> OrderResponse:
        """Pembatalan mandiri oleh pembeli (khusus status MENUNGGU & BELUM_LUNAS)."""
        clean_uuid = order_uuid.strip()
        if not clean_uuid:
            raise AppException(
                message="Kode UUID pesanan tidak boleh kosong.",
                status_code=status.HTTP_400_BAD_REQUEST,
                error_type=ErrorType.VALIDATION_ERROR,
            )

        stock_updates: list[tuple[int, int, bool]] = []
        order_id: int

        try:
            order = self.order_repo.get_by_uuid_for_update(clean_uuid)
            if order is None:
                raise AppException(
                    message="Pesanan dengan kode UUID tersebut tidak ditemukan.",
                    status_code=status.HTTP_404_NOT_FOUND,
                    error_type=ErrorType.BUSINESS_ERROR,
                )

            if order.status != OrderStatus.MENUNGGU:
                raise AppException(
                    message=(
                        f"Pesanan tidak dapat dibatalkan karena status saat ini "
                        f"sudah '{order.status.value}'."
                    ),
                    status_code=status.HTTP_409_CONFLICT,
                    error_type=ErrorType.BUSINESS_ERROR,
                )

            if order.payment_status != PaymentStatus.BELUM_LUNAS:
                raise AppException(
                    message=(
                        "Pesanan yang sudah dibayar (LUNAS) tidak dapat dibatalkan "
                        "mandiri. Silakan hubungi kasir."
                    ),
                    status_code=status.HTTP_409_CONFLICT,
                    error_type=ErrorType.BUSINESS_ERROR,
                )

            order_id = order.id
            old_status = order.status
            is_fallback = order.is_fallback
            payment_method = order.payment_method

            stock_updates = self._restore_stock_for_order(order_id)
            order.status = OrderStatus.DIBATALKAN

            self.audit.record(
                action="ORDER_CANCELLED_BY_CUSTOMER",
                entity_type="order",
                entity_id=order_id,
                user_id=None,
                details={
                    "order_uuid": clean_uuid,
                    "old_status": old_status.value,
                    "new_status": OrderStatus.DIBATALKAN.value,
                    "payment_method": payment_method.value,
                    "is_fallback": is_fallback,
                    "restored_menus": len(stock_updates),
                },
            )
            self.db.commit()
        except AppException:
            self.db.rollback()
            raise
        except Exception:
            self.db.rollback()
            raise

        if stock_updates:
            catalog_cache.invalidate_prefix(MENU_CACHE_PREFIX)
            for menu_id, new_stock, is_available in stock_updates:
                broadcast_stock_updated(menu_id, new_stock, is_available)

        fresh_order = self.order_repo.get_by_id(order_id)
        order_resp = self._to_response(fresh_order)  # type: ignore[arg-type]
        notify_order_updated(order_resp.order_uuid, order_resp.model_dump(mode="json"))
        return order_resp

    def confirm_qris_payment_by_customer(
        self, order_uuid: str, reference_id: str | None = None
    ) -> OrderResponse:
        """Simulasi konfirmasi bayar QRIS (demo pengganti webhook payment gateway)."""
        clean_uuid = order_uuid.strip()
        if not clean_uuid:
            raise AppException(
                message="Kode UUID pesanan tidak boleh kosong.",
                status_code=status.HTTP_400_BAD_REQUEST,
                error_type=ErrorType.VALIDATION_ERROR,
            )

        order_id: int
        try:
            order = self.order_repo.get_by_uuid_for_update(clean_uuid)
            if order is None:
                raise AppException(
                    message="Pesanan dengan kode UUID tersebut tidak ditemukan.",
                    status_code=status.HTTP_404_NOT_FOUND,
                    error_type=ErrorType.BUSINESS_ERROR,
                )

            if order.status == OrderStatus.DIBATALKAN:
                raise AppException(
                    message="Pesanan sudah dibatalkan dan tidak dapat dibayar.",
                    status_code=status.HTTP_409_CONFLICT,
                    error_type=ErrorType.BUSINESS_ERROR,
                )

            if order.payment_method != PaymentMethod.QRIS:
                raise AppException(
                    message=(
                        "Pesanan ini tidak menggunakan metode QRIS. "
                        "Silakan selesaikan pembayaran di kasir."
                    ),
                    status_code=status.HTTP_409_CONFLICT,
                    error_type=ErrorType.BUSINESS_ERROR,
                )

            if order.payment_status == PaymentStatus.LUNAS:
                raise AppException(
                    message="Pesanan ini sudah berstatus LUNAS.",
                    status_code=status.HTTP_409_CONFLICT,
                    error_type=ErrorType.BUSINESS_ERROR,
                )

            clean_ref = (
                reference_id.strip()
                if reference_id and reference_id.strip()
                else f"SIM-{clean_uuid[:8].upper()}"
            )
            verification = qris_gateway.verify_payment(
                reference_id=clean_ref,
                mark_as_paid=True,
            )
            if not verification.is_paid:
                raise AppException(
                    message="Verifikasi pembayaran QRIS belum berhasil.",
                    status_code=status.HTTP_409_CONFLICT,
                    error_type=ErrorType.BUSINESS_ERROR,
                )

            order_id = order.id
            old_payment_status = order.payment_status
            order.payment_status = PaymentStatus.LUNAS

            self.audit.record(
                action="ORDER_QRIS_PAID_SIMULATED",
                entity_type="order",
                entity_id=order_id,
                user_id=None,
                details={
                    "order_uuid": clean_uuid,
                    "reference_id": verification.reference_id,
                    "provider_status": verification.provider_status,
                    "old_payment_status": old_payment_status.value,
                    "new_payment_status": PaymentStatus.LUNAS.value,
                    "simulated": True,
                },
            )
            self.db.commit()
        except AppException:
            self.db.rollback()
            raise
        except Exception:
            self.db.rollback()
            raise

        fresh_order = self.order_repo.get_by_id(order_id)
        order_resp = self._to_response(fresh_order)  # type: ignore[arg-type]
        notify_order_updated(order_resp.order_uuid, order_resp.model_dump(mode="json"))
        return order_resp

    def get_order_by_id(self, order_id: int) -> OrderResponse:
        order = self.order_repo.get_by_id(order_id)
        if order is None:
            raise AppException(
                message="Pesanan tidak ditemukan.",
                status_code=status.HTTP_404_NOT_FOUND,
                error_type=ErrorType.BUSINESS_ERROR,
            )
        return self._to_response(order)

    def list_orders(
        self,
        order_status: OrderStatus | None = None,
        payment_status: PaymentStatus | None = None,
        payment_method: PaymentMethod | None = None,
        limit: int = 50,
    ) -> list[OrderResponse]:
        orders = self.order_repo.list_orders(
            status=order_status,
            payment_status=payment_status,
            payment_method=payment_method,
            limit=limit,
        )
        return [self._to_response(order) for order in orders]

    def update_status(
        self,
        order_id: int,
        payload: OrderStatusUpdateRequest,
        actor: User,
    ) -> OrderResponse:
        stock_updates: list[tuple[int, int, bool]] = []

        try:
            order = self.order_repo.get_by_id_for_update(order_id)
            if order is None:
                raise AppException(
                    message="Pesanan tidak ditemukan.",
                    status_code=status.HTTP_404_NOT_FOUND,
                    error_type=ErrorType.BUSINESS_ERROR,
                )

            if payload.status == order.status:
                raise AppException(
                    message=f"Status pesanan sudah '{order.status.value}'.",
                    status_code=status.HTTP_400_BAD_REQUEST,
                    error_type=ErrorType.VALIDATION_ERROR,
                )

            allowed_next = ALLOWED_STATUS_TRANSITIONS[order.status]
            if payload.status not in allowed_next:
                allowed_text = (
                    ", ".join(sorted(s.value for s in allowed_next))
                    if allowed_next
                    else "tidak ada (status final)"
                )
                raise AppException(
                    message=(
                        f"Tidak dapat mengubah status dari '{order.status.value}' ke "
                        f"'{payload.status.value}'. Tujuan valid: {allowed_text}."
                    ),
                    status_code=status.HTTP_409_CONFLICT,
                    error_type=ErrorType.BUSINESS_ERROR,
                )

            old_status = order.status
            order_uuid = order.order_uuid

            if payload.status == OrderStatus.DIBATALKAN:
                stock_updates = self._restore_stock_for_order(order_id)

            order.status = payload.status
            self.audit.record(
                action=(
                    "ORDER_CANCELLED_STOCK_RESTORED"
                    if payload.status == OrderStatus.DIBATALKAN
                    else "ORDER_STATUS_UPDATED"
                ),
                entity_type="order",
                entity_id=order_id,
                user_id=actor.id,
                details={
                    "order_uuid": order_uuid,
                    "old_status": old_status.value,
                    "new_status": payload.status.value,
                    "restored_menus": len(stock_updates),
                },
            )
            self.db.commit()
        except AppException:
            self.db.rollback()
            raise
        except Exception:
            self.db.rollback()
            raise

        if stock_updates:
            catalog_cache.invalidate_prefix(MENU_CACHE_PREFIX)
            for menu_id, new_stock, is_available in stock_updates:
                broadcast_stock_updated(menu_id, new_stock, is_available)

        fresh_order = self.order_repo.get_by_id(order_id)
        order_resp = self._to_response(fresh_order)  # type: ignore[arg-type]
        notify_order_updated(order_resp.order_uuid, order_resp.model_dump(mode="json"))
        return order_resp

    def update_payment_status(
        self,
        order_id: int,
        payload: OrderPaymentUpdateRequest,
        actor: User,
    ) -> OrderResponse:
        order = self.order_repo.get_by_id(order_id)
        if order is None:
            raise AppException(
                message="Pesanan tidak ditemukan.",
                status_code=status.HTTP_404_NOT_FOUND,
                error_type=ErrorType.BUSINESS_ERROR,
            )

        if order.status == OrderStatus.DIBATALKAN:
            raise AppException(
                message="Tidak dapat mengubah status pembayaran pada pesanan yang dibatalkan.",
                status_code=status.HTTP_409_CONFLICT,
                error_type=ErrorType.BUSINESS_ERROR,
            )

        if order.payment_status == payload.payment_status:
            raise AppException(
                message=f"Status pembayaran sudah '{order.payment_status.value}'.",
                status_code=status.HTTP_400_BAD_REQUEST,
                error_type=ErrorType.VALIDATION_ERROR,
            )

        old_payment_status = order.payment_status
        order.payment_status = payload.payment_status
        self.audit.record(
            action="ORDER_PAYMENT_UPDATED",
            entity_type="order",
            entity_id=order_id,
            user_id=actor.id,
            details={
                "order_uuid": order.order_uuid,
                "old_payment_status": old_payment_status.value,
                "new_payment_status": payload.payment_status.value,
            },
        )
        self.db.commit()

        fresh_order = self.order_repo.get_by_id(order_id)
        order_resp = self._to_response(fresh_order)  # type: ignore[arg-type]
        notify_order_updated(order_resp.order_uuid, order_resp.model_dump(mode="json"))
        return order_resp