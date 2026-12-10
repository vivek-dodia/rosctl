"""
Demo data for local development: a ``dev`` / ``dev`` superuser, two Kea prefixes with leases in
every option 82 format, and three days of uplink traffic for the routers and switches present.

Run from ``backend/`` (scripts/dev.sh --seed does):  PYTHONPATH=. python scripts/seed_dev.py

Safe to run again: everything it writes is keyed and replaced. It refuses to touch a database that
is not on this machine.
"""
import asyncio
import math
import sys
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from app.config import get_settings
from app.core.security import get_password_hash
from app.database import async_session_maker
from app.models import Device, User
from app.models.kea_lease import KeaLeaseRecord
from app.models.kea_prefix import KeaPrefix
from app.models.site import Site
from app.models.poe_sample import PoeSample
from app.models.uplink_traffic import UplinkTrafficSample

DEV_USER, DEV_PASSWORD = "dev", "dev"
DEMO_RELAY_MAC = "02:00:00:AA:BB:CC"   # given to the first switch so relay-by-name search has a match
DEMO_NETBOX_IDS = (900001, 900002)     # netbox_prefix_id of the two demo prefixes
SAMPLE_INTERFACE = "demo-uplink"

# mac, ip, hostname, vendor, vendor class, circuit-id, remote-id, demo prefix index (None = no prefix)
LEASES = [
    ("A2:25:4A:04:B0:C4", "100.64.36.210", "hc220-g5", None, "randomized",
     "1-10-5c-e9-31-c6-75-3c-F0-A7-31-A1-19-DA-TPLG-31A119DA", "5c:e9:31:c6:75:3c", 0),
    ("B0:19:21:11:22:33", "100.64.36.227", "deco-x55", "TP-Link Systems Inc", "known",
     "3-3-000005.001.OLT02-24-2F-D0-38-05-82-TPLG-D0380582", "5c:e9:31:c6:74:4e", 0),
    ("B0:19:21:44:55:66", "100.64.36.233", "archer", "TP-Link Systems Inc", "known",
     "3-7-000005.001.OLT02-F0-A7-31-A1-1D-7E-TPLG-31A11D7E", "5c:e9:31:c6:74:4e", 0),
    ("78:9A:18:B6:4A:9A", "100.64.37.75", "MikroTik", "Routerboard.com", "mikrotik",
     "4-31-5c-e9-31-c6-74-4e--TPLG-5F2014D6", "5c:e9:31:c6:74:4e", 0),
    ("02:00:00:00:00:01", "10.0.2.41", "ap-lobby", None, "unknown", "sfp-sfpplus2:50", DEMO_RELAY_MAC.lower(), 1),
    ("AA:BB:CC:10:55:01", "10.0.2.77", "cpe-77", None, "unknown", "ether3:1055", DEMO_RELAY_MAC.lower(), 1),
    ("DE:AD:BE:EF:00:01", "192.168.9.9", "orphan", None, "unknown", None, None, None),
]


def require_local_database() -> None:
    host = urlsplit(get_settings().database_url.replace("+asyncpg", "")).hostname
    if host not in ("localhost", "127.0.0.1", "::1", "db"):
        sys.exit(f"Refusing to seed demo data into a database on {host!r}; this script is for local development only.")


