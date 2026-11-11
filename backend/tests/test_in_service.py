"""Devices that NetBox does not list as active must not be reported as offline."""
import pytest
from sqlalchemy.dialects import postgresql

from app.api.devices import IN_SERVICE, is_in_service, summarize_status_counts


@pytest.mark.parametrize("status, expected", [
    (None, True),            # not from NetBox, or never synced
    ("", True),
    ("active", True),
    ("Active", True),
    (" active ", True),
    ("planned", False),
    ("staged", False),
    ("decommissioning", False),
    ("offline", False),      # NetBox's own "offline" lifecycle status
    ("inventory", False),
    ("failed", False),
])
def test_is_in_service(status, expected):
    assert is_in_service(status) is expected


def test_sql_expression_treats_missing_status_as_active():
    sql = str(IN_SERVICE.compile(dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}))
    assert "coalesce" in sql.lower() and "'active'" in sql and "netbox_status" in sql


def test_planned_and_decommissioned_devices_are_not_offline():
    # The reported case: 2 decommissioning + 2 planned devices that no longer answer
    rows = [
        ("online", "direct", True, 280),
        ("offline", "direct", False, 4),
        ("online", "agent", True, 3),
    ]
    counts = summarize_status_counts(rows)
    assert counts["offline"] == 0
    assert counts["inactive"] == 4
    assert counts["online"] == 283
    assert counts["total"] == 287 and counts["direct"] == 284 and counts["agent"] == 3


def test_real_outages_are_still_counted():
    rows = [
        ("online", "direct", True, 10),
        ("offline", "direct", True, 2),
        ("unknown", "direct", True, 1),
        ("offline", "direct", False, 4),
        ("online", "direct", False, 1),   # decommissioning but still answering: not in service either
    ]
    counts = summarize_status_counts(rows)
    assert (counts["online"], counts["offline"], counts["unknown"], counts["inactive"]) == (10, 2, 1, 5)
    assert counts["online"] + counts["offline"] + counts["unknown"] + counts["inactive"] == counts["total"]
