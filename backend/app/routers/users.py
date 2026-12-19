from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_owner
from app.models.user import User
from app.schemas.auth import UserCreateRequest, UserResponse, UserUpdateRequest
from app.services.auth_service import AuthService

router = APIRouter(prefix="/api/users", tags=["Users (Owner Only)"])


@router.get("", response_model=list[UserResponse])
def list_users(
    _: User = Depends(require_owner),
    db: Session = Depends(get_db),
):
    """Daftar seluruh akun pengelola (khusus owner)."""
    return AuthService(db).list_users()


@router.post("", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreateRequest,
    actor: User = Depends(require_owner),
    db: Session = Depends(get_db),
):
    """Menambahkan akun staff / owner baru (khusus owner)."""
    return AuthService(db).create_user(payload, actor)


@router.patch("/{user_id}", response_model=UserResponse)
def update_user(
    user_id: int,
    payload: UserUpdateRequest,
    actor: User = Depends(require_owner),
    db: Session = Depends(get_db),
):
    """Memperbarui data atau role akun pengelola (khusus owner)."""
    return AuthService(db).update_user(user_id, payload, actor)


@router.delete("/{user_id}")
def delete_user(
    user_id: int,
    actor: User = Depends(require_owner),
    db: Session = Depends(get_db),
):
    """Menghapus akun pengelola (khusus owner, tidak bisa hapus diri sendiri)."""
    AuthService(db).delete_user(user_id, actor)
    return {"success": True, "message": "Akun pengguna berhasil dihapus."}