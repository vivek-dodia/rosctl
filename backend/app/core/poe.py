"""PoE readings for switches (and any other device with PoE-out ports).

Read on the connection the uplink traffic collector already has open, so recording PoE costs
no extra login: one print of ``/interface/ethernet/poe`` and, when that lists ports, one
``monitor once`` per 32 of them. A device without PoE-out answers the print with nothing (or
does not have the menu) and is skipped.
"""
import logging

logger = logging.getLogger(__name__)

MONITOR_CHUNK = 32
# poe-out-status values that are not a problem; anything else (short-circuit, overload,
# voltage-too-low, current-too-low, controller-error, ...) is counted as a fault
HEALTHY_STATUSES = {"powered-on", "waiting-for-load", "disabled", "off"}
POWERED = "powered-on"


def _number(value) -> float:
    try:
        return float(str(value).strip())
    except (TypeError, ValueError):
        return 0.0


def summarize_poe(config: list[dict], monitor: list[dict]) -> dict | None:
    """
    {watts, ports, ports_powered, ports_fault} from the PoE config rows and their monitor rows.

    None when the device has no PoE-out ports. Ports switched off in the config count as PoE
    ports but never as faults. Power is added up over powered ports only.
    """
    names = [row["name"] for row in config if row.get("name")]
    if not names:
        return None
    states = {row.get("name"): row for row in monitor}
    off = {row["name"] for row in config if row.get("name") and str(row.get("poe-out", "")).strip() == "off"}
    watts, powered, faults = 0.0, 0, 0
    for name in names:
        status = str(states.get(name, {}).get("poe-out-status") or "").strip()
        if status == POWERED:
            powered += 1
            watts += _number(states[name].get("poe-out-power"))
        elif status and status not in HEALTHY_STATUSES and name not in off:
            faults += 1
    return {"watts": round(watts, 1), "ports": len(names), "ports_powered": powered, "ports_fault": faults}


def read_poe(api) -> dict | None:
    """Worker thread: `summarize_poe` of the device behind an open RouterOS API connection."""
    try:
        config = api.get_resource("/interface/ethernet/poe").get()
    except Exception as e:  # noqa: BLE001 - no PoE menu on this model
        logger.debug(f"poe: menu unavailable: {e}")
        return None
    names = [row["name"] for row in config if row.get("name")]
    if not names:
        return None
    monitor: list[dict] = []
    for start in range(0, len(names), MONITOR_CHUNK):
        chunk = names[start:start + MONITOR_CHUNK]
        try:
            monitor.extend(dict(row) for row in api.get_resource("/interface/ethernet/poe").call(
                "monitor", {"numbers": ",".join(chunk), "once": ""}))
        except Exception as e:  # noqa: BLE001
            # Half a reading would look like ports losing power; record nothing instead
            logger.debug(f"poe: monitor failed: {e}")
            return None
    return summarize_poe(config, monitor)
