#!/usr/bin/env python3
"""
Serial test - one request at a time with delays.
This helps identify if the issue is a race condition.
"""

import asyncio
import httpx
from dotenv import load_dotenv
import os

load_dotenv()

ROSCTL_URL = "http://localhost:8000"
ROSCTL_USER = "admin"
ROSCTL_PASS = "admin"


async def get_auth_token():
    async with httpx.AsyncClient() as client:
        resp = await client.post(
            f"{ROSCTL_URL}/api/v1/auth/login",
            json={"username": ROSCTL_USER, "password": ROSCTL_PASS}
        )
        return resp.json().get("access_token") if resp.status_code == 200 else None


async def get_devices(token: str):
    async with httpx.AsyncClient() as client:
        resp = await client.get(
            f"{ROSCTL_URL}/api/v1/devices",
            headers={"Authorization": f"Bearer {token}"}
        )
        return resp.json().get("devices", []) if resp.status_code == 200 else []


async def execute_command(token: str, device_id: int, command: str):
    async with httpx.AsyncClient(timeout=60.0) as client:
        resp = await client.post(
            f"{ROSCTL_URL}/api/v1/devices/{device_id}/command",
            headers={"Authorization": f"Bearer {token}"},
            json={"command": command}
        )
        return resp.json()


async def test_serial():
    print("=" * 80)
    print("Serial Fetch Test (one request at a time)")
    print("=" * 80)

    token = await get_auth_token()
    if not token:
        print("Auth failed!")
        return

    devices = await get_devices(token)
    agent_devices = [d for d in devices if d.get("connection_mode") == "agent"]

    if not agent_devices:
        print("No agent devices!")
        return

    device = agent_devices[0]
    device_id = device["id"]
    print(f"Testing device: {device.get('identity')} (ID: {device_id})")

    # Test each command SERIALLY with delays
    test_commands = [
        ("/interface/print detail", "Interfaces"),
        ("/interface/bridge/print detail", "Bridges"),
        ("/container/print", "Containers"),
        ("/log/print", "Logs"),
    ]

    print("\n" + "-" * 80)
    for command, section in test_commands:
        print(f"\n>>> {section}: {command}")
        print("    Waiting 2 seconds before request...")
        await asyncio.sleep(2)

        response = await execute_command(token, device_id, command)

        success = response.get("success", False)
        data = response.get("data", [])
        error = response.get("error")

        print(f"    Success: {success}")
        if error:
            print(f"    Error: {error}")

        if data:
            print(f"    Items: {len(data)}")
            if data:
                first = data[0]
                keys = list(first.keys())[:8]
                print(f"    Keys: {keys}")

                # Identify what type of data this looks like
                if "cpu_load" in first or "architecture_name" in first:
                    print("    Looks like: SYSTEM RESOURCE DATA")
                elif "bridge" in first or "ageing_time" in first:
                    print("    Looks like: BRIDGE DATA")
                elif "mac_address" in first and "type" in first:
                    print("    Looks like: INTERFACE DATA")
                elif "tag" in first or "status" in first and "root_dir" in first:
                    print("    Looks like: CONTAINER DATA")
                elif "time" in first and "topics" in first:
                    print("    Looks like: LOG DATA")
                else:
                    print(f"    Unknown data type")
        else:
            print("    (no data)")

        print("    Waiting 1 second after request...")
        await asyncio.sleep(1)


if __name__ == "__main__":
    asyncio.run(test_serial())
