import ssl
from collections.abc import Generator

import certifi
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings


def build_connect_args() -> dict:
    """Aktifkan TLS/SSL saat DB_SSL=True (wajib untuk TiDB Cloud)."""
    if not settings.DB_SSL:
        return {}
    ssl_context = ssl.create_default_context(cafile=certifi.where())
    return {"ssl": ssl_context}


# Mesin koneksi utama ke MariaDB XAMPP / TiDB Cloud
engine = create_engine(
    settings.database_url,
    connect_args=build_connect_args(),
    pool_pre_ping=True,  # Cek otomatis apakah koneksi masih hidup
    pool_recycle=300,    # Segarkan koneksi tiap 5 menit (aman untuk cloud)
    echo=False,          # Ubah ke True jika ingin mengintip query SQL di terminal
)

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
)


class Base(DeclarativeBase):
    """Kelas dasar untuk seluruh model tabel SQLAlchemy KantinLive."""
    pass


def get_db() -> Generator[Session, None, None]:
    """Dependency FastAPI untuk membuka & menutup sesi database per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()