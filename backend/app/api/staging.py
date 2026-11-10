"""
Staging API - Configuration staging workflow endpoints.

Allows users to queue configuration changes for review and approval
before executing them on devices.
"""
import logging
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, status, Query
from pydantic import BaseModel
from sqlalchemy import select, func, and_
from sqlalchemy.orm import selectinload

from app.api.deps import DB, CurrentUser, CurrentAdmin, CurrentSuperuser
from app.models import Device, StagedChange, StagedChangeStatus
from app.core.system_logger import system_logger
from app.core.permissions import resource_write_action, user_may_write_resource
from app.schemas.staging import (
    StagingSettings,
    StagingSettingsUpdate,
    StagedChangeCreate,
    StagedChangeUpdate,
    StagedChangeResponse,
    StagedChangeList,
    StagedChangeDetail,
    StagedChangeUserInfo,
    BulkApproveRequest,
    BulkRejectRequest,
    BulkExecuteRequest,
    BulkOperationResult,
    ExecutionResult,
)

logger = logging.getLogger(__name__)

router = APIRouter()


# =============================================================================
# Helper Functions
# =============================================================================

async def get_device_or_404(db: DB, device_id: int) -> Device:
    """Get device by ID or raise 404."""
    result = await db.execute(select(Device).where(Device.id == device_id))
    device = result.scalar_one_or_none()
    if device is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Device not found",
        )
    return device


async def get_staged_change_or_404(
    db: DB, device_id: int, change_id: int
) -> StagedChange:
    """Get staged change by ID for a specific device or raise 404."""
    result = await db.execute(
        select(StagedChange)
        .options(selectinload(StagedChange.created_by), selectinload(StagedChange.reviewed_by))
        .where(and_(StagedChange.device_id == device_id, StagedChange.id == change_id))
    )
    change = result.scalar_one_or_none()
    if change is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Staged change not found",
        )
    return change


def staged_change_to_response(change: StagedChange) -> StagedChangeResponse:
    """Convert StagedChange model to response schema."""
    return StagedChangeResponse(
        id=change.id,
        uuid=change.uuid,
        device_id=change.device_id,
        resource=change.resource,
        action=change.action,
        resource_item_id=change.resource_item_id,
        data=change.data,
        original_state=change.original_state,
        status=change.status,
        priority=change.priority,
        reviewed_at=change.reviewed_at,
        review_comment=change.review_comment,
        executed_at=change.executed_at,
        execution_result=change.execution_result,
        description=change.description,
        created_at=change.created_at,
        updated_at=change.updated_at,
        created_by=StagedChangeUserInfo(id=change.created_by.id, username=change.created_by.username)
        if change.created_by else None,
        reviewed_by=StagedChangeUserInfo(id=change.reviewed_by.id, username=change.reviewed_by.username)
        if change.reviewed_by else None,
    )


async def get_pending_count(db: DB, device_id: int) -> int:
    """Get count of pending changes for a device."""
    result = await db.execute(
        select(func.count(StagedChange.id)).where(
            and_(
                StagedChange.device_id == device_id,
                StagedChange.status == StagedChangeStatus.PENDING.value,
            )
        )
    )
    return result.scalar() or 0


# =============================================================================
# Staging Settings Endpoints
# =============================================================================

@router.get("/{device_id}/staging", response_model=StagingSettings)
async def get_staging_settings(
    device_id: int,
    db: DB,
    current_user: CurrentUser,
) -> StagingSettings:
    """Get staging settings and pending count for a device."""
    device = await get_device_or_404(db, device_id)
    pending_count = await get_pending_count(db, device_id)

    return StagingSettings(
        staging_enabled=device.staging_enabled,
        staging_require_different_approver=device.staging_require_different_approver,
        pending_count=pending_count,
    )


