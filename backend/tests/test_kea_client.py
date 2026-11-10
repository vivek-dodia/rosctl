"""Kea Control Agent client: pure parsing of leases, subnets/pools and statistics."""
import pytest

from app.core.kea_client import (
    KeaClient, KeaCommandError, normalize_mac, parse_relay_agent_info, parse_subnet_stats, parse_subnets,
    pool_address_count,
)

# Shape of a real Kea record (store-extended-info): circuit-id "sfp-sfpplus2:50" (port:vlan),
# remote-id "02:00:00:aa:bb:cc" (the relay's MAC), both ASCII inside the TLV sub-options blob
RELAY_CONTEXT = {"ISC": {"relay-agent-info": {
    "remote-id": "30323A30303A30303A61613A62623A6363",
    "sub-options": "0x010F7366702D736670706C7573323A3530021130323A30303A30303A61613A62623A6363",
}}}


class TestParseRelayAgentInfo:
    def test_kea_record(self):
        circuit, remote, raw = parse_relay_agent_info(RELAY_CONTEXT)
        assert circuit == "sfp-sfpplus2:50"
        assert remote == "02:00:00:aa:bb:cc"
        assert raw == "0x010f7366702d736670706c7573323a3530021130323a30303a30303a61613a62623a6363"

    def test_remote_id_only_from_pre_parsed_field(self):
        ctx = {"ISC": {"relay-agent-info": {"remote-id": "30323A30303A30303A61613A62623A6363"}}}
        assert parse_relay_agent_info(ctx) == (None, "02:00:00:aa:bb:cc", None)

    def test_binary_values_kept_as_hex(self):
        # circuit-id of 4 raw bytes (not ASCII) → hex; remote-id ASCII → text
        ctx = {"ISC": {"relay-agent-info": {"sub-options": "0x" + "01" + "04" + "00010203" + "02" + "02" + "4142"}}}
        assert parse_relay_agent_info(ctx) == ("0x00010203", "AB", "0x01040001020302024142")

    def test_typed_header_is_dropped(self):
        # OLT: circuit-id = type 2, 54 bytes of text (PON-ONU id-OLT MAC-ONU MAC-ONU serial);
        # remote-id = type 0, 6 bytes (the OLT's MAC)
        text = "1-10-5c-e9-31-c6-75-3c-F0-A7-31-A1-19-DA-TPLG-31A119DA"
        circuit_tlv = "0138" + "0236" + text.encode().hex()
        remote_tlv = "0208" + "0006" + "5ce931c6753c"
        circuit, remote, _ = parse_relay_agent_info({"ISC": {"relay-agent-info": {"sub-options": "0x" + circuit_tlv + remote_tlv}}})
        assert circuit == text
        assert remote == "5c:e9:31:c6:75:3c"
        assert normalize_mac(remote) == "5C:E9:31:C6:75:3C"

    def test_six_binary_bytes_are_a_mac(self):
        ctx = {"ISC": {"relay-agent-info": {"sub-options": "0x" + "0104" + "00010001" + "0206" + "5ce931c6753c"}}}
        assert parse_relay_agent_info(ctx)[:2] == ("0x00010001", "5c:e9:31:c6:75:3c")
        # circuit-id that is itself a MAC
        ctx = {"ISC": {"relay-agent-info": {"sub-options": "0x" + "0106" + "789a18b64a9a" + "0206" + "e4fac4b25ff4"}}}
        assert parse_relay_agent_info(ctx)[:2] == ("78:9a:18:b6:4a:9a", "e4:fa:c4:b2:5f:f4")

    def test_truncated_blob_does_not_raise(self):
        ctx = {"ISC": {"relay-agent-info": {"sub-options": "0x010F7366"}}}
        circuit, remote, raw = parse_relay_agent_info(ctx)
        assert circuit is None and remote is None and raw == "0x010f7366"

    @pytest.mark.parametrize("ctx", [None, {}, {"ISC": {}}, {"ISC": {"relay-agent-info": "junk"}}, {"other": 1}])
    def test_absent(self, ctx):
        assert parse_relay_agent_info(ctx) == (None, None, None)

    def test_lease_carries_option82(self):
        lease = KeaClient._parse_lease({"ip-address": "10.0.2.41", "hw-address": "02:00:00:00:00:01", "user-context": RELAY_CONTEXT})
        assert lease is not None and lease.circuit_id == "sfp-sfpplus2:50" and lease.remote_id == "02:00:00:aa:bb:cc"


class TestNormalizeMac:
    @pytest.mark.parametrize("raw", ["d0:ea:11:b9:81:b7", "D0-EA-11-B9-81-B7", "d0ea11b981b7", "D0EA.11B9.81B7"])
    def test_formats_collapse_to_colon_upper(self, raw):
        assert normalize_mac(raw) == "D0:EA:11:B9:81:B7"

    @pytest.mark.parametrize("raw", [None, "", "d0:ea:11", "zz:zz:zz:zz:zz:zz:zz"])
    def test_invalid_returns_none(self, raw):
        assert normalize_mac(raw) is None


