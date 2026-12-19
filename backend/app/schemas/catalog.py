from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field


class CategoryCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=500)


class CategoryUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=500)


class CategoryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str | None = None
    created_at: datetime


class MenuCreateRequest(BaseModel):
    category_id: int = Field(ge=1)
    name: str = Field(min_length=2, max_length=150)
    price: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    stock: int = Field(default=0, ge=0)
    is_available: bool = True
    image_url: str | None = Field(default=None, max_length=255)


class MenuUpdateRequest(BaseModel):
    category_id: int | None = Field(default=None, ge=1)
    name: str | None = Field(default=None, min_length=2, max_length=150)
    price: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    stock: int | None = Field(default=None, ge=0)
    is_available: bool | None = None
    image_url: str | None = Field(default=None, max_length=255)


class MenuStockUpdateRequest(BaseModel):
    stock: int | None = Field(default=None, ge=0)
    is_available: bool | None = None


class MenuResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    category_id: int
    category_name: str
    name: str
    price: Decimal
    stock: int
    is_available: bool
    image_url: str | None = None
    created_at: datetime
    updated_at: datetime