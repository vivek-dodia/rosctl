#!/usr/bin/env python3
"""
Live debug test - SSH into CHR, check container logs while making requests.
This will help us see exactly what the agent is receiving and sending.
"""

import asyncio
import asyncssh
import httpx
from dotenv import load_dotenv
import os

load_dotenv()

CHR_IP = os.getenv("test_chr_ip", "192.168.10.243")
CHR_USER = os.getenv("test_chr_user", "admin")
CHR_PASS = os.getenv("test_chr_pw", "admin")

ROSCTL_URL = "http://localhost:8000"
ROSCTL_USER = "admin"
ROSCTL_PASS = "admin"


async def get_container_logs(conn) -> list:
    """Get recent container logs from CHR."""
    result = await conn.run('/log/print where topics~"container"', check=False, timeout=10)
    lines = result.stdout.strip().split('\n') if result.stdout else []
    return lines[-30:]  # Last 30 lines


async def make_api_request(token: str, device_id: int, command: str) -> dict:
    """Make a single API request to device."""
    async with httpx.AsyncClient(timeout=60.0) as client:
        resp = await client.post(
            f"{ROSCTL_URL}/api/v1/devices/{device_id}/command",
            headers={"Authorization": f"Bearer {token}"},
            json={"command": command}
        )
        return resp.json()


async def main():
    print("=" * 80)
    print("Live Agent Debug Test")
    print("=" * 80)

    # Get auth token
    async with httpx.AsyncClient() as client:
        resp = await client.post(
            f"{ROSCTL_URL}/api/v1/auth/login",
            json={"username": ROSCTL_USER, "password": ROSCTL_PASS}
        )
        token = resp.json().get("access_token")

        resp = await client.get(
            f"{ROSCTL_URL}/api/v1/devices",
            headers={"Authorization": f"Bearer {token}"}
        )
        devices = resp.json().get("devices", [])
        agent_device = next((d for d in devices if d.get("connection_mode") == "agent"), None)

    if not agent_device:
        print("No agent device found!")
        return

    device_id = agent_device["id"]
    print(f"Device: {agent_device.get('identity')} (ID: {device_id})")
    print(f"Agent version: {agent_device.get('agent_version', 'unknown')}")

    # Connect to CHR via SSH
    print(f"\nConnecting to CHR at {CHR_IP}...")
    async with asyncssh.connect(
        host=CHR_IP,
        port=22,
        username=CHR_USER,
        password=CHR_PASS,
        known_hosts=None,
    ) as conn:
        print("Connected to CHR")

        # Check container status
        result = await conn.run("/container/print", check=False, timeout=10)
        print(f"\nContainer status:\n{result.stdout}")

        # Test sequence
        test_commands = [
            ("/system/resource/print", "System Resources"),
            ("/interface/bridge/print", "Bridges"),
            ("/interface/print", "Interfaces"),
        ]

        print("\n" + "=" * 80)
        print("Starting Test Sequence")
        print("=" * 80)

        for command, label in test_commands:
            print(f"\n>>> Testing: {label}")
            print(f"    Command: {command}")

            # Get logs before request
            logs_before = await get_container_logs(conn)
            print(f"    Logs before: {len(logs_before)} lines")

            # Wait a moment
            await asyncio.sleep(1)

            # Make request
            print(f"    Making API request...")
            response = await make_api_request(token, device_id, command)

            # Wait for logs to update
            await asyncio.sleep(2)

            # Get logs after request
            logs_after = await get_container_logs(conn)
            print(f"    Logs after: {len(logs_after)} lines")

            # Show new log lines
            new_logs = logs_after[len(logs_before):] if len(logs_after) > len(logs_before) else logs_after[-5:]
            if new_logs:
                print(f"    New logs:")
                for line in new_logs:
                    if "Fetching" in line or "command" in line.lower():
                        print(f"      {line}")

            # Show response
            success = response.get("success", False)
            data = response.get("data", [])
            print(f"\n    Response:")
            print(f"      Success: {success}")
            print(f"      Items: {len(data)}")

            if data:
                first = data[0]
                keys = list(first.keys())[:8]
                print(f"      Keys: {keys}")

                # Identify data type
                if "cpu-load" in first or "cpu_load" in first or "uptime" in first:
                    print(f"      Data type: SYSTEM RESOURCE")
                elif "ageing-time" in first or "ageing_time" in first:
                    print(f"      Data type: BRIDGE")
                elif "mac-address" in first or "mac_address" in first:
                    if "type" in first and "running" in first:
                        print(f"      Data type: INTERFACE")
                else:
                    print(f"      Data type: UNKNOWN")

            print(f"\n    Waiting 3 seconds before next test...")
            await asyncio.sleep(3)

        # Final check - get ALL recent container logs
        print("\n" + "=" * 80)
        print("All Recent Container Logs")
        print("=" * 80)
        all_logs = await get_container_logs(conn)
        for line in all_logs:
            print(f"  {line}")


if __name__ == "__main__":
    asyncio.run(main())