class TestPoolAddressCount:
    def test_range_is_inclusive(self):
        # The production pools: .41-.250 is 210 addresses, not 209 and not 254
        assert pool_address_count("100.65.1.41-100.65.1.250") == 210

    def test_range_tolerates_spaces(self):
        assert pool_address_count(" 100.65.1.41 - 100.65.1.250 ") == 210

    def test_cidr_pool(self):
        assert pool_address_count("100.65.1.0/25") == 128

    def test_reversed_range_is_zero_not_negative(self):
        assert pool_address_count("100.65.1.250-100.65.1.41") == 0

    def test_garbage_raises(self):
        with pytest.raises(ValueError):
            pool_address_count("not-a-pool")


class TestParseLease:
    def test_full_row(self):
        lease = KeaClient._parse_lease({
            "ip-address": "100.65.1.42", "hw-address": "d0:ea:11:b9:81:b7", "hostname": "cpe-01.",
            "subnet-id": 1, "state": 0, "cltt": 1700000000, "valid-lft": 3600,
        })
        assert lease is not None
        assert lease.hw_address == "D0:EA:11:B9:81:B7"
        assert lease.hostname == "cpe-01"  # trailing dot stripped
        assert lease.subnet_id == 1 and lease.is_active

    def test_empty_hostname_is_none(self):
        lease = KeaClient._parse_lease({"ip-address": "100.65.1.42", "hw-address": "d0ea11b981b7", "hostname": "  "})
        assert lease is not None and lease.hostname is None

    def test_declined_is_not_active(self):
        lease = KeaClient._parse_lease({"ip-address": "100.65.1.42", "hw-address": "d0ea11b981b7", "state": 1})
        assert lease is not None and not lease.is_active

    @pytest.mark.parametrize("row", [
        {"hw-address": "d0ea11b981b7"},                      # no IP
        {"ip-address": "100.65.1.42"},                        # no MAC
        {"ip-address": "100.65.1.42", "hw-address": "bad"},   # unparsable MAC
    ])
    def test_incomplete_rows_are_dropped(self, row):
        assert KeaClient._parse_lease(row) is None


class TestParseSubnets:
    def test_top_level_and_shared_networks(self):
        dhcp4 = {
            "subnet4": [
                {"id": 1, "subnet": "100.65.1.0/24", "pools": [{"pool": "100.65.1.41-100.65.1.250"}]},
            ],
            "shared-networks": [
                {"name": "sn", "subnet4": [
                    {"id": 5001, "subnet": "100.64.36.0/22", "pools": [{"pool": "100.64.36.10-100.64.39.250"}, {"pool": "100.64.36.2-100.64.36.5"}]},
                ]},
            ],
        }
        subnets = {s.id: s for s in parse_subnets(dhcp4)}
        assert subnets[1].cidr == "100.65.1.0/24" and subnets[1].pool_size == 210
        # 100.64.36.10 … 100.64.39.250 = (39·256+250) − (36·256+10) + 1 = 1009, plus the 4-address pool
        assert subnets[5001].pool_size == 1009 + 4
        assert subnets[5001].pools[0] == "100.64.36.10-100.64.39.250"

    def test_non_strict_cidr_is_normalised(self):
        subnets = parse_subnets({"subnet4": [{"id": 2, "subnet": "100.65.2.1/24"}]})
        assert subnets[0].cidr == "100.65.2.0/24"
        assert subnets[0].pool_size == 0  # no pools: static only

    def test_ipv6_and_broken_entries_skipped(self):
        dhcp4 = {"subnet4": [
            {"id": 9, "subnet": "2001:db8::/64"},
            {"id": "x", "subnet": "100.65.3.0/24"},
            {"subnet": "100.65.4.0/24"},
            {"id": 7, "subnet": "100.65.7.0/24", "pools": [{"pool": "garbage"}]},
        ]}
        subnets = parse_subnets(dhcp4)
        assert [s.id for s in subnets] == [7]
        assert subnets[0].pool_size == 0  # unparsable pool contributes nothing, subnet still listed


class TestParseSubnetStats:
    def test_latest_sample_wins_and_other_keys_ignored(self):
        args = {
            "subnet[10].assigned-addresses": [[5, "2026-11-09 04:29:22"], [4, "2026-11-09 04:14:22"]],
            "subnet[10].declined-addresses": [[0, "t"]],
            "subnet[10].total-addresses": [[210, "t"]],
            "subnet[10].pool[0].assigned-addresses": [[5, "t"]],  # per-pool stats are not subnet totals
            "pkt4-received": [[12345, "t"]],
            "subnet[11].assigned-addresses": [],                   # no samples
            "subnet[12].assigned-addresses": [["n/a", "t"]],       # unparsable value
        }
        stats = parse_subnet_stats(args)
        assert set(stats) == {10}
        assert stats[10].assigned_addresses == 5
        assert stats[10].declined_addresses == 0
        assert stats[10].total_addresses == 210


def test_command_error_carries_code():
    err = KeaCommandError("lease4-get-all", 2, "not supported")
    assert err.code == 2 and err.command == "lease4-get-all"
    assert "lease4-get-all" in str(err) and "code 2" in str(err)
