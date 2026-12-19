from collections.abc import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings

# Mesin koneksi utama ke MariaDB XAMPP
engine = create_engine(
    settings.database_url,
    pool_pre_ping=True,  # Cek otomatis apakah koneksi masih hidup
    pool_recycle=3600,   # Segarkan koneksi tiap 1 jam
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