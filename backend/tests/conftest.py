"""Shared fixtures. The suite covers pure logic only: no database, no network.

`app.database` builds an engine at import time from settings defaults, which is harmless
(no connection is opened until a session is used), so modules can be imported directly.
"""
import os

os.environ.setdefault("SECRET_KEY", "test-secret-key")
os.environ.setdefault("LOG_LEVEL", "WARNING")
# A developer .env may switch authentication off; the security tests need it on
os.environ["AUTH_DISABLED"] = "false"

import pytest  # noqa: E402

from app.core.kea_client import KeaLease  # noqa: E402
from app.core.netbox_client import NetBoxPrefix  # noqa: E402


@pytest.fixture
def make_lease():
    """Build an active, unexpired KeaLease with sensible defaults."""
    def _make(ip: str, mac: str = "AA:BB:CC:00:00:01", hostname: str | None = None,
              subnet_id: int | None = 1, state: int = 0) -> KeaLease:
        return KeaLease(
            ip_address=ip, hw_address=mac, hostname=hostname, subnet_id=subnet_id,
            state=state, cltt=1_900_000_000, valid_lft=86400,
        )
    return _make


@pytest.fixture
def make_prefix():
    """Build a NetBoxPrefix as fetch_prefixes() would return it."""
    def _make(id: int, prefix: str, site: str | None = "000007", status: str = "active",
              children: int = 0, vlan: str | None = None) -> NetBoxPrefix:
        return NetBoxPrefix(
            id=id, prefix=prefix, site_name=site, role_slug="cgnat", status=status,
            description=None, vlan=vlan, children=children,
        )
    return _make
