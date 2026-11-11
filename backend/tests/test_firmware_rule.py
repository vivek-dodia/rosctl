"""When a device counts as needing a RouterOS update."""
import pytest

from app.api.firmware import ALLOWED_MINOR_LAG, is_outdated, update_target

LTS = "7.24.6"
STABLE = "7.25.1"


def test_measured_against_long_term_not_stable():
    assert update_target("7.22", STABLE, LTS) == (LTS, "long-term")
    # Feed without a long-term entry: fall back to stable
    assert update_target("7.22", STABLE, None) == (STABLE, "stable")
    assert update_target("7.22", None, None) == (None, None)


@pytest.mark.parametrize("current, outdated", [
    ("7.25.1", False),   # ahead of long-term (on stable)
    ("7.24.6", False),   # on long-term
    ("7.24.0", False),   # same minor, older patch
    ("7.23.2", False),   # one minor behind: tolerated
    ("7.23", False),
    ("7.22", True),      # two minors behind
    ("7.22.9", True),
    ("7.16.2", True),
    ("6.49.18", True),   # older major
    ("8.0", False),      # newer major
])
def test_one_minor_release_behind_long_term_is_tolerated(current, outdated):
    assert ALLOWED_MINOR_LAG == 1
    assert is_outdated(current, LTS) is outdated


def test_version_suffixes_are_ignored():
    assert is_outdated("7.23.1 (stable)", LTS) is False
    assert is_outdated("7.21.3 (long-term)", LTS) is True


def test_unknown_versions_are_never_flagged():
    assert is_outdated("", LTS) is False
    assert is_outdated("garbage", LTS) is False
    assert is_outdated("7.20", None) is False
    assert is_outdated("7", LTS) is False


def test_lag_is_configurable():
    assert is_outdated("7.23.2", LTS, allowed_minor_lag=0) is True
    assert is_outdated("7.24.0", LTS, allowed_minor_lag=0) is False
    assert is_outdated("7.22", LTS, allowed_minor_lag=2) is False
