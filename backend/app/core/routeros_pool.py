"""Reuse RouterOS API sessions for read-only calls.

Opening a session costs a TCP handshake plus a login round trip, and the device page fires
a dozen reads at once and then refreshes them every few seconds. Idle sessions are kept
per device for a short time and handed to the next read instead of logging in again.

Rules that keep this safe:

* Reads only. A session that went stale while idle (router rebooted, API service restarted)
  fails on first use, and the pool then retries once on a fresh session. Repeating a read is
  harmless; repeating a write is not, so writes keep opening their own connection.
* A session is used by one caller at a time: the underlying socket is not thread-safe.
* The key includes the endpoint and a fingerprint of the stored credential, so editing the
  host or password of a device can never hand out a session made with the old values.
* Any failure other than a RouterOS-level error reply closes the session instead of
  returning it.
"""
from __future__ import annotations

import asyncio
import hashlib
import logging
import threading
import time
from collections import defaultdict, deque
from typing import Any, Callable, Hashable

from routeros_api.exceptions import RouterOsApiCommunicationError, RouterOsApiConnectionError

logger = logging.getLogger(__name__)

MAX_IDLE_PER_DEVICE = 4
MAX_IDLE_TOTAL = 256
IDLE_TTL_SECONDS = 30.0
PRUNE_INTERVAL_SECONDS = 10.0

# Failures that mean the transport is unusable (as opposed to the router rejecting a command)
TRANSPORT_ERRORS = (RouterOsApiConnectionError, OSError, EOFError)


def device_pool_key(device) -> tuple:
    """Identity of a session: the device plus everything that went into opening it."""
    secret = (device.api_password or "").encode()
    return (
        device.id, device.host, device.api_port, device.api_user,
        hashlib.sha256(secret).hexdigest()[:16], bool(device.api_ssl), bool(device.api_ssl_verify),
    )


def _close(connection) -> None:
    try:
        connection.disconnect()
    except Exception:  # noqa: BLE001 - closing a dead socket must never raise
        pass


class RouterOSSessionPool:
    def __init__(
        self,
        max_idle_per_device: int = MAX_IDLE_PER_DEVICE,
        max_idle_total: int = MAX_IDLE_TOTAL,
        idle_ttl: float = IDLE_TTL_SECONDS,
        clock: Callable[[], float] = time.monotonic,
    ):
        self.max_idle_per_device = max_idle_per_device
        self.max_idle_total = max_idle_total
        self.idle_ttl = idle_ttl
        self._clock = clock
        self._lock = threading.Lock()
        self._idle: dict[Hashable, deque] = defaultdict(deque)  # key -> deque[(connection, idle_since)]
        self._idle_count = 0
        self.stats = {"reused": 0, "opened": 0, "retried": 0, "discarded": 0}
        self._task: asyncio.Task | None = None

    # -- checkout / checkin -------------------------------------------------

    def _take_idle(self, key: Hashable):
        """Most recently used live session for `key`, or None. Expired ones are closed."""
        expired = []
        found = None
        with self._lock:
            entries = self._idle.get(key)
            now = self._clock()
            while entries:
                connection, idle_since = entries.pop()  # newest first: likeliest to be alive
                self._idle_count -= 1
                if now - idle_since <= self.idle_ttl and getattr(connection, "connected", True):
                    found = connection
                    break
                expired.append(connection)
            if entries is not None and not entries:
                self._idle.pop(key, None)
        for connection in expired:
            _close(connection)
        return found

    def _give_back(self, key: Hashable, connection) -> None:
        if not getattr(connection, "connected", True):
            return
        with self._lock:
            entries = self._idle[key]
            if len(entries) >= self.max_idle_per_device or self._idle_count >= self.max_idle_total:
                keep = False
            else:
                entries.append((connection, self._clock()))
                self._idle_count += 1
                keep = True
            if not entries:
                self._idle.pop(key, None)
        if not keep:
            _close(connection)

    def _discard(self, connection) -> None:
        self.stats["discarded"] += 1
        _close(connection)

    # -- public API ---------------------------------------------------------

    def run_read(self, key: Hashable, factory: Callable[[], Any], fn: Callable[[Any], Any]) -> Any:
        """Run `fn(api)` on a pooled session and return its result. Blocking: call in a thread.

        `fn` must be an idempotent read, because it runs twice when a reused session turns
        out to be dead. `factory` returns a new, not yet connected, RouterOsApiPool.
        """
        connection = self._take_idle(key)
        reused = connection is not None
        if reused:
            self.stats["reused"] += 1
        else:
            connection = factory()
            self.stats["opened"] += 1

        try:
            result = fn(connection.get_api())
        except RouterOsApiCommunicationError:
            # The router answered with an error: the session itself is fine
            self._give_back(key, connection)
            raise
        except TRANSPORT_ERRORS:
            self._discard(connection)
            if not reused:
                raise
            # Stale idle session: one retry on a fresh one
            self.stats["retried"] += 1
            self.stats["opened"] += 1
            connection = factory()
            try:
                result = fn(connection.get_api())
            except RouterOsApiCommunicationError:
                self._give_back(key, connection)
                raise
            except BaseException:
                self._discard(connection)
                raise
        except BaseException:
            self._discard(connection)
            raise

        self._give_back(key, connection)
        return result

    def prune(self) -> int:
        """Close sessions idle longer than the TTL. Returns how many were closed."""
        expired = []
        with self._lock:
            now = self._clock()
            for key in list(self._idle):
                entries = self._idle[key]
                while entries and now - entries[0][1] > self.idle_ttl:  # oldest are on the left
                    expired.append(entries.popleft()[0])
                    self._idle_count -= 1
                if not entries:
                    del self._idle[key]
        for connection in expired:
            _close(connection)
        return len(expired)

    def close_all(self) -> None:
        with self._lock:
            connections = [c for entries in self._idle.values() for c, _ in entries]
            self._idle.clear()
            self._idle_count = 0
        for connection in connections:
            _close(connection)

    @property
    def idle_count(self) -> int:
        return self._idle_count

    # -- background pruning -------------------------------------------------

    async def _prune_loop(self) -> None:
        while True:
            await asyncio.sleep(PRUNE_INTERVAL_SECONDS)
            try:
                self.prune()
            except Exception:  # noqa: BLE001
                logger.exception("RouterOS session pool prune failed")

    async def start(self) -> None:
        if self._task is None:
            self._task = asyncio.create_task(self._prune_loop())

    async def stop(self) -> None:
        if self._task is not None:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None
        self.close_all()
        logger.info(f"RouterOS session pool closed ({self.stats})")


routeros_pool = RouterOSSessionPool()
