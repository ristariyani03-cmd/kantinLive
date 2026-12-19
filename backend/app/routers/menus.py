from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_owner
from app.models.user import User
from app.schemas.catalog import (
    MenuCreateRequest,
    MenuResponse,
    MenuStockUpdateRequest,
    MenuUpdateRequest,
)
from app.services.menu_service import MenuService

router = APIRouter(prefix="/api/menus", tags=["Menus"])


@router.get("", response_model=list[MenuResponse])
def list_menus(
    response: Response,
    category_id: int | None = Query(default=None, ge=1),
    search: str | None = Query(default=None, max_length=100),
    only_available: bool = Query(
        default=False,
        description="Jika true, hanya menampilkan menu aktif dengan stok > 0.",
    ),
    db: Session = Depends(get_db),
):
    """Daftar menu kantin (publik + filter + in-memory cache)."""
    data, is_hit = MenuService(db).list_menus(
        category_id=category_id,
        search=search,
        only_available=only_available,
    )
    response.headers["X-Cache"] = "HIT" if is_hit else "MISS"
    return data


@router.get("/{menu_id}", response_model=MenuResponse)
def get_menu(
    menu_id: int,
    response: Response,
    db: Session = Depends(get_db),
):
    """Detail satu menu kantin (publik + in-memory cache)."""
    data, is_hit = MenuService(db).get_menu(menu_id)
    response.headers["X-Cache"] = "HIT" if is_hit else "MISS"
    return data


@router.post("", response_model=MenuResponse, status_code=status.HTTP_201_CREATED)
def create_menu(
    payload: MenuCreateRequest,
    actor: User = Depends(require_owner),
    db: Session = Depends(get_db),
):
    """Menambahkan menu baru (khusus owner)."""
    return MenuService(db).create_menu(payload, actor)


@router.patch("/{menu_id}", response_model=MenuResponse)
def update_menu(
    menu_id: int,
    payload: MenuUpdateRequest,
    actor: User = Depends(require_owner),
    db: Session = Depends(get_db),
):
    """Memperbarui detail lengkap menu (khusus owner)."""
    return MenuService(db).update_menu(menu_id, payload, actor)


@router.patch("/{menu_id}/stock", response_model=MenuResponse)
def update_menu_stock(
    menu_id: int,
    payload: MenuStockUpdateRequest,
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Update cepat stok atau ketersediaan menu (owner & staff)."""
    return MenuService(db).update_stock(menu_id, payload, actor)


@router.delete("/{menu_id}")
def delete_menu(
    menu_id: int,
    actor: User = Depends(require_owner),
    db: Session = Depends(get_db),
):
    """Menghapus menu yang belum pernah dipesan (khusus owner)."""
    MenuService(db).delete_menu(menu_id, actor)
    return {"success": True, "message": "Menu berhasil dihapus."}