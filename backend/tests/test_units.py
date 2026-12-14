"""Units: phone numbers, and reading site / building / unit out of NetBox rows (core/units.py)."""
import pytest

from app.core.units import format_phone, normalize_phone, plan_units, unit_label, unit_sort_key


@pytest.mark.parametrize("raw", ["(954) 555-0142", "954.555.0142", "954-555-0142", "+1 954 555 0142", "19545550142", "001 954 555 0142"])
def test_phone_numbers_normalise_to_one_form(raw):
    assert normalize_phone(raw) == "19545550142"


def test_phone_numbers_that_are_not_numbers():
    assert normalize_phone("") is None and normalize_phone(None) is None
    assert normalize_phone("ext 12") is None
    assert normalize_phone("1" * 16) is None
    assert normalize_phone("+44 20 7946 0958") == "442079460958"


def test_format_phone():
    assert format_phone("19545550142") == "+1 (954) 555-0142"
    assert format_phone("442079460958") == "+442079460958"
    assert format_phone(None) is None


def test_unit_label():
    assert unit_label("000027.001.Unit101", "000027.001") == "101"
    assert unit_label("000011.001.Unit1212", "000011.001") == "1212"
    assert unit_label("Unit01", "000008.001") == "01"
    assert unit_label("1B", "000007.001") == "1B"
    assert unit_label("000027.001.PH-A", "000027.001") == "PH-A"


def test_unit_sort_key_orders_numbers_numerically():
    units = ["1001", "101", "2", "PH", "10"]
    assert sorted(units, key=lambda u: unit_sort_key("001", u)) == ["2", "10", "101", "1001", "PH"]
    assert unit_sort_key("001", "999") < unit_sort_key("002", "1")


SITES = [
    {"id": 132, "name": "000027", "custom_fields": {"unit_groups": [{"id": 4, "name": "000027.001"}, {"id": 5, "name": "000027.002"}]}},
    {"id": 7, "name": "000007", "custom_fields": {"unit_groups": None}},
    {"id": 9, "name": "000011", "custom_fields": {}},
]
LOCATIONS = [{"id": 183, "name": "5010 N Nob Hill Rd, Sunrise, FL 33351, USA", "facility": "001", "site": {"id": 132, "name": "000027"}}]
GROUPS = [
    {"id": 4, "name": "000027.001", "custom_fields": {"building": {"id": 183}}},     # linked to its building
    {"id": 5, "name": "000027.002", "custom_fields": {"building": None}},             # only listed on the site
    {"id": 1, "name": "000007.001", "custom_fields": {}},                             # only its name says where
    {"id": 8, "name": "Wholesale", "custom_fields": {}},                              # not a unit group
]
TENANTS = [
    {"id": 8, "name": "000027.001.Unit101", "description": "FedSunriseUnit101", "group": {"id": 4}},
    {"id": 9, "name": "000027.002.Unit101", "description": "", "group": {"id": 5}},
    {"id": 3, "name": "1B", "description": "", "group": {"id": 1}},
    {"id": 20, "name": "Acme Corp", "description": "", "group": {"id": 8}},
    {"id": 21, "name": "No group", "description": "", "group": None},
]


def test_plan_units_resolves_site_and_building_three_ways():
    planned = {p.netbox_tenant_id: p for p in plan_units(GROUPS, SITES, LOCATIONS, TENANTS)}
    assert sorted(planned) == [3, 8, 9]
    linked = planned[8]
    assert (linked.site_name, linked.group_name, linked.building_code, linked.unit) == ("000027", "000027.001", "001", "101")
    assert linked.building_name == "5010 N Nob Hill Rd, Sunrise, FL 33351, USA" and linked.description == "FedSunriseUnit101"
    listed = planned[9]
    assert (listed.site_name, listed.building_code, listed.building_name, listed.description) == ("000027", "002", None, None)
    named = planned[3]
    assert (named.site_name, named.building_code, named.unit) == ("000007", "001", "1B")


def test_plan_units_with_nothing_in_netbox():
    assert plan_units([], SITES, LOCATIONS, TENANTS) == []
    assert plan_units(GROUPS, SITES, LOCATIONS, []) == []
