from fastapi import status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import AppException, ErrorType
from app.core.security import create_access_token, hash_password, verify_password
from app.models.user import User, UserRole
from app.repositories.user_repository import UserRepository
from app.schemas.auth import (
    LoginRequest,
    TokenResponse,
    UserCreateRequest,
    UserResponse,
    UserUpdateRequest,
)
from app.services.audit_service import AuditService


class AuthService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.user_repo = UserRepository(db)
        self.audit = AuditService(db)

    def _safe_hash_password(self, plain_password: str) -> str:
        try:
            return hash_password(plain_password)
        except ValueError as exc:
            raise AppException(
                message=str(exc),
                status_code=status.HTTP_400_BAD_REQUEST,
                error_type=ErrorType.VALIDATION_ERROR,
            )

    def login(self, payload: LoginRequest) -> TokenResponse:
        email = str(payload.email).strip().lower()
        user = self.user_repo.get_by_email(email)

        if user is None or not verify_password(payload.password, user.password_hash):
            self.audit.record(
                action="AUTH_LOGIN_FAILED",
                entity_type="user",
                entity_id=user.id if user else None,
                user_id=user.id if user else None,
                details={"email": email},
                commit=True,
            )
            raise AppException(
                message="Email atau password salah.",
                status_code=status.HTTP_401_UNAUTHORIZED,
                error_type=ErrorType.BUSINESS_ERROR,
            )

        token = create_access_token(subject=user.id, role=user.role.value)
        self.audit.record(
            action="AUTH_LOGIN_SUCCESS",
            entity_type="user",
            entity_id=user.id,
            user_id=user.id,
            details={"email": user.email, "role": user.role.value},
            commit=True,
        )
        return TokenResponse(
            access_token=token,
            token_type="bearer",
            expires_in_hours=settings.ACCESS_TOKEN_EXPIRE_HOURS,
            user=UserResponse.model_validate(user),
        )

    def list_users(self) -> list[User]:
        return self.user_repo.list_all()

    def create_user(self, payload: UserCreateRequest, actor: User) -> User:
        clean_name = payload.name.strip()
        if len(clean_name) < 2:
            raise AppException(
                message="Nama pengguna minimal 2 karakter.",
                status_code=status.HTTP_400_BAD_REQUEST,
                error_type=ErrorType.VALIDATION_ERROR,
            )

        email = str(payload.email).strip().lower()
        if self.user_repo.get_by_email(email) is not None:
            raise AppException(
                message=f"Email '{email}' sudah terdaftar.",
                status_code=status.HTTP_409_CONFLICT,
                error_type=ErrorType.BUSINESS_ERROR,
            )

        new_user = User(
            name=clean_name,
            email=email,
            password_hash=self._safe_hash_password(payload.password),
            role=payload.role,
        )
        self.user_repo.add(new_user)
        self.audit.record(
            action="USER_CREATED",
            entity_type="user",
            entity_id=new_user.id,
            user_id=actor.id,
            details={"email": new_user.email, "role": new_user.role.value},
        )
        self.db.commit()
        self.db.refresh(new_user)
        return new_user

    def update_user(
        self, user_id: int, payload: UserUpdateRequest, actor: User
    ) -> User:
        user = self.user_repo.get_by_id(user_id)
        if user is None:
            raise AppException(
                message="Akun pengguna tidak ditemukan.",
                status_code=status.HTTP_404_NOT_FOUND,
                error_type=ErrorType.BUSINESS_ERROR,
            )

        changed_fields: list[str] = []

        if payload.name is not None:
            clean_name = payload.name.strip()
            if len(clean_name) < 2:
                raise AppException(
                    message="Nama pengguna minimal 2 karakter.",
                    status_code=status.HTTP_400_BAD_REQUEST,
                    error_type=ErrorType.VALIDATION_ERROR,
                )
            user.name = clean_name
            changed_fields.append("name")

        if payload.email is not None:
            new_email = str(payload.email).strip().lower()
            existing = self.user_repo.get_by_email(new_email)
            if existing is not None and existing.id != user.id:
                raise AppException(
                    message=f"Email '{new_email}' sudah digunakan akun lain.",
                    status_code=status.HTTP_409_CONFLICT,
                    error_type=ErrorType.BUSINESS_ERROR,
                )
            user.email = new_email
            changed_fields.append("email")

        if payload.password is not None:
            user.password_hash = self._safe_hash_password(payload.password)
            changed_fields.append("password")

        if payload.role is not None:
            if user.id == actor.id and payload.role != UserRole.OWNER:
                raise AppException(
                    message="Owner tidak dapat menurunkan role akunnya sendiri.",
                    status_code=status.HTTP_400_BAD_REQUEST,
                    error_type=ErrorType.BUSINESS_ERROR,
                )
            user.role = payload.role
            changed_fields.append("role")

        if not changed_fields:
            raise AppException(
                message="Tidak ada perubahan data yang dikirim.",
                status_code=status.HTTP_400_BAD_REQUEST,
                error_type=ErrorType.VALIDATION_ERROR,
            )

        self.audit.record(
            action="USER_UPDATED",
            entity_type="user",
            entity_id=user.id,
            user_id=actor.id,
            details={"changed_fields": changed_fields},
        )
        self.db.commit()
        self.db.refresh(user)
        return user

    def delete_user(self, user_id: int, actor: User) -> None:
        user = self.user_repo.get_by_id(user_id)
        if user is None:
            raise AppException(
                message="Akun pengguna tidak ditemukan.",
                status_code=status.HTTP_404_NOT_FOUND,
                error_type=ErrorType.BUSINESS_ERROR,
            )

        if user.id == actor.id:
            raise AppException(
                message="Owner tidak dapat menghapus akunnya sendiri.",
                status_code=status.HTTP_400_BAD_REQUEST,
                error_type=ErrorType.BUSINESS_ERROR,
            )

        deleted_email = user.email
        self.user_repo.delete(user)
        self.audit.record(
            action="USER_DELETED",
            entity_type="user",
            entity_id=user_id,
            user_id=actor.id,
            details={"email": deleted_email},
        )
        self.db.commit()