"""Rate limiting configuration for API endpoints."""
import asyncio
import logging
import time
import weakref
from collections import defaultdict
from typing import NamedTuple

from fastapi import WebSocket
from starlette.websockets import WebSocketState
from slowapi import Limiter
from slowapi.util import get_remote_address

logger = logging.getLogger(__name__)

# Create limiter instance using client IP as key
limiter = Limiter(key_func=get_remote_address)

# Rate limit configurations
RATE_LIMITS = {
    # Auth endpoints - stricter limits to prevent brute force
    "login": "5/minute",
    # Unauthenticated enrollment-key check: slow enough to make guessing keys pointless
    "enrollment_validate": "10/minute",

    # Device operations - higher limits for dashboard usage
    # Each section makes API calls, and auto-refresh runs every 5-15 seconds
    "device_command": "300/minute",
    "device_create": "10/minute",
    "device_test": "30/minute",

    # Destructive operations - strict limits to prevent accidental/malicious data loss
    "delete": "10/minute",

    # General API - relaxed limits
    "default": "100/minute",
}


class ConnectionAttempt(NamedTuple):
    """Record of a connection attempt."""
    timestamp: float  # Unix timestamp
    accepted: bool


class WebSocketRateLimiter:
    """
    Rate limiter for WebSocket connections.

    Tracks connection attempts per IP address and enforces limits on:
    - Connection attempts per time window
    - Concurrent connections per IP
    """

    # Hard cap on tracked IPs to prevent unbounded growth from scanners/bots
    MAX_TRACKED_IPS = 10_000

    def __init__(
        self,
        max_connections_per_minute: int = 30,
        max_concurrent_per_ip: int = 10,
        cleanup_interval_seconds: int = 60,
    ):
        self.max_connections_per_minute = max_connections_per_minute
        self.max_concurrent_per_ip = max_concurrent_per_ip
        self.cleanup_interval = cleanup_interval_seconds

        # Track connection attempts: IP -> list of float timestamps
        self._attempts: dict[str, list[float]] = defaultdict(list)
        # Track active connections: IP -> the WebSocket objects admitted for it.
        # Held weakly and filtered by connection state, so a handler that returns early
        # (auth failure, unknown device, ...) without calling connection_closed() cannot
        # leak a slot and eventually lock the IP out.
        self._active: dict[str, weakref.WeakSet] = defaultdict(weakref.WeakSet)
        # Lock for thread-safe operations
        self._lock = asyncio.Lock()
        # Cleanup task
        self._cleanup_task: asyncio.Task | None = None

    def _get_client_ip(self, websocket: WebSocket) -> str:
        """Extract client IP from WebSocket connection."""
        # Check for forwarded headers (reverse proxy)
        forwarded = websocket.headers.get("x-forwarded-for")
        if forwarded:
            # Take the first IP in the chain (original client)
            return forwarded.split(",")[0].strip()

        real_ip = websocket.headers.get("x-real-ip")
        if real_ip:
            return real_ip.strip()

        # Fall back to direct client IP
        if websocket.client:
            return websocket.client.host
        return "unknown"

    async def check_rate_limit(self, websocket: WebSocket) -> tuple[bool, str]:
        """
        Check if a WebSocket connection should be allowed.

        Returns:
            tuple: (allowed: bool, reason: str)
        """
        ip = self._get_client_ip(websocket)
        now = time.time()
        window_start = now - 60  # 1 minute window

        async with self._lock:
            # Evict stale IPs if we exceed the tracking cap
            if len(self._attempts) > self.MAX_TRACKED_IPS:
                stale = [
                    k for k, v in self._attempts.items()
                    if not v or v[-1] <= window_start
                ]
                for k in stale:
                    del self._attempts[k]

            # Clean old attempts for this IP
            self._attempts[ip] = [
                ts for ts in self._attempts[ip]
                if ts > window_start
            ]

            # Check concurrent connections (only sockets that are still open count)
            active_count = self._live_count(ip)
            if active_count >= self.max_concurrent_per_ip:
                logger.warning(
                    f"WebSocket rate limit: too many concurrent connections from {ip} "
                    f"({active_count}/{self.max_concurrent_per_ip})"
                )
                return False, "Too many concurrent connections"

            # Check connection attempts per minute
            if len(self._attempts[ip]) >= self.max_connections_per_minute:
                logger.warning(
                    f"WebSocket rate limit: too many connection attempts from {ip} "
                    f"({len(self._attempts[ip])}/{self.max_connections_per_minute}/min)"
                )
                return False, "Too many connection attempts"

            # Record this attempt and the admitted socket
            self._attempts[ip].append(now)
            self._active[ip].add(websocket)

            return True, "OK"

    @staticmethod
    def _is_open(websocket: WebSocket) -> bool:
        return (
            websocket.client_state != WebSocketState.DISCONNECTED
            and websocket.application_state != WebSocketState.DISCONNECTED
        )

    def _live_count(self, ip: str) -> int:
        """Number of admitted sockets for an IP that are still open; prunes closed ones."""
        sockets = self._active.get(ip)
        if not sockets:
            return 0
        for ws in list(sockets):
            if not self._is_open(ws):
                sockets.discard(ws)
        return len(sockets)

    async def connection_closed(self, websocket: WebSocket):
        """Called when a WebSocket connection is closed (handlers call this in their finally)."""
        ip = self._get_client_ip(websocket)

        async with self._lock:
            sockets = self._active.get(ip)
            if sockets is not None:
                sockets.discard(websocket)
                if not sockets:
                    del self._active[ip]

    async def _cleanup_loop(self):
        """Periodically clean up old connection attempt records."""
        while True:
            try:
                await asyncio.sleep(self.cleanup_interval)
                now = time.time()
                window_start = now - 60

                async with self._lock:
                    # Clean old attempts
                    for ip in list(self._attempts.keys()):
                        self._attempts[ip] = [
                            ts for ts in self._attempts[ip]
                            if ts > window_start
                        ]
                        # Remove empty entries
                        if not self._attempts[ip]:
                            del self._attempts[ip]

                    # Drop closed sockets and empty IPs
                    for ip in list(self._active.keys()):
                        if self._live_count(ip) == 0:
                            self._active.pop(ip, None)

            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.error(f"WebSocket rate limiter cleanup error: {e}")

    def start_cleanup_task(self):
        """Start the background cleanup task."""
        if self._cleanup_task is None or self._cleanup_task.done():
            self._cleanup_task = asyncio.create_task(self._cleanup_loop())

    def stop_cleanup_task(self):
        """Stop the background cleanup task."""
        if self._cleanup_task and not self._cleanup_task.done():
            self._cleanup_task.cancel()

    def get_stats(self) -> dict:
        """Get current rate limiter statistics."""
        return {
            "tracked_ips": len(self._attempts),
            "active_connections": {ip: self._live_count(ip) for ip in list(self._active.keys())},
            "recent_attempts": {ip: len(attempts) for ip, attempts in self._attempts.items()},
        }


# Global WebSocket rate limiter instance
ws_rate_limiter = WebSocketRateLimiter(
    max_connections_per_minute=30,  # Max 30 new connections per IP per minute
    max_concurrent_per_ip=10,       # Max 10 concurrent connections per IP
)
