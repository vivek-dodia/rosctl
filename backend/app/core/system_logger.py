"""
System logger for capturing internal events to database.
Writes to both Python logger (console/file) and database.
"""
import logging
import traceback
from typing import Any

from app.database import async_session_maker
from app.models.system_log import SystemLog

logger = logging.getLogger(__name__)


class SystemLogger:
    """
    Async system logger that writes to both Python logging and database.

    Usage:
        from app.core.system_logger import system_logger

        await system_logger.info(
            category="health_check",
            message="Device went offline",
            details={"host": "192.168.1.1"},
            device_id=1
        )
    """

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

        # Write to database
        try:
            async with async_session_maker() as session:
                log_entry = SystemLog(
                    level=level,
                    category=category,
                    message=message,
                    details=details,
                    device_id=device_id,
                    user_id=user_id,
                )
                session.add(log_entry)
                await session.commit()
        except Exception as e:
            # Don't let database errors break the application
            logger.warning(f"Failed to write system log to database: {e}")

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
