"""Background health check scheduler for device monitoring."""
import asyncio
import logging
import platform
import time
from datetime import datetime, timezone, timedelta

from sqlalchemy import select, delete

from app.database import async_session_maker
from app.models import Device, SystemLog
from app.core.snmp_client import snmp_check
from app.core.security import decrypt_credential
from app.core.system_logger import system_logger

logger = logging.getLogger(__name__)


async def ping_check(host: str, timeout: float = 3.0) -> bool:
    """
    Perform a simple ping check on a host.

    Args:
        host: Target hostname or IP
        timeout: Timeout in seconds

    Returns:
        True if host responds to ping, False otherwise
    """
    try:
        # Platform-specific ping command
        if platform.system().lower() == "windows":
            cmd = ["ping", "-n", "1", "-w", str(int(timeout * 1000)), host]
        else:
            cmd = ["ping", "-c", "1", "-W", str(int(timeout)), host]

        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.DEVNULL,
        )

        try:
            await asyncio.wait_for(proc.wait(), timeout=timeout + 1)
            return proc.returncode == 0
        except asyncio.TimeoutError:
            proc.kill()
            await proc.wait()  # Reap zombie process and close pipes
            return False

    except Exception as e:
        logger.debug(f"Ping check failed for {host}: {e}")
        return False


# Default settings (also defined in settings.py, but needed here for fallback)
DEFAULT_HEALTH_CHECK_INTERVAL = 5  # minutes (for SNMP checks)
DEFAULT_AGENT_TIMEOUT = 2  # minutes
PING_CHECK_INTERVAL = 30  # seconds: the loop tick; each device is pinged at its role's cadence below

# Ping cadence per device role (seconds) and consecutive failures before "offline". Core gear is
# watched closely; hundreds of APs/CPEs are not worth a ping every 30 s and would only flap.
# Overridable through the health_ping_interval_<role> settings. Unknown role → router tier.
ROLE_PING_INTERVALS: dict[str, int] = {"router": 30, "switch": 60, "ap": 120, "cpe": 300, "oob": 120, "other": 120}
ROLE_FAILURE_THRESHOLDS: dict[str, int] = {"router": 3, "switch": 3, "ap": 2, "cpe": 2, "oob": 3, "other": 3}
ROLE_SETTING_KEYS: dict[str, str] = {role: f"health_ping_interval_{role}" for role in ROLE_PING_INTERVALS}

# Concurrency limit for parallel health checks
HEALTH_CHECK_CONCURRENCY = 20

# Settings cache TTL in seconds
SETTINGS_CACHE_TTL = 60


async def get_setting_value(session, key: str, default: str = "") -> str:
    """Get a setting value from the database."""
    from app.models import SystemSettings
    result = await session.execute(
        select(SystemSettings).where(SystemSettings.key == key)
    )
    setting = result.scalar_one_or_none()
    return setting.value if setting else default


