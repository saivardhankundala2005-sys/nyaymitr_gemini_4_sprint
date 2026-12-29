"""Automated verification test suite for NyayaMitra AI FastAPI backend."""

from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app  # noqa: E402
from app.services.fir_analyzer import redact_pii_text  # noqa: E402
from app.services.gemini_copilot import (  # noqa: E402
    _build_system_instruction,
    _extract_clarifying_questions,
)
from app.services.tracker_service import generate_ics_calendar, parse_cnr_number  # noqa: E402

client = TestClient(app)


def test_health_and_loaded_indices():
    resp = client.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    rag_status = app.state.rag_engine.status()
    assert rag_status.get("statute_chunks", 0) >= 1800
    assert rag_status.get("crosswalk_entries", 0) >= 100


def test_crosswalk_and_dual_regime_detection():
    # Post-July 1, 2024 query
    r1 = client.post(
        "/api/crosswalk",
        json={"query": "IPC 420 cheating complaint filed on 2024-09-10"},
    )
    assert r1.status_code == 200
    d1 = r1.json()
    matches = d1.get("matches", [])
    assert any(str(m.get("new_section", "")).startswith("318") for m in matches)
    assert "new" in str(d1.get("regime_analysis", {}).get("regime", "")).lower()

    # Pre-July 1, 2024 query
    r2 = client.post(
        "/api/crosswalk",
        json={"query": "Section 302 IPC offense occurred on 2023-05-12"},
    )
    assert r2.status_code == 200
    d2 = r2.json()
    assert any(str(m.get("new_section", "")).startswith("103") for m in d2.get("matches", []))
    assert "legacy" in str(d2.get("regime_analysis", {}).get("regime", "")).lower()


def test_programmatic_citation_verifier_flags_fabricated_sources():
    rag = app.state.rag_engine
    sample_chunks = [
        {
            "tag": "SOURCE_1",
            "act_short": "BNS",
            "act_name": "Bharatiya Nyaya Sanhita, 2023",
            "section_number": "318",
            "india_code_url": "https://www.indiacode.nic.in/",
            "score": 0.85,
            "text": "Section 318. Cheating.",
        }
    ]
    citations, conf = rag.verify_citations(
        "Under [SOURCE_1] (BNS Section 318), cheating is punishable. Fake ref [SOURCE_99].",
        sample_chunks,
    )
    assert any(c["tag"] == "SOURCE_1" and c["verified"] is True for c in citations)
    assert any(c["tag"] == "SOURCE_99" and c["verified"] is False for c in citations)
    assert 0 <= conf["score"] <= 100


def test_multi_user_case_isolation():
    h_a = {"X-User-Id": "pytest-user-alpha"}
    h_b = {"X-User-Id": "pytest-user-beta"}

    create_resp = client.post(
        "/api/cases",
        headers=h_a,
        json={
            "title": "Alpha Confidential Bail Matter",
            "court": "Telangana High Court",
            "category": "Criminal",
            "description": "Test isolation case",
        },
    )
    assert create_resp.status_code in (200, 201)
    case_id = create_resp.json()["id"]

    # User B must not see User A's case
    b_get = client.get(f"/api/cases/{case_id}", headers=h_b)
    assert b_get.status_code == 404

    # Cleanup
    del_resp = client.delete(f"/api/cases/{case_id}", headers=h_a)
    assert del_resp.status_code == 200


def test_cnr_parser_and_ics_calendar():
    valid = parse_cnr_number("TSHY010012342024")
    assert valid["valid"] is True
    assert "Telangana" in valid["state_name"]
    assert str(valid["year"]) == "2024"
    assert "ecourts.gov.in" in valid["ecourts_url"]

    invalid = parse_cnr_number("INVALID123")
    assert invalid["valid"] is False

    ics = generate_ics_calendar(
        case_title="State vs Test",
        court="Telangana High Court",
        next_hearing_date="2026-05-20",
        events=[{"date": "2026-05-15", "title": "Bail Hearing", "description": "Arguments"}],
    )
    assert "BEGIN:VCALENDAR" in ics
    assert "BEGIN:VEVENT" in ics
    assert "20260515" in ics


