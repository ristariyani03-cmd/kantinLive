import os
import sys
from pathlib import Path

from sqlalchemy import select

# Pastikan folder backend/ masuk ke sys.path agar import 'app.*' terbaca
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.user import User, UserRole


def seed_owner() -> None:
    """Membuat akun pertama Bu Boss (owner) secara aman (tidak duplikat)."""
    name = os.getenv("SEED_OWNER_NAME", "Bu Siti").strip()
    email = os.getenv("SEED_OWNER_EMAIL", "boss@kantinlive.id").strip().lower()
    password = os.getenv("SEED_OWNER_PASSWORD", "PasswordAman123")

    db = SessionLocal()
    try:
        existing_user = db.execute(
            select(User).where(User.email == email)
        ).scalar_one_or_none()

        if existing_user:
            print(f"[SKIP] Akun owner dengan email '{email}' sudah ada (id={existing_user.id}).")
            return

        owner = User(
            name=name,
            email=email,
            password_hash=hash_password(password),
            role=UserRole.OWNER,
        )
        db.add(owner)
        db.commit()
        db.refresh(owner)

        print("[OK] Akun Bu Boss (owner) berhasil dibuat!")
        print(f"     ID    : {owner.id}")
        print(f"     Nama  : {owner.name}")
        print(f"     Email : {owner.email}")
        print(f"     Role  : {owner.role.value}")
        print("     Pass  : (sesuai SEED_OWNER_PASSWORD / default demo: PasswordAman123)")
    except Exception as exc:
        db.rollback()
        print(f"[ERROR] Gagal membuat akun owner: {exc}")
        raise
    finally:
        db.close()


if __name__ == "__main__":
    seed_owner()