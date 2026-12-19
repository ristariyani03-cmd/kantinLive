import copy
import threading
import time
from collections import OrderedDict
from typing import Any


class InMemoryCache:
    """Cache in-memory sederhana dengan TTL dan batas maksimum entri."""

    def __init__(self, default_ttl_seconds: int = 60, max_entries: int = 200) -> None:
        self.default_ttl_seconds = default_ttl_seconds
        self.max_entries = max_entries
        self._store: OrderedDict[str, tuple[float, Any]] = OrderedDict()
        self._lock = threading.Lock()

    def _purge_expired_unlocked(self, now: float) -> None:
        expired_keys = [
            key for key, (expires_at, _) in self._store.items() if expires_at <= now
        ]
        for key in expired_keys:
            self._store.pop(key, None)

    def get(self, key: str) -> tuple[bool, Any]:
        """Mengembalikan (is_hit, value). Memakai deepcopy agar data cache aman."""
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(key)
            if entry is None:
                return False, None

            expires_at, value = entry
            if expires_at <= now:
                self._store.pop(key, None)
                return False, None

            return True, copy.deepcopy(value)

    def set(self, key: str, value: Any, ttl_seconds: int | None = None) -> None:
        """Menyimpan salinan data (sebaiknya dict/list JSON-safe, bukan objek ORM)."""
        ttl = self.default_ttl_seconds if ttl_seconds is None else ttl_seconds
        if ttl <= 0:
            return

        now = time.monotonic()
        expires_at = now + ttl
        with self._lock:
            self._purge_expired_unlocked(now)
            if key not in self._store and len(self._store) >= self.max_entries:
                # Hapus entri paling lama jika cache penuh
                self._store.popitem(last=False)

            self._store[key] = (expires_at, copy.deepcopy(value))
            self._store.move_to_end(key)

    def delete(self, key: str) -> None:
        with self._lock:
            self._store.pop(key, None)

    def invalidate_prefix(self, prefix: str) -> None:
        with self._lock:
            keys_to_delete = [
                key for key in self._store if key.startswith(prefix)
            ]
            for key in keys_to_delete:
                self._store.pop(key, None)

    def clear(self) -> None:
        with self._lock:
            self._store.clear()


catalog_cache = InMemoryCache(default_ttl_seconds=60, max_entries=200)