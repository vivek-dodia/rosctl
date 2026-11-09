"""Which credential sets an adopted device gets by default."""
from types import SimpleNamespace

from app.api.enrollment import choose_default_credential


def cs(id, name, kind, username="rosctl"):
    return SimpleNamespace(id=id, name=name, credential_type=kind, username=username, encrypted_password="enc")


SETS = [
    cs(1, "admin", "api", "admin"),
    cs(2, "admin", "ssh", "admin"),
    cs(3, "fleet", "api"),
    cs(4, "fleet", "ssh"),
    cs(5, "ap-only", "api", "ap"),
]


def test_configured_default_wins():
    chosen, reason = choose_default_credential("3", SETS, "api")
    assert chosen.id == 3 and reason == "configured default"


def test_configured_default_of_wrong_type_is_ignored():
    chosen, reason = choose_default_credential("3", SETS, "ssh")  # 3 is an API set
    assert chosen.id == 2 and "'admin'" in reason


def test_ssh_pairs_with_the_api_sets_name_before_admin():
    chosen, reason = choose_default_credential("", SETS, "ssh", prefer_name="fleet")
    assert chosen.id == 4 and "named like the API set" in reason


def test_falls_back_to_admin_then_only_set():
    chosen, _ = choose_default_credential("", SETS, "api")
    assert chosen.id == 1  # "admin" API set
    only = [cs(9, "whatever", "ssh")]
    chosen, reason = choose_default_credential(None, only, "ssh")
    assert chosen.id == 9 and reason.startswith("only SSH set")


def test_none_when_nothing_fits():
    many = [cs(7, "a", "api"), cs(8, "b", "api")]
    chosen, reason = choose_default_credential("", many, "api")
    assert chosen is None and "no 'admin' set" in reason
    chosen, reason = choose_default_credential("", [], "ssh")
    assert chosen is None and "no SSH credential sets" in reason
