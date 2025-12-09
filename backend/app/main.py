from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.api import auth, devices, terminal

settings = get_settings()


app = FastAPI(
    title="rosctl",
    description="RouterOS fleet management controller",
    version="0.1.0",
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
app.include_router(devices.router, prefix="/api/v1/devices", tags=["devices"])
app.include_router(terminal.router, prefix="/api/v1", tags=["terminal"])


@app.get("/")
async def root():
    return {"message": "rosctl API", "version": "0.1.0"}


@app.get("/health")
async def health():
    return {"status": "healthy"}
