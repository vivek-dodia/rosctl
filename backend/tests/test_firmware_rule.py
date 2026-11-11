"""When a device counts as needing a RouterOS update: only below the configured minimum release."""
import pytest

from app.api.firmware import DEFAULT_MIN_VERSION, is_outdated, update_target, valid_min_version

LTS = "7.24.6"
STABLE = "7.25.1"


def test_default_minimum_is_7_20():
    assert DEFAULT_MIN_VERSION == "7.20"


@pytest.mark.parametrize("current, outdated", [
    ("7.25.1", False),
    ("7.24.6", False),
    ("7.22", False),       # behind long-term and stable, but above the floor
    ("7.20.8", False),
    ("7.20.0", False),
    ("7.20", False),       # exactly the floor
    ("7.19.6", True),
    ("7.16.2", True),
    ("7.1", True),
    ("6.49.18", True),     # older major
    ("8.0", False),        # newer major
])
def test_flagged_only_below_7_20(current, outdated):
    assert is_outdated(current) is outdated
    assert is_outdated(current, "7.20") is outdated


def test_version_suffixes_are_ignored():
    assert is_outdated("7.22 (stable)") is False
    assert is_outdated("7.19.4 (long-term)") is True


def test_a_minimum_with_a_patch_level_is_compared_exactly():
    assert is_outdated("7.20.3", "7.20.4") is True
    assert is_outdated("7.20.4", "7.20.4") is False
    assert is_outdated("7.20", "7.20.4") is True      # 7.20 means 7.20.0
    assert is_outdated("7.21", "7.20.4") is False


def test_minimum_is_configurable():
    assert is_outdated("7.22", "7.24") is True
    assert is_outdated("7.19.6", "7.16") is False


def test_unknown_versions_are_never_flagged():
    assert is_outdated("") is False
    assert is_outdated("garbage") is False
    assert is_outdated("7") is False


def test_a_malformed_minimum_flags_nothing():
    for minimum in (None, "", "seven", "7", "7.20.4.1", "v7.20"):
        assert valid_min_version(minimum) is False
        assert is_outdated("6.49", minimum) is False
    for minimum in ("7.20", "7.20.4", " 7.20 ", "6.49.18"):
        assert valid_min_version(minimum) is True


def test_suggested_target_is_long_term_then_stable():
    assert update_target("7.19", STABLE, LTS) == (LTS, "long-term")
    assert update_target("7.19", STABLE, None) == (STABLE, "stable")
    assert update_target("7.19", None, None) == (None, None)
