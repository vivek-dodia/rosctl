"""Adopted devices follow NetBox: role name, status, id and normalized role."""
from types import SimpleNamespace

from app.core.netbox_client import NetBoxDevice
from app.core.netbox_scheduler import apply_netbox_device, device_name_keys, match_device_by_name


def nb(id=303, name="000007.041.SW01", role="Access Switch", status="active") -> NetBoxDevice:
    return NetBoxDevice(id=id, name=name, device_type="CRS326", primary_ip=None, site_name="000007",
                        location_name=None, platform=None, role=role, status=status, url="")


def device(**kw):
    base = dict(netbox_id=None, device_role=None, netbox_status=None, role=None, role_source=None, identity=None, name=None)
    base.update(kw)
    return SimpleNamespace(**base)


def test_stale_role_name_is_replaced_and_status_recorded():
    # Adopted when the role was still called "Switch"; NetBox renamed it "Access Switch"
    d = device(netbox_id=303, device_role="Switch", role="switch", role_source="netbox")
    assert apply_netbox_device(d, nb(status="decommissioning"), {}) is True
    assert d.device_role == "Access Switch"
    assert d.netbox_status == "decommissioning"
    assert d.role == "switch" and d.role_source == "netbox"


def test_manual_class_is_kept_but_name_and_status_still_follow():
    d = device(netbox_id=303, device_role="Switch", role="router", role_source="manual")
    assert apply_netbox_device(d, nb(), {}) is True
    assert d.device_role == "Access Switch"
    assert d.role == "router" and d.role_source == "manual"


def test_override_map_applies():
    d = device(netbox_id=16, device_role="OOB-lte", role=None, role_source=None)
    assert apply_netbox_device(d, nb(id=16, role="OOB-lte"), {"oob-lte": "cpe"}) is True
    assert d.role == "cpe" and d.role_source == "netbox"


def test_no_change_reports_false():
    d = device(netbox_id=303, device_role="Access Switch", netbox_status="active", role="switch", role_source="netbox")
    assert apply_netbox_device(d, nb(), {}) is False


def test_hand_added_device_is_linked_by_name():
    d = device(identity="000007.041.sw01", name="Switch 41")
    by_name = {"000007.041.sw01": nb()}
    assert device_name_keys(d) == {"000007.041.sw01", "switch 41"}
    match = match_device_by_name(d, by_name)
    assert match is not None and match.id == 303
    assert apply_netbox_device(d, match, {}) is True
    assert d.netbox_id == 303 and d.device_role == "Access Switch" and d.role == "switch"


def test_name_match_prefers_identity_and_tolerates_blanks():
    assert match_device_by_name(device(identity="  ", name="X"), {"x": nb(name="X")}).id == 303
    assert match_device_by_name(device(identity=None, name=None), {"x": nb()}) is None
    assert device_name_keys(device()) == set()
