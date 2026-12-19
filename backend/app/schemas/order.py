from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field

from app.models.order import OrderStatus, PaymentMethod, PaymentStatus


class OrderItemCreateRequest(BaseModel):
    menu_id: int = Field(ge=1)
    quantity: int = Field(ge=1, le=100)
    notes: str | None = Field(default=None, max_length=300)


class OrderCreateRequest(BaseModel):
    customer_name: str = Field(min_length=2, max_length=100)
    table_number: str = Field(min_length=1, max_length=50)
    payment_method: PaymentMethod
    items: list[OrderItemCreateRequest] = Field(min_length=1, max_length=30)
    # Parameter simulasi praktikum untuk menguji retry backoff & fallback QRIS dari Swagger
    simulate_qris_failures: int = Field(default=0, ge=0, le=5)
    simulate_qris_outage: bool = False


class OrderStatusUpdateRequest(BaseModel):
    status: OrderStatus


class OrderPaymentUpdateRequest(BaseModel):
    payment_status: PaymentStatus


class OrderItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    menu_id: int
    menu_name: str
    quantity: int
    unit_price: Decimal
    subtotal: Decimal
    notes: str | None = None


class OrderResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    order_uuid: str
    customer_name: str
    table_number: str
    status: OrderStatus
    payment_method: PaymentMethod
    payment_status: PaymentStatus
    is_fallback: bool
    total_amount: Decimal
    items: list[OrderItemResponse]
    created_at: datetime
    updated_at: datetime


class PaymentInfoResponse(BaseModel):
    provider: str
    success: bool
    attempts: int
    reference_id: str | None = None
    qr_string: str | None = None
    expires_at: datetime | None = None
    fallback_triggered: bool = False
    fallback_method: str | None = None
    message: str


class OrderCreateResponse(BaseModel):
    order: OrderResponse
    payment_info: PaymentInfoResponse | None = None