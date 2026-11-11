"""Schemas for the router Simple view (`GET /devices/{id}/router`)."""
from datetime import datetime

from pydantic import BaseModel


class RouterUplink(BaseModel):
    """One IPv4 default route: where traffic leaves, and what would take over."""
    gateway: str | None = None
    interface: str | None = None
    distance: int | None = None
    active: bool = False
    source: str | None = None          # static | dhcp | ospf | bgp | other
    comment: str | None = None
    address: str | None = None         # this router's address on that interface
    physical_port: str | None = None   # when the interface is a bridge: the member port carrying the uplink
    link_running: bool | None = None
    link_rate: str | None = None
    neighbor: str | None = None        # identity of the device on that interface, when one announces itself
    neighbor_device_id: int | None = None
    rx_bps: int | None = None
    tx_bps: int | None = None


class RouterInterface(BaseModel):
    name: str
    type: str | None = None            # ether | bridge | vlan | …
    comment: str | None = None
    running: bool = False
    rate: str | None = None
    rx_bps: int | None = None
    tx_bps: int | None = None
    link_downs: int | None = None
    address: str | None = None
    neighbor: str | None = None
    neighbor_device_id: int | None = None
    sfp_part: str | None = None
    sfp_rx_power_dbm: float | None = None
    sfp_tx_power_dbm: float | None = None


class OspfNeighbor(BaseModel):
    address: str | None = None
    router_id: str | None = None
    state: str | None = None
    adjacency: str | None = None       # how long the adjacency has been up, as RouterOS prints it
    adjacency_seconds: int | None = None
    state_changes: int | None = None
    device_id: int | None = None
    device_name: str | None = None


class OspfSummary(BaseModel):
    instances: list[str] = []
    router_id: str | None = None
    neighbors_total: int = 0
    neighbors_full: int = 0
    # Neighbours that are not fully adjacent, then the most recently (re)established ones
    not_full: list[OspfNeighbor] = []
    recently_changed: list[OspfNeighbor] = []


class BgpSession(BaseModel):
    name: str | None = None
    remote_address: str | None = None
    remote_as: str | None = None
    established: bool = False
    uptime: str | None = None
    prefixes: int | None = None


class DhcpServerInfo(BaseModel):
    name: str
    interface: str | None = None
    disabled: bool = False
    pool: str | None = None
    pool_used: int | None = None
    pool_total: int | None = None
    lease_time: str | None = None


class DhcpRelayInfo(BaseModel):
    name: str
    interface: str | None = None
    servers: list[str] = []
    disabled: bool = False


class NetwatchProbe(BaseModel):
    host: str
    comment: str | None = None
    status: str | None = None          # up | down | unknown
    since: str | None = None
    disabled: bool = False


class RouterHealth(BaseModel):
    temperature_c: float | None = None
    fans: dict[str, int] = {}
    states: dict[str, str] = {}        # psu1 → ok | fail, fan → ok, …


class RouterSummary(BaseModel):
    success: bool
    error: str | None = None
    fetched_at: datetime | None = None
    model: str | None = None
    uplinks: list[RouterUplink] = []
    interfaces: list[RouterInterface] = []
    route_count: int | None = None
    ospf: OspfSummary | None = None
    bgp: list[BgpSession] = []
    dhcp_servers: list[DhcpServerInfo] = []
    dhcp_relays: list[DhcpRelayInfo] = []
    connections: int | None = None
    connections_max: int | None = None
    netwatch: list[NetwatchProbe] = []
    management_vpn: str | None = None  # e.g. "ZeroTier mgmt: OK"
    management_vpn_ok: bool | None = None
    health: RouterHealth = RouterHealth()
