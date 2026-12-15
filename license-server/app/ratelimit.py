"""In-process token bucket per IP plus failure lockout per license-key hash."""
from __future__ import annotations

import math
import threading

from .errors import ApiError


class RateLimiter:
    def __init__(self, settings):
        self.s = settings
        self._lock = threading.Lock()
        self._buckets: dict[str, tuple[float, float]] = {}
        self._fails: dict[str, list[int]] = {}
        self._locked: dict[str, int] = {}
        self._events: dict[str, list[int]] = {}

    def check_ip(self, ip: str, now: int) -> None:
        cap = float(self.s.rate_limit_ip_per_min)
        with self._lock:
            tokens, last = self._buckets.get(ip, (cap, now))
            tokens = min(cap, tokens + (now - last) * cap / 60.0)
            if tokens < 1:
                self._buckets[ip] = (tokens, now)
                wait = max(1, math.ceil((1 - tokens) * 60.0 / cap)) if cap else 60
                raise ApiError("rate_limited", "too many requests", headers={"Retry-After": str(wait)})
            self._buckets[ip] = (tokens - 1, now)
            if len(self._buckets) > 20000:
                self._buckets = {k: v for k, v in self._buckets.items() if now - v[1] < 120}

    def check_key(self, key_hash: str, now: int) -> None:
        with self._lock:
            until = self._locked.get(key_hash, 0)
            if until > now:
                raise ApiError("rate_limited", "too many failed attempts",
                               headers={"Retry-After": str(until - now)})
            self._locked.pop(key_hash, None)

    def record_failure(self, key_hash: str, now: int) -> None:
        with self._lock:
            window = self.s.rate_limit_fail_window_seconds
            hits = [t for t in self._fails.get(key_hash, []) if now - t < window] + [now]
            if len(hits) >= self.s.rate_limit_fail_max:
                self._locked[key_hash] = now + self.s.rate_limit_lockout_seconds
                hits = []
            self._fails[key_hash] = hits
            if len(self._fails) > 20000:
                self._fails = {k: v for k, v in self._fails.items() if v and now - v[-1] < window}

    def record_success(self, key_hash: str) -> None:
        with self._lock:
            self._fails.pop(key_hash, None)

    def hit(self, scope: str, key: str, now: int, max_events: int, window: int) -> None:
        """Sliding-window counter (e.g. signups per hour); raises rate_limited once max_events is reached."""
        k = f"{scope}:{key}"
        with self._lock:
            hits = [t for t in self._events.get(k, []) if now - t < window]
            if len(hits) >= max_events:
                self._events[k] = hits
                raise ApiError("rate_limited", "too many requests",
                               headers={"Retry-After": str(max(1, window - (now - hits[0])) if hits else window)})
            self._events[k] = hits + [now]
            if len(self._events) > 20000:
                self._events = {a: v for a, v in self._events.items() if v and now - v[-1] < window}