@router.put("/{device_id}/staging", response_model=StagingSettings)
async def update_staging_settings(
    device_id: int,
    settings_data: StagingSettingsUpdate,
    db: DB,
    current_user: CurrentAdmin,
) -> StagingSettings:
    """Update staging settings for a device."""
    device = await get_device_or_404(db, device_id)

    update_data = settings_data.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(device, key, value)

    await db.commit()
    await db.refresh(device)

    pending_count = await get_pending_count(db, device_id)

    logger.info(f"Updated staging settings for device {device_id}: {update_data}")

    # Log to system logs
    if "staging_enabled" in update_data:
        await system_logger.info(
            category="staging",
            message=f"Staging mode {'enabled' if device.staging_enabled else 'disabled'}",
            details=update_data,
            device_id=device_id,
            user_id=current_user.id if current_user else None,
        )

    return StagingSettings(
        staging_enabled=device.staging_enabled,
        staging_require_different_approver=device.staging_require_different_approver,
        pending_count=pending_count,
    )


# =============================================================================
# Staged Changes CRUD
# =============================================================================

@router.get("/{device_id}/staging/changes", response_model=StagedChangeList)
async def list_staged_changes(
    device_id: int,
    db: DB,
    current_user: CurrentUser,
    status_filter: Literal["pending", "approved", "rejected", "executed", "failed", "all"] = "pending",
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> StagedChangeList:
    """List staged changes for a device with optional status filter."""
    await get_device_or_404(db, device_id)

    # Build query
    query = (
        select(StagedChange)
        .options(selectinload(StagedChange.created_by), selectinload(StagedChange.reviewed_by))
        .where(StagedChange.device_id == device_id)
        .order_by(StagedChange.priority.asc(), StagedChange.created_at.desc())
    )

    if status_filter != "all":
        query = query.where(StagedChange.status == status_filter)

    query = query.offset(skip).limit(limit)

    result = await db.execute(query)
    changes = result.scalars().all()

    # Get counts
    count_result = await db.execute(
        select(
            func.count(StagedChange.id).filter(StagedChange.status == StagedChangeStatus.PENDING.value).label("pending"),
            func.count(StagedChange.id).filter(StagedChange.status == StagedChangeStatus.APPROVED.value).label("approved"),
            func.count(StagedChange.id).label("total"),
        ).where(StagedChange.device_id == device_id)
    )
    counts = count_result.one()

    return StagedChangeList(
        changes=[staged_change_to_response(c) for c in changes],
        total=counts.total,
        pending_count=counts.pending,
        approved_count=counts.approved,
    )


@router.post("/{device_id}/staging/changes", response_model=StagedChangeResponse, status_code=status.HTTP_201_CREATED)
async def create_staged_change(
    device_id: int,
    change_data: StagedChangeCreate,
    db: DB,
    current_user: CurrentUser,
) -> StagedChangeResponse:
    """Stage a new configuration change."""
    device = await get_device_or_404(db, device_id)

    if not device.staging_enabled:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Staging is not enabled for this device",
        )

    # Proposing a change needs the same write permission as making it
    if resource_write_action(change_data.resource) is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Resource not writable: {change_data.resource.strip()}",
        )
    allowed, required_action = user_may_write_resource(current_user, change_data.resource)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Permission denied: {required_action} required",
        )

    # Create the staged change
    change = StagedChange(
        device_id=device_id,
        created_by_id=current_user.id if current_user else None,
        resource=change_data.resource,
        action=change_data.action,
        resource_item_id=change_data.resource_item_id,
        data=change_data.data,
        original_state=change_data.original_state,
        description=change_data.description,
        priority=change_data.priority,
        status=StagedChangeStatus.PENDING.value,
    )

    db.add(change)
    await db.commit()

    # Refresh with relationships loaded
    result = await db.execute(
        select(StagedChange)
        .options(selectinload(StagedChange.created_by), selectinload(StagedChange.reviewed_by))
        .where(StagedChange.id == change.id)
    )
    change = result.scalar_one()

    logger.info(f"Created staged change {change.id} for device {device_id}: {change.action} {change.resource}")

    return staged_change_to_response(change)


@router.get("/{device_id}/staging/changes/{change_id}", response_model=StagedChangeDetail)
async def get_staged_change(
    device_id: int,
    change_id: int,
    db: DB,
    current_user: CurrentUser,
) -> StagedChangeDetail:
    """Get a specific staged change with current state for diff view."""
    change = await get_staged_change_or_404(db, device_id, change_id)

    # For now, we won't fetch current state - frontend can do this if needed
    # In the future, we could fetch current state from the device here

    response = staged_change_to_response(change)

    return StagedChangeDetail(
        **response.model_dump(),
        current_state=None,  # Would require device connection to fetch
        has_conflict=False,  # Would need to compare original_state with current
    )


