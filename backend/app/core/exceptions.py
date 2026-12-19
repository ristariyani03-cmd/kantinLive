from typing import Any

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError


class ErrorType:
    VALIDATION_ERROR = "VALIDATION_ERROR"
    BUSINESS_ERROR = "BUSINESS_ERROR"
    INTERNAL_SERVER_ERROR = "INTERNAL_SERVER_ERROR"


class AppException(Exception):
    """Base exception untuk error terstruktur KantinLive."""

    def __init__(
        self,
        message: str,
        status_code: int = status.HTTP_400_BAD_REQUEST,
        error_type: str = ErrorType.BUSINESS_ERROR,
        details: Any = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.error_type = error_type
        self.details = details


def build_error_payload(
    error_type: str,
    message: str,
    details: Any = None,
) -> dict[str, Any]:
    return {
        "success": False,
        "error_type": error_type,
        "message": message,
        "details": details,
    }


def _map_status_to_error_type(status_code: int) -> str:
    if status_code >= 500:
        return ErrorType.INTERNAL_SERVER_ERROR
    if status_code == 422:
        return ErrorType.VALIDATION_ERROR
    return ErrorType.BUSINESS_ERROR


def register_exception_handlers(app: FastAPI) -> None:
    """Mendaftarkan handler global untuk 3 jenis error standar KantinLive."""

    @app.exception_handler(AppException)
    async def app_exception_handler(_: Request, exc: AppException) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content=build_error_payload(
                error_type=exc.error_type,
                message=exc.message,
                details=exc.details,
            ),
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        _: Request, exc: RequestValidationError
    ) -> JSONResponse:
        formatted_errors = [
            {
                "field": ".".join(str(loc) for loc in err["loc"] if loc != "body"),
                "message": err["msg"],
                "type": err["type"],
            }
            for err in exc.errors()
        ]
        return JSONResponse(
            status_code=422,
            content=build_error_payload(
                error_type=ErrorType.VALIDATION_ERROR,
                message="Data permintaan tidak valid. Periksa kembali field yang dikirim.",
                details=formatted_errors,
            ),
        )

    @app.exception_handler(HTTPException)
    async def http_exception_handler(_: Request, exc: HTTPException) -> JSONResponse:
        if isinstance(exc.detail, dict) and "error_type" in exc.detail:
            content = {
                "success": False,
                "error_type": exc.detail["error_type"],
                "message": exc.detail.get("message", "Terjadi kesalahan."),
                "details": exc.detail.get("details"),
            }
        else:
            content = build_error_payload(
                error_type=_map_status_to_error_type(exc.status_code),
                message=str(exc.detail),
                details=None,
            )
        return JSONResponse(
            status_code=exc.status_code,
            content=content,
            headers=exc.headers,
        )

    @app.exception_handler(SQLAlchemyError)
    async def sqlalchemy_exception_handler(
        _: Request, exc: SQLAlchemyError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content=build_error_payload(
                error_type=ErrorType.INTERNAL_SERVER_ERROR,
                message="Terjadi kesalahan pada database.",
                details=str(exc) if app.debug else None,
            ),
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(_: Request, exc: Exception) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content=build_error_payload(
                error_type=ErrorType.INTERNAL_SERVER_ERROR,
                message="Terjadi kesalahan internal pada server.",
                details=str(exc) if app.debug else None,
            ),
        )