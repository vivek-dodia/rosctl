#!/usr/bin/env python3
"""Test backup functionality against CHR"""

import asyncio
import asyncssh
import os
from dotenv import load_dotenv

load_dotenv()

CHR_IP = os.getenv("test_chr_ip", "192.168.10.243")
CHR_USER = os.getenv("test_chr_user", "admin")
CHR_PASS = os.getenv("test_chr_pw", "admin")


async def test_ssh_connection():
    """Test basic SSH connection"""
    print(f"Testing SSH connection to {CHR_IP}...")
    try:
        async with asyncssh.connect(
            host=CHR_IP,
            port=22,
            username=CHR_USER,
            password=CHR_PASS,
            known_hosts=None,
            connect_timeout=10,
        ) as conn:
            result = await conn.run("/system/identity/print", check=False)
            print(f"Identity: {result.stdout.strip()}")
            return True
    except Exception as e:
        print(f"SSH connection failed: {e}")
        return False


async def test_export_command():
    """Test /export command (used for backups)"""
    print(f"\nTesting /export command...")
    try:
        async with asyncssh.connect(
            host=CHR_IP,
            port=22,
            username=CHR_USER,
            password=CHR_PASS,
            known_hosts=None,
            connect_timeout=30,
        ) as conn:
            result = await conn.run("/export", check=False, timeout=120)
            config = result.stdout or ""

            if config:
                lines = config.split("\n")
                print(f"Export successful! Config size: {len(config)} bytes, {len(lines)} lines")
                print(f"\nFirst 10 lines:")
                for line in lines[:10]:
                    print(f"  {line}")
                print("  ...")
                return True
            else:
                print(f"Export returned empty. stderr: {result.stderr}")
                return False
    except Exception as e:
        print(f"Export failed: {e}")
        return False


async def test_system_resources():
    """Test fetching system resources"""
    print(f"\nTesting system resources...")
    try:
        async with asyncssh.connect(
            host=CHR_IP,
            port=22,
            username=CHR_USER,
            password=CHR_PASS,
            known_hosts=None,
            connect_timeout=10,
        ) as conn:
            result = await conn.run("/system/resource/print", check=False)
            print(f"Resources:\n{result.stdout}")
            return True
    except Exception as e:
        print(f"Failed: {e}")
        return False


async def main():
    print("=" * 60)
    print("rosctl Backup Test Suite")
    print("=" * 60)
    print(f"Target: {CHR_IP}")
    print(f"User: {CHR_USER}")
    print("=" * 60)

    results = []

    # Test 1: SSH Connection
    results.append(("SSH Connection", await test_ssh_connection()))

    # Test 2: Export Command (Backup)
    results.append(("Export Command", await test_export_command()))

    # Test 3: System Resources
    results.append(("System Resources", await test_system_resources()))

    # Summary
    print("\n" + "=" * 60)
    print("Test Results:")
    print("=" * 60)
    for name, passed in results:
        status = "PASS" if passed else "FAIL"
        print(f"  {name}: {status}")

    all_passed = all(r[1] for r in results)
    print("=" * 60)
    print(f"Overall: {'ALL TESTS PASSED' if all_passed else 'SOME TESTS FAILED'}")
    print("=" * 60)


if __name__ == "__main__":
    asyncio.run(main())
