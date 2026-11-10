"""The resource-path -> permission-action mapping that guards /resource and staging."""
from types import SimpleNamespace

from app.api.devices import WRITABLE_RESOURCES
from app.core.permissions import (
    ACTION_CATEGORIES,
    AVAILABLE_ACTIONS,
    RESOURCE_WRITE_ACTIONS,
    resource_write_action,
    user_may_write_resource,
)


def user(allowed_actions):
    return SimpleNamespace(can_write=lambda action: action in allowed_actions)


def test_every_writable_resource_has_a_permission_action():
    # A writable path without a mapping would be refused for everyone; a mapping for a
    # path that is not writable would be dead configuration.
    assert set(RESOURCE_WRITE_ACTIONS) == set(WRITABLE_RESOURCES)


def test_mapped_actions_exist_in_the_catalog():
    assert set(RESOURCE_WRITE_ACTIONS.values()) <= set(AVAILABLE_ACTIONS)


def test_every_catalog_action_is_listed_in_exactly_one_category():
    categorised = [a for actions in ACTION_CATEGORIES.values() for a in actions]
    assert sorted(categorised) == sorted(AVAILABLE_ACTIONS)


def test_lookup_trims_and_is_exact():
    assert resource_write_action(" /interface/vlan ") == "vlans:write"
    assert resource_write_action("/interface/bridge/port") == "bridge-ports:write"
    assert resource_write_action("/interface/vlan/extra") is None
    assert resource_write_action("/system/reset-configuration") is None


def test_user_may_write_resource():
    assert user_may_write_resource(user({"vlans:write"}), "/interface/vlan") == (True, "vlans:write")
    assert user_may_write_resource(user({"vlans:write"}), "/ip/route") == (False, "ip-routes:write")
    # Unmapped paths are refused even for a user who can write everything else
    assert user_may_write_resource(user(set(AVAILABLE_ACTIONS)), "/system/package") == (False, None)
    # AUTH_DISABLED: there is no user object and nothing is checked
    assert user_may_write_resource(None, "/ip/route") == (True, None)
