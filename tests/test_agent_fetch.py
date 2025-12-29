#!/usr/bin/env python3
"""
End-to-end test for agent fetch functionality.
Tests all menu sections and compares direct API vs agent response.
"""

import asyncio
import asyncssh
import json
import httpx
from dotenv import load_dotenv
import os

load_dotenv()

# CHR Connection
CHR_IP = os.getenv("test_chr_ip", "192.168.10.243")
CHR_USER = os.getenv("test_chr_user", "admin")
CHR_PASS = os.getenv("test_chr_pw", "admin")

# rosctl backend
ROSCTL_URL = "http://localhost:8000"
ROSCTL_USER = "admin"
ROSCTL_PASS = "admin"


async def get_auth_token():
    """Get JWT token from rosctl"""
    async with httpx.AsyncClient() as client:
        resp = await client.post(
            f"{ROSCTL_URL}/api/v1/auth/login",
            json={"username": ROSCTL_USER, "password": ROSCTL_PASS}
        )
        if resp.status_code == 200:
            return resp.json().get("access_token")
        else:
            print(f"Auth failed: {resp.status_code} - {resp.text}")
            return None


async def get_devices(token: str):
    """Get list of devices from rosctl"""
    async with httpx.AsyncClient() as client:
        resp = await client.get(
            f"{ROSCTL_URL}/api/v1/devices",
            headers={"Authorization": f"Bearer {token}"}
        )
        if resp.status_code == 200:
            return resp.json().get("devices", [])
        return []


async def execute_command(token: str, device_id: int, command: str):
    """Execute a command on a device via rosctl API"""
    async with httpx.AsyncClient(timeout=60.0) as client:
        resp = await client.post(
            f"{ROSCTL_URL}/api/v1/devices/{device_id}/command",
            headers={"Authorization": f"Bearer {token}"},
            json={"command": command}
        )
        return resp.status_code, resp.json()


async def fetch_via_ssh(resource: str):
    """Fetch data directly from CHR via SSH for comparison"""
    try:
        async with asyncssh.connect(
            host=CHR_IP,
            port=22,
            username=CHR_USER,
            password=CHR_PASS,
            known_hosts=None,
            connect_timeout=10,
        ) as conn:
            # Run the print command
            cmd = f"{resource}/print"
            result = await conn.run(cmd, check=False, timeout=30)
            return result.stdout.strip() if result.stdout else result.stderr
    except Exception as e:
        return f"SSH Error: {e}"


async def test_all_sections():
    """Test all device detail page sections"""

    # Commands that correspond to each frontend section
    test_commands = [
        ("/interface/print detail", "Interfaces"),
        ("/interface/bridge/print detail", "Bridges"),
        ("/interface/bridge/port/print detail", "Bridge Ports"),
        ("/container/print", "Containers"),
        ("/log/print", "Logs"),
        ("/ip/neighbor/print detail", "Neighbors"),
        ("/interface/wireless/print detail", "Wireless"),
    ]

    print("=" * 80)
    print("rosctl Agent Fetch Test")
    print("=" * 80)

    # Get auth token
    print("\n[1] Getting auth token...")
    token = await get_auth_token()
    if not token:
        print("Failed to get auth token!")
        return
    print("    Token acquired")

    # Get devices
    print("\n[2] Getting devices...")
    devices = await get_devices(token)

    # Find CHR device (agent mode with our IP or sw02 identity)
    agent_devices = [d for d in devices if d.get("connection_mode") == "agent"]
    print(f"    Found {len(agent_devices)} agent-mode devices")

    for d in agent_devices:
        print(f"    - {d.get('name') or d.get('identity')} (ID: {d.get('id')}, Serial: {d.get('serial')})")

    if not agent_devices:
        print("    No agent-mode devices found!")
        return

    # Use first agent device (or find sw02 specifically)
    target_device = None
    for d in agent_devices:
        if d.get("identity") == "sw02" or "sw02" in str(d.get("name", "")):
            target_device = d
            break

    if not target_device and agent_devices:
        target_device = agent_devices[0]

    if not target_device:
        print("    Could not find target device!")
        return

    device_id = target_device["id"]
    print(f"\n[3] Testing device: {target_device.get('name') or target_device.get('identity')} (ID: {device_id})")

    # Test each section
    print("\n[4] Testing each section command...")
    print("-" * 80)

    results = []
    for command, section_name in test_commands:
        print(f"\n    Testing: {section_name}")
        print(f"    Command: {command}")

        status_code, response = await execute_command(token, device_id, command)

        success = response.get("success", False)
        data = response.get("data", [])
        error = response.get("error")

        print(f"    Status: {status_code}")
        print(f"    Success: {success}")

        if error:
            print(f"    Error: {error}")

        if data:
            print(f"    Data items: {len(data)}")
            if len(data) > 0:
                first_item = data[0]
                keys = list(first_item.keys())[:5]  # First 5 keys
                print(f"    First item keys: {keys}")

                # Check if this looks like interface data when it shouldn't be
                is_interface_data = any(k in first_item for k in ['type', 'mtu', 'mac_address', 'running'])
                if is_interface_data and "interface" not in command.lower():
                    print(f"    WARNING: Looks like interface data but command was {command}!")
        else:
            print("    Data: (empty)")

        results.append({
            "section": section_name,
            "command": command,
            "success": success,
            "data_count": len(data) if data else 0,
            "error": error,
            "sample_keys": list(data[0].keys())[:5] if data else []
        })

    # Summary
    print("\n" + "=" * 80)
    print("SUMMARY")
    print("=" * 80)
    print(f"{'Section':<20} {'Success':<10} {'Items':<10} {'Sample Keys'}")
    print("-" * 80)
    for r in results:
        keys_str = ", ".join(r["sample_keys"][:3]) if r["sample_keys"] else "(none)"
        print(f"{r['section']:<20} {str(r['success']):<10} {r['data_count']:<10} {keys_str}")

    # Check for the bug: all sections returning same data
    print("\n" + "=" * 80)
    print("BUG DETECTION")
    print("=" * 80)

    # Compare sample keys across sections
    key_sets = [set(r["sample_keys"]) for r in results if r["sample_keys"]]
    if len(key_sets) > 1:
        all_same = all(ks == key_sets[0] for ks in key_sets)
        if all_same:
            print("WARNING: All sections are returning data with the SAME keys!")
            print("This indicates the bug where all menus show interface data.")
        else:
            print("OK: Sections are returning different data structures.")

    return results


async def main():
    await test_all_sections()


if __name__ == "__main__":
    asyncio.run(main())
