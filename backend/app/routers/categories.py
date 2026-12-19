from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_owner
from app.models.user import User
from app.schemas.catalog import (
    CategoryCreateRequest,
    CategoryResponse,
    CategoryUpdateRequest,
)
from app.services.category_service import CategoryService

router = APIRouter(prefix="/api/categories", tags=["Categories"])


@router.get("", response_model=list[CategoryResponse])
def list_categories(response: Response, db: Session = Depends(get_db)):
    """Daftar kategori menu (publik + in-memory cache)."""
    data, is_hit = CategoryService(db).list_categories()
    response.headers["X-Cache"] = "HIT" if is_hit else "MISS"
    return data


@router.get("/{category_id}", response_model=CategoryResponse)
def get_category(
    category_id: int,
    response: Response,
    db: Session = Depends(get_db),
):
    """Detail satu kategori menu (publik + in-memory cache)."""
    data, is_hit = CategoryService(db).get_category(category_id)
    response.headers["X-Cache"] = "HIT" if is_hit else "MISS"
    return data


@router.post("", response_model=CategoryResponse, status_code=status.HTTP_201_CREATED)
def create_category(
    payload: CategoryCreateRequest,
    actor: User = Depends(require_owner),
    db: Session = Depends(get_db),
):
    """Menambahkan kategori menu baru (khusus owner)."""
    return CategoryService(db).create_category(payload, actor)


@router.patch("/{category_id}", response_model=CategoryResponse)
def update_category(
    category_id: int,
    payload: CategoryUpdateRequest,
    actor: User = Depends(require_owner),
    db: Session = Depends(get_db),
):
    """Memperbarui kategori menu (khusus owner)."""
    return CategoryService(db).update_category(category_id, payload, actor)


@router.delete("/{category_id}")
def delete_category(
    category_id: int,
    actor: User = Depends(require_owner),
    db: Session = Depends(get_db),
):
    """Menghapus kategori kosong (khusus owner)."""
    CategoryService(db).delete_category(category_id, actor)
    return {"success": True, "message": "Kategori berhasil dihapus."}