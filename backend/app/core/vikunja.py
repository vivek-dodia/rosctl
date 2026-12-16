"""
Vikunja, the task tracker that stores rosctl's tickets.

A ticket is one task in one Vikunja project: its title, details, priority, open or closed state
and comments live there. rosctl talks to it as a single service account, so the person who wrote
a comment is recorded in the comment itself.
"""
import html
import re
from datetime import datetime, timezone

import httpx

PAGE_SIZE = 50      # Vikunja's default maximum per page
MAX_PAGES = 200
PRIORITIES = {1: "low", 2: "normal", 3: "high", 4: "urgent"}
DEFAULT_PRIORITY = 2

_AUTHOR = re.compile(r"^\s*<p><strong>([^<]{1,100}):</strong></p>")


def text_to_html(text: str | None) -> str:
    """Plain text as the HTML Vikunja stores: a paragraph per blank-line block, line breaks kept."""
    blocks = re.split(r"\n\s*\n", (text or "").replace("\r\n", "\n").strip())
    return "".join(f"<p>{html.escape(block.strip()).replace(chr(10), '<br>')}</p>" for block in blocks if block.strip())


def html_to_text(markup: str | None) -> str:
    """Vikunja's HTML as plain text."""
    text = re.sub(r"<br\s*/?>", "\n", markup or "", flags=re.IGNORECASE)
    text = re.sub(r"</(p|div|li|h[1-6]|blockquote|tr)>", "\n\n", text, flags=re.IGNORECASE)
    text = html.unescape(re.sub(r"<[^>]+>", "", text))
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def comment_html(author: str, text: str) -> str:
    """A comment as stored: who wrote it in rosctl, then what they wrote."""
    return f"<p><strong>{html.escape(author)}:</strong></p>{text_to_html(text)}"


def parse_time(value) -> datetime | None:
    """Vikunja's timestamps (nanosecond precision; year 1 means 'never')."""
    if not isinstance(value, str) or value.startswith("0001-"):
        return None
    trimmed = re.sub(r"(\.\d{6})\d+", r"\1", value.strip()).replace("Z", "+00:00")
    try:
        parsed = datetime.fromisoformat(trimmed)
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def clamp_priority(value) -> int:
    """Vikunja has priorities 0 (unset) to 5; rosctl uses 1 to 4."""
    try:
        number = int(value)
    except (TypeError, ValueError):
        return DEFAULT_PRIORITY
    return DEFAULT_PRIORITY if number <= 0 else min(number, 4)


def parse_task(row: dict) -> dict | None:
    """The part of a Vikunja task rosctl keeps a copy of, or None for a row without an id."""
    try:
        task_id = int(row["id"])
    except (KeyError, TypeError, ValueError):
        return None
    done = bool(row.get("done"))
    return dict(
        vikunja_task_id=task_id,
        identifier=str(row.get("identifier") or f"#{task_id}")[:32],
        title=(str(row.get("title") or "").strip() or "(no title)")[:250],
        done=done,
        priority=clamp_priority(row.get("priority")),
        opened_at=parse_time(row.get("created")),
        updated_at=parse_time(row.get("updated")),
        closed_at=parse_time(row.get("done_at")) if done else None,
    )


def parse_comment(row: dict) -> dict:
    """A comment with its real author: the rosctl user named in it, else the Vikunja account."""
    markup = str(row.get("comment") or "")
    named = _AUTHOR.match(markup)
    account = row.get("author") or {}
    return dict(
        id=int(row.get("id") or 0),
        author=named.group(1) if named else (account.get("name") or account.get("username") or "Vikunja"),
        text=html_to_text(markup[named.end():] if named else markup),
        created_at=parse_time(row.get("created")),
    )


class VikunjaError(Exception):
    """Vikunja could not be used; the message is safe to show."""

    def __init__(self, message: str, not_found: bool = False):
        super().__init__(message)
        self.not_found = not_found


class VikunjaClient:
    def __init__(self, url: str, token: str, project_id: int, timeout: float = 15.0):
        self._api = f"{url.rstrip('/')}/api/v1"
        self._headers = {"Authorization": f"Bearer {token}", "Accept": "application/json"}
        self._project_id, self._timeout = project_id, timeout

    async def _send(self, client: httpx.AsyncClient, method: str, path: str, **kwargs) -> httpx.Response:
        try:
            response = await client.request(method, f"{self._api}{path}", headers=self._headers, **kwargs)
        except httpx.HTTPError as error:
            raise VikunjaError(f"Vikunja could not be reached ({type(error).__name__})") from None
        if response.status_code == 401:
            raise VikunjaError("Vikunja rejected the API token")
        if response.status_code == 403:
            raise VikunjaError("The Vikunja API token is not allowed to do this")
        if response.status_code == 404:
            raise VikunjaError("Vikunja no longer has this", not_found=True)
        if response.status_code >= 400:
            raise VikunjaError(f"Vikunja answered with HTTP {response.status_code}")
        return response

    async def _json(self, method: str, path: str, **kwargs):
        async with httpx.AsyncClient(timeout=self._timeout) as client:
            response = await self._send(client, method, path, **kwargs)
        try:
            return response.json()
        except ValueError:
            raise VikunjaError("Vikunja's answer was not JSON") from None

    async def test(self) -> str:
        """Check the token and the project; returns the project's title."""
        project = await self._json("GET", f"/projects/{self._project_id}")
        return str(project.get("title") or "")

    async def create_task(self, title: str, details: str | None, priority: int) -> dict:
        body = {"title": title, "description": text_to_html(details), "priority": priority}
        return await self._json("PUT", f"/projects/{self._project_id}/tasks", json=body)

    async def get_task(self, task_id: int) -> dict:
        return await self._json("GET", f"/tasks/{task_id}")

    async def update_task(self, task_id: int, **changes) -> dict:
        """
        Change some of a task's fields. Vikunja resets whatever an update leaves out, so the
        task is read first and sent back whole.
        """
        task = await self.get_task(task_id)
        task.update(changes)
        return await self._json("POST", f"/tasks/{task_id}", json=task)

    async def list_tasks(self, since: datetime | None = None) -> list[dict]:
        """Every task of the project, or only those changed after `since`."""
        query = f"project = {self._project_id}"
        if since is not None:
            query += f' && updated > "{since.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}"'
        return await self._pages("/tasks", {"filter": query, "per_page": PAGE_SIZE, "sort_by": "id", "order_by": "asc"})

    async def _pages(self, path: str, params: dict) -> list[dict]:
        """Every row of a paged list, page after page."""
        rows: list[dict] = []
        async with httpx.AsyncClient(timeout=self._timeout) as client:
            for page in range(1, MAX_PAGES + 1):
                response = await self._send(client, "GET", path, params={**params, "page": page})
                try:
                    batch = response.json()
                except ValueError:
                    raise VikunjaError("Vikunja's answer was not JSON") from None
                if not isinstance(batch, list) or not batch:
                    break
                rows.extend(batch)
                if page >= int(response.headers.get("x-pagination-total-pages") or 1):
                    break
        return rows

    async def list_comments(self, task_id: int) -> list[dict]:
        """All of a task's comments, oldest first: a long ticket has more than one page of them."""
        return await self._pages(f"/tasks/{task_id}/comments", {"per_page": PAGE_SIZE})

    async def add_comment(self, task_id: int, author: str, text: str) -> dict:
        return await self._json("PUT", f"/tasks/{task_id}/comments", json={"comment": comment_html(author, text)})
