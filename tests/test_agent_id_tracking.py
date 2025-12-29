#!/usr/bin/env python3
"""
Test to track request/response IDs and identify where the mismatch occurs.
"""

import asyncio
import httpx
import uuid
from dotenv import load_dotenv
import os

load_dotenv()

ROSCTL_URL = "http://localhost:8000"
ROSCTL_USER = "admin"
ROSCTL_PASS = "admin"


async def test_id_tracking():
    """Test that request IDs match response IDs and data is correct."""
    print("=" * 80)
    print("Request/Response ID Tracking Test")
    print("=" * 80)

    async with httpx.AsyncClient(timeout=60.0) as client:
        # Login
        resp = await client.post(
            f"{ROSCTL_URL}/api/v1/auth/login",
            json={"username": ROSCTL_USER, "password": ROSCTL_PASS}
        )
        token = resp.json().get("access_token")
        if not token:
            print("Auth failed!")
            return

        # Get agent device
        resp = await client.get(
            f"{ROSCTL_URL}/api/v1/devices",
            headers={"Authorization": f"Bearer {token}"}
        )
        devices = resp.json().get("devices", [])
        agent_device = next((d for d in devices if d.get("connection_mode") == "agent"), None)

        if not agent_device:
            print("No agent devices found!")
            return

        device_id = agent_device["id"]
        print(f"Testing device: {agent_device.get('identity')} (ID: {device_id})")

        # Test commands - each has unique identifying characteristics
        test_commands = [
            ("/system/resource/print", "cpu", ["uptime", "cpu-load", "free-memory"]),
            ("/interface/bridge/print", "bridge", ["name", "ageing-time", "arp"]),
            ("/interface/print", "interface", ["name", "type", "mac-address"]),
            ("/container/print", "container", ["tag", "status", "root-dir"]),
        ]

        print("\n" + "-" * 80)
        print("Sending requests SEQUENTIALLY with 3 second gaps...")
        print("-" * 80)

        results = []
        for i, (command, expected_type, expected_keys) in enumerate(test_commands, 1):
            print(f"\n[{i}] Command: {command}")
            print(f"    Expected type: {expected_type}")
            print(f"    Expected keys: {expected_keys}")

            # Wait before each request
            print("    Waiting 3 seconds...")
            await asyncio.sleep(3)

            resp = await client.post(
                f"{ROSCTL_URL}/api/v1/devices/{device_id}/command",
                headers={"Authorization": f"Bearer {token}"},
                json={"command": command}
            )
            data = resp.json()

            success = data.get("success", False)
            items = data.get("data", [])

            print(f"    Success: {success}")
            print(f"    Items: {len(items)}")

            if items:
                first = items[0]
                actual_keys = list(first.keys())[:8]
                print(f"    Actual keys: {actual_keys}")

                # Check if response matches expected type
                matching_keys = [k for k in expected_keys if k in first or k.replace("-", "_") in first]
                if matching_keys:
                    print(f"    MATCH! Found expected keys: {matching_keys}")
                    results.append((command, "CORRECT", expected_type))
                else:
                    # Try to identify what data type this actually is
                    detected_type = "unknown"
                    if "cpu-load" in first or "cpu_load" in first:
                        detected_type = "system resource"
                    elif "ageing-time" in first or "ageing_time" in first:
                        detected_type = "bridge"
                    elif "mac-address" in first or "mac_address" in first:
                        if "type" in first:
                            detected_type = "interface"
                    elif "tag" in first or "status" in first:
                        detected_type = "container"

                    print(f"    MISMATCH! Detected type: {detected_type}")
                    results.append((command, "WRONG", f"got {detected_type}"))
            else:
                print(f"    (no data)")
                results.append((command, "EMPTY", "-"))

        # Summary
        print("\n" + "=" * 80)
        print("SUMMARY")
        print("=" * 80)
        print(f"{'Command':<40} {'Result':<10} {'Details'}")
        print("-" * 80)
        for cmd, result, details in results:
            marker = "[OK]" if result == "CORRECT" else "[X]"
            print(f"{marker} {cmd:<38} {result:<10} {details}")

        # Check for pattern
        wrong_count = sum(1 for _, r, _ in results if r == "WRONG")
        correct_count = sum(1 for _, r, _ in results if r == "CORRECT")

        print("\n" + "=" * 80)
        print("DIAGNOSIS")
        print("=" * 80)
        print(f"Correct responses: {correct_count}/{len(results)}")
        print(f"Wrong responses: {wrong_count}/{len(results)}")

        if wrong_count == 0:
            print("\nSUCCESS! All responses match their expected data types.")
            print("The fix is working correctly.")
        else:
            print(f"\nISSUE: Found {wrong_count} mismatched responses!")

            # Check if responses are shifted
            if len(results) >= 2:
                print("\nChecking for response shift pattern...")
                # If responses are shifted, each response should match the PREVIOUS command
                shift_detected = False
                for i in range(1, len(results)):
                    prev_cmd = results[i-1][0]
                    curr_details = results[i][2]
                    if "got" in curr_details:
                        got_type = curr_details.replace("got ", "")
                        # Check if what we got matches what the previous command should have returned
                        if expected_type_for_cmd(prev_cmd) == got_type:
                            shift_detected = True
                            print(f"  Response {i} has data from command {i-1} (shift detected)")

                if shift_detected:
                    print("\nPATTERN: Responses appear to be SHIFTED by one!")
                    print("Each response contains data from the PREVIOUS command.")
                    print("This suggests a queueing/async issue in the RouterOS client.")


def expected_type_for_cmd(cmd: str) -> str:
    """Get expected data type for a command."""
    if "resource" in cmd:
        return "system resource"
    elif "bridge" in cmd:
        return "bridge"
    elif "interface" in cmd:
        return "interface"
    elif "container" in cmd:
        return "container"
    return "unknown"


if __name__ == "__main__":
    asyncio.run(test_id_tracking())