@router.patch("/{device_id}/staging/changes/{change_id}", response_model=StagedChangeResponse)
async def update_staged_change(
    device_id: int,
    change_id: int,
    update_data: StagedChangeUpdate,
    db: DB,
    current_user: CurrentAdmin,
) -> StagedChangeResponse:
    """Update a staged change (only pending changes can be updated)."""
    change = await get_staged_change_or_404(db, device_id, change_id)

    if change.status != StagedChangeStatus.PENDING.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot update change with status '{change.status}'. Only pending changes can be updated.",
        )

    update_dict = update_data.model_dump(exclude_unset=True)
    for key, value in update_dict.items():
        if value is not None:
            setattr(change, key, value)

    await db.commit()
    await db.refresh(change)

    # Reload with relationships
    result = await db.execute(
        select(StagedChange)
        .options(selectinload(StagedChange.created_by), selectinload(StagedChange.reviewed_by))
        .where(StagedChange.id == change.id)
    )
    change = result.scalar_one()

    logger.info(f"Updated staged change {change_id}: {update_dict}")

    return staged_change_to_response(change)


@router.delete("/{device_id}/staging/changes/{change_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_staged_change(
    device_id: int,
    change_id: int,
    db: DB,
    current_user: CurrentAdmin,
):
    """Delete a staged change."""
    change = await get_staged_change_or_404(db, device_id, change_id)

    if change.status == StagedChangeStatus.EXECUTED.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete an executed change",
        )

    await db.delete(change)
    await db.commit()

    logger.info(f"Deleted staged change {change_id} from device {device_id}")


# =============================================================================
# Approval/Rejection Endpoints
# =============================================================================

@router.post("/{device_id}/staging/approve", response_model=BulkOperationResult)
async def approve_staged_changes(
    device_id: int,
    request_data: BulkApproveRequest,
    db: DB,
    current_user: CurrentSuperuser,
) -> BulkOperationResult:
    """Approve multiple staged changes. Requires superuser role."""
    device = await get_device_or_404(db, device_id)

    # Check if different approver is required
    if device.staging_require_different_approver and current_user:
        # We'll check this per-change
        pass

    processed = 0
    failed = 0
    errors = []

    for change_id in request_data.change_ids:
        try:
            result = await db.execute(
                select(StagedChange)
                .options(selectinload(StagedChange.created_by))
                .where(and_(StagedChange.device_id == device_id, StagedChange.id == change_id))
            )
            change = result.scalar_one_or_none()

            if change is None:
                errors.append({"id": change_id, "error": "Change not found"})
                failed += 1
                continue

            if change.status != StagedChangeStatus.PENDING.value:
                errors.append({"id": change_id, "error": f"Change has status '{change.status}', expected 'pending'"})
                failed += 1
                continue

            # Check different approver requirement
            if (
                device.staging_require_different_approver
                and current_user
                and change.created_by_id
                and change.created_by_id == current_user.id
            ):
                errors.append({"id": change_id, "error": "Cannot approve your own change (different approver required)"})
                failed += 1
                continue

            change.status = StagedChangeStatus.APPROVED.value
            change.reviewed_by_id = current_user.id if current_user else None
            change.reviewed_at = datetime.now(timezone.utc)
            change.review_comment = request_data.comment
            processed += 1

        except Exception as e:
            logger.error(f"Error approving change {change_id}: {e}")
            errors.append({"id": change_id, "error": str(e)})
            failed += 1

    await db.commit()

    logger.info(f"Approved {processed} changes for device {device_id}, {failed} failed")

    # Log to system logs
    await system_logger.info(
        category="staging",
        message=f"Approved {processed} staged change(s)" + (f", {failed} failed" if failed > 0 else ""),
        details={"change_ids": request_data.change_ids, "processed": processed, "failed": failed, "errors": errors},
        device_id=device_id,
        user_id=current_user.id if current_user else None,
    )

    return BulkOperationResult(
        success=failed == 0,
        processed=processed,
        failed=failed,
        errors=errors if errors else None,
    )


