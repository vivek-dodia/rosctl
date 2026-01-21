from datetime import datetime
from uuid import UUID
from pydantic import BaseModel, Field
from typing import Literal


# =============================================================================
# Staging Settings
# =============================================================================

class StagingSettings(BaseModel):
    """Device staging settings."""
    staging_enabled: bool = False
    staging_require_different_approver: bool = False
    pending_count: int = 0


class StagingSettingsUpdate(BaseModel):
    """Update staging settings for a device."""
    staging_enabled: bool | None = None
    staging_require_different_approver: bool | None = None


# =============================================================================
# Staged Change
# =============================================================================

class StagedChangeCreate(BaseModel):
    """Create a new staged change."""
    resource: str = Field(..., description="RouterOS resource path, e.g. /interface/vlan")
    action: Literal["add", "set", "remove", "enable", "disable"] = Field(..., description="Action to perform")
    resource_item_id: str | None = Field(default=None, description="RouterOS .id for set/remove/enable/disable")
    data: dict | None = Field(default=None, description="Data for add/set operations")
    original_state: dict | None = Field(default=None, description="Original state snapshot for conflict detection")
    description: str | None = Field(default=None, description="Human-readable description of the change")
    priority: int = Field(default=0, ge=0, description="Execution priority (lower = first)")


class StagedChangeUpdate(BaseModel):
    """Update a staged change."""
    data: dict | None = None
    description: str | None = None
    priority: int | None = Field(default=None, ge=0)


class StagedChangeUserInfo(BaseModel):
    """User info included in staged change responses."""
    id: int
    username: str

    model_config = {"from_attributes": True}


class StagedChangeResponse(BaseModel):
    """Staged change response."""
    id: int
    uuid: UUID
    device_id: int

    # Change definition
    resource: str
    action: str
    resource_item_id: str | None = None
    data: dict | None = None

    # Conflict detection
    original_state: dict | None = None

    # Status
    status: str
    priority: int

    # Approval info
    reviewed_at: datetime | None = None
    review_comment: str | None = None

    # Execution info
    executed_at: datetime | None = None
    execution_result: dict | None = None

    # Description
    description: str | None = None

    # Timestamps
    created_at: datetime
    updated_at: datetime

    # Relationships (populated)
    created_by: StagedChangeUserInfo | None = None
    reviewed_by: StagedChangeUserInfo | None = None

    model_config = {"from_attributes": True}


class StagedChangeList(BaseModel):
    """List of staged changes."""
    changes: list[StagedChangeResponse]
    total: int
    pending_count: int
    approved_count: int


class StagedChangeDetail(StagedChangeResponse):
    """Detailed staged change with current state for diff view."""
    current_state: dict | None = None  # Fetched live for comparison
    has_conflict: bool = False  # True if original_state != current_state


# =============================================================================
# Bulk Operations
# =============================================================================

class BulkApproveRequest(BaseModel):
    """Approve multiple staged changes."""
    change_ids: list[int] = Field(..., min_length=1, description="IDs of changes to approve")
    comment: str | None = Field(default=None, description="Optional approval comment")


class BulkRejectRequest(BaseModel):
    """Reject multiple staged changes."""
    change_ids: list[int] = Field(..., min_length=1, description="IDs of changes to reject")
    comment: str | None = Field(default=None, description="Optional rejection reason")


class BulkExecuteRequest(BaseModel):
    """Execute approved staged changes."""
    change_ids: list[int] | None = Field(default=None, description="Specific IDs to execute, or None for all approved")
    skip_conflicts: bool = Field(default=False, description="Skip changes with detected conflicts")


class BulkOperationResult(BaseModel):
    """Result of a bulk operation."""
    success: bool
    processed: int
    failed: int
    errors: list[dict] | None = None  # [{id, error}]


class ExecutionResult(BaseModel):
    """Result of executing staged changes."""
    success: bool
    executed: int
    failed: int
    skipped: int
    results: list[dict]  # [{id, uuid, success, error?, result?}]
