from contextlib import asynccontextmanager
import logging
import os
import sys

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import Response

# Configure logging - output to both stdout and a rotating file (50 MB x 5; the
# previous unbounded FileHandler produced multi-GB logs at DEBUG level)
from logging.handlers import RotatingFileHandler

log_format = "%(asctime)s [%(levelname)s] %(name)s: %(message)s"
logging.basicConfig(
    level=logging.INFO,
    format=log_format,
    handlers=[
        logging.StreamHandler(sys.stdout),
        RotatingFileHandler("rosctl.log", mode="a", maxBytes=50 * 1024 * 1024, backupCount=5, encoding="utf-8"),
    ],
)
# App modules follow LOG_LEVEL (default INFO); DEBUG also enables SQL echo via config
logging.getLogger("app").setLevel(os.environ.get("LOG_LEVEL", "INFO").upper())
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select

from app.config import get_settings
from app.api import auth, devices, terminal, users, enrollment, settings as settings_router, agent, backups, firmware, credentials, sites, staging, mac_vendor, permission_sets, romon, wifi, kea, oob, switch, router_view, uplink_traffic, search, units, calls, tickets
from app.core.device_roles import backfill_roles, remap_netbox_roles
from app.core.mac_vendor import load_oui_database, download_oui_database, OUI_FILE
from app.database import async_session_maker, engine, Base
from app.models import User, UserRole
from app.models.permission_set import PermissionSet
from app.core.security import get_password_hash
from app.core.mqtt_client import mqtt_client
from app.core.mqtt_handlers import register_handlers
from app.core.health_scheduler import health_scheduler
from app.core.netbox_scheduler import netbox_scheduler
from app.core.calls_sync import justcall_scheduler
from app.core.tickets_sync import ticket_scheduler
from app.core.kea_scheduler import kea_scheduler
from app.core.wifi_scheduler import wifi_scheduler
from app.core.oob_usage import oob_usage_scheduler
from app.core.uplink_traffic import uplink_traffic_scheduler
from app.core.routeros_pool import routeros_pool
from app.core.transports import transports
from app.core.rate_limiter import limiter, ws_rate_limiter

