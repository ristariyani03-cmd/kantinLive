import asyncio
import logging
from typing import Any

import jwt
import socketio

from app.core.config import settings
from app.core.security import decode_access_token

logger = logging.getLogger(__name__)

STAFF_ROOM = "staff_dashboard"


def order_room(order_code: str) -> str:
    return f"order:{order_code}"


def _resolve_cors_origins() -> str | list[str]:
    origins = settings.cors_origins_list
    if not origins or "*" in origins:
        return "*"
    return origins


sio = socketio.AsyncServer(
    async_mode="asgi",
    cors_allowed_origins=_resolve_cors_origins(),
    logger=False,
    engineio_logger=False,
)

_main_loop: asyncio.AbstractEventLoop | None = None


def set_main_loop(loop: asyncio.AbstractEventLoop) -> None:
    """Menyimpan event loop utama FastAPI agar service sync bisa mengirim event."""
    global _main_loop
    _main_loop = loop


@sio.event
async def connect(sid: str, environ: dict[str, Any], auth: dict[str, Any] | None = None):
    logger.info("Socket.IO client connected: sid=%s", sid)
    return True


@sio.event
async def disconnect(sid: str):
    logger.info("Socket.IO client disconnected: sid=%s", sid)


@sio.event
async def join_order_room(sid: str, data: dict[str, Any] | None = None):
    """Mahasiswa masuk ke room pelacakan pesanan miliknya berdasarkan order_code."""
    order_code = str((data or {}).get("order_code", "")).strip()
    if not order_code:
        return {"ok": False, "message": "order_code wajib dikirim."}

    room_name = order_room(order_code)
    await sio.enter_room(sid, room_name)
    return {"ok": True, "room": room_name}


@sio.event
async def join_staff_room(sid: str, data: dict[str, Any] | None = None):
    """Pengelola (owner/staff) masuk ke room dashboard setelah token JWT tervalidasi."""
    token = str((data or {}).get("token", "")).strip()
    if not token:
        return {"ok": False, "message": "Token JWT wajib dikirim."}

    try:
        payload = decode_access_token(token)
        role = str(payload.get("role", "")).lower()
    except jwt.PyJWTError:
        return {"ok": False, "message": "Token tidak valid atau sesi berakhir."}

    if role not in ("owner", "staff"):
        return {"ok": False, "message": "Role tidak diizinkan mengakses room pengelola."}

    await sio.enter_room(sid, STAFF_ROOM)
    return {"ok": True, "room": STAFF_ROOM}


def _log_future_error(future: Any) -> None:
    try:
        exc = future.exception()
    except Exception:
        return
    if exc is not None:
        logger.warning("Gagal mengirim event Socket.IO: %s", exc)


async def emit_event(
    event: str,
    payload: dict[str, Any],
    room: str | None = None,
) -> None:
    """Mengirim event Socket.IO dari konteks async."""
    if room is not None:
        await sio.emit(event, payload, room=room)
    else:
        await sio.emit(event, payload)


def emit_event_sync(
    event: str,
    payload: dict[str, Any],
    room: str | None = None,
) -> None:
    """Mengirim event Socket.IO secara aman dari service/route synchronous."""
    coro = emit_event(event, payload, room=room)
    try:
        running_loop = asyncio.get_running_loop()
    except RuntimeError:
        running_loop = None

    if running_loop is not None and not running_loop.is_closed():
        task = running_loop.create_task(coro)
        task.add_done_callback(_log_future_error)
        return

    if _main_loop is not None and not _main_loop.is_closed() and _main_loop.is_running():
        future = asyncio.run_coroutine_threadsafe(coro, _main_loop)
        future.add_done_callback(_log_future_error)
    else:
        coro.close()
        logger.debug("Event loop utama belum aktif; skip emit Socket.IO '%s'", event)


def broadcast_stock_updated(menu_id: int, stock: int, is_available: bool) -> None:
    emit_event_sync(
        "menu:stock_updated",
        {
            "menu_id": menu_id,
            "stock": stock,
            "is_available": is_available,
        },
    )


def notify_new_order(order_payload: dict[str, Any]) -> None:
    emit_event_sync("order:new", order_payload, room=STAFF_ROOM)


def notify_order_updated(order_code: str, order_payload: dict[str, Any]) -> None:
    emit_event_sync("order:updated", order_payload, room=STAFF_ROOM)
    emit_event_sync("order:updated", order_payload, room=order_room(order_code))