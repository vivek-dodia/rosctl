from fastapi import APIRouter, HTTPException, status, Request
from sqlalchemy import select, func

from app.api.deps import DB, CurrentSuperuser, CurrentUser
from app.core.rate_limiter import limiter, RATE_LIMITS
from app.core.system_logger import system_logger
from app.core.permissions import AVAILABLE_ACTIONS, ACTION_CATEGORIES
from app.models.permission_set import PermissionSet
from app.schemas.permission_set import (
    PermissionSetCreate,
    PermissionSetUpdate,
    PermissionSetResponse,
    PermissionSetListResponse,
    AvailableActionsResponse,
)

router = APIRouter()


@router.get("/actions", response_model=AvailableActionsResponse)
async def get_available_actions(current_user: CurrentUser):
    """Get all available permission actions.

    Returns a list of all defined actions with their descriptions,
    organized by category. Useful for building the permission set UI.
    """
    return AvailableActionsResponse(
        actions=AVAILABLE_ACTIONS,
        categories=ACTION_CATEGORIES,
    )


@router.get("", response_model=PermissionSetListResponse)
async def list_permission_sets(
    db: DB,
    current_user: CurrentSuperuser,
    skip: int = 0,
    limit: int = 100,
):
    """List all permission sets. Requires superuser role."""
    result = await db.execute(
        select(PermissionSet)
        .order_by(PermissionSet.name)
        .offset(skip)
        .limit(limit)
    )
    permission_sets = result.scalars().all()

    count_result = await db.execute(select(func.count(PermissionSet.id)))
    total = count_result.scalar()

    return PermissionSetListResponse(permission_sets=permission_sets, total=total)


@router.post("", response_model=PermissionSetResponse, status_code=status.HTTP_201_CREATED)
async def create_permission_set(
    data: PermissionSetCreate,
    db: DB,
    current_user: CurrentSuperuser,
):
    """Create a new permission set. Requires superuser role."""
    # Check if name exists
    result = await db.execute(
        select(PermissionSet).where(PermissionSet.name == data.name)
    )
    if result.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Permission set name already exists",
        )

    permission_set = PermissionSet(
        name=data.name,
        description=data.description,
        actions=data.actions,
    )

    db.add(permission_set)
    await db.commit()
    await db.refresh(permission_set)

    await system_logger.info(
        category="permission",
        message=f"Permission set created: {permission_set.name}",
        details={
            "name": permission_set.name,
            "action_count": len(permission_set.actions),
        },
        user_id=current_user.id if current_user else None,
    )

    return permission_set


@router.get("/{permission_set_id}", response_model=PermissionSetResponse)
async def get_permission_set(
    permission_set_id: int,
    db: DB,
    current_user: CurrentSuperuser,
):
    """Get a specific permission set by ID. Requires superuser role."""
    result = await db.execute(
        select(PermissionSet).where(PermissionSet.id == permission_set_id)
    )
    permission_set = result.scalar_one_or_none()

    if permission_set is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Permission set not found",
        )

    return permission_set


@router.patch("/{permission_set_id}", response_model=PermissionSetResponse)
async def update_permission_set(
    permission_set_id: int,
    data: PermissionSetUpdate,
    db: DB,
    current_user: CurrentSuperuser,
):
    """Update a permission set. Requires superuser role."""
    result = await db.execute(
        select(PermissionSet).where(PermissionSet.id == permission_set_id)
    )
    permission_set = result.scalar_one_or_none()

    if permission_set is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Permission set not found",
        )

    # Check name uniqueness if changing
    if data.name and data.name != permission_set.name:
        result = await db.execute(
            select(PermissionSet).where(PermissionSet.name == data.name)
        )
        if result.scalar_one_or_none():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Permission set name already exists",
            )
        permission_set.name = data.name

    if data.description is not None:
        permission_set.description = data.description

    if data.actions is not None:
        permission_set.actions = data.actions

    await db.commit()
    await db.refresh(permission_set)

    await system_logger.info(
        category="permission",
        message=f"Permission set updated: {permission_set.name}",
        details={
            "name": permission_set.name,
            "action_count": len(permission_set.actions),
        },
        user_id=current_user.id if current_user else None,
    )

    return permission_set


@router.delete("/{permission_set_id}", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit(RATE_LIMITS["delete"])
async def delete_permission_set(
    request: Request,
    permission_set_id: int,
    db: DB,
    current_user: CurrentSuperuser,
):
    """Delete a permission set. Requires superuser role.

    Note: Users assigned to this permission set will have their
    permission_set_id set to NULL and will fall back to role defaults.
    """
    result = await db.execute(
        select(PermissionSet).where(PermissionSet.id == permission_set_id)
    )
    permission_set = result.scalar_one_or_none()

    if permission_set is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Permission set not found",
        )

    name = permission_set.name
    await db.delete(permission_set)
    await db.commit()

    await system_logger.info(
        category="permission",
        message=f"Permission set deleted: {name}",
        details={"deleted_name": name},
        user_id=current_user.id if current_user else None,
    )
