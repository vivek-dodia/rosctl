#!/usr/bin/env python3
"""
Debug test - check agent version and monitor both sides.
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


async def check_agent_version():
    """Check agent version on CHR"""
    print("=" * 80)
    print("Agent Version Check")
    print("=" * 80)

    try:
        async with asyncssh.connect(
            host=CHR_IP,
            port=22,
            username=CHR_USER,
            password=CHR_PASS,
            known_hosts=None,
            connect_timeout=10,
        ) as conn:
            # Get container info
            result = await conn.run("/container/print detail", check=False, timeout=10)
            print(f"Containers on CHR:\n{result.stdout}")

            # Get recent container logs
            result = await conn.run("/log/print where topics~\"container\"", check=False, timeout=10)
            lines = result.stdout.strip().split('\n')[-20:]  # Last 20 lines
            print(f"\nRecent container logs:\n")
            for line in lines:
                print(f"  {line}")

    except Exception as e:
        print(f"SSH Error: {e}")


async def check_api_response_ids():
    """Check if request IDs match response IDs"""
    print("\n" + "=" * 80)
    print("API Response ID Check")
    print("=" * 80)

    async with httpx.AsyncClient() as client:
        # Get auth token
        resp = await client.post(
            f"{ROSCTL_URL}/api/v1/auth/login",
            json={"username": ROSCTL_USER, "password": ROSCTL_PASS}
        )
        token = resp.json().get("access_token")

        if not token:
            print("Auth failed!")
            return

        # Get device
        resp = await client.get(
            f"{ROSCTL_URL}/api/v1/devices",
            headers={"Authorization": f"Bearer {token}"}
        )
        devices = resp.json().get("devices", [])
        agent_devices = [d for d in devices if d.get("connection_mode") == "agent"]

        if not agent_devices:
            print("No agent devices!")
            return

        device = agent_devices[0]
        device_id = device["id"]

        print(f"Testing device: {device.get('identity')} (ID: {device_id})")
        print(f"Agent version: {device.get('agent_version', 'unknown')}")

        # Make a single request and check the raw response
        print("\nMaking single request to /interface...")
        resp = await client.post(
            f"{ROSCTL_URL}/api/v1/devices/{device_id}/command",
            headers={"Authorization": f"Bearer {token}"},
            json={"command": "/interface/print detail"},
            timeout=60.0
        )
        data = resp.json()
        print(f"Success: {data.get('success')}")
        print(f"Data items: {len(data.get('data', []))}")

        if data.get('data'):
            first = data['data'][0]
            print(f"First item keys: {list(first.keys())[:10]}")


async def test_direct_api_vs_agent():
    """Compare direct API access vs agent access"""
    print("\n" + "=" * 80)
    print("Direct API vs Agent Comparison")
    print("=" * 80)

    # Test via SSH (direct)
    print("\n[Direct SSH] Fetching /interface/bridge...")
    try:
        async with asyncssh.connect(
            host=CHR_IP,
            port=22,
            username=CHR_USER,
            password=CHR_PASS,
            known_hosts=None,
        ) as conn:
            result = await conn.run("/interface/bridge/print", check=False)
            lines = [l for l in result.stdout.strip().split('\n') if l.strip()]
            print(f"  Lines: {len(lines)}")
            for line in lines[:5]:
                print(f"  {line}")
    except Exception as e:
        print(f"  SSH Error: {e}")

    # Test via Agent (rosctl)
    print("\n[Via Agent] Fetching /interface/bridge/print detail...")
    async with httpx.AsyncClient(timeout=60.0) as client:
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

        if agent_device:
            resp = await client.post(
                f"{ROSCTL_URL}/api/v1/devices/{agent_device['id']}/command",
                headers={"Authorization": f"Bearer {token}"},
                json={"command": "/interface/bridge/print detail"}
            )
            data = resp.json()
            print(f"  Success: {data.get('success')}")
            print(f"  Items: {len(data.get('data', []))}")
            if data.get('data'):
                first = data['data'][0]
                print(f"  Keys: {list(first.keys())[:8]}")


async def main():
    await check_agent_version()
    await check_api_response_ids()
    await test_direct_api_vs_agent()


if __name__ == "__main__":
    asyncio.run(main())
