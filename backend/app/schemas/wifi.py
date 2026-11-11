"""Schemas for the per-device WiFi summary endpoint."""
from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class WifiSecurity(BaseModel):
    authentication_types: list[str] = []
    passphrase_set: bool = False
    ft: bool | None = None


class WifiInterface(BaseModel):
    name: str
    default_name: str | None = None
    mac_address: str | None = None
    radio_mac: str | None = None
    master: bool = True
    master_interface: str | None = None
    disabled: bool = False
    inactive: bool | None = None
    comment: str | None = None

    # Configuration (inline or resolved from a named profile)
    ssid: str | None = None
    hide_ssid: bool | None = None
    mode: str | None = None
    band: str | None = None
    width: str | None = None
    frequency: str | None = None
    security: WifiSecurity = WifiSecurity()
    client_isolation: bool | None = None

    # Live state from `monitor` (None when monitor was unavailable)
    state: str | None = None
    channel: str | None = None
    tx_power: int | None = None
    registered_peers: int | None = None
    authorized_peers: int | None = None
    noise_floor: int | None = None


class WifiRadio(BaseModel):
    radio_mac: str | None = None
    interface: str | None = None
    hw_type: str | None = None
    bands: list[str] = []
    current_country: str | None = None
    tx_chains: str | None = None
    rx_chains: str | None = None
    max_peers: int | None = None


class WifiClient(BaseModel):
    interface: str | None = None
    ssid: str | None = None
    mac_address: str | None = None
    uptime: str | None = None
    signal: int | None = None
    tx_rate: str | None = None
    rx_rate: str | None = None
    band: str | None = None
    authorized: bool | None = None
    auth_type: str | None = None
    last_activity: str | None = None
    bytes: str | None = None
    packets: str | None = None
    comment: str | None = None

    # From the client's Kea lease, when one exists (community WiFi: the AP does not run DHCP)
    ip_address: str | None = None
    hostname: str | None = None
    vendor: str | None = None
    vendor_class: str | None = None  # mikrotik | known | randomized | unknown
    circuit_id: str | None = None    # option 82 relay port the client was seen on
    lease_id: int | None = None
    lease_device_id: int | None = None  # the client is itself an adopted rosctl device (a CPE)
    lease_device_name: str | None = None


class WifiHistoryPoint(BaseModel):
    t: datetime
    clients: int
    authorized: int
    clients_2g: int | None
    clients_5g: int | None
    clients_6g: int | None
    signal_avg: int | None = None    # mean client signal in the bucket (dBm); None before this was collected
    clients_weak: int | None = None  # most clients below -75 dBm seen in the bucket


class WifiHistoryResponse(BaseModel):
    range: str
    bucket_seconds: int
    since: datetime
    first_sample_at: datetime | None
    points: list[WifiHistoryPoint]


class BusiestAp(BaseModel):
    device_id: int
    name: str
    peak_clients: int          # most clients connected at once in the window
    peak_at: datetime


class WifiFleetStats(BaseModel):
    """WiFi usage across the access points in a dashboard scope."""
    ap_count: int                      # access points in scope
    aps_reporting: int                 # of those, how many have a sample in the last 20 minutes
    connected_now: int                 # clients on those APs at their latest sample
    unique_24h: int                    # distinct client devices seen on an AP in the last 24 hours
    unique_7d: int
    busiest_24h: BusiestAp | None = None
    busiest_7d: BusiestAp | None = None
    collecting_since: datetime | None = None


class WifiUplink(BaseModel):
    interface: str | None = None
    status: str | None = None
    address: str | None = None
    gateway: str | None = None
    dhcp_server: str | None = None
    expires_after: str | None = None
    link_running: bool | None = None


class WifiSummary(BaseModel):
    success: bool
    error: str | None = None
    package: Literal["wifi", "wireless", "none"] = "none"
    capsman_enabled: bool | None = None
    monitor_available: bool = False
    radios: list[WifiRadio] = []
    interfaces: list[WifiInterface] = []
    clients: list[WifiClient] = []
    uplink: WifiUplink | None = None
    fetched_at: datetime | None = None
