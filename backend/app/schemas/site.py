from datetime import datetime
from pydantic import BaseModel, Field


class SiteCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100, description="Unique name for site")
    description: str | None = Field(default=None, max_length=500)
    location: str | None = Field(default=None, max_length=255)


class SiteUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=500)
    location: str | None = Field(default=None, max_length=255)


class SiteResponse(BaseModel):
    id: int
    name: str
    description: str | None
    location: str | None
    device_count: int = 0
    # Of the devices in service (not planned or decommissioned in NetBox): how many answer, how many do not
    online_count: int = 0
    offline_count: int = 0
    # The site's router (role "router"), for a quick jump to its Simple view; None when it has none
    router_device_id: int | None = None
    router_device_name: str | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class SiteListResponse(BaseModel):
    sites: list[SiteResponse]
    total: int


class SiteDevice(BaseModel):
    id: int
    name: str
    host: str | None = None
    status: str
    in_service: bool = True          # False: planned / decommissioned in NetBox, not expected to answer
    role: str | None = None          # normalized: router | switch | ap | cpe | oob | other
    device_role: str | None = None   # NetBox role name
    board: str | None = None
    version: str | None = None
    last_seen: datetime | None = None


class SitePrefix(BaseModel):
    id: int
    prefix: str
    vlan: str | None = None
    is_container: bool = False
    active_leases: int = 0
    capacity: int = 0                # pool size, or the prefix's usable addresses when Kea has no pool
    utilization: float = 0.0         # percent


class SiteUplink(BaseModel):
    device_id: int
    interface: str
    rx_bps: int                      # rx on the uplink = download
    tx_bps: int
    sampled_at: datetime


class SiteOverview(BaseModel):
    """Everything rosctl knows about one site, for its page."""
    site: SiteResponse
    devices: list[SiteDevice] = []
    prefixes: list[SitePrefix] = []
    active_leases: int = 0           # across the site's leaf prefixes
    uplink: SiteUplink | None = None # the router's latest uplink reading, if recent
