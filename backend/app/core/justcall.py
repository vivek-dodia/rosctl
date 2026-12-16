"""
JustCall: reading the phone system's call log (API v2.1).

`parse_call` turns one row of JustCall's call list into the fields rosctl keeps, and `parse_call_ai`
does the same for JustCall AI's record of one call; both are pure so they can be tested without
the network. `JustCallClient` does the HTTP.

The call list never carries a transcript, even with fetch_ai_data. It comes from the per-call
AI endpoint, and only when that is asked with fetch_transcription=true.
"""
import html
import logging
import re
from datetime import datetime, timezone
from typing import Any

import httpx

from app.core.units import normalize_phone

logger = logging.getLogger(__name__)

BASE_URL = "https://api.justcall.io/v2.1"
PAGE_SIZE = 100          # the API's maximum
MAX_PAGES = 100          # a stop for a runaway listing, 10,000 calls


def _text(value: Any, limit: int | None = None) -> str | None:
    text = str(value).strip() if value is not None else ""
    if not text:
        return None
    return text[:limit] if limit else text


def _name(value: Any) -> str | None:
    """A contact's name; JustCall fills the field with the number itself when it has no name."""
    name = _text(value, 150)
    return name if name and any(ch.isalpha() for ch in name) else None


def _note(value: Any) -> str | None:
    """An agent's note as plain text: JustCall stores line breaks as <br/> and may include other tags."""
    text = _text(value)
    if not text:
        return None
    text = re.sub(r"<br\s*/?>", "\n", text, flags=re.IGNORECASE)
    text = html.unescape(re.sub(r"<[^>]{1,200}>", "", text))
    return "\n".join(line.strip() for line in text.splitlines() if line.strip()) or None


def _transcript(value: Any) -> str | None:
    """JustCall AI's transcript as text, one line per turn: a list of turns, or already a string."""
    if isinstance(value, str):
        return _text(value)
    if not isinstance(value, list):
        return None
    lines = []
    for turn in value:
        if isinstance(turn, dict):
            speaker = _text(turn.get("speaker") or turn.get("speaker_name") or turn.get("name"))
            sentence = _text(turn.get("sentence") or turn.get("text") or turn.get("content"))
            if sentence:
                lines.append(f"{speaker}: {sentence}" if speaker else sentence)
        elif _text(turn):
            lines.append(str(turn).strip())
    return "\n".join(lines) or None


def parse_call(row: dict) -> dict | None:
    """One call as rosctl stores it, or None for a row without an id or a start time."""
    info, duration, ai = row.get("call_info") or {}, row.get("call_duration") or {}, row.get("justcall_ai") or {}
    try:
        call_id = int(row["id"])
        started = datetime.strptime(f"{row['call_date']} {row['call_time']}", "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc)
    except (KeyError, TypeError, ValueError):
        return None
    direction = (_text(info.get("direction")) or "").lower()
    return dict(
        justcall_id=call_id,
        call_sid=_text(row.get("call_sid"), 64),
        direction="incoming" if direction.startswith("in") else "outgoing",
        call_type=(_text(info.get("type"), 32) or "unknown").lower(),     # answered, missed, voicemail, abandoned, ...
        contact_number=normalize_phone(_text(row.get("contact_number"))),
        contact_name=_name(row.get("contact_name")),
        justcall_number=normalize_phone(_text(row.get("justcall_number"))),
        line_name=_text(row.get("justcall_line_name"), 100),
        agent_name=_text(row.get("agent_name"), 150),
        started_at=started,
        duration_seconds=int(duration.get("total_duration") or 0),
        talk_seconds=int(duration.get("conversation_time") or 0),
        disposition=_text(info.get("disposition"), 255),
        notes=_note(info.get("notes")),
        recording_url=_text(info.get("recording"), 1000),
        voicemail_text=_text(info.get("voicemail_transcription")),
        summary=_text(ai.get("call_summary")),
        transcript=_transcript(ai.get("call_transcription")),
        sentiment=_text(ai.get("customer_sentiment"), 32),
    )


def parse_call_ai(data: dict) -> dict:
    """The transcript, summary and sentiment from JustCall AI's record of one call; None where it has none."""
    return dict(
        transcript=_transcript(data.get("call_transcription")),
        summary=_text(data.get("call_summary")),
        sentiment=_text(data.get("customer_sentiment") or data.get("overall_sentiment"), 32),
    )


class JustCallError(Exception):
    """
    JustCall could not be read; the message is safe to show. `only_this` is True when JustCall
    answered, and refused just this request (HTTP 404 for one call, say): the next one may work.
    """

    def __init__(self, message: str, only_this: bool = False):
        super().__init__(message)
        self.only_this = only_this


class JustCallClient:
    def __init__(self, api_key: str, api_secret: str, base_url: str = BASE_URL, timeout: float = 30.0):
        self._headers = {"Authorization": f"{api_key}:{api_secret}", "Accept": "application/json"}
        self._base_url, self._timeout = base_url.rstrip("/"), timeout

    async def _get(self, client: httpx.AsyncClient, path: str, params: dict) -> dict:
        try:
            response = await client.get(f"{self._base_url}{path}", params=params, headers=self._headers)
        except httpx.HTTPError as error:
            raise JustCallError(f"JustCall could not be reached ({type(error).__name__})") from None
        if response.status_code in (401, 403):
            raise JustCallError("JustCall rejected the API key or secret")
        if response.status_code == 429:
            raise JustCallError("JustCall's rate limit was reached; the next sync will retry")
        if response.status_code >= 400:
            raise JustCallError(f"JustCall answered with HTTP {response.status_code}", only_this=True)
        try:
            return response.json()
        except ValueError:
            raise JustCallError("JustCall's answer was not JSON") from None

    async def test(self) -> int:
        """Check the credentials; returns how many calls JustCall holds."""
        async with httpx.AsyncClient(timeout=self._timeout) as client:
            body = await self._get(client, "/calls", {"per_page": 1})
        return int(body.get("total_count") or 0)

    async def call_ai(self, call_id: int) -> dict:
        """JustCall AI's transcript, summary and sentiment for one call (see parse_call_ai)."""
        async with httpx.AsyncClient(timeout=self._timeout) as client:
            body = await self._get(client, f"/calls_ai/{call_id}", {"fetch_transcription": "true"})
        data = body.get("data")
        return parse_call_ai(data if isinstance(data, dict) else {})

    async def list_calls(self, since: datetime) -> list[dict]:
        """
        Every call from `since` on, as raw rows. JustCall filters by date in the account's own
        timezone, so the date sent is a day early and the caller drops what is older than `since`.
        """
        rows: list[dict] = []
        params = {
            "from_datetime": since.astimezone(timezone.utc).strftime("%Y-%m-%d"), "per_page": PAGE_SIZE,
            "fetch_ai_data": "true", "sort": "id", "order": "desc",
        }
        async with httpx.AsyncClient(timeout=self._timeout) as client:
            for page in range(MAX_PAGES):
                body = await self._get(client, "/calls", {**params, "page": page})
                batch = body.get("data") or []
                rows.extend(row for row in batch if isinstance(row, dict))
                if len(batch) < PAGE_SIZE or not body.get("next_page_link"):
                    break
        return rows