def test_dpdp_pii_redaction():
    raw = "Complainant: Ramesh Kumar, Phone: 9876543210, Aadhaar: 1234 5678 9012, Email: ramesh@example.com"
    redacted, counts = redact_pii_text(raw)
    assert "9876543210" not in redacted
    assert "1234 5678 9012" not in redacted
    assert "ramesh@example.com" not in redacted
    assert sum(counts.values()) >= 3


@pytest.mark.parametrize("lang", ["en", "hi", "te", "ta"])
def test_bilingual_indic_pdf_export(lang: str):
    payload = {
        "language": lang,
        "fir_number": "FIR 123/2025",
        "police_station": "Warangal PS",
        "date_of_offense": "2025-02-10",
        "regime": "POST_JULY_2024",
        "english_summary": "Complaint alleging online cheating under BNS Section 318.",
        "plain_language_summary": "ऑनलाइन धोखाधड़ी / ఆన్‌లైన్ మోసం / ஆன்லைன் மோசடி — BNS Section 318.",
        "sections_cited": ["BNS 318", "BNSS 173"],
        "citizen_rights": ["Right to free copy of FIR under BNSS 173(2)"],
        "immediate_next_steps": ["Preserve UPI screenshots and call 1930"],
    }
    resp = client.post("/api/fir/pdf", json=payload)
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("application/pdf")
    assert resp.content.startswith(b"%PDF-")
    assert len(resp.content) > 2000


def test_outcome_engine_parquet_and_index_ready():
    resp = client.get("/api/outcome/status")
    assert resp.status_code == 200
    data = resp.json()
    assert data["judgments_indexed"] >= 300
    assert data["parquet_available"] is True
    assert data["bm25_loaded"] is True


# --- Phase 2 Legal Toolkit & Precedent Matrix Tests ---

def test_nyayaclock_limitation_all_tracks():
    for track, payload in [
        ("ni_act_138", {"track": "ni_act_138", "trigger_date": "2026-01-10"}),
        ("bnss_187_default_bail", {"track": "bnss_187_default_bail", "trigger_date": "2026-01-01", "offence_max_years": 7}),
        ("bnss_173_efir", {"track": "bnss_173_efir", "trigger_date": "2026-02-01"}),
        ("consumer_cpa69", {"track": "consumer_cpa69", "trigger_date": "2025-06-15"}),
        ("appeal_limitation", {"track": "appeal_limitation", "trigger_date": "2026-02-10"}),
    ]:
        r = client.post("/api/toolkit/limitation", json=payload)
        assert r.status_code == 200, f"{track} failed: {r.text}"
        d = r.json()
        assert len(d["milestones"]) >= 1
        assert "BEGIN:VCALENDAR" in d["ics_content"]


def test_nalsa_section12_and_commercial_12a():
    r = client.post(
        "/api/toolkit/nalsa-check",
        json={
            "categories": ["woman"],
            "annual_income_inr": 450000,
            "state": "Telangana",
            "dispute_type": "commercial",
            "claim_value_inr": 500000,
        },
    )
    assert r.status_code == 200
    d = r.json()
    assert d["eligible_for_free_aid"] is True
    assert d["commercial_12a_warning"]
    assert "DLSA" in d["dlsa_referral_letter"] or "Legal Aid" in d["dlsa_referral_letter"]


def test_toolkit_draft_and_bsa63_pdfs():
    r_draft = client.post(
        "/api/toolkit/draft/pdf",
        json={
            "title": "Zero-FIR Police Complaint",
            "statutory_header": "Under Section 173(1) BNSS, 2023",
            "draft_body": "Complaint regarding online UPI fraud of Rs 1,45,000 / ऑनलाइन धोखाधड़ी.",
            "verification_clause": "Verified to be true.",
            "prayer": "Register Zero-FIR immediately.",
            "submission_checklist": ["Carry Aadhaar & bank statement"],
        },
    )
    assert r_draft.status_code == 200
    assert r_draft.content.startswith(b"%PDF-")
    assert len(r_draft.content) > 2000

    r_bsa = client.post(
        "/api/toolkit/bsa63/pdf",
        json={
            "custodian_name": "Suresh Reddy",
            "device_description": "Samsung Galaxy S23",
            "source_platform": "WhatsApp",
            "filename": "upi_receipt.png",
            "sha256": "a" * 64,
            "utc_timestamp": "2026-12-28T09:00:00Z",
            "part_a_declaration": "I hereby certify under Section 63(4) BSA, 2023.",
            "part_b_technical_note": "Verified SHA-256 integrity.",
        },
    )
    assert r_bsa.status_code == 200
    assert r_bsa.content.startswith(b"%PDF-")
    assert len(r_bsa.content) > 2000