config = get_settings()
logger = logging.getLogger(__name__)


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Middleware to add security headers to all responses."""

    async def dispatch(self, request: Request, call_next) -> Response:
        response = await call_next(request)

        # Prevent clickjacking
        response.headers["X-Frame-Options"] = "DENY"

        # Prevent MIME type sniffing
        response.headers["X-Content-Type-Options"] = "nosniff"

        # XSS protection (legacy, but still useful for older browsers)
        response.headers["X-XSS-Protection"] = "1; mode=block"

        # Control referrer information
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"

        # Prevent caching of sensitive data
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
            response.headers["Pragma"] = "no-cache"

        return response


# Maximum request body size (10MB) - prevents large payload DoS attacks
MAX_REQUEST_BODY_SIZE = 10 * 1024 * 1024  # 10MB


class RequestSizeLimitMiddleware(BaseHTTPMiddleware):
    """Middleware to limit request body size to prevent DoS attacks."""

    async def dispatch(self, request: Request, call_next) -> Response:
        # Check Content-Length header if present
        content_length = request.headers.get("content-length")
        if content_length:
            try:
                if int(content_length) > MAX_REQUEST_BODY_SIZE:
                    return JSONResponse(
                        status_code=413,
                        content={"detail": f"Request body too large. Maximum size is {MAX_REQUEST_BODY_SIZE // (1024*1024)}MB"}
                    )
            except ValueError:
                pass  # Invalid content-length header, let it through

        return await call_next(request)


async def create_default_admin():
    """Create default superuser if no users exist.

    The admin password is determined by:
    1. ADMIN_PASSWORD environment variable (recommended for production)
    2. admin_password setting in config
    3. Auto-generated secure random password (printed to console)
    """
    import secrets

    async with async_session_maker() as session:
        result = await session.execute(select(User).limit(1))
        if result.scalar_one_or_none() is None:
            # Determine password: env var > config > random
            admin_password = config.admin_password
            password_source = "config"

            if not admin_password:
                # Generate a secure random password
                admin_password = secrets.token_urlsafe(16)
                password_source = "generated"

            # Find or note the Superuser permission set (created by migration 019)
            ps_result = await session.execute(
                select(PermissionSet).where(PermissionSet.name == "Superuser")
            )
            superuser_ps = ps_result.scalar_one_or_none()

            admin_user = User(
                username="admin",
                email="admin@rosctl.local",
                password_hash=get_password_hash(admin_password),
                role=UserRole.SUPERUSER.value,
                is_active=True,
                permission_set_id=superuser_ps.id if superuser_ps else None,
            )
            session.add(admin_user)
            await session.commit()

            if password_source == "generated":
                print("=" * 60)
                print("⚠️  SECURITY: Default admin user created with random password")
                print(f"   Username: admin")
                print(f"   Password: {admin_password}")
                print("")
                print("   IMPORTANT: Save this password now! It will not be shown again.")
                print("   To set a custom password, use ADMIN_PASSWORD env var.")
                print("=" * 60)
            else:
                print(f"Default superuser created (admin) - password from {password_source}")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    await create_default_admin()

    # Classify devices that predate the role feature (idempotent, cheap)
    try:
        backfilled = await backfill_roles(async_session_maker)
        if backfilled:
            logger.info(f"Inferred roles for {backfilled} device(s) without a role")
    except Exception as e:  # noqa: BLE001 - never block startup on a best-effort classification
        logger.warning(f"Role backfill skipped: {type(e).__name__}: {e}")

    # Apply the current role patterns to NetBox-classified devices, so a class added in an
    # upgrade (e.g. `oob`) takes effect at once instead of at the next NetBox sync
    try:
        remapped = await remap_netbox_roles(async_session_maker)
        if remapped:
            logger.info(f"Re-classified {remapped} NetBox device(s) with the current role mapping")
    except Exception as e:  # noqa: BLE001
        logger.warning(f"Role re-classification skipped: {type(e).__name__}: {e}")

    # Register MQTT handlers and start client
    register_handlers(mqtt_client)
    # Agent connection methods can be switched off in Settings; honour that from the first second
    try:
        await transports.load(async_session_maker)
    except Exception as e:  # noqa: BLE001 - fall back to the defaults rather than fail startup
        logger.warning(f"Could not load agent connection settings: {type(e).__name__}: {e}")
    if transports.mqtt_agent_enabled:
        await mqtt_client.start()
        logger.info("MQTT client started")
    else:
        logger.info("MQTT agent connections are disabled in Settings: broker client not started")
    if not transports.container_agent_enabled:
        logger.info("Container agent connections are disabled in Settings")

    # Start health check scheduler
    await health_scheduler.start()
    logger.info("Health check scheduler started")

    # Start NetBox sync scheduler
    await netbox_scheduler.start()
    await justcall_scheduler.start()
    await ticket_scheduler.start()
    await kea_scheduler.start()
    await wifi_scheduler.start()
    await oob_usage_scheduler.start()
    await uplink_traffic_scheduler.start()
    logger.info("NetBox and Kea schedulers started")

    # Load OUI database for MAC vendor lookup
    if not OUI_FILE.exists():
        logger.info("OUI database not found, downloading...")
        await download_oui_database()
    else:
        load_oui_database()
    logger.info("OUI database loaded")

    # Start WebSocket rate limiter cleanup task
    ws_rate_limiter.start_cleanup_task()
    logger.info("WebSocket rate limiter started")

    await routeros_pool.start()

    yield

    # Shutdown
    await routeros_pool.stop()
    ws_rate_limiter.stop_cleanup_task()
    logger.info("WebSocket rate limiter stopped")
    await netbox_scheduler.stop()
    await justcall_scheduler.stop()
    await ticket_scheduler.stop()
    await kea_scheduler.stop()
    await wifi_scheduler.stop()
    await oob_usage_scheduler.stop()
    await uplink_traffic_scheduler.stop()
    logger.info("NetBox and Kea schedulers stopped")
    await health_scheduler.stop()
    logger.info("Health check scheduler stopped")
    await mqtt_client.stop()
    logger.info("MQTT client stopped")
    await engine.dispose()


app = FastAPI(
    title="rosctl",
    description="RouterOS fleet management controller",
    version="0.1.0",
    lifespan=lifespan,
)

# Rate limiting
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# Security headers middleware
app.add_middleware(SecurityHeadersMiddleware)

# Request size limit middleware - prevents large payload DoS attacks
app.add_middleware(RequestSizeLimitMiddleware)

# CORS middleware - tightened from allow_methods/headers=["*"]
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.cors_origins_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=[
        "Authorization",
        "Content-Type",
        "Accept",
        "Origin",
        "X-Requested-With",
    ],
)

# Include routers
app.include_router(auth.router, prefix="/api/v1/auth", tags=["auth"])
app.include_router(users.router, prefix="/api/v1/users", tags=["users"])
app.include_router(devices.router, prefix="/api/v1/devices", tags=["devices"])
app.include_router(terminal.router, prefix="/api/v1", tags=["terminal"])
app.include_router(enrollment.router, prefix="/api/v1/enrollment", tags=["enrollment"])
app.include_router(settings_router.router, prefix="/api/v1/settings", tags=["settings"])
app.include_router(agent.router, prefix="/api/v1/agent", tags=["agent"])
app.include_router(backups.router, prefix="/api/v1", tags=["backups"])
app.include_router(firmware.router, prefix="/api/v1/firmware", tags=["firmware"])
app.include_router(credentials.router, prefix="/api/v1/credentials", tags=["credentials"])
app.include_router(sites.router, prefix="/api/v1/sites", tags=["sites"])
app.include_router(staging.router, prefix="/api/v1/devices", tags=["staging"])
app.include_router(mac_vendor.router, prefix="/api/v1", tags=["mac-vendor"])
app.include_router(permission_sets.router, prefix="/api/v1/permission-sets", tags=["permission-sets"])
app.include_router(romon.router, prefix="/api/v1", tags=["romon"])
app.include_router(wifi.router, prefix="/api/v1", tags=["wifi"])
app.include_router(oob.router, prefix="/api/v1", tags=["oob"])
app.include_router(switch.router, prefix="/api/v1", tags=["switch"])
app.include_router(router_view.router, prefix="/api/v1", tags=["router"])
app.include_router(uplink_traffic.router, prefix="/api/v1", tags=["uplink-traffic"])
app.include_router(search.router, prefix="/api/v1", tags=["search"])
app.include_router(units.router, prefix="/api/v1", tags=["units"])
app.include_router(calls.router, prefix="/api/v1", tags=["calls"])
app.include_router(tickets.router, prefix="/api/v1", tags=["tickets"])
app.include_router(kea.router, prefix="/api/v1/kea", tags=["kea"])


@app.get("/")
async def root():
    return {"message": "rosctl API", "version": os.environ.get("BUILD_VERSION", "dev")}


@app.get("/health")
async def health():
    return {"status": "healthy"}


@app.get("/api/v1/version")
async def version():
    return {
        "version": os.environ.get("BUILD_VERSION", "dev"),
        "commit": os.environ.get("GIT_COMMIT", "unknown"),
    }