@router.post("/{device_id}/staging/reject", response_model=BulkOperationResult)
async def reject_staged_changes(
    device_id: int,
    request_data: BulkRejectRequest,
    db: DB,
    current_user: CurrentSuperuser,
) -> BulkOperationResult:
    """Reject multiple staged changes. Requires superuser role."""
    await get_device_or_404(db, device_id)

    processed = 0
    failed = 0
    errors = []

    for change_id in request_data.change_ids:
        try:
            result = await db.execute(
                select(StagedChange).where(
                    and_(StagedChange.device_id == device_id, StagedChange.id == change_id)
                )
            )
            change = result.scalar_one_or_none()

            if change is None:
                errors.append({"id": change_id, "error": "Change not found"})
                failed += 1
                continue

            if change.status not in [StagedChangeStatus.PENDING.value, StagedChangeStatus.APPROVED.value]:
                errors.append({"id": change_id, "error": f"Cannot reject change with status '{change.status}'"})
                failed += 1
                continue

            change.status = StagedChangeStatus.REJECTED.value
            change.reviewed_by_id = current_user.id if current_user else None
            change.reviewed_at = datetime.now(timezone.utc)
            change.review_comment = request_data.comment
            processed += 1

        except Exception as e:
            logger.error(f"Error rejecting change {change_id}: {e}")
            errors.append({"id": change_id, "error": str(e)})
            failed += 1

    await db.commit()

    logger.info(f"Rejected {processed} changes for device {device_id}, {failed} failed")

    # Log to system logs
    await system_logger.info(
        category="staging",
        message=f"Rejected {processed} staged change(s)" + (f", {failed} failed" if failed > 0 else ""),
        details={"change_ids": request_data.change_ids, "processed": processed, "failed": failed, "comment": request_data.comment},
        device_id=device_id,
        user_id=current_user.id if current_user else None,
    )

    return BulkOperationResult(
        success=failed == 0,
        processed=processed,
        failed=failed,
        errors=errors if errors else None,
    )


# =============================================================================
# Execution Endpoint
# =============================================================================

# Import here to avoid circular imports
from app.api.devices import WRITABLE_RESOURCES
from app.core.security import decrypt_credential

# Resource dependency order (lower = should be created first, removed last)
# This ensures dependencies are created before resources that reference them
RESOURCE_PRIORITY = {
    "/interface/bridge": 1,      # Bridges first (other things depend on them)
    "/interface/vlan": 2,        # VLANs (can be on bridges or physical interfaces)
    "/interface/bridge/port": 3, # Bridge ports (reference bridges and VLAN IDs)
    "/interface/bridge/vlan": 4, # Bridge VLAN table entries (need ports first)
}

def get_resource_priority(resource: str) -> int:
    """Get priority for a resource (lower = earlier for adds, later for removes)."""
    return RESOURCE_PRIORITY.get(resource, 50)  # Default to middle priority

def sort_changes_by_dependency(changes: list[StagedChange]) -> list[StagedChange]:
    """
    Sort changes by resource dependency order.

    For 'add' actions: lower priority resources first (bridges before ports)
    For 'remove' actions: higher priority resources first (ports before bridges)
    For 'set'/'enable'/'disable': preserve original order within each priority level
    """
    def sort_key(change: StagedChange) -> tuple:
        resource_prio = get_resource_priority(change.resource)

        # For removes, reverse the priority (remove dependents first)
        if change.action == "remove":
            resource_prio = 100 - resource_prio

        # Secondary sort by original priority and creation time
        return (resource_prio, change.priority, change.created_at)

    return sorted(changes, key=sort_key)


