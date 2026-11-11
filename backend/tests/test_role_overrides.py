"""NetBox role name → rosctl role mapping, built-in patterns and the configurable override map."""
from app.core.device_roles import map_netbox_role, parse_role_overrides


def test_oob_roles_get_their_own_class():
    # Out-of-band LTE management boxes: their own class drives the LTE Simple view and the
    # monthly usage collector
    assert map_netbox_role("OOB-lte") == "oob"
    assert map_netbox_role("oob router") == "oob"      # not mistaken for a core router
    assert map_netbox_role("Out-of-band") == "oob"
    assert map_netbox_role("Router") == "router"


def test_override_wins_over_builtin_patterns():
    overrides = parse_role_overrides('{"Roof Switch": "other", "OOB-lte": "cpe"}')
    assert map_netbox_role("Roof Switch", overrides) == "other"   # built-in would say switch
    assert map_netbox_role("roof switch", overrides) == "other"   # case-insensitive
    assert map_netbox_role("OOB-lte", overrides) == "cpe"
    assert map_netbox_role("Access Switch", overrides) == "switch"  # untouched names keep the built-in


def test_parse_role_overrides_is_defensive():
    assert parse_role_overrides(None) == {}
    assert parse_role_overrides("") == {}
    assert parse_role_overrides("not json") == {}
    assert parse_role_overrides("[1,2]") == {}
    # unknown target roles are dropped, keys normalised
    assert parse_role_overrides('{" Foo ": "ROUTER", "Bar": "spaceship", "": "ap"}') == {"foo": "router"}