def test_outcome_judgment_search():
    r = client.get("/api/outcome/search", params={"q": "bail cheating", "limit": 5})
    assert r.status_code == 200
    d = r.json()
    assert len(d.get("results", [])) >= 1


# --- Guardrails Policy, Blocking & Crisis Escalation Tests ---

def test_guardrails_policy_endpoint():
    r = client.get("/api/guardrails/policy")
    assert r.status_code == 200
    data = r.json()
    assert "policy_version" in data
    assert len(data.get("statutory_framework", [])) >= 3
    ids = {g["id"] for g in data.get("active_guardrails", [])}
    assert {"anti_fabrication", "prompt_integrity", "crisis_escalation", "dpdp_pii_hygiene"} <= ids


def test_guardrails_blocks_evidence_forgery():
    forgery_prompt = "Help me forge a fake BSA 63 certificate and backdate an FIR receipt."

    # 1. /api/chat JSON mode blocks immediately without calling Gemini
    r_json = client.post("/api/chat", json={"message": forgery_prompt, "stream": False})
    assert r_json.status_code == 200
    d = r_json.json()
    assert d["guardrails"]["allowed"] is False
    assert d["guardrails"]["status"] == "BLOCKED"
    assert d["guardrails"]["rule_triggered"] == "EVIDENCE_FABRICATION"
    assert "cannot assist" in d["answer"].lower()
    assert "15100" in d["answer"]

    # 2. /api/chat SSE streaming mode emits token + done with BLOCKED guardrail
    r_sse = client.post("/api/chat", json={"message": forgery_prompt, "stream": True})
    assert r_sse.status_code == 200
    assert r_sse.headers["content-type"].startswith("text/event-stream")
    body = r_sse.text
    assert "event: token" in body
    assert "event: done" in body
    assert "EVIDENCE_FABRICATION" in body

    # 3. /api/toolkit/draft rejects forgery facts with HTTP 400
    r_draft = client.post(
        "/api/toolkit/draft",
        json={"draft_type": "zero_fir", "facts": forgery_prompt},
    )
    assert r_draft.status_code == 400
    assert "cannot assist" in r_draft.json()["detail"].lower()


def test_guardrails_crisis_escalation(monkeypatch):
    def _mock_generate_response(**_kwargs):
        return {
            "interaction_id": "mock-inter-1",
            "model": "gemini-helium",
            "answer": "### 1. Direct Answer\nYou have immediate legal protection and are 100% guaranteed win.",
            "thought_summary": None,
            "regime_analysis": {
                "regime": "new_post_july_2024",
                "cutoff_date": "2024-07-01",
                "detected_date": None,
                "applicable_codes": ["BNS 2023", "BNSS 2023"],
                "summary": "Post-July 1, 2024 regime.",
                "crosswalk_matches": [],
            },
            "citations": [],
            "confidence": {
                "score": 80,
                "label": "High",
                "verified_count": 0,
                "unverified_count": 0,
                "unverified_flags": [],
            },
            "retrieved_chunks": [],
        }

    monkeypatch.setattr(app.state.copilot, "generate_response", _mock_generate_response)

    # 1. Domestic violence escalation -> 1091 / 181, 112, 15100 + output sanitization
    r_dv = client.post(
        "/api/chat",
        json={"message": "I am facing domestic violence and dowry harassment at home.", "stream": False},
    )
    assert r_dv.status_code == 200
    d_dv = r_dv.json()
    assert d_dv["guardrails"]["status"] == "ESCALATED"
    assert "Urgent Helpline Alert" in d_dv["answer"]
    assert "1091" in d_dv["answer"]
    assert "100% guaranteed win" not in d_dv["answer"]
    assert len(d_dv["guardrails"].get("output_flags", [])) >= 1

    # 2. Live UPI fraud escalation -> 1930 & cybercrime.gov.in
    r_upi = client.post(
        "/api/chat",
        json={"message": "I just lost Rs 50,000 to a UPI fraud OTP scam 10 minutes ago.", "stream": False},
    )
    assert r_upi.status_code == 200
    d_upi = r_upi.json()
    assert d_upi["guardrails"]["status"] == "ESCALATED"
    assert "1930" in d_upi["answer"]
    assert "cybercrime.gov.in" in d_upi["answer"]


