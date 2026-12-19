import asyncio
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, status
from fastapi.middleware.cors import CORSMiddleware
import socketio
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.exceptions import (
    AppException,
    ErrorType,
    register_exception_handlers,
)
from app.core.socket_manager import set_main_loop, sio
from app.routers import auth, categories, menus, orders, reviews, users


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Menyimpan event loop utama agar service sync bisa mengirim event Socket.IO."""
    set_main_loop(asyncio.get_running_loop())
    yield


fastapi_app = FastAPI(
    title=settings.APP_NAME,
    description="REST API Sistem Pemesanan & Operasional Kantin Kampus Real-Time",
    version="1.0.0",
    debug=settings.DEBUG,
    lifespan=lifespan,
)

# Izinkan akses dari Frontend Next.js
fastapi_app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Cache"],
)

# Registrasi error handler global (3 error_type standar)
register_exception_handlers(fastapi_app)

# Registrasi seluruh router API
fastapi_app.include_router(auth.router)
fastapi_app.include_router(users.router)
fastapi_app.include_router(categories.router)
fastapi_app.include_router(menus.router)
fastapi_app.include_router(orders.router)
fastapi_app.include_router(reviews.router)


@fastapi_app.get("/", tags=["System"])
def read_root():
    return {
        "app": settings.APP_NAME,
        "status": "running",
        "docs_url": "/docs",
        "socketio_path": "/socket.io",
    }


@fastapi_app.get("/api/health", tags=["System"])
def health_check(db: Session = Depends(get_db)):
    """Tes apakah FastAPI dan koneksi MariaDB XAMPP berjalan normal."""
    try:
        db.execute(text("SELECT 1")).scalar()
        active_db = db.execute(text("SELECT DATABASE()")).scalar()
        return {
            "status": "ok",
            "database": "connected",
            "database_name": active_db,
        }
    except SQLAlchemyError as exc:
        raise AppException(
            message="Gagal terhubung ke database MariaDB XAMPP.",
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            error_type=ErrorType.INTERNAL_SERVER_ERROR,
            details=str(exc) if settings.DEBUG else None,
        )


# Bungkus FastAPI dengan Socket.IO ASGIApp (endpoint tetap dijalankan via uvicorn app.main:app)
app = socketio.ASGIApp(sio, other_asgi_app=fastapi_app)