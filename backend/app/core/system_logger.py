"""
System logger for capturing internal events to database.
Writes to both Python logger (console/file) and database.
Batches DB writes to reduce overhead.
"""
import asyncio
import logging
import traceback
from typing import Any

from app.database import async_session_maker
from app.models.system_log import SystemLog

logger = logging.getLogger(__name__)

# Batch configuration
BATCH_SIZE = 50
FLUSH_INTERVAL = 5.0  # seconds


class SystemLogger:
    """
    Async system logger that writes to both Python logging and database.
    Buffers log entries and flushes to DB periodically or when buffer is full.

    Usage:
        from app.core.system_logger import system_logger

        await system_logger.info(
            category="health_check",
            message="Device went offline",
            details={"host": "192.168.1.1"},
            device_id=1
        )
    """

    def __init__(self):
        self._buffer: list[dict] = []
        self._lock = asyncio.Lock()
        self._flush_task: asyncio.Task | None = None

    def _ensure_flush_task(self):
        """Start the periodic flush task if not already running."""
        if self._flush_task is None or self._flush_task.done():
            try:
                loop = asyncio.get_running_loop()
                self._flush_task = loop.create_task(self._periodic_flush())
            except RuntimeError:
                pass

    async def _periodic_flush(self):
        """Periodically flush buffered log entries to the database."""
        while True:
            try:
                await asyncio.sleep(FLUSH_INTERVAL)
                await self.flush()
            except asyncio.CancelledError:
                # Final flush on shutdown
                await self.flush()
                break
            except Exception as e:
                logger.warning(f"Periodic log flush error: {e}")

    async def flush(self):
        """Flush all buffered log entries to the database."""
        async with self._lock:
            if not self._buffer:
                return
            entries = self._buffer.copy()
            self._buffer.clear()

        if not entries:
            return

        try:
            async with async_session_maker() as session:
                for entry in entries:
                    log_entry = SystemLog(
                        level=entry["level"],
                        category=entry["category"],
                        message=entry["message"],
                        details=entry.get("details"),
                        device_id=entry.get("device_id"),
                        user_id=entry.get("user_id"),
                    )
                    session.add(log_entry)
                await session.commit()
        except Exception as e:
            logger.warning(f"Failed to flush {len(entries)} system logs to database: {e}")

    async def _log(
        self,
        level: str,
        category: str,
        message: str,
        details: dict[str, Any] | None = None,
        device_id: int | None = None,
        user_id: int | None = None,
    ) -> None:
        """Internal logging method that writes to both Python logger and database."""
        # Map level to Python logging level
        py_levels = {
            "debug": logging.DEBUG,
            "info": logging.INFO,
            "warning": logging.WARNING,
            "error": logging.ERROR,
            "critical": logging.CRITICAL,
        }
        py_level = py_levels.get(level, logging.INFO)

        # Build log message with context
        log_context = f"[{category}]"
        if device_id:
            log_context += f" device_id={device_id}"
        if user_id:
            log_context += f" user_id={user_id}"

        full_message = f"{log_context} {message}"

        # Log to Python logger (console/file)
        logger.log(py_level, full_message)

        # Buffer for database write
        entry = {
            "level": level,
            "category": category,
            "message": message,
            "details": details,
            "device_id": device_id,
            "user_id": user_id,
        }

        self._ensure_flush_task()

        async with self._lock:
            self._buffer.append(entry)
            should_flush = len(self._buffer) >= BATCH_SIZE

        if should_flush:
            await self.flush()

    async def debug(
        self,
        category: str,
        message: str,
        details: dict[str, Any] | None = None,
        device_id: int | None = None,
        user_id: int | None = None,
    ) -> None:
        """Log debug level message."""
        await self._log("debug", category, message, details, device_id, user_id)

    async def info(
        self,
        category: str,
        message: str,
        details: dict[str, Any] | None = None,
        device_id: int | None = None,
        user_id: int | None = None,
    ) -> None:
        """Log info level message."""
        await self._log("info", category, message, details, device_id, user_id)

    async def warning(
        self,
        category: str,
        message: str,
        details: dict[str, Any] | None = None,
        device_id: int | None = None,
        user_id: int | None = None,
    ) -> None:
        """Log warning level message."""
        await self._log("warning", category, message, details, device_id, user_id)

    async def error(
        self,
        category: str,
        message: str,
        details: dict[str, Any] | None = None,
        device_id: int | None = None,
        user_id: int | None = None,
        exc_info: bool = False,
    ) -> None:
        """Log error level message. Optionally include exception traceback."""
        if exc_info:
            details = details or {}
            details["traceback"] = traceback.format_exc()
        await self._log("error", category, message, details, device_id, user_id)

    async def critical(
        self,
        category: str,
        message: str,
        details: dict[str, Any] | None = None,
        device_id: int | None = None,
        user_id: int | None = None,
        exc_info: bool = False,
    ) -> None:
        """Log critical level message. Optionally include exception traceback."""
        if exc_info:
            details = details or {}
            details["traceback"] = traceback.format_exc()
        await self._log("critical", category, message, details, device_id, user_id)


# Singleton instance
system_logger = SystemLogger()
