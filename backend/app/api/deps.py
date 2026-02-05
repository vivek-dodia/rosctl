from datetime import datetime, timezone
import logging
from typing import Annotated
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.database import get_db
from app.core.security import decode_access_token
from app.models import User, UserRole
from app.config import get_settings

logger = logging.getLogger(__name__)

# Track if we've already warned about AUTH_DISABLED
_auth_disabled_warned = False

security = HTTPBearer(auto_error=False)


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(security)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> User | None:
    """Get current authenticated user from JWT token.

    If AUTH_DISABLED=true, returns None (allows anonymous access).
    """
    global _auth_disabled_warned
    settings = get_settings()

    # If auth is disabled, allow anonymous access
    if settings.auth_disabled:
        if not _auth_disabled_warned:
            logger.warning(
                "⚠️  SECURITY WARNING: AUTH_DISABLED=true - Authentication is bypassed! "
                "All endpoints are accessible without authentication. "
                "This should ONLY be used for development/testing."
            )
            _auth_disabled_warned = True
        return None

    # If no credentials provided
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = credentials.credentials
    payload = decode_access_token(token)

    if payload is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user_id = payload.get("sub")
    if user_id is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token payload",
            headers={"WWW-Authenticate": "Bearer"},
        )

    result = await db.execute(select(User).where(User.id == int(user_id)))
    user = result.scalar_one_or_none()

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User is inactive",
        )

    # Check if token was issued before password was changed (token revocation)
    iat = payload.get("iat")
    if iat and user.password_changed_at:
        # Convert iat timestamp to datetime
        token_issued_at = datetime.fromtimestamp(iat, tz=timezone.utc)
        if token_issued_at < user.password_changed_at:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Token invalidated due to password change",
                headers={"WWW-Authenticate": "Bearer"},
            )

    return user


async def get_current_superuser(
    current_user: Annotated[User | None, Depends(get_current_user)],
) -> User | None:
    """Get current user and verify they have superuser role.

    If AUTH_DISABLED=true, returns None (allows anonymous access).
    """
    settings = get_settings()
    if settings.auth_disabled:
        return None

    if current_user is None or not current_user.is_superuser:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Superuser access required",
        )
    return current_user


async def get_current_admin_or_above(
    current_user: Annotated[User | None, Depends(get_current_user)],
) -> User | None:
    """Get current user and verify they have admin or superuser role.

    If AUTH_DISABLED=true, returns None (allows anonymous access).
    """
    settings = get_settings()
    if settings.auth_disabled:
        return None

    if current_user is None or not current_user.can_manage_devices:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required",
        )
    return current_user


# Type aliases for cleaner dependency injection
CurrentUser = Annotated[User | None, Depends(get_current_user)]
CurrentSuperuser = Annotated[User | None, Depends(get_current_superuser)]
CurrentAdmin = Annotated[User | None, Depends(get_current_admin_or_above)]
DB = Annotated[AsyncSession, Depends(get_db)]

# Alias for simpler usage in routes
require_admin = get_current_admin_or_above


def require_write_permission(action: str):
    """Dependency factory for checking write permissions.

    Creates a dependency that verifies the current user has the specified
    write permission action. Superusers bypass all checks.

    Usage:
        @router.post("/vlans")
        async def create_vlan(
            current_user: Annotated[User | None, Depends(require_write_permission("vlans:write"))],
            db: DB,
        ):
            ...

    Args:
        action: The permission action to check (e.g., "vlans:write", "terminal")

    Returns:
        A FastAPI dependency function
    """
    async def dependency(
        current_user: Annotated[User | None, Depends(get_current_user)],
    ) -> User | None:
        settings = get_settings()

        # If auth is disabled, allow anonymous access
        if settings.auth_disabled:
            return None

        if current_user is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Not authenticated",
            )

        # Check if user has the required permission
        if not current_user.can_write(action):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Permission denied: {action} required",
            )

        return current_user

    return dependency