async def seed() -> None:
    now = datetime.now(timezone.utc)
    async with async_session_maker() as db:
        user = (await db.execute(select(User).where(User.username == DEV_USER))).scalar_one_or_none()
        if user is None:
            db.add(User(username=DEV_USER, password_hash=get_password_hash(DEV_PASSWORD), role="superuser", is_active=True))
        else:
            user.password_hash, user.role, user.is_active = get_password_hash(DEV_PASSWORD), "superuser", True

        sites = list((await db.execute(select(Site).order_by(Site.id))).scalars().all())
        site_ids = [s.id for s in sites[:2]] + [None, None]
        prefix_rows = [
            dict(netbox_prefix_id=DEMO_NETBOX_IDS[0], prefix="100.64.36.0/23", site_name="DEMO Essex", site_id=site_ids[0],
                 vlan="000005.001.vlanCX (1055)", description="demo seed", is_container=False, total_addresses=510,
                 active_leases=4, mikrotik_leases=1),
            dict(netbox_prefix_id=DEMO_NETBOX_IDS[1], prefix="10.0.2.0/24", site_name="DEMO NYCHA", site_id=site_ids[1],
                 vlan="000007.055.vlanAP (50)", description="demo seed", is_container=False, total_addresses=254,
                 active_leases=2, mikrotik_leases=0),
        ]
        for row in prefix_rows:
            stmt = pg_insert(KeaPrefix).values(row)
            await db.execute(stmt.on_conflict_do_update(index_elements=["netbox_prefix_id"], set_={k: v for k, v in row.items() if k != "netbox_prefix_id"}))
        prefix_ids = [
            (await db.execute(select(KeaPrefix.id).where(KeaPrefix.netbox_prefix_id == nb))).scalar_one() for nb in DEMO_NETBOX_IDS
        ]

        for mac, ip, hostname, vendor, vendor_class, circuit, remote, prefix in LEASES:
            row = dict(mac=mac, ip_address=ip, hostname=hostname, vendor=vendor, vendor_class=vendor_class, circuit_id=circuit,
                       remote_id=remote, prefix_id=prefix_ids[prefix] if prefix is not None else None, state=0, active=True,
                       first_seen=now, last_seen=now)
            stmt = pg_insert(KeaLeaseRecord).values(row)
            await db.execute(stmt.on_conflict_do_update(
                constraint="uq_kea_leases_mac_ip", set_={k: v for k, v in row.items() if k not in ("mac", "ip_address", "first_seen")},
            ))

        devices = list((await db.execute(select(Device).where(Device.role.in_(("router", "switch"))).order_by(Device.id))).scalars().all())
        first_switch = next((d for d in devices if d.role == "switch"), None)
        if first_switch is not None and not first_switch.interface_macs:
            first_switch.interface_macs = [DEMO_RELAY_MAC]

        # Three days of five-minute samples with a daily-looking wave; each device a different size
        await db.execute(delete(UplinkTrafficSample).where(UplinkTrafficSample.interface == SAMPLE_INTERFACE))
        samples = []
        for index, device in enumerate(devices, start=1):
            for n in range(1, 3 * 24 * 12 + 1):
                samples.append(dict(
                    device_id=device.id, sampled_at=now - timedelta(minutes=5 * n), interface=SAMPLE_INTERFACE,
                    rx_counter=0, tx_counter=0, seconds=300,
                    rx_bps=int(index * 100_000_000 + 50_000_000 * (1 + math.sin(n / 20))),
                    tx_bps=int(index * 10_000_000 + 5_000_000 * (1 + math.cos(n / 20))),
                ))
        for start in range(0, len(samples), 1000):
            await db.execute(pg_insert(UplinkTrafficSample).values(samples[start:start + 1000]))

        # A day of PoE readings for the switches (local development only: replaces what is there).
        # The first switch has one port in fault.
        switches = [d for d in devices if d.role == "switch"]
        await db.execute(delete(PoeSample).where(PoeSample.device_id.in_([d.id for d in switches])))
        for index, device in enumerate(switches):
            for n in range(1, 24 * 12 + 1):
                powered = 10 + index * 4 + (1 if math.sin(n / 30) > 0.5 else 0)
                db.add(PoeSample(
                    device_id=device.id, sampled_at=now - timedelta(minutes=5 * n), ports=24, ports_powered=powered,
                    ports_fault=1 if index == 0 else 0, watts=round(powered * 7.5 + 20 * (1 + math.sin(n / 40)), 1),
                ))

        await db.commit()
    print(f"Seeded: login {DEV_USER} / {DEV_PASSWORD}, {len(prefix_rows)} demo prefixes, {len(LEASES)} demo leases, "
          f"{len(samples)} uplink samples for {len(devices)} routers and switches.")


if __name__ == "__main__":
    require_local_database()
    asyncio.run(seed())
