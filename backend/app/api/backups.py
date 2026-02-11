import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException, status, Request
from fastapi.responses import Response
from sqlalchemy import select, func
from sqlalchemy.orm import defer
import asyncssh

from typing import Annotated
from fastapi import Depends
from app.api.deps import DB, CurrentUser, CurrentAdmin, require_write_permission
from app.core.security import decrypt_credential
from app.core.rate_limiter import limiter, RATE_LIMITS
from app.core.system_logger import system_logger
from app.models import Device, DeviceBackup, User
from app.schemas.backup import (
    BackupResponse,
    BackupDetailResponse,
    BackupList,
    GitHubPushResponse,
)


router = APIRouter()


async def verify_backup_access(
    backup_id: int,
    db,
    join_device: bool = False
) -> DeviceBackup | tuple[DeviceBackup, Device]:
    """
    Get backup and verify it exists.

    For single-tenant deployments, we verify the backup exists.
    Returns 404 for non-existent backups to prevent enumeration.

    Args:
        backup_id: The backup ID to verify
        db: Database session
        join_device: If True, also load and return the device

    Returns:
        DeviceBackup if join_device=False, or tuple (DeviceBackup, Device) if join_device=True

    Raises:
        HTTPException 404 if backup not found
    """
    if join_device:
        result = await db.execute(
            select(DeviceBackup, Device)
            .join(Device, DeviceBackup.device_id == Device.id)
            .where(DeviceBackup.id == backup_id)
        )
        row = result.one_or_none()
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Backup not found",
            )
        return row
    else:
        result = await db.execute(select(DeviceBackup).where(DeviceBackup.id == backup_id))
        backup = result.scalar_one_or_none()
        if backup is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Backup not found",
            )
        return backup


async def fetch_config_direct(device: Device) -> tuple[str, str | None]:
    """
    Fetch configuration from a device via SSH.
    The /export command is only available via CLI, not the API.
    Returns (config_text, error_message).

    Note: SSH must be enabled on the device for backups to work.
    Uses SSH credentials if configured, otherwise falls back to API credentials.
    """
    # Use SSH credentials if set, otherwise fall back to API credentials
    ssh_user = device.ssh_user or device.api_user
    ssh_password = ""
    if device.ssh_password:
        ssh_password = decrypt_credential(device.ssh_password)
    elif device.api_password:
        ssh_password = decrypt_credential(device.api_password)

    ssh_port = device.ssh_port or 22

    if not ssh_user:
        return "", "No SSH/API username configured for this device"

    try:
        # Connect via SSH
        async with asyncssh.connect(
            host=device.host,
            port=ssh_port,
            username=ssh_user,
            password=ssh_password,
            known_hosts=None,  # Skip host key verification for RouterOS
            connect_timeout=30,
        ) as conn:
            # Run /export command
            result = await conn.run("/export", check=False, timeout=120)

            # RouterOS may return exit status 1 even on success
            config = result.stdout or ""

            if not config and result.stderr:
                return "", f"Export failed: {result.stderr}"

            return config, None

    except asyncssh.PermissionDenied:
        return "", "SSH authentication failed. Check SSH credentials."
    except asyncssh.ConnectionLost:
        return "", "SSH connection lost during backup."
    except (asyncssh.HostKeyNotVerifiable, asyncssh.KeyExchangeFailed):
        return "", "SSH key exchange failed."
    except OSError as e:
        if "refused" in str(e).lower() or "timed out" in str(e).lower():
            return "", f"SSH connection failed. Ensure SSH is enabled on the device (port {ssh_port})."
        return "", f"SSH connection error: {str(e)}"
    except asyncssh.Error as e:
        return "", f"SSH error: {str(e)}"
    except Exception as e:
        return "", f"Failed to export config: {str(e)}"


async def fetch_config_agent(device: Device, db) -> tuple[str, str | None]:
    """
    Fetch configuration from an agent-mode device.
    Returns (config_text, error_message).
    """
    from app.core.agent_manager import agent_manager

    if not device.serial:
        return "", "Device has no serial number configured"

    if not agent_manager.is_connected(device.serial):
        return "", "Agent not connected"

    # Send backup command via WebSocket
    command_id = str(uuid.uuid4())
    result = await agent_manager.send_command(
        serial=device.serial,
        command_id=command_id,
        command_type="backup",
        command="/export",
        timeout=120  # Config export can take a while on large configs
    )

    if result is None:
        return "", "Agent disconnected during backup"

    if not result.get("success", False):
        return "", result.get("error", "Backup failed")

    # The backup handler returns the config as the "output" field
    config = result.get("output") or result.get("data") or ""
    if isinstance(config, list):
        config = "\n".join(str(line) for line in config)

    return config, None


@router.post("/devices/{device_id}/backups", response_model=BackupResponse, status_code=status.HTTP_201_CREATED)
async def create_backup(
    device_id: int,
    db: DB,
    current_user: Annotated[User | None, Depends(require_write_permission("backup:create"))],
):
    """
    Create a new configuration backup for a device.
    Requires admin or superuser role.
    """
    # Get device
    result = await db.execute(select(Device).where(Device.id == device_id))
    device = result.scalar_one_or_none()

    if device is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Device not found",
        )

    # Fetch configuration based on connection mode
    if device.connection_mode == "agent":
        config, error = await fetch_config_agent(device, db)
    else:
        config, error = await fetch_config_direct(device)

    if error:
        await system_logger.error(
            category="backup",
            message=f"Backup failed: {error}",
            details={"error": error, "connection_mode": device.connection_mode},
            device_id=device.id,
            user_id=current_user.id if current_user else None,
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=error,
        )

    if not config:
        await system_logger.error(
            category="backup",
            message="Backup failed: Empty configuration received",
            device_id=device.id,
            user_id=current_user.id if current_user else None,
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Empty configuration received",
        )

    # Create backup record
    backup = DeviceBackup(
        device_id=device_id,
        config=config,
        version=device.version or "unknown",
        size_bytes=len(config.encode("utf-8")),
    )

    db.add(backup)
    await db.commit()
    await db.refresh(backup)

    # Update device last seen
    device.status = "online"
    device.last_seen = datetime.now(timezone.utc)
    await db.commit()

    await system_logger.info(
        category="backup",
        message=f"Backup created successfully ({backup.size_bytes} bytes)",
        details={"backup_id": backup.id, "size_bytes": backup.size_bytes, "version": backup.version},
        device_id=device.id,
        user_id=current_user.id if current_user else None,
    )

    return backup


