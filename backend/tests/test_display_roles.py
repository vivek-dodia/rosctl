"""Display-role buckets for the devices page and dashboard."""
from app.api.devices import ROLE_FILTER_UNASSIGNED, merge_role_counts


def test_case_variants_fold_into_the_most_common_spelling():
    rows = [("Aggregation Switch", 3), ("Aggregation switch", 1), ("Access Switch", 119), (None, 2), ("", 1)]
    assert merge_role_counts(rows) == {"Aggregation Switch": 4, "Access Switch": 119, ROLE_FILTER_UNASSIGNED: 3}


def test_tie_breaks_alphabetically_and_trims():
    assert merge_role_counts([(" router ", 1), ("Router", 1)]) == {"Router": 2}


def test_empty():
    assert merge_role_counts([]) == {}