class HealthCheckScheduler:
    """Background scheduler for periodic device health checks."""

    # Consecutive failures before "offline" are per role: see ROLE_FAILURE_THRESHOLDS / failure_threshold_for
    # Run log cleanup once per hour (360 iterations at 10 second interval)
    LOG_CLEANUP_INTERVAL = 360

    def __init__(self):
        self._task: asyncio.Task | None = None
        self._running = False
        self._snmp_check_counter = 0  # Track iterations for SNMP checks
        self._log_cleanup_counter = 0  # Track iterations for log cleanup
        self._failure_counts: dict[int, int] = {}  # device_id -> consecutive failure count
        self._next_ping: dict[int, float] = {}  # device_id -> monotonic time the next ping is due
        self._semaphore = asyncio.Semaphore(HEALTH_CHECK_CONCURRENCY)
        # Settings cache
        self._settings_cache: dict[str, str] = {}
        self._settings_cache_time: float = 0

    async def start(self):
        """Start the background health check loop."""
        if self._running:
            logger.warning("Health check scheduler already running")
            return

        self._running = True
        self._task = asyncio.create_task(self._run_loop())
        logger.info("Health check scheduler started")

    async def stop(self):
        """Stop the health check loop."""
        self._running = False
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
        logger.info("Health check scheduler stopped")

    async def _get_cached_settings(self, session) -> dict[str, str]:
        """Get settings from cache or DB, with 60-second TTL."""
        now = time.monotonic()
        if self._settings_cache and (now - self._settings_cache_time) < SETTINGS_CACHE_TTL:
            return self._settings_cache

        keys = [
            "health_check_interval", "agent_timeout_threshold",
            *ROLE_SETTING_KEYS.values(),
            "snmp_enabled", "snmp_version", "snmp_community", "snmp_port",
            "system_log_retention_days",
        ]
        cache = {}
        for key in keys:
            cache[key] = await get_setting_value(session, key, "")
        self._settings_cache = cache
        self._settings_cache_time = now
        return cache

    def invalidate_settings_cache(self):
        """Invalidate the settings cache (call on settings update)."""
        self._settings_cache_time = 0

    async def _run_loop(self):
        """Main loop - runs ping checks every 10 seconds, SNMP at configured interval."""
        # Initial delay to let the app fully start
        await asyncio.sleep(10)

        while self._running:
            try:
                # Get settings from cache
                snmp_interval_minutes = DEFAULT_HEALTH_CHECK_INTERVAL
                try:
                    async with async_session_maker() as session:
                        settings = await self._get_cached_settings(session)
                        interval_str = settings.get("health_check_interval", str(DEFAULT_HEALTH_CHECK_INTERVAL))
                        snmp_interval_minutes = int(interval_str) if interval_str.isdigit() else DEFAULT_HEALTH_CHECK_INTERVAL
                except Exception:
                    pass

                # Calculate how many ping iterations before running SNMP
                # e.g., 5 minutes / 10 seconds = 30 iterations
                snmp_iteration_threshold = (snmp_interval_minutes * 60) // PING_CHECK_INTERVAL

                # Check if this iteration should include SNMP checks
                run_snmp = self._snmp_check_counter >= snmp_iteration_threshold
                if run_snmp:
                    self._snmp_check_counter = 0

                await self._perform_health_checks(include_snmp=run_snmp)
                self._snmp_check_counter += 1

                # Run log cleanup hourly in a separate task (non-blocking)
                self._log_cleanup_counter += 1
                if self._log_cleanup_counter >= self.LOG_CLEANUP_INTERVAL:
                    self._log_cleanup_counter = 0
                    asyncio.create_task(self._cleanup_old_logs())

            except Exception as e:
                logger.exception(f"Health check error: {e}")

            await asyncio.sleep(PING_CHECK_INTERVAL)

    async def _check_single_device(
        self,
        device: Device,
        include_snmp: bool,
        snmp_enabled: bool,
        global_version: str,
        global_community: str,
        global_port: int,
        agent_timeout_minutes: int,
    ) -> tuple[bool, bool]:
        """Check a single device with semaphore-limited concurrency.

        Returns (was_checked, was_online).
        """
        async with self._semaphore:
            try:
                if device.connection_mode == "agent":
                    was_online = await self._check_agent_device(device, agent_timeout_minutes)
                else:
                    if not device.host:
                        return (False, False)

                    if include_snmp and snmp_enabled and device.snmp_enabled:
                        was_online = await self._check_direct_device_snmp(
                            device, global_version, global_community, global_port
                        )
                    else:
                        was_online = await self._check_direct_device_ping(device)

                return (True, was_online)
            except Exception as e:
                logger.warning(f"Health check failed for device {device.id}: {e}")
                device.status = "unknown"
                return (True, False)

    async def _perform_health_checks(self, include_snmp: bool = False):
        """Check all devices and update their status.

        Args:
            include_snmp: If True, run SNMP checks for devices with SNMP enabled.
                         If False, only run ping checks (faster, every 10 seconds).
        """
        async with async_session_maker() as session:
            # Get cached settings
            settings = await self._get_cached_settings(session)

            # Get global SNMP settings (only needed if include_snmp)
            snmp_enabled = False
            global_version = "v2c"
            global_community = "public"
            global_port = 161

            if include_snmp:
                snmp_enabled = settings.get("snmp_enabled", "false") == "true"
                if snmp_enabled:
                    global_version = settings.get("snmp_version", "") or "v2c"
                    global_community_enc = settings.get("snmp_community", "")
                    global_community = decrypt_credential(global_community_enc) if global_community_enc else "public"
                    global_port_str = settings.get("snmp_port", "") or "161"
                    global_port = int(global_port_str) if global_port_str.isdigit() else 161

            agent_timeout_str = settings.get("agent_timeout_threshold", "") or str(DEFAULT_AGENT_TIMEOUT)
            agent_timeout_minutes = int(agent_timeout_str) if agent_timeout_str.isdigit() else DEFAULT_AGENT_TIMEOUT

            # Get all devices
            result = await session.execute(select(Device))
            devices = result.scalars().all()

            # Prune per-device state for devices no longer in the DB
            active_ids = {d.id for d in devices}
            for did in [did for did in self._failure_counts if did not in active_ids]:
                del self._failure_counts[did]
            for did in [did for did in self._next_ping if did not in active_ids]:
                del self._next_ping[did]

            # Role cadence: a direct device is pinged only when its interval has elapsed. Agent
            # devices are a timestamp comparison, so they are always evaluated; SNMP cycles
            # cover every device regardless.
            now = time.monotonic()
            intervals = self._role_intervals(settings)
            due: list[Device] = []
            for device in devices:
                if device.connection_mode == "agent" or include_snmp:
                    due.append(device)
                    continue
                if self._next_ping.get(device.id, 0.0) <= now:
                    due.append(device)
                    self._next_ping[device.id] = now + intervals.get(device.role or "router", intervals["router"])

            # Run health checks in parallel with semaphore
            tasks = [
                self._check_single_device(
                    device, include_snmp, snmp_enabled,
                    global_version, global_community, global_port,
                    agent_timeout_minutes,
                )
                for device in due
            ]
            results = await asyncio.gather(*tasks)

            checked_count = sum(1 for checked, _ in results if checked)
            online_count = sum(1 for checked, online in results if checked and online)
            offline_count = checked_count - online_count

            await session.commit()

            # Only log when there are devices to check (avoid spam)
            if checked_count > 0 and (include_snmp or offline_count > 0 or logger.isEnabledFor(logging.DEBUG)):
                log_msg = f"Health check: {online_count}/{checked_count} online"
                if include_snmp:
                    log_msg += " (with SNMP)"
                logger.debug(log_msg)

            # Log health check summary to system logs periodically (only for SNMP checks to avoid spam)
            if include_snmp and checked_count > 0:
                await system_logger.info(
                    category="health_check",
                    message=f"Health check completed: {online_count}/{checked_count} devices online",
                    details={
                        "online_count": online_count,
                        "offline_count": offline_count,
                        "total_checked": checked_count,
                        "snmp_enabled": True,
                    },
                )

    @staticmethod
    def _role_intervals(settings: dict[str, str]) -> dict[str, int]:
        """Ping cadence per role: the setting when it is a sane positive integer, else the default."""
        intervals = dict(ROLE_PING_INTERVALS)
        for role, key in ROLE_SETTING_KEYS.items():
            raw = (settings.get(key) or "").strip()
            if raw.isdigit() and int(raw) >= PING_CHECK_INTERVAL:
                intervals[role] = int(raw)
        return intervals

    @staticmethod
    def failure_threshold_for(role: str | None) -> int:
        return ROLE_FAILURE_THRESHOLDS.get(role or "router", ROLE_FAILURE_THRESHOLDS["router"])

    async def _check_agent_device(self, device: Device, timeout_minutes: int) -> bool:
        """
        Check agent device by last_seen timestamp.

        Returns True if device is online.
        """
        if device.last_seen:
            threshold = datetime.now(timezone.utc) - timedelta(minutes=timeout_minutes)
            if device.last_seen < threshold:
                if device.status != "offline":
                    logger.debug(f"Device {device.id} ({device.identity or device.serial}) marked offline (stale heartbeat)")
                    await system_logger.warning(
                        category="health_check",
                        message=f"Device marked offline (no heartbeat for {timeout_minutes} minutes)",
                        details={
                            "identity": device.identity,
                            "serial": device.serial,
                            "last_seen": device.last_seen.isoformat() if device.last_seen else None,
                        },
                        device_id=device.id,
                    )
                device.status = "offline"
                return False
            else:
                device.status = "online"
                return True
        else:
            device.status = "unknown"
            return False

    async def _check_direct_device_ping(self, device: Device) -> bool:
        """
        Check direct device via ping.

        Returns True if device is online.
        Uses consecutive failure tracking to avoid marking offline on single ping failure.
        """
        if not device.host:
            return False

        is_online = await ping_check(device.host, timeout=3.0)

        if is_online:
            # Reset failure counter on success
            self._failure_counts[device.id] = 0
            device.status = "online"
            device.last_seen = datetime.now(timezone.utc)
            return True
        else:
            # Increment failure counter
            self._failure_counts[device.id] = self._failure_counts.get(device.id, 0) + 1
            failure_count = self._failure_counts[device.id]

            # Only mark offline after consecutive failures reach the role's threshold
            threshold = self.failure_threshold_for(device.role)
            if failure_count >= threshold:
                if device.status != "offline":
                    logger.info(f"Device {device.id} ({device.identity or device.host}) marked offline after {failure_count} consecutive failures")
                    await system_logger.warning(
                        category="health_check",
                        message=f"Device marked offline after {failure_count} consecutive ping failures",
                        details={
                            "identity": device.identity,
                            "host": device.host,
                            "failure_count": failure_count,
                        },
                        device_id=device.id,
                    )
                device.status = "offline"
                return False
            else:
                # Keep current status, don't change to offline yet
                logger.debug(f"Device {device.id} ({device.identity or device.host}) ping failed ({failure_count}/{threshold})")
                return device.status == "online"

    async def _check_direct_device_snmp(
        self,
        device: Device,
        global_version: str,
        global_community: str,
        global_port: int
    ) -> bool:
        """
        Check direct device via SNMP.

        Returns True if device is online.
        Uses consecutive failure tracking to avoid marking offline on single check failure.
        """
        if not device.host:
            return False

        # Determine SNMP settings (device-specific or global)
        if device.snmp_use_custom:
            version = device.snmp_version or global_version
            community = decrypt_credential(device.snmp_community) if device.snmp_community else global_community
            port = device.snmp_port or global_port
        else:
            version = global_version
            community = global_community
            port = global_port

        # Perform SNMP check
        result = await snmp_check(
            host=device.host,
            port=port,
            community=community,
            version=version,
            timeout=5.0,
            retries=1,
        )

        if result.success:
            # Reset failure counter on success
            self._failure_counts[device.id] = 0
            device.status = "online"
            device.last_seen = datetime.now(timezone.utc)
            return True
        else:
            # Increment failure counter
            self._failure_counts[device.id] = self._failure_counts.get(device.id, 0) + 1
            failure_count = self._failure_counts[device.id]

            # Only mark offline after consecutive failures reach the role's threshold
            threshold = self.failure_threshold_for(device.role)
            if failure_count >= threshold:
                if device.status != "offline":
                    logger.info(f"Device {device.id} ({device.identity or device.host}) marked offline after {failure_count} SNMP failures: {result.error}")
                    await system_logger.warning(
                        category="health_check",
                        message=f"Device marked offline after {failure_count} SNMP failures",
                        details={
                            "identity": device.identity,
                            "host": device.host,
                            "failure_count": failure_count,
                            "snmp_error": result.error,
                        },
                        device_id=device.id,
                    )
                device.status = "offline"
                return False
            else:
                logger.debug(f"Device {device.id} ({device.identity or device.host}) SNMP failed ({failure_count}/{threshold}): {result.error}")
                return device.status == "online"

    async def _cleanup_old_logs(self):
        """Delete system logs older than the configured retention period."""
        try:
            async with async_session_maker() as session:
                # Get retention days from settings (default: 7)
                retention_str = await get_setting_value(session, "system_log_retention_days", "7")
                retention_days = int(retention_str) if retention_str.isdigit() else 7

                # Calculate cutoff date
                cutoff = datetime.now(timezone.utc) - timedelta(days=retention_days)

                # Delete old logs
                result = await session.execute(
                    delete(SystemLog).where(SystemLog.created_at < cutoff)
                )
                deleted_count = result.rowcount
                await session.commit()

                if deleted_count > 0:
                    logger.info(f"Cleaned up {deleted_count} system logs older than {retention_days} days")
                    await system_logger.info(
                        category="health_check",
                        message=f"Cleaned up {deleted_count} old system logs",
                        details={"retention_days": retention_days, "deleted_count": deleted_count},
                    )
        except Exception as e:
            logger.warning(f"Failed to cleanup old logs: {e}")


# Singleton instance
health_scheduler = HealthCheckScheduler()