@router.get("/devices/{device_id}/backups", response_model=BackupList)
async def list_backups(
    device_id: int,
    db: DB,
    current_user: CurrentUser,
    skip: int = 0,
    limit: int = 50,
):
    """List all backups for a device."""
    # Check device exists
    result = await db.execute(select(Device).where(Device.id == device_id))
    device = result.scalar_one_or_none()

    if device is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Device not found",
        )

    # Count total
    count_query = select(func.count()).select_from(DeviceBackup).where(DeviceBackup.device_id == device_id)
    total_result = await db.execute(count_query)
    total = total_result.scalar()

    # Get backups (defer config column — only metadata needed for list)
    query = (
        select(DeviceBackup)
        .options(defer(DeviceBackup.config))
        .where(DeviceBackup.device_id == device_id)
        .order_by(DeviceBackup.created_at.desc())
        .offset(skip)
        .limit(limit)
    )
    result = await db.execute(query)
    backups = result.scalars().all()

    return BackupList(backups=backups, total=total)


@router.get("/backups/{backup_id}", response_model=BackupDetailResponse)
async def get_backup(backup_id: int, db: DB, current_user: CurrentUser):
    """Get a specific backup with full config content."""
    backup = await verify_backup_access(backup_id, db)
    return backup


@router.delete("/backups/{backup_id}", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit(RATE_LIMITS["delete"])
async def delete_backup(
    request: Request,
    backup_id: int,
    db: DB,
    current_user: Annotated[User | None, Depends(require_write_permission("backup:delete"))],
):
    """Delete a backup. Requires backup:delete permission."""
    backup = await verify_backup_access(backup_id, db)

    device_id = backup.device_id
    await db.delete(backup)
    await db.commit()

    await system_logger.info(
        category="backup",
        message="Backup deleted",
        details={"backup_id": backup_id},
        device_id=device_id,
        user_id=current_user.id if current_user else None,
    )


@router.get("/backups/{backup_id}/download")
async def download_backup(backup_id: int, db: DB, current_user: CurrentUser):
    """Download backup as an .rsc file."""
    backup, device = await verify_backup_access(backup_id, db, join_device=True)

    # Generate filename
    device_name = device.identity or device.name or f"device-{device.id}"
    timestamp = backup.created_at.strftime("%Y%m%d-%H%M%S")
    filename = f"{device_name}-{timestamp}.rsc"

    return Response(
        content=backup.config,
        media_type="text/plain",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
        },
    )


@router.post("/backups/{backup_id}/push-github", response_model=GitHubPushResponse)
async def push_backup_to_github(
    backup_id: int,
    db: DB,
    current_user: Annotated[User | None, Depends(require_write_permission("backup:github"))],
):
    """
    Push a backup to GitHub.
    Requires GitHub integration to be configured in settings.
    """
    from app.core.github import GitHubClient
    from app.api.settings import get_setting

    # Verify backup access first (before checking GitHub config)
    backup, device = await verify_backup_access(backup_id, db, join_device=True)

    # Check GitHub is configured
    github_enabled = await get_setting(db, "github_enabled")
    if github_enabled != "true":
        return GitHubPushResponse(
            success=False,
            message="GitHub integration is not enabled. Configure it in Settings.",
        )

    github_token_encrypted = await get_setting(db, "github_token")
    github_repo = await get_setting(db, "github_repo")

    if not github_token_encrypted or not github_repo:
        return GitHubPushResponse(
            success=False,
            message="GitHub token or repository not configured.",
        )

    # Decrypt token
    github_token = decrypt_credential(github_token_encrypted)

    # Push to GitHub
    try:
        client = GitHubClient(token=github_token, repo=github_repo)

        device_name = device.identity or device.name or f"device-{device.id}"
        timestamp = backup.created_at.strftime("%Y%m%d-%H%M%S")

        commit_sha, commit_url = await client.push_backup(
            device_name=device_name,
            config=backup.config,
            timestamp=timestamp,
            version=backup.version,
        )

        # Update backup record
        backup.git_pushed = True
        backup.git_commit_sha = commit_sha
        await db.commit()

        await system_logger.info(
            category="backup",
            message=f"Backup pushed to GitHub: {github_repo}",
            details={"backup_id": backup_id, "commit_sha": commit_sha, "repo": github_repo},
            device_id=device.id,
            user_id=current_user.id if current_user else None,
        )

        return GitHubPushResponse(
            success=True,
            commit_sha=commit_sha,
            commit_url=commit_url,
            message=f"Successfully pushed to {github_repo}",
        )

    except Exception as e:
        await system_logger.error(
            category="backup",
            message=f"GitHub push failed: {str(e)}",
            details={"backup_id": backup_id, "repo": github_repo, "error": str(e)},
            device_id=device.id,
            user_id=current_user.id if current_user else None,
        )
        return GitHubPushResponse(
            success=False,
            message=f"Failed to push to GitHub: {str(e)}",
        )
