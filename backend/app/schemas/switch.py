"""Schemas for the switch Simple view (`GET /devices/{id}/switch`)."""
from datetime import datetime

from pydantic import BaseModel


class PortPoe(BaseModel):
    mode: str | None = None          # configured poe-out: auto-on | forced-on | off
    status: str | None = None        # powered-on | waiting-for-load | short-circuit | overload | …
    watts: float | None = None
    voltage: float | None = None
    current_ma: int | None = None


class PortSfp(BaseModel):
    present: bool = False
    vendor: str | None = None
    part_number: str | None = None
    serial: str | None = None
    wavelength_nm: int | None = None
    temperature_c: float | None = None
    tx_power_dbm: float | None = None
    rx_power_dbm: float | None = None
    rx_loss: bool | None = None
    tx_fault: bool | None = None


class PortNeighbor(BaseModel):
    """Another network device seen on the port through LLDP / CDP / MNDP."""
    identity: str | None = None
    board: str | None = None
    version: str | None = None
    mac_address: str | None = None
    address: str | None = None
    remote_port: str | None = None
    discovered_by: str | None = None
    device_id: int | None = None     # the neighbour is a device rosctl manages
    device_name: str | None = None


class PortHost(BaseModel):
    """A MAC address learned on the port, named from its DHCP lease or rosctl device when known."""
    mac_address: str
    vendor: str | None = None
    hostname: str | None = None
    ip_address: str | None = None
    lease_id: int | None = None
    device_id: int | None = None
    device_name: str | None = None
    device_role: str | None = None


class SwitchPort(BaseModel):
    name: str
    default_name: str | None = None
    kind: str = "rj45"               # rj45 | sfp | sfp+ | sfp28 | qsfp | combo | other
    number: int | None = None        # trailing number of the factory name, for the faceplate
    lanes: list[str] = []            # QSFP cage: the per-lane interfaces (qsfpplus1-1 …) merged into this port
    comment: str | None = None
    disabled: bool = False
    running: bool = False
    status: str | None = None        # link-ok | no-link (from monitor)
    rate: str | None = None          # as RouterOS prints it: 1Gbps
    rate_mbps: int | None = None
    max_rate_mbps: int | None = None  # best speed the port itself supports
    full_duplex: bool | None = None
    link_downs: int | None = None
    last_link_up: str | None = None
    last_link_down: str | None = None
    rx_bytes: int = 0
    tx_bytes: int = 0
    rx_errors: int = 0
    tx_errors: int = 0
    pvid: int | None = None
    mode: str | None = None          # access | trunk (from bridge VLAN membership)
    tagged_vlans: list[int] = []
    stp_role: str | None = None
    is_uplink: bool = False
    poe: PortPoe | None = None
    sfp: PortSfp | None = None
    neighbor: PortNeighbor | None = None
    hosts_count: int = 0
    hosts: list[PortHost] = []       # first few; hosts_count is the full number
    issues: list[str] = []


class SwitchHealth(BaseModel):
    temperature_c: float | None = None
    psu_voltages: dict[str, float] = {}
    fans: dict[str, int] = {}


class SwitchSummary(BaseModel):
    success: bool
    error: str | None = None
    fetched_at: datetime | None = None
    model: str | None = None
    ports: list[SwitchPort] = []
    ports_up: int = 0
    ports_total: int = 0
    hosts_total: int = 0
    has_poe: bool = False
    poe_watts: float | None = None
    poe_ports_powered: int = 0
    uplinks: list[str] = []
    health: SwitchHealth = SwitchHealth()
