"""
GitHub API client for backup synchronization.
"""
import base64
import logging
from datetime import datetime
from typing import Optional, Tuple

import httpx

logger = logging.getLogger(__name__)


class GitHubClient:
    """Client for GitHub API operations."""

    def __init__(self, token: str, repo: str):
        """
        Initialize GitHub client.

        Args:
            token: GitHub personal access token
            repo: Repository in format "owner/repo"
        """
        self.token = token
        self.repo = repo
        self.base_url = "https://api.github.com"
        self.headers = {
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
        }

    async def push_backup(
        self,
        device_name: str,
        config: str,
        timestamp: str,
        version: str,
    ) -> Tuple[str, str]:
        """
        Push a backup configuration to GitHub.

        Args:
            device_name: Name/identity of the device
            config: Configuration content
            timestamp: Backup timestamp (YYYYMMDD-HHMMSS)
            version: RouterOS version

        Returns:
            Tuple of (commit_sha, commit_url)

        Raises:
            Exception on failure
        """
        # Sanitize device name for path
        safe_name = "".join(c if c.isalnum() or c in "-_" else "_" for c in device_name)

        # Path: backups/{device_name}/{timestamp}.rsc
        path = f"backups/{safe_name}/{timestamp}.rsc"

        # Check if file exists (to get SHA for update)
        existing_sha = await self._get_file_sha(path)

        # Encode content
        content_b64 = base64.b64encode(config.encode("utf-8")).decode("utf-8")

        # Commit message
        message = f"Backup: {device_name} ({version}) - {timestamp}"

        # Create or update file
        url = f"{self.base_url}/repos/{self.repo}/contents/{path}"

        payload = {
            "message": message,
            "content": content_b64,
        }

        if existing_sha:
            payload["sha"] = existing_sha

        async with httpx.AsyncClient() as client:
            response = await client.put(
                url,
                headers=self.headers,
                json=payload,
                timeout=30.0,
            )

            if response.status_code not in (200, 201):
                error_msg = response.json().get("message", response.text)
                raise Exception(f"GitHub API error: {error_msg}")

            data = response.json()
            commit_sha = data["commit"]["sha"]
            commit_url = data["commit"]["html_url"]

            logger.info(f"Pushed backup to {self.repo}/{path} (commit: {commit_sha[:8]})")
            return commit_sha, commit_url

    async def _get_file_sha(self, path: str) -> Optional[str]:
        """Get SHA of existing file, or None if it doesn't exist."""
        url = f"{self.base_url}/repos/{self.repo}/contents/{path}"

        async with httpx.AsyncClient() as client:
            response = await client.get(
                url,
                headers=self.headers,
                timeout=10.0,
            )

            if response.status_code == 200:
                return response.json().get("sha")

        return None

    async def test_connection(self) -> Tuple[bool, str]:
        """
        Test the GitHub connection and repository access.

        Returns:
            Tuple of (success, message)
        """
        try:
            url = f"{self.base_url}/repos/{self.repo}"

            async with httpx.AsyncClient() as client:
                response = await client.get(
                    url,
                    headers=self.headers,
                    timeout=10.0,
                )

                if response.status_code == 200:
                    data = response.json()
                    permissions = data.get("permissions", {})
                    can_push = permissions.get("push", False)

                    if can_push:
                        return True, f"Connected to {self.repo} with push access"
                    else:
                        return False, f"Connected to {self.repo} but no push access"

                elif response.status_code == 401:
                    return False, "Invalid GitHub token"

                elif response.status_code == 404:
                    return False, f"Repository {self.repo} not found or not accessible"

                else:
                    return False, f"GitHub API error: {response.status_code}"

        except Exception as e:
            return False, f"Connection error: {str(e)}"
