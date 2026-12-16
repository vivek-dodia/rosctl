"""JustCall rows as rosctl stores them (core/justcall.py), and unit names found in agents' notes."""
from datetime import datetime, timezone

from app.core.justcall import parse_call_ai, parse_call
from app.core.units import account_in_note, account_key, account_property, units_named_in

ROW = {
    "id": 9001, "call_sid": "CA123", "contact_number": "19545550142", "contact_name": "", "justcall_number": "13055550100",
    "justcall_line_name": "Support", "agent_name": "Agent One", "call_date": "2026-12-14", "call_time": "20:29:21",
    "call_user_date": "2026-12-14", "call_user_time": "15:29:21",
    "call_info": {"direction": "Incoming", "type": "Answered", "disposition": "Issue Resolved", "notes": " FedSunriseUnit101 slow wifi ",
                  "recording": "https://example.com/r.mp3", "voicemail_transcription": ""},
    "call_duration": {"total_duration": 75, "conversation_time": 60},
    "justcall_ai": {"call_summary": "", "customer_sentiment": "", "call_score": 0},
}


def test_parse_call_reads_the_fields_rosctl_keeps():
    call = parse_call(ROW)
    assert call["justcall_id"] == 9001 and call["direction"] == "incoming" and call["call_type"] == "answered"
    assert call["started_at"] == datetime(2026, 12, 14, 20, 29, 21, tzinfo=timezone.utc)     # the UTC pair, not the user's
    assert (call["contact_number"], call["justcall_number"]) == ("19545550142", "13055550100")
    assert (call["duration_seconds"], call["talk_seconds"]) == (75, 60)
    assert call["notes"] == "FedSunriseUnit101 slow wifi" and call["disposition"] == "Issue Resolved"
    assert call["contact_name"] is None and call["summary"] is None and call["transcript"] is None and call["voicemail_text"] is None


def test_parse_call_outgoing_and_ai_fields():
    row = {**ROW, "contact_name": "Maria Lopez", "call_info": {"direction": "Outgoing", "type": "unanswered"},
           "justcall_ai": {"call_summary": "Asked about wifi.", "customer_sentiment": "Positive",
                           "call_transcription": [{"speaker": "Agent", "sentence": "Hello"}, {"speaker": "Customer", "sentence": "Hi"}, {"sentence": ""}]}}
    call = parse_call(row)
    assert (call["direction"], call["call_type"], call["contact_name"]) == ("outgoing", "unanswered", "Maria Lopez")
    assert call["summary"] == "Asked about wifi." and call["sentiment"] == "Positive"
    assert call["transcript"] == "Agent: Hello\nCustomer: Hi"
    assert parse_call({**ROW, "justcall_ai": {"call_transcription": "plain text"}})["transcript"] == "plain text"


def test_parse_call_ai_reads_the_per_call_record():
    # The shape /calls_ai/{id}?fetch_transcription=true answers with
    ai = parse_call_ai({
        "call_summary": "", "customer_sentiment": "", "overall_sentiment": "Neutral",
        "call_transcription": [
            {"speaker_id": "1", "speaker_name": "+15550100", "sentence": "hello", "timestamp": {"starttime": 2, "endtime": 3}},
            {"speaker_id": "2", "speaker_name": "Agent One", "sentence": "hi, how can I help", "timestamp": {"starttime": 3, "endtime": 5}},
        ],
    })
    assert ai == {"transcript": "+15550100: hello\nAgent One: hi, how can I help", "summary": None, "sentiment": "Neutral"}
    assert parse_call_ai({"call_transcription": []}) == {"transcript": None, "summary": None, "sentiment": None}


def test_parse_call_tolerates_missing_and_odd_values():
    assert parse_call({}) is None
    assert parse_call({**ROW, "call_date": "not a date"}) is None
    bare = parse_call({"id": "7", "call_date": "2026-01-02", "call_time": "03:04:05"})
    assert bare["justcall_id"] == 7 and bare["direction"] == "outgoing" and bare["call_type"] == "unknown"
    assert bare["contact_number"] is None and bare["duration_seconds"] == 0
    assert parse_call({**ROW, "contact_name": "+ 13056201074"})["contact_name"] is None     # JustCall puts the number where a name is missing
    assert parse_call({**ROW, "contact_number": "anonymous"})["contact_number"] is None


ACCOUNTS = {account_key("FedSunriseUnit101"): 1, account_key("FedSunriseUnit10"): 2, account_key("FindlayUnit410"): 3}


def test_units_named_in_notes():
    assert units_named_in("#5088 FindlayUnit410 - Opt in for free internet service", ACCOUNTS) == [3]
    assert units_named_in("fedsunriseunit101: router offline", ACCOUNTS) == [1]
    assert units_named_in("FedSunrise Unit 101, also FindlayUnit410", ACCOUNTS) == [3, 1]
    assert units_named_in("FedSunriseUnit10 ok", ACCOUNTS) == [2]              # not unit 101
    assert units_named_in("FedSunriseUnit1012", ACCOUNTS) == []                # nor a longer number
    assert units_named_in("unit 101", ACCOUNTS) == [] and units_named_in(None, ACCOUNTS) == [] and units_named_in("", ACCOUNTS) == []


def test_notes_are_plain_text():
    def note(text):
        return parse_call({**ROW, "call_info": {**ROW["call_info"], "notes": text}})["notes"]
    assert note("Issue : - Savoy4Unit12K - Follow up<br/>TicketLink : https://example.com/t/1<br>") == "Issue : - Savoy4Unit12K - Follow up\nTicketLink : https://example.com/t/1"
    assert note("<p>Tom &amp; Ann</p>") == "Tom & Ann"
    assert note("<br/>") is None and note("a < b") == "a < b"


def test_account_named_in_a_note():
    assert account_in_note("#5055 EssexUnit216 - No Internet") == "EssexUnit216"
    assert account_in_note("Issue : - Savoy4Unit12K - Follow up for missed call") == "Savoy4Unit12K"
    assert account_in_note("#5022 NYCHA1452SterlingPl1B - 12/06/2026") == "NYCHA1452SterlingPl1B"
    assert account_in_note("called about billing for FindlayUnit202 again") == "FindlayUnit202"
    assert account_in_note("#5109 Atlantis-7-074_125: No Internet") == "Atlantis-7-074"
    assert account_in_note("Issue  : -  Sweetwater-B-005-Intermittent connection") == "Sweetwater-B-005"
    assert account_property("Atlantis-7-074") == "Atlantis" and account_property("Sweetwater-B-005") == "Sweetwater"
    assert account_in_note("follow-up on 12-06-2026, re-sent the text") is None    # dates and hyphenated words name nothing
    assert account_in_note("#5055 Customer called back") is None            # a plain word after the ticket number
    assert account_in_note("Issue : - Follow up for missed call") is None
    assert account_in_note("Unit 12 has no power") is None and account_in_note(None) is None


def test_property_of_an_account():
    assert account_property("EssexUnit216") == "Essex"
    assert account_property("Savoy4Unit12K") == "Savoy4"
    assert account_property("NYCHA1452SterlingPl1B") == "NYCHA1452SterlingPl"
    assert account_property("Lobby") == "Lobby"
    assert account_property("harborunit12") == "harbor"                       # agents do not capitalise consistently
    assert account_property("CommunityCenter5") == "CommunityCenter"          # "unit" inside a word is not the split
