"""Schemas for the out-of-band (LTE) device summary."""
from datetime import date, datetime

from pydantic import BaseModel


class LteModem(BaseModel):
    name: str
    running: bool = False
    disabled: bool = False
    comment: str | None = None

    # Live state from `monitor` (all None when the modem did not answer)
    monitor_available: bool = False
    status: str | None = None
    registration_status: str | None = None
    operator: str | None = None
    access_technology: str | None = None
    primary_band: str | None = None
    ca_band: str | None = None
    session_uptime: str | None = None
    rssi: int | None = None
    rsrp: int | None = None
    rsrq: float | None = None
    sinr: int | None = None
    cqi: int | None = None
    cell_id: str | None = None
    enb_id: str | None = None
    phy_cellid: str | None = None
    lac: str | None = None

    # Hardware / SIM identity. The IMSI is deliberately not exposed.
    manufacturer: str | None = None
    model: str | None = None
    revision: str | None = None
    imei: str | None = None
    iccid: str | None = None

    apn: str | None = None
    ip_address: str | None = None
    rx_bytes: int = 0  # since boot
    tx_bytes: int = 0


class WireguardPeer(BaseModel):
    name: str | None = None
    interface: str | None = None
    endpoint: str | None = None
    allowed_address: str | None = None
    disabled: bool = False
    last_handshake: str | None = None           # as RouterOS prints it, e.g. "1m23s"
    last_handshake_seconds: int | None = None   # None = never
    rx_bytes: int = 0
    tx_bytes: int = 0


class WireguardTunnel(BaseModel):
    name: str
    running: bool = False
    disabled: bool = False
    listen_port: int | None = None
    ip_address: str | None = None
    rx_bytes: int = 0
    tx_bytes: int = 0
    peers: list[WireguardPeer] = []


class DefaultRoute(BaseModel):
    gateway: str | None = None
    interface: str | None = None
    distance: int | None = None
    via_lte: bool = False


class UsageDay(BaseModel):
    day: date
    rx_bytes: int
    tx_bytes: int


class InterfaceUsage(BaseModel):
    interface: str
    kind: str  # lte | wireguard
    rx_bytes: int
    tx_bytes: int
    total_bytes: int
    days: list[UsageDay] = []


class MonthUsage(BaseModel):
    month: str                         # "2026-11" (UTC calendar month)
    interfaces: list[InterfaceUsage] = []
    lte_total_bytes: int = 0           # what the SIM is billed for
    projected_lte_bytes: int | None = None
    collecting_since: date | None = None
    last_sample_at: datetime | None = None
    includes_live: bool = False        # totals include traffic since the last stored sample


class OobSummary(BaseModel):
    success: bool
    error: str | None = None           # set when the device could not be read; usage is still returned
    fetched_at: datetime | None = None
    modems: list[LteModem] = []
    tunnels: list[WireguardTunnel] = []
    default_routes: list[DefaultRoute] = []
    romon_enabled: bool | None = None
    usage: MonthUsage