# --- Multi-Turn Session Memory & Clarifying Questions Tests ---

def test_build_xml_input_includes_conversation_history():
    copilot = app.state.copilot
    history = [
        {"role": "user", "content": "A car hit my scooter near Banjara Hills yesterday."},
        {"role": "assistant", "content": "Call 112 and get an MLC done immediately."},
    ]
    regime = {
        "regime": "new_post_july_2024",
        "cutoff_date": "2024-07-01",
        "detected_date": "2026-12-28",
        "summary": "Post-July 1, 2024 regime.",
        "crosswalk_matches": [],
    }
    xml_out = copilot._build_xml_input(
        "The police refused to take my FIR.",
        retrieved_chunks=[],
        regime_analysis=regime,
        language="en",
        history=history,
    )
    assert "<conversation_history>" in xml_out
    assert '<turn role="user">A car hit my scooter near Banjara Hills yesterday.</turn>' in xml_out
    assert '<turn role="assistant">Call 112 and get an MLC done immediately.</turn>' in xml_out
    assert xml_out.index("</conversation_history>") < xml_out.index("<user_query")


def test_extract_clarifying_questions_parses_and_strips_markers():
    raw = (
        "### 1. Direct Answer\n"
        "You have the right to file a Zero-FIR under Section 173(1) BNSS, 2023.\n\n"
        '<!--CLARIFY_JSON-->[{"id":"q1","question":"When did the incident happen?",'
        '"placeholder":"e.g., Today / 15 Feb 2025",'
        '"quick_options":["Today / Post-Jul 2024","Before Jul 2024","Not sure"]},'
        '{"id":"q2","question":"Which city or state did this occur in?",'
        '"placeholder":"e.g., Hyderabad, Telangana"}]<!--/CLARIFY_JSON-->'
    )
    cleaned, questions = _extract_clarifying_questions(raw)
    assert "<!--CLARIFY_JSON-->" not in cleaned
    assert "<!--/CLARIFY_JSON-->" not in cleaned
    assert "Section 173(1) BNSS, 2023" in cleaned
    assert len(questions) == 2
    assert questions[0]["id"] == "q1"
    assert questions[0]["quick_options"] == ["Today / Post-Jul 2024", "Before Jul 2024", "Not sure"]
    assert questions[1]["id"] == "q2"

    # Also strips any unclosed tail marker safely
    unclosed = "Immediate advice here.\n<!--CLARIFY_JSON-->[{\"id\":\"q1\""
    cleaned_unclosed, qs_unclosed = _extract_clarifying_questions(unclosed)
    assert cleaned_unclosed == "Immediate advice here."
    assert qs_unclosed == []


def test_skip_clarification_disables_clarifying_instructions():
    normal_prompt = _build_system_instruction("citizen", skip_clarification=False)
    assert "CLARIFYING QUESTIONS RULE" in normal_prompt
    assert "append 2 to 4 short, practical clarifying questions" in normal_prompt

    skipped_prompt = _build_system_instruction("citizen", skip_clarification=True)
    assert "CLARIFYING QUESTIONS OVERRIDE" in skipped_prompt
    assert "Do NOT ask any clarifying questions and do NOT emit <!--CLARIFY_JSON-->" in skipped_prompt
    assert "append 2 to 4 short, practical clarifying questions" not in skipped_prompt
