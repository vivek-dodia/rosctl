"""Device role inference from RouterOS board names and NetBox role names."""
import pytest

from app.core.device_roles import infer_role_from_board, map_netbox_role


@pytest.mark.parametrize("board,role", [
    ("cAP ax", "ap"), ("hAP ax^3", "ap"), ("wAP ac", "ap"), ("Audience", "ap"),
    ("SXTsq 5 ac", "cpe"), ("LHG 5", "cpe"), ("LtAP mini", "cpe"), ("Chateau LTE12", "cpe"),
    ("CRS326-24G-2S+", "switch"), ("CSS610-8G-2S+", "switch"), ("netPower 16P", "switch"),
    ("CCR2004-16G-2S+", "router"), ("RB5009UG+S+", "router"), ("hEX S", "router"), ("CHR", "router"),
    ("L009UiGS-2HaxD", "router"),
    ("x86", "router"),
])
def test_board_inference(board, role):
    assert infer_role_from_board(board) == role


@pytest.mark.parametrize("board", [None, "", "Unknown Board", "capture-device"])
def test_board_inference_unknown(board):
    # "capture-device" starts with "cap" but the boundary must stop it matching cAP
    assert infer_role_from_board(board) is None


@pytest.mark.parametrize("name,role", [
    ("Access Point", "ap"), ("wireless-access-point", "ap"), ("Customer Premises", "cpe"), ("CPE", "cpe"),
    ("Core Switch", "switch"), ("Core Router", "router"), ("Edge", "router"), ("Firewall", "router"),
])
def test_netbox_role_mapping(name, role):
    assert map_netbox_role(name) == role


def test_netbox_role_unknown():
    assert map_netbox_role("Server") is None
    assert map_netbox_role(None) is None
