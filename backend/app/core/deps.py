import jwt
from fastapi import Depends, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.exceptions import AppException, ErrorType
from app.core.security import decode_access_token
from app.models.user import User, UserRole
from app.repositories.user_repository import UserRepository

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Memvalidasi token JWT Bearer dan mengembalikan user aktif dari DB."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise AppException(
            message="Token autentikasi tidak ditemukan. Silakan login terlebih dahulu.",
            status_code=status.HTTP_401_UNAUTHORIZED,
            error_type=ErrorType.BUSINESS_ERROR,
        )

    try:
        payload = decode_access_token(credentials.credentials)
        raw_sub = payload.get("sub")
        user_id = int(raw_sub)
    except jwt.ExpiredSignatureError:
        raise AppException(
            message="Sesi login telah berakhir. Silakan login kembali.",
            status_code=status.HTTP_401_UNAUTHORIZED,
            error_type=ErrorType.BUSINESS_ERROR,
        )
    except (jwt.InvalidTokenError, TypeError, ValueError):
        raise AppException(
            message="Token autentikasi tidak valid.",
            status_code=status.HTTP_401_UNAUTHORIZED,
            error_type=ErrorType.BUSINESS_ERROR,
        )

    user = UserRepository(db).get_by_id(user_id)
    if user is None:
        raise AppException(
            message="Akun pengguna tidak ditemukan atau sudah dihapus.",
            status_code=status.HTTP_401_UNAUTHORIZED,
            error_type=ErrorType.BUSINESS_ERROR,
        )
    return user


def require_owner(current_user: User = Depends(get_current_user)) -> User:
    """Membatasi endpoint hanya untuk akun dengan role owner (Bu Boss)."""
    if current_user.role != UserRole.OWNER:
        raise AppException(
            message="Akses ditolak. Fitur ini hanya dapat diakses oleh owner.",
            status_code=status.HTTP_403_FORBIDDEN,
            error_type=ErrorType.BUSINESS_ERROR,
        )
    return current_user