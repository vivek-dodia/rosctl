"""Vikunja: the text conversions and what rosctl keeps of a task."""
from datetime import datetime, timezone

from app.core.vikunja import clamp_priority, comment_html, html_to_text, parse_comment, parse_task, parse_time, text_to_html


def test_text_becomes_paragraphs_and_comes_back_unchanged():
    text = "Router lights are off.\nNo power light either.\n\nAsked to power cycle & call back <soon>."
    markup = text_to_html(text)
    assert markup == "<p>Router lights are off.<br>No power light either.</p><p>Asked to power cycle &amp; call back &lt;soon&gt;.</p>"
    assert html_to_text(markup) == text
    assert text_to_html(None) == "" and text_to_html("  \n ") == "" and html_to_text(None) == ""


def test_html_written_in_vikunja_reads_as_plain_text():
    assert html_to_text("<h2>Plan</h2><ul><li>call back</li><li>send <strong>tech</strong></li></ul>") == "Plan\n\ncall back\n\nsend tech"
    assert html_to_text("one<br/>two<BR>three") == "one\ntwo\nthree"


def test_times_drop_nanoseconds_and_year_one_means_never():
    assert parse_time("2026-12-14T23:50:42.947969879Z") == datetime(2026, 12, 14, 23, 50, 42, 947969, tzinfo=timezone.utc)
    assert parse_time("2026-12-14T23:50:42Z") == datetime(2026, 12, 14, 23, 50, 42, tzinfo=timezone.utc)
    assert parse_time("0001-01-01T00:00:00Z") is None and parse_time(None) is None and parse_time("soon") is None


def test_priority_is_kept_between_low_and_urgent():
    assert [clamp_priority(v) for v in (None, 0, 1, 3, 4, 5, "x")] == [2, 2, 1, 3, 4, 4, 2]


def test_task_copy_has_the_closed_time_only_when_done():
    row = {"id": 7, "identifier": "TKT-7", "title": " No internet ", "done": False, "priority": 0,
           "created": "2026-12-01T10:00:00Z", "updated": "2026-12-02T10:00:00Z", "done_at": "2026-12-01T11:00:00Z"}
    task = parse_task(row)
    assert (task["vikunja_task_id"], task["identifier"], task["title"], task["priority"], task["closed_at"]) == (7, "TKT-7", "No internet", 2, None)
    closed = parse_task({**row, "done": True})
    assert closed["done"] and closed["closed_at"] == datetime(2026, 12, 1, 11, 0, tzinfo=timezone.utc)
    assert parse_task({"title": "no id"}) is None
    assert parse_task({"id": 8})["title"] == "(no title)" and parse_task({"id": 8})["identifier"] == "#8"


def test_comment_carries_the_rosctl_author():
    stored = comment_html("maria", "Tech booked.\n\nTuesday 9am")
    ours = parse_comment({"id": 3, "comment": stored, "author": {"username": "rosctl"}, "created": "2026-12-01T10:00:00Z"})
    assert (ours["id"], ours["author"], ours["text"]) == (3, "maria", "Tech booked.\n\nTuesday 9am")
    theirs = parse_comment({"id": 4, "comment": "<p>written in Vikunja</p>", "author": {"username": "sam", "name": ""}})
    assert (theirs["author"], theirs["text"], theirs["created_at"]) == ("sam", "written in Vikunja", None)
    assert parse_comment({"comment": "<p><strong>Note:</strong> inline bold is not an author</p>", "author": {}})["author"] == "Vikunja"
