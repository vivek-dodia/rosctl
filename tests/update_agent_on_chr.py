#!/usr/bin/env python3
"""
Update the agent container on CHR to the latest version.
"""

import asyncio
import asyncssh
from dotenv import load_dotenv
import os

load_dotenv()

CHR_IP = os.getenv("test_chr_ip", "192.168.10.243")
CHR_USER = os.getenv("test_chr_user", "admin")
CHR_PASS = os.getenv("test_chr_pw", "admin")


async def run_command(conn, cmd: str, desc: str = None) -> str:
    """Run a command and return output."""
    if desc:
        print(f"  {desc}...")
    result = await conn.run(cmd, check=False, timeout=60)
    output = result.stdout.strip() if result.stdout else ""
    if result.stderr:
        output += f"\n{result.stderr.strip()}"
    return output


async def main():
    print("=" * 80)
    print("Updating Agent Container on CHR")
    print("=" * 80)
    print(f"Host: {CHR_IP}")
    print()

    async with asyncssh.connect(
        host=CHR_IP,
        port=22,
        username=CHR_USER,
        password=CHR_PASS,
        known_hosts=None,
    ) as conn:
        # Step 1: Get current container info
        print("[1] Current container status:")
        output = await run_command(conn, "/container/print")
        print(output)
        print()

        # Step 2: Stop container
        print("[2] Stopping container...")
        output = await run_command(conn, "/container/stop [find]")
        await asyncio.sleep(3)
        print("    Waiting for container to stop...")
        await asyncio.sleep(5)

        # Step 3: Remove container
        print("[3] Removing container...")
        output = await run_command(conn, "/container/remove [find]")
        await asyncio.sleep(2)

        # Step 4: Pull new image
        print("[4] Pulling new agent image (ghcr.io/vivek-dodia/rosctl-agent:latest)...")
        # First check if there's an existing envlist
        output = await run_command(conn, "/container/envs/print")
        print(f"    Existing envs: {output if output else '(none)'}")

        # Get interface
        output = await run_command(conn, "/interface/veth/print")
        print(f"    Veth interfaces:\n    {output}")

        # Step 5: Add new container
        print("[5] Creating new container...")
        # Note: Using existing envlist and interface
        add_cmd = (
            '/container/add remote-image=ghcr.io/vivek-dodia/rosctl-agent:latest '
            'interface=veth-rosctl root-dir=rosctl-agent envlist=rosctl-envs '
            'logging=yes start-on-boot=yes'
        )
        output = await run_command(conn, add_cmd)
        print(f"    {output if output else '(container added)'}")

        # Wait for image pull
        print("[6] Waiting for image to pull...")
        for i in range(30):
            await asyncio.sleep(5)
            output = await run_command(conn, "/container/print")
            if "pulling" not in output.lower() and "extracting" not in output.lower():
                print(f"    {output}")
                break
            print(f"    Still pulling... ({(i+1)*5}s)")
        else:
            print("    Timeout waiting for image pull")

        # Step 6: Start container
        print("[7] Starting container...")
        output = await run_command(conn, "/container/start [find]")
        await asyncio.sleep(5)

        # Verify
        print("[8] Final container status:")
        output = await run_command(conn, "/container/print detail")
        print(output)

        # Check logs
        print("\n[9] Recent container logs:")
        await asyncio.sleep(5)
        output = await run_command(conn, '/log/print where topics~"container"')
        lines = output.split('\n')[-15:]
        for line in lines:
            print(f"    {line}")

        print("\n" + "=" * 80)
        print("Done! Container should be updated to v1.2.1")
        print("=" * 80)


if __name__ == "__main__":
    asyncio.run(main())
