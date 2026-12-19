from typing import Any

from fastapi import status
from sqlalchemy.orm import Session

from app.core.cache import catalog_cache
from app.core.exceptions import AppException, ErrorType
from app.core.socket_manager import broadcast_stock_updated
from app.models.menu import Menu
from app.models.user import User
from app.repositories.category_repository import CategoryRepository
from app.repositories.menu_repository import MenuRepository
from app.schemas.catalog import (
    MenuCreateRequest,
    MenuResponse,
    MenuStockUpdateRequest,
    MenuUpdateRequest,
)
from app.services.audit_service import AuditService

MENU_CACHE_PREFIX = "menus:"


class MenuService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.menu_repo = MenuRepository(db)
        self.category_repo = CategoryRepository(db)
        self.audit = AuditService(db)

    @staticmethod
    def _to_response(menu: Menu) -> MenuResponse:
        return MenuResponse(
            id=menu.id,
            category_id=menu.category_id,
            category_name=menu.category.name if menu.category else "",
            name=menu.name,
            price=menu.price,
            stock=menu.stock,
            is_available=menu.is_available,
            image_url=menu.image_url,
            created_at=menu.created_at,
            updated_at=menu.updated_at,
        )

    def _require_category(self, category_id: int):
        category = self.category_repo.get_by_id(category_id)
        if category is None:
            raise AppException(
                message="Kategori menu tidak ditemukan.",
                status_code=status.HTTP_404_NOT_FOUND,
                error_type=ErrorType.BUSINESS_ERROR,
            )
        return category

    def list_menus(
        self,
        category_id: int | None = None,
        search: str | None = None,
        only_available: bool = False,
    ) -> tuple[list[dict[str, Any]], bool]:
        clean_search = search.strip().lower() if search and search.strip() else None
        cache_key = (
            f"{MENU_CACHE_PREFIX}list:"
            f"cat={category_id}:q={clean_search or ''}:avail={int(only_available)}"
        )
        is_hit, cached = catalog_cache.get(cache_key)
        if is_hit:
            return cached, True

        menus = self.menu_repo.list_menus(
            category_id=category_id,
            search=clean_search,
            only_available=only_available,
        )
        data = [self._to_response(item).model_dump(mode="json") for item in menus]
        catalog_cache.set(cache_key, data)
        return data, False

    def get_menu(self, menu_id: int) -> tuple[dict[str, Any], bool]:
        cache_key = f"{MENU_CACHE_PREFIX}detail:{menu_id}"
        is_hit, cached = catalog_cache.get(cache_key)
        if is_hit:
            return cached, True

        menu = self.menu_repo.get_by_id(menu_id)
        if menu is None:
            raise AppException(
                message="Menu tidak ditemukan.",
                status_code=status.HTTP_404_NOT_FOUND,
                error_type=ErrorType.BUSINESS_ERROR,
            )

        data = self._to_response(menu).model_dump(mode="json")
        catalog_cache.set(cache_key, data)
        return data, False

    def create_menu(self, payload: MenuCreateRequest, actor: User) -> MenuResponse:
        clean_name = payload.name.strip()
        if len(clean_name) < 2:
            raise AppException(
                message="Nama menu minimal 2 karakter.",
                status_code=status.HTTP_400_BAD_REQUEST,
                error_type=ErrorType.VALIDATION_ERROR,
            )

        category = self._require_category(payload.category_id)
        clean_image_url = (
            payload.image_url.strip() or None
            if payload.image_url is not None
            else None
        )

        menu = Menu(
            category_id=category.id,
            name=clean_name,
            price=payload.price,
            stock=payload.stock,
            is_available=payload.is_available,
            image_url=clean_image_url,
        )
        menu.category = category
        self.menu_repo.add(menu)
        self.audit.record(
            action="MENU_CREATED",
            entity_type="menu",
            entity_id=menu.id,
            user_id=actor.id,
            details={
                "name": menu.name,
                "category_id": menu.category_id,
                "price": str(menu.price),
                "stock": menu.stock,
            },
        )
        self.db.commit()
        self.db.refresh(menu)

        catalog_cache.invalidate_prefix(MENU_CACHE_PREFIX)
        return self._to_response(menu)

    def update_menu(
        self, menu_id: int, payload: MenuUpdateRequest, actor: User
    ) -> MenuResponse:
        menu = self.menu_repo.get_by_id(menu_id)
        if menu is None:
            raise AppException(
                message="Menu tidak ditemukan.",
                status_code=status.HTTP_404_NOT_FOUND,
                error_type=ErrorType.BUSINESS_ERROR,
            )

        fields = payload.model_fields_set
        if not fields:
            raise AppException(
                message="Tidak ada perubahan data yang dikirim.",
                status_code=status.HTTP_400_BAD_REQUEST,
                error_type=ErrorType.VALIDATION_ERROR,
            )

        changed_fields: list[str] = []

        if "category_id" in fields:
            if payload.category_id is None:
                raise AppException(
                    message="category_id tidak boleh kosong.",
                    status_code=status.HTTP_400_BAD_REQUEST,
                    error_type=ErrorType.VALIDATION_ERROR,
                )
            category = self._require_category(payload.category_id)
            menu.category_id = category.id
            menu.category = category
            changed_fields.append("category_id")

        if "name" in fields:
            if payload.name is None:
                raise AppException(
                    message="Nama menu tidak boleh kosong.",
                    status_code=status.HTTP_400_BAD_REQUEST,
                    error_type=ErrorType.VALIDATION_ERROR,
                )
            clean_name = payload.name.strip()
            if len(clean_name) < 2:
                raise AppException(
                    message="Nama menu minimal 2 karakter.",
                    status_code=status.HTTP_400_BAD_REQUEST,
                    error_type=ErrorType.VALIDATION_ERROR,
                )
            menu.name = clean_name
            changed_fields.append("name")

        if "price" in fields:
            if payload.price is None:
                raise AppException(
                    message="Harga menu tidak boleh kosong.",
                    status_code=status.HTTP_400_BAD_REQUEST,
                    error_type=ErrorType.VALIDATION_ERROR,
                )
            menu.price = payload.price
            changed_fields.append("price")

        if "stock" in fields:
            if payload.stock is None:
                raise AppException(
                    message="Stok menu tidak boleh kosong.",
                    status_code=status.HTTP_400_BAD_REQUEST,
                    error_type=ErrorType.VALIDATION_ERROR,
                )
            menu.stock = payload.stock
            changed_fields.append("stock")

        if "is_available" in fields:
            if payload.is_available is None:
                raise AppException(
                    message="is_available tidak boleh kosong.",
                    status_code=status.HTTP_400_BAD_REQUEST,
                    error_type=ErrorType.VALIDATION_ERROR,
                )
            menu.is_available = payload.is_available
            changed_fields.append("is_available")

        if "image_url" in fields:
            menu.image_url = (
                payload.image_url.strip() or None
                if payload.image_url is not None
                else None
            )
            changed_fields.append("image_url")

        self.audit.record(
            action="MENU_UPDATED",
            entity_type="menu",
            entity_id=menu.id,
            user_id=actor.id,
            details={"changed_fields": changed_fields},
        )
        self.db.commit()
        self.db.refresh(menu)

        catalog_cache.invalidate_prefix(MENU_CACHE_PREFIX)
        if "stock" in changed_fields or "is_available" in changed_fields:
            broadcast_stock_updated(menu.id, menu.stock, menu.is_available)
        return self._to_response(menu)

    def update_stock(
        self, menu_id: int, payload: MenuStockUpdateRequest, actor: User
    ) -> MenuResponse:
        menu = self.menu_repo.get_by_id(menu_id)
        if menu is None:
            raise AppException(
                message="Menu tidak ditemukan.",
                status_code=status.HTTP_404_NOT_FOUND,
                error_type=ErrorType.BUSINESS_ERROR,
            )

        fields = payload.model_fields_set
        if not fields:
            raise AppException(
                message="Kirim minimal salah satu: stock atau is_available.",
                status_code=status.HTTP_400_BAD_REQUEST,
                error_type=ErrorType.VALIDATION_ERROR,
            )

        old_stock = menu.stock
        old_available = menu.is_available

        if "stock" in fields:
            if payload.stock is None:
                raise AppException(
                    message="Stok menu tidak boleh kosong.",
                    status_code=status.HTTP_400_BAD_REQUEST,
                    error_type=ErrorType.VALIDATION_ERROR,
                )
            menu.stock = payload.stock

        if "is_available" in fields:
            if payload.is_available is None:
                raise AppException(
                    message="is_available tidak boleh kosong.",
                    status_code=status.HTTP_400_BAD_REQUEST,
                    error_type=ErrorType.VALIDATION_ERROR,
                )
            menu.is_available = payload.is_available

        self.audit.record(
            action="MENU_STOCK_UPDATED",
            entity_type="menu",
            entity_id=menu.id,
            user_id=actor.id,
            details={
                "old_stock": old_stock,
                "new_stock": menu.stock,
                "old_is_available": old_available,
                "new_is_available": menu.is_available,
            },
        )
        self.db.commit()
        self.db.refresh(menu)

        catalog_cache.invalidate_prefix(MENU_CACHE_PREFIX)
        broadcast_stock_updated(menu.id, menu.stock, menu.is_available)
        return self._to_response(menu)

    def delete_menu(self, menu_id: int, actor: User) -> None:
        menu = self.menu_repo.get_by_id(menu_id)
        if menu is None:
            raise AppException(
                message="Menu tidak ditemukan.",
                status_code=status.HTTP_404_NOT_FOUND,
                error_type=ErrorType.BUSINESS_ERROR,
            )

        if self.menu_repo.has_order_items(menu_id):
            raise AppException(
                message=(
                    f"Menu '{menu.name}' tidak dapat dihapus karena sudah tercatat "
                    "pada riwayat pesanan. Nonaktifkan is_available sebagai gantinya."
                ),
                status_code=status.HTTP_409_CONFLICT,
                error_type=ErrorType.BUSINESS_ERROR,
            )

        deleted_name = menu.name
        self.menu_repo.delete(menu)
        self.audit.record(
            action="MENU_DELETED",
            entity_type="menu",
            entity_id=menu_id,
            user_id=actor.id,
            details={"name": deleted_name},
        )
        self.db.commit()

        catalog_cache.invalidate_prefix(MENU_CACHE_PREFIX)