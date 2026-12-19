from typing import Any

from fastapi import status
from sqlalchemy.orm import Session

from app.core.cache import catalog_cache
from app.core.exceptions import AppException, ErrorType
from app.models.category import Category
from app.models.user import User
from app.repositories.category_repository import CategoryRepository
from app.schemas.catalog import (
    CategoryCreateRequest,
    CategoryResponse,
    CategoryUpdateRequest,
)
from app.services.audit_service import AuditService

CATEGORY_CACHE_PREFIX = "categories:"
MENU_CACHE_PREFIX = "menus:"


class CategoryService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = CategoryRepository(db)
        self.audit = AuditService(db)

    def list_categories(self) -> tuple[list[dict[str, Any]], bool]:
        cache_key = f"{CATEGORY_CACHE_PREFIX}list"
        is_hit, cached = catalog_cache.get(cache_key)
        if is_hit:
            return cached, True

        categories = self.repo.list_all()
        data = [
            CategoryResponse.model_validate(item).model_dump(mode="json")
            for item in categories
        ]
        catalog_cache.set(cache_key, data)
        return data, False

    def get_category(self, category_id: int) -> tuple[dict[str, Any], bool]:
        cache_key = f"{CATEGORY_CACHE_PREFIX}detail:{category_id}"
        is_hit, cached = catalog_cache.get(cache_key)
        if is_hit:
            return cached, True

        category = self.repo.get_by_id(category_id)
        if category is None:
            raise AppException(
                message="Kategori tidak ditemukan.",
                status_code=status.HTTP_404_NOT_FOUND,
                error_type=ErrorType.BUSINESS_ERROR,
            )

        data = CategoryResponse.model_validate(category).model_dump(mode="json")
        catalog_cache.set(cache_key, data)
        return data, False

    def create_category(
        self, payload: CategoryCreateRequest, actor: User
    ) -> CategoryResponse:
        clean_name = payload.name.strip()
        if len(clean_name) < 2:
            raise AppException(
                message="Nama kategori minimal 2 karakter.",
                status_code=status.HTTP_400_BAD_REQUEST,
                error_type=ErrorType.VALIDATION_ERROR,
            )

        if self.repo.get_by_name(clean_name) is not None:
            raise AppException(
                message=f"Kategori '{clean_name}' sudah ada.",
                status_code=status.HTTP_409_CONFLICT,
                error_type=ErrorType.BUSINESS_ERROR,
            )

        clean_desc = (
            payload.description.strip() or None
            if payload.description is not None
            else None
        )
        category = Category(name=clean_name, description=clean_desc)
        self.repo.add(category)
        self.audit.record(
            action="CATEGORY_CREATED",
            entity_type="category",
            entity_id=category.id,
            user_id=actor.id,
            details={"name": category.name},
        )
        self.db.commit()
        self.db.refresh(category)

        catalog_cache.invalidate_prefix(CATEGORY_CACHE_PREFIX)
        return CategoryResponse.model_validate(category)

    def update_category(
        self, category_id: int, payload: CategoryUpdateRequest, actor: User
    ) -> CategoryResponse:
        category = self.repo.get_by_id(category_id)
        if category is None:
            raise AppException(
                message="Kategori tidak ditemukan.",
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

        if "name" in fields:
            if payload.name is None:
                raise AppException(
                    message="Nama kategori tidak boleh kosong.",
                    status_code=status.HTTP_400_BAD_REQUEST,
                    error_type=ErrorType.VALIDATION_ERROR,
                )
            clean_name = payload.name.strip()
            if len(clean_name) < 2:
                raise AppException(
                    message="Nama kategori minimal 2 karakter.",
                    status_code=status.HTTP_400_BAD_REQUEST,
                    error_type=ErrorType.VALIDATION_ERROR,
                )
            existing = self.repo.get_by_name(clean_name)
            if existing is not None and existing.id != category.id:
                raise AppException(
                    message=f"Kategori '{clean_name}' sudah digunakan.",
                    status_code=status.HTTP_409_CONFLICT,
                    error_type=ErrorType.BUSINESS_ERROR,
                )
            category.name = clean_name
            changed_fields.append("name")

        if "description" in fields:
            category.description = (
                payload.description.strip() or None
                if payload.description is not None
                else None
            )
            changed_fields.append("description")

        self.audit.record(
            action="CATEGORY_UPDATED",
            entity_type="category",
            entity_id=category.id,
            user_id=actor.id,
            details={"changed_fields": changed_fields},
        )
        self.db.commit()
        self.db.refresh(category)

        catalog_cache.invalidate_prefix(CATEGORY_CACHE_PREFIX)
        catalog_cache.invalidate_prefix(MENU_CACHE_PREFIX)
        return CategoryResponse.model_validate(category)

    def delete_category(self, category_id: int, actor: User) -> None:
        category = self.repo.get_by_id(category_id)
        if category is None:
            raise AppException(
                message="Kategori tidak ditemukan.",
                status_code=status.HTTP_404_NOT_FOUND,
                error_type=ErrorType.BUSINESS_ERROR,
            )

        menu_count = self.repo.count_menus(category_id)
        if menu_count > 0:
            raise AppException(
                message=(
                    f"Kategori '{category.name}' tidak dapat dihapus karena masih "
                    f"dipakai oleh {menu_count} menu."
                ),
                status_code=status.HTTP_409_CONFLICT,
                error_type=ErrorType.BUSINESS_ERROR,
            )

        deleted_name = category.name
        self.repo.delete(category)
        self.audit.record(
            action="CATEGORY_DELETED",
            entity_type="category",
            entity_id=category_id,
            user_id=actor.id,
            details={"name": deleted_name},
        )
        self.db.commit()

        catalog_cache.invalidate_prefix(CATEGORY_CACHE_PREFIX)
        catalog_cache.invalidate_prefix(MENU_CACHE_PREFIX)