"""
Tests that run real queries against PostgreSQL (search, fleet figures, site pages).

They need a scratch database and are skipped without one:

    TEST_DATABASE_URL=postgresql+asyncpg://rosctl:rosctl@localhost:5432/rosctl_test pytest tests/db

Every table in that database is dropped and recreated, so its name has to end in ``_test``.
The fixture data is loaded once and only read; `run` executes a coroutine with a session.
"""
import asyncio
import os
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.database import Base
from app.models import Device, InterfaceUsageDay, KeaLeaseRecord, KeaRelayLabel, PoeSample, Unit, UnitContact, KeaPrefix, Site, UplinkTrafficSample

TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL")

OLT_A, OLT_B = "5c:e9:31:c6:75:3c", "5c:e9:31:c6:74:4e"
SWITCH_MAC = "02:00:00:AA:BB:CC"
# mac, ip, hostname, vendor, circuit-id, remote-id, prefix key (None = lease outside every prefix)
LEASES = [
    ("A2:25:4A:04:B0:C4", "100.64.36.210", "hc220-g5", None, "1-10-5c-e9-31-c6-75-3c-F0-A7-31-A1-19-DA-TPLG-31A119DA", OLT_A, "essex"),
    ("B0:19:21:11:22:33", "100.64.36.227", "deco-x55", "TP-Link Systems Inc", "3-3-000005.001.OLT02-24-2F-D0-38-05-82-TPLG-D0380582", OLT_B, "essex"),
    ("B0:19:21:44:55:66", "100.64.36.233", "archer", "TP-Link Systems Inc", "3-7-000005.001.OLT02-F0-A7-31-A1-1D-7E-TPLG-31A11D7E", OLT_B, "essex"),
    ("78:9A:18:B6:4A:9A", "100.64.37.75", "MikroTik", "Routerboard.com", "4-31-5c-e9-31-c6-74-4e--TPLG-5F2014D6", OLT_B, "essex"),
    ("02:00:00:00:00:01", "10.0.2.41", "ap-lobby", None, "sfp-sfpplus2:50", SWITCH_MAC.lower(), "nycha"),
    ("AA:BB:CC:10:55:01", "10.0.2.77", "cpe-77", None, "ether3:1055", SWITCH_MAC.lower(), "nycha"),
    ("DE:AD:BE:EF:00:01", "192.168.9.9", "orphan", None, None, None, None),
]


