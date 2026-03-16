from datetime import datetime
from pydantic import BaseModel, Field


class RomonPeerResponse(BaseModel):
    id: int
    device_id: int
    address: str = Field(description="RoMON MAC address")
    cost: int | None = None
    hops: int | None = None
    path: str | None = None
    l2mtu: int | None = None
    identity: str | None = None
    version: str | None = None
    board: str | None = None
    uptime: str | None = None
    is_active: bool = False
    linked_device_id: int | None = None
    linked_device_name: str | None = None
    discovered_at: datetime

    model_config = {"from_attributes": True}


class RomonPeerListResponse(BaseModel):
    peers: list[RomonPeerResponse]
    total: int
    discovered_at: datetime | None = None


class RomonDiscoverRequest(BaseModel):
    pass


class RomonTerminalRequest(BaseModel):
    user: str = Field(default="admin", description="Username for RoMON SSH")
    password: str = Field(description="Password for RoMON SSH")
