from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select

from app.config import get_settings
from app.api import auth, devices, terminal, users
from app.database import async_session_maker, engine, Base
from app.models import User, UserRole
from app.core.security import get_password_hash

settings = get_settings()


async def create_default_admin():
    """Create default superuser if no users exist."""
    async with async_session_maker() as session:
        result = await session.execute(select(User).limit(1))
        if result.scalar_one_or_none() is None:
            admin_user = User(
                username="admin",
                email="admin@rosctl.local",
                password_hash=get_password_hash("admin"),
                role=UserRole.SUPERUSER.value,
                is_active=True,
            )
            session.add(admin_user)
            await session.commit()
            print("Default superuser created (admin/admin)")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    await create_default_admin()
    yield
    # Shutdown
    await engine.dispose()


app = FastAPI(
    title="rosctl",
    description="RouterOS fleet management controller",
    version="0.1.0",
    lifespan=lifespan,
)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include routers
app.include_router(auth.router, prefix="/api/v1/auth", tags=["auth"])
app.include_router(users.router, prefix="/api/v1/users", tags=["users"])
app.include_router(devices.router, prefix="/api/v1/devices", tags=["devices"])
app.include_router(terminal.router, prefix="/api/v1", tags=["terminal"])


@app.get("/")
async def root():
    return {"message": "rosctl API", "version": "0.1.0"}


@app.get("/health")
async def health():
    return {"status": "healthy"}