async def _load(session: AsyncSession) -> None:
    now = datetime.now(timezone.utc)
    essex, nycha, empty = Site(name="000005", location="Essex St"), Site(name="000007", location="Bronx"), Site(name="000099")
    session.add_all([essex, nycha, empty])
    await session.flush()

    router = Device(name="000005.R1", identity="000005.R1", host="172.27.60.111", role="router", device_role="Router",
                    status="online", site_id=essex.id, serial="HR1", board="CCR2004")
    switch = Device(name="000007.052.SW01", identity="000007.052.SW01", host="192.168.44.108", role="switch",
                    device_role="Access Switch", status="online", site_id=nycha.id, interface_macs=[SWITCH_MAC], board="CRS326")
    down = Device(name="000007.053.SW02", identity="000007.053.SW02", host="192.168.44.109", role="switch",
                  device_role="Access Switch", status="offline", site_id=nycha.id, mac_address="02:00:00:AA:BB:DD")
    planned = Device(name="000007.R1", host="192.168.44.1", role="router", device_role="Router", status="offline",
                     netbox_status="planned", site_id=nycha.id)
    session.add_all([router, switch, down, planned])

    prefixes = {
        "essex": KeaPrefix(netbox_prefix_id=1, prefix="100.64.36.0/23", site_name="Essex", site_id=essex.id,
                           vlan="000005.001.vlanCX (1055)", total_addresses=510, active_leases=4, mikrotik_leases=1),
        "nycha": KeaPrefix(netbox_prefix_id=2, prefix="10.0.2.0/24", site_name="NYCHA", site_id=nycha.id,
                           vlan="000007.055.vlanAP (50)", total_addresses=254, active_leases=2, mikrotik_leases=0),
    }
    session.add_all(prefixes.values())
    await session.flush()

    for index, (mac, ip, hostname, vendor, circuit, remote, prefix) in enumerate(LEASES):
        session.add(KeaLeaseRecord(
            mac=mac, ip_address=ip, hostname=hostname, vendor=vendor, vendor_class="unknown", circuit_id=circuit, remote_id=remote,
            prefix_id=prefixes[prefix].id if prefix else None, state=0, active=True,
            first_seen=now - timedelta(days=index), last_seen=now - timedelta(minutes=index),
        ))
    session.add(KeaLeaseRecord(mac="00:11:22:33:44:55", ip_address="10.0.2.99", hostname="gone", vendor_class="unknown",
                               prefix_id=prefixes["nycha"].id, state=0, active=False, first_seen=now - timedelta(days=30),
                               last_seen=now - timedelta(days=20)))

    session.add(KeaRelayLabel(remote_id=OLT_A, label="Essex basement OLT"))

    # Five-minute uplink samples for two hours: the router carries ten times what the switch does,
    # and both peak together in the sample taken 30 minutes ago
    for device, scale in ((router, 10), (switch, 1)):
        for n in range(1, 25):
            peak = 2 if n == 6 else 1
            session.add(UplinkTrafficSample(
                device_id=device.id, sampled_at=now - timedelta(minutes=5 * n), interface="sfp-sfpplus1", rx_counter=0, tx_counter=0,
                rx_bps=scale * peak * 100_000_000, tx_bps=scale * peak * 10_000_000, seconds=300,
            ))

    # PoE: SW01 draws 120 W on 10 of 24 ports with one port in fault, the router 30 W on 2 of 4.
    # Both drew double in the reading 30 minutes ago. SW02 last reported two days ago.
    for device, watts, ports, powered, fault in ((switch, 120.0, 24, 10, 1), (router, 30.0, 4, 2, 0)):
        for n in range(1, 13):
            session.add(PoeSample(device_id=device.id, sampled_at=now - timedelta(minutes=5 * n),
                                  watts=watts * (2 if n == 6 else 1), ports=ports, ports_powered=powered, ports_fault=fault))
    session.add(PoeSample(device_id=down.id, sampled_at=now - timedelta(days=2), watts=50.0, ports=24, ports_powered=5, ports_fault=0))

    # Units: three at Essex (one of them gone from NetBox), two at NYCHA. Unit 101 has two
    # contacts; the property manager's number is on a unit at each site.
    def unit(tenant_id, site, code, label, **extra):
        return Unit(netbox_tenant_id=tenant_id, site_id=site.id, name=f"{site.name}.{code}.Unit{label}", unit=label,
                    group_name=f"{site.name}.{code}", building_code=code, **extra)
    u101 = unit(1, essex, "001", "101", description="EssexUnit101", building_name="12 Essex St")
    u102, u9 = unit(2, essex, "001", "102"), unit(3, essex, "001", "9")
    gone = unit(4, essex, "002", "201", removed_at=now)
    n101 = unit(5, nycha, "001", "101")
    session.add_all([u101, u102, u9, gone, n101])
    await session.flush()
    session.add_all([
        UnitContact(unit_id=u101.id, name="Maria Lopez", phone="19545550142", email="maria@example.com", confirmed_at=now),
        UnitContact(unit_id=u101.id, name="Property Manager", phone="12125550100", confirmed_at=now - timedelta(days=30)),
        UnitContact(unit_id=n101.id, name="Property Manager", phone="12125550100", confirmed_at=now - timedelta(days=2)),
    ])

    # Two LTE boxes: the first used 3 GB this month and 5 GB last month, the second 1 GB this
    # month; WireGuard bytes ride on top of LTE and must not be counted twice
    lab = Site(name="000100")
    session.add(lab)
    await session.flush()
    lte_a = Device(name="000005.OOB1", identity="000005.OOB1", host="10.9.0.1", role="oob", device_role="OOB", status="online", site_id=lab.id)
    lte_b = Device(name="000007.OOB1", identity="000007.OOB1", host="10.9.0.2", role="oob", device_role="OOB", status="online", site_id=lab.id)
    quiet = Device(name="000099.OOB1", host="10.9.0.3", role="oob", device_role="OOB", status="offline", site_id=lab.id)
    session.add_all([lte_a, lte_b, quiet])
    await session.flush()
    gb = 1_000_000_000
    this_month = now.date().replace(day=1)
    last_month = (this_month - timedelta(days=1)).replace(day=1)
    for device, kind, day, rx, tx in (
        (lte_a, "lte", this_month, 2 * gb, 1 * gb),
        (lte_a, "wireguard", this_month, 2 * gb, 1 * gb),
        (lte_a, "lte", last_month, 4 * gb, 1 * gb),
        (lte_b, "lte", this_month, gb, 0),
    ):
        session.add(InterfaceUsageDay(device_id=device.id, interface="lte1" if kind == "lte" else "wg0", kind=kind, day=day, rx_bytes=rx, tx_bytes=tx))
    await session.commit()


@pytest.fixture(scope="session")
def run():
    """`run(fn)` awaits `fn(session)` against the scratch database, loaded with the fixture data."""
    if not TEST_DATABASE_URL:
        pytest.skip("TEST_DATABASE_URL is not set; database tests need a scratch PostgreSQL database")
    database = make_url(TEST_DATABASE_URL).database or ""
    if not database.endswith("_test"):
        pytest.exit(f"TEST_DATABASE_URL points at {database!r}: refusing to drop tables in a database not named *_test", returncode=2)

    loop = asyncio.new_event_loop()
    engine = create_async_engine(TEST_DATABASE_URL, poolclass=NullPool)
    sessions = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    async def setup():
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.drop_all)
            await conn.run_sync(Base.metadata.create_all)
        async with sessions() as session:
            await _load(session)

    loop.run_until_complete(setup())

    def _run(fn):
        async def call():
            async with sessions() as session:
                return await fn(session)
        return loop.run_until_complete(call())

    yield _run
    loop.run_until_complete(engine.dispose())
    loop.close()
