from datetime import datetime
from pydantic import BaseModel, Field


class BackupCreate(BaseModel):
    """Request to create a new backup."""
    pass  # No fields needed - device_id comes from path


class BackupResponse(BaseModel):
    """Backup metadata without config content."""
    id: int
    device_id: int
    version: str
    size_bytes: int
    created_at: datetime
    git_pushed: bool
    git_commit_sha: str | None = None

    model_config = {"from_attributes": True}


class BackupDetailResponse(BackupResponse):
    """Backup with full config content."""
    config: str


class BackupList(BaseModel):
    """List of backups."""
    backups: list[BackupResponse]
    total: int


class GitHubPushResponse(BaseModel):
    """Response after pushing to GitHub."""
    success: bool
    commit_sha: str | None = None
    commit_url: str | None = None
    message: str
