from fastapi import APIRouter, Body, Depends, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.order import OrderStatus, PaymentMethod, PaymentStatus
from app.models.user import User
from app.schemas.order import (
    OrderCreateRequest,
    OrderCreateResponse,
    OrderPaymentUpdateRequest,
    OrderResponse,
    OrderStatusUpdateRequest,
)
from app.services.order_service import OrderService

router = APIRouter(prefix="/api/orders", tags=["Orders"])


class OrderQrisConfirmRequest(BaseModel):
    reference_id: str | None = Field(default=None, max_length=64)


@router.post("", response_model=OrderCreateResponse, status_code=status.HTTP_201_CREATED)
def create_order(
    payload: OrderCreateRequest,
    db: Session = Depends(get_db),
):
    """Membuat pesanan baru (publik) dengan transaksi stok atomic & QRIS retry/fallback."""
    return OrderService(db).create_order(payload)


@router.get("/track/{order_uuid}", response_model=OrderResponse)
def track_order(
    order_uuid: str,
    db: Session = Depends(get_db),
):
    """Melacak status pesanan pembeli berdasarkan order_uuid (publik)."""
    return OrderService(db).track_order_by_uuid(order_uuid)


@router.post("/track/{order_uuid}/cancel", response_model=OrderResponse)
def cancel_order_by_customer(
    order_uuid: str,
    db: Session = Depends(get_db),
):
    """Membatalkan pesanan sendiri (khusus status MENUNGGU & BELUM_LUNAS)."""
    return OrderService(db).cancel_order_by_customer(order_uuid)


@router.post("/track/{order_uuid}/pay-qris", response_model=OrderResponse)
def pay_qris_by_customer(
    order_uuid: str,
    payload: OrderQrisConfirmRequest | None = Body(default=None),
    db: Session = Depends(get_db),
):
    """Simulasi konfirmasi pembayaran QRIS (demo pengganti webhook gateway)."""
    ref_id = payload.reference_id if payload else None
    return OrderService(db).confirm_qris_payment_by_customer(order_uuid, ref_id)


@router.get("", response_model=list[OrderResponse])
def list_orders(
    order_status: OrderStatus | None = Query(default=None, alias="status"),
    payment_status: PaymentStatus | None = Query(default=None),
    payment_method: PaymentMethod | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Daftar seluruh pesanan untuk dashboard pengelola (owner & staff)."""
    return OrderService(db).list_orders(
        order_status=order_status,
        payment_status=payment_status,
        payment_method=payment_method,
        limit=limit,
    )


@router.get("/{order_id}", response_model=OrderResponse)
def get_order(
    order_id: int,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Detail satu pesanan berdasarkan ID (owner & staff)."""
    return OrderService(db).get_order_by_id(order_id)


@router.patch("/{order_id}/status", response_model=OrderResponse)
def update_order_status(
    order_id: int,
    payload: OrderStatusUpdateRequest,
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Memperbarui status pesanan (pembatalan otomatis mengembalikan stok)."""
    return OrderService(db).update_status(order_id, payload, actor)


@router.patch("/{order_id}/payment", response_model=OrderResponse)
def update_order_payment(
    order_id: int,
    payload: OrderPaymentUpdateRequest,
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Memperbarui status pembayaran pesanan (BELUM_LUNAS / LUNAS)."""
    return OrderService(db).update_payment_status(order_id, payload, actor)