"""PoE summary from RouterOS rows (core/poe.py)."""
from app.core.poe import read_poe, summarize_poe

CONFIG = [
    {"name": "ether1", "poe-out": "auto-on"},
    {"name": "ether2", "poe-out": "auto-on"},
    {"name": "ether3", "poe-out": "forced-on"},
    {"name": "ether4", "poe-out": "off"},
    {"name": "ether5", "poe-out": "auto-on"},
]
MONITOR = [
    {"name": "ether1", "poe-out-status": "powered-on", "poe-out-power": "6.4", "poe-out-voltage": "53.1"},
    {"name": "ether2", "poe-out-status": "waiting-for-load"},
    {"name": "ether3", "poe-out-status": "powered-on", "poe-out-power": "12.25"},
    {"name": "ether4", "poe-out-status": "disabled"},
    {"name": "ether5", "poe-out-status": "short-circuit"},
]


def test_adds_up_powered_ports_and_counts_faults():
    assert summarize_poe(CONFIG, MONITOR) == {"watts": 18.6, "ports": 5, "ports_powered": 2, "ports_fault": 1}


def test_no_poe_ports_is_none():
    assert summarize_poe([], []) is None
    assert summarize_poe([{"poe-out": "auto-on"}], []) is None      # a row without a name


def test_missing_power_and_missing_monitor_rows_count_as_zero():
    summary = summarize_poe(CONFIG[:2], [{"name": "ether1", "poe-out-status": "powered-on"}])
    assert summary == {"watts": 0.0, "ports": 2, "ports_powered": 1, "ports_fault": 0}


def test_a_port_switched_off_is_never_a_fault():
    config = [{"name": "ether1", "poe-out": "off"}]
    assert summarize_poe(config, [{"name": "ether1", "poe-out-status": "overload"}])["ports_fault"] == 0


class FakeApi:
    """Stands in for a routeros_api connection: one resource with get() and call("monitor")."""
    def __init__(self, config, monitor=None, fail=None):
        self.config, self.monitor, self.fail, self.calls = config, monitor or [], fail, []

    def get_resource(self, path):
        assert path == "/interface/ethernet/poe"
        return self

    def get(self):
        if self.fail == "print":
            raise RuntimeError("no such command prefix")
        return self.config

    def call(self, command, arguments):
        self.calls.append(arguments["numbers"])
        if self.fail == "monitor":
            raise RuntimeError("timeout")
        wanted = arguments["numbers"].split(",")
        return [row for row in self.monitor if row["name"] in wanted]


def test_read_poe():
    api = FakeApi(CONFIG, MONITOR)
    assert read_poe(api) == {"watts": 18.6, "ports": 5, "ports_powered": 2, "ports_fault": 1}
    assert api.calls == ["ether1,ether2,ether3,ether4,ether5"]


def test_read_poe_monitors_in_chunks():
    config = [{"name": f"ether{n}", "poe-out": "auto-on"} for n in range(1, 49)]
    monitor = [{"name": row["name"], "poe-out-status": "powered-on", "poe-out-power": "2"} for row in config]
    api = FakeApi(config, monitor)
    assert read_poe(api) == {"watts": 96.0, "ports": 48, "ports_powered": 48, "ports_fault": 0}
    assert [len(call.split(",")) for call in api.calls] == [32, 16]


def test_read_poe_records_nothing_without_a_full_reading():
    assert read_poe(FakeApi([], [])) is None                       # no PoE ports
    assert read_poe(FakeApi(CONFIG, fail="print")) is None         # no PoE menu
    assert read_poe(FakeApi(CONFIG, MONITOR, fail="monitor")) is None