@router.post("/{device_id}/staging/execute", response_model=ExecutionResult)
async def execute_staged_changes(
    device_id: int,
    request_data: BulkExecuteRequest,
    db: DB,
    current_user: CurrentSuperuser,
) -> ExecutionResult:
    """Execute approved staged changes on the device. Requires superuser role."""
    device = await get_device_or_404(db, device_id)

    # Build query for changes to execute
    query = (
        select(StagedChange)
        .where(
            and_(
                StagedChange.device_id == device_id,
                StagedChange.status == StagedChangeStatus.APPROVED.value,
            )
        )
        .order_by(StagedChange.priority.asc(), StagedChange.created_at.asc())
    )

    if request_data.change_ids:
        query = query.where(StagedChange.id.in_(request_data.change_ids))

    result = await db.execute(query)
    changes_list = list(result.scalars().all())

    if not changes_list:
        return ExecutionResult(
            success=True,
            executed=0,
            failed=0,
            skipped=0,
            results=[],
        )

    # Sort changes by dependency order (bridges before VLANs before ports, etc.)
    changes = sort_changes_by_dependency(changes_list)
    logger.info(f"Sorted {len(changes)} changes by dependency order for execution")

    # Check if device supports direct mode (for actual execution)
    if device.connection_mode == "agent":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Write operations not yet supported for agent mode devices",
        )

    # Get credentials for device connection
    api_user = device.api_user
    api_password = decrypt_credential(device.api_password) if device.api_password else None
    if not api_user or not api_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Device API credentials not configured",
        )

    # Import RouterOS API
    import routeros_api

    executed = 0
    failed = 0
    skipped = 0
    results = []

    # Connect to device
    try:
        connection = routeros_api.RouterOsApiPool(
            device.host,
            username=api_user,
            password=api_password,
            port=device.api_port,
            use_ssl=device.api_ssl,
            ssl_verify=device.api_ssl_verify,
            plaintext_login=True,
        )
        api = connection.get_api()
    except Exception as e:
        logger.error(f"Failed to connect to device {device_id}: {e}")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to connect to device: {str(e)}",
        )

    try:
        for change in changes:
            change_result = {
                "id": change.id,
                "uuid": str(change.uuid),
                "resource": change.resource,
                "action": change.action,
            }

            try:
                # Validate resource is writable
                if change.resource not in WRITABLE_RESOURCES:
                    change_result["success"] = False
                    change_result["error"] = f"Resource not writable: {change.resource}"
                    change.status = StagedChangeStatus.FAILED.value
                    change.execution_result = change_result
                    failed += 1
                    results.append(change_result)
                    continue

                # Get the resource API
                resource_path = change.resource.lstrip("/").replace("/", "/")
                resource = api.get_resource(resource_path)

                # Execute the action
                if change.action == "add":
                    result_data = resource.add(**change.data)
                    change_result["result"] = {"id": result_data}

                elif change.action == "set":
                    resource.set(id=change.resource_item_id, **change.data)
                    change_result["result"] = {"updated": True}

                elif change.action == "remove":
                    resource.remove(id=change.resource_item_id)
                    change_result["result"] = {"removed": True}

                elif change.action == "enable":
                    resource.set(id=change.resource_item_id, disabled="false")
                    change_result["result"] = {"enabled": True}

                elif change.action == "disable":
                    resource.set(id=change.resource_item_id, disabled="true")
                    change_result["result"] = {"disabled": True}

                change_result["success"] = True
                change.status = StagedChangeStatus.EXECUTED.value
                change.executed_at = datetime.now(timezone.utc)
                change.execution_result = change_result
                executed += 1

                logger.info(f"Executed staged change {change.id}: {change.action} {change.resource}")

            except Exception as e:
                error_msg = str(e)
                logger.error(f"Failed to execute staged change {change.id}: {error_msg}")
                change_result["success"] = False
                change_result["error"] = error_msg
                change.status = StagedChangeStatus.FAILED.value
                change.execution_result = change_result
                failed += 1

            results.append(change_result)

    finally:
        connection.disconnect()

    await db.commit()

    logger.info(f"Executed staged changes for device {device_id}: {executed} succeeded, {failed} failed, {skipped} skipped")

    # Log to system logs - summary
    if failed > 0:
        await system_logger.warning(
            category="staging",
            message=f"Executed staged changes: {executed} succeeded, {failed} failed",
            details={"executed": executed, "failed": failed, "skipped": skipped, "results": results},
            device_id=device_id,
            user_id=current_user.id if current_user else None,
        )
    else:
        await system_logger.info(
            category="staging",
            message=f"Executed {executed} staged change(s) successfully",
            details={"executed": executed, "failed": failed, "skipped": skipped, "results": results},
            device_id=device_id,
            user_id=current_user.id if current_user else None,
        )

    return ExecutionResult(
        success=failed == 0,
        executed=executed,
        failed=failed,
        skipped=skipped,
        results=results,
    )
