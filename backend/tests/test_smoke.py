import ssl
from datetime import timedelta

import pytest
from pydantic import ValidationError

from app.core.cache import InMemoryCache
from app.core.config import settings
from app.core.database import build_connect_args
from app.core.exceptions import (
    AppException,
    ErrorType,
    _map_status_to_error_type,
    build_error_payload,
)
from app.core.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from app.schemas.review import ReviewCreateRequest


def test_in_memory_cache_hit_deepcopy_and_invalidate():
    cache = InMemoryCache(default_ttl_seconds=60, max_entries=10)
    assert cache.get("menus:all") == (False, None)

    original = [{"id": 1, "name": "Nasi Ayam Geprek"}]
    cache.set("menus:all", original)
    original.append({"id": 2, "name": "Es Teh"})

    hit, cached = cache.get("menus:all")
    assert hit is True
    assert len(cached) == 1

    cache.invalidate_prefix("menus:")
    assert cache.get("menus:all") == (False, None)


def test_in_memory_cache_skips_non_positive_ttl():
    cache = InMemoryCache()
    cache.set("temp:item", {"ok": True}, ttl_seconds=0)
    assert cache.get("temp:item") == (False, None)


def test_error_payload_and_status_mapping():
    payload = build_error_payload(
        error_type=ErrorType.BUSINESS_ERROR,
        message="Stok tidak cukup",
        details={"menu_id": 1},
    )
    assert payload == {
        "success": False,
        "error_type": "BUSINESS_ERROR",
        "message": "Stok tidak cukup",
        "details": {"menu_id": 1},
    }
    assert _map_status_to_error_type(422) == ErrorType.VALIDATION_ERROR
    assert _map_status_to_error_type(403) == ErrorType.BUSINESS_ERROR
    assert _map_status_to_error_type(500) == ErrorType.INTERNAL_SERVER_ERROR

    exc = AppException("Akses ditolak", status_code=403)
    assert exc.status_code == 403
    assert exc.error_type == ErrorType.BUSINESS_ERROR


def test_password_hashing_and_length_limit():
    hashed = hash_password("KantinLive123!")
    assert hashed != "KantinLive123!"
    assert verify_password("KantinLive123!", hashed) is True
    assert verify_password("SalahPassword", hashed) is False

    too_long = "a" * 73
    with pytest.raises(ValueError):
        hash_password(too_long)
    assert verify_password(too_long, hashed) is False


def test_jwt_create_and_decode_roundtrip():
    token = create_access_token(
        subject=42,
        role="owner",
        expires_delta=timedelta(minutes=5),
    )
    decoded = decode_access_token(token)
    assert decoded["sub"] == "42"
    assert decoded["role"] == "owner"


def test_review_schema_validation():
    valid = ReviewCreateRequest(
        order_uuid="550e8400-e29b-41d4-a716-446655440000",
        rating=5,
        comment="Cepat dan enak!",
    )
    assert valid.rating == 5

    for invalid_rating in (0, 6):
        with pytest.raises(ValidationError):
            ReviewCreateRequest(
                order_uuid="550e8400-e29b-41d4-a716-446655440000",
                rating=invalid_rating,
            )


def test_database_url_and_ssl_connect_args(monkeypatch):
    assert settings.database_url.startswith("mysql+pymysql://")

    monkeypatch.setattr(settings, "DB_SSL", False)
    assert build_connect_args() == {}

    monkeypatch.setattr(settings, "DB_SSL", True)
    ssl_args = build_connect_args()
    assert "ssl" in ssl_args
    assert isinstance(ssl_args["ssl"], ssl.SSLContext)