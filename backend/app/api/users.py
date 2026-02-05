from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException, status, Request
from sqlalchemy import select, func

from app.api.deps import DB, CurrentUser, CurrentSuperuser
from app.core.security import get_password_hash
from app.core.rate_limiter import limiter, RATE_LIMITS
from app.core.system_logger import system_logger
from app.models import User, UserRole
from app.models.permission_set import PermissionSet
from app.schemas import (
    UserCreateByAdmin,
    UserUpdate,
    UserResponse,
    UserListResponse,
    CurrentUserResponse,
)

router = APIRouter()


@router.get("/me", response_model=CurrentUserResponse)
async def get_current_user_info(current_user: CurrentUser):
    """Get current authenticated user's information."""
    if current_user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
        )
    return CurrentUserResponse(
        id=current_user.id,
        uuid=current_user.uuid,
        username=current_user.username,
        email=current_user.email,
        role=current_user.role,
        is_active=current_user.is_active,
        permission_set_id=current_user.permission_set_id,
        permission_set=current_user.permission_set,
        created_at=current_user.created_at,
        updated_at=current_user.updated_at,
        can_manage_users=current_user.can_manage_users,
        can_manage_devices=current_user.can_manage_devices,
        effective_actions=current_user.effective_actions,
    )


@router.get("", response_model=UserListResponse)
async def list_users(
    db: DB,
    current_user: CurrentSuperuser,
    skip: int = 0,
    limit: int = 100,
):
    """List all users. Requires superuser role."""
    result = await db.execute(
        select(User).order_by(User.created_at.desc()).offset(skip).limit(limit)
    )
    users = result.scalars().all()

    count_result = await db.execute(select(func.count(User.id)))
    total = count_result.scalar()

    return UserListResponse(users=users, total=total)


@router.post("", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def create_user(
    user_data: UserCreateByAdmin,
    db: DB,
    current_user: CurrentSuperuser,
):
    """Create a new user. Requires superuser role."""
    # Check if username exists
    result = await db.execute(select(User).where(User.username == user_data.username))
    if result.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Username already exists",
        )

    # Check if email exists (if provided)
    if user_data.email:
        result = await db.execute(select(User).where(User.email == user_data.email))
        if result.scalar_one_or_none():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Email already exists",
            )

    # Auto-assign Superuser permission set for superuser-role users
    permission_set_id = None
    if user_data.role.value == "superuser":
        ps_result = await db.execute(
            select(PermissionSet).where(PermissionSet.name == "Superuser")
        )
        superuser_ps = ps_result.scalar_one_or_none()
        if superuser_ps:
            permission_set_id = superuser_ps.id

    user = User(
        username=user_data.username,
        email=user_data.email,
        password_hash=get_password_hash(user_data.password),
        role=user_data.role.value,
        is_active=True,
        permission_set_id=permission_set_id,
    )

    db.add(user)
    await db.commit()
    await db.refresh(user)

    await system_logger.info(
        category="user",
        message=f"User created: {user.username}",
        details={"username": user.username, "role": user.role},
        user_id=current_user.id if current_user else None,
    )

    return user


@router.get("/{user_id}", response_model=UserResponse)
async def get_user(
    user_id: int,
    db: DB,
    current_user: CurrentSuperuser,
):
    """Get a specific user by ID. Requires superuser role."""
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )

    return user


@router.patch("/{user_id}", response_model=UserResponse)
async def update_user(
    user_id: int,
    user_data: UserUpdate,
    db: DB,
    current_user: CurrentSuperuser,
):
    """Update a user. Requires superuser role."""
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )

    # Prevent demoting/deactivating yourself
    if current_user and user.id == current_user.id:
        if user_data.role and user_data.role.value != UserRole.SUPERUSER.value:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot demote yourself",
            )
        if user_data.is_active is False:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot deactivate yourself",
            )

    # Check username uniqueness if changing
    if user_data.username and user_data.username != user.username:
        result = await db.execute(
            select(User).where(User.username == user_data.username)
        )
        if result.scalar_one_or_none():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Username already exists",
            )
        user.username = user_data.username

    # Check email uniqueness if changing
    if user_data.email is not None and user_data.email != user.email:
        result = await db.execute(select(User).where(User.email == user_data.email))
        if result.scalar_one_or_none():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Email already exists",
            )
        user.email = user_data.email

    if user_data.password:
        user.password_hash = get_password_hash(user_data.password)
        # Set password_changed_at to invalidate any existing tokens
        user.password_changed_at = datetime.now(timezone.utc)

    if user_data.role:
        user.role = user_data.role.value

    if user_data.is_active is not None:
        user.is_active = user_data.is_active

    # Handle permission_set_id update
    # Check if permission_set_id is in the update data (exclude_unset)
    update_data = user_data.model_dump(exclude_unset=True)
    if 'permission_set_id' in update_data:
        new_permission_set_id = update_data['permission_set_id']
        if new_permission_set_id is None or new_permission_set_id == 0:
            # Clear the permission set
            user.permission_set_id = None
        else:
            # Verify the permission set exists
            result = await db.execute(
                select(PermissionSet).where(PermissionSet.id == new_permission_set_id)
            )
            if result.scalar_one_or_none() is None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Permission set not found",
                )
            user.permission_set_id = new_permission_set_id

    await db.commit()
    await db.refresh(user)

    # Log user update (don't include password changes in details)
    changed_fields = [k for k, v in user_data.model_dump(exclude_unset=True).items() if v is not None and k != "password"]
    await system_logger.info(
        category="user",
        message=f"User updated: {user.username}",
        details={"target_user": user.username, "fields_changed": changed_fields},
        user_id=current_user.id if current_user else None,
    )

    return user


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit(RATE_LIMITS["delete"])
async def delete_user(
    request: Request,
    user_id: int,
    db: DB,
    current_user: CurrentSuperuser,
):
    """Delete a user. Requires superuser role."""
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )

    # Prevent deleting yourself
    if current_user and user.id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete yourself",
        )

    username = user.username
    await db.delete(user)
    await db.commit()

    await system_logger.info(
        category="user",
        message=f"User deleted: {username}",
        details={"deleted_user": username},
        user_id=current_user.id if current_user else None,
    )
