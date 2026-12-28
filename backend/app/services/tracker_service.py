"""Case Tracker Service: 16-char eCourts CNR parser, Public Sample Dockets, Live Court News (Google Search Grounding + SC metadata, 10-min TTL), and Order PDF Timeline + .ics Generator."""

from __future__ import annotations

import base64
import json
import logging
import re
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from app.config import DATA_DIR, MODEL_FAST, get_genai_client

logger = logging.getLogger(__name__)

ECOURTS_DEEP_LINK = "https://services.ecourts.gov.in/ecourtindia_v6/"
CNR_REGEX = re.compile(r"^[A-Z]{4}\d{12}$")

# Official Indian State & UT 2-letter codes used in eCourts 16-character CNR numbers
INDIAN_STATE_CODES: Dict[str, str] = {
    "AN": "Andaman & Nicobar Islands",
    "AP": "Andhra Pradesh",
    "AR": "Arunachal Pradesh",
    "AS": "Assam",
    "BR": "Bihar",
    "CG": "Chhattisgarh",
    "CH": "Chandigarh",
    "DD": "Daman & Diu",
    "DL": "Delhi",
    "DN": "Dadra & Nagar Haveli and Daman & Diu",
    "GA": "Goa",
    "GJ": "Gujarat",
    "HP": "Himachal Pradesh",
    "HR": "Haryana",
    "JH": "Jharkhand",
    "JK": "Jammu & Kashmir",
    "KA": "Karnataka",
    "KL": "Kerala",
    "LA": "Ladakh",
    "LD": "Lakshadweep",
    "MH": "Maharashtra",
    "ML": "Meghalaya",
    "MN": "Manipur",
    "MP": "Madhya Pradesh",
    "MZ": "Mizoram",
    "NL": "Nagaland",
    "OD": "Odisha",
    "OR": "Odisha",
    "PB": "Punjab",
    "PY": "Puducherry",
    "RJ": "Rajasthan",
    "SK": "Sikkim",
    "TN": "Tamil Nadu",
    "TR": "Tripura",
    "TS": "Telangana",
    "UK": "Uttarakhand",
    "UP": "Uttar Pradesh",
    "UT": "Uttarakhand",
    "WB": "West Bengal",
}

# 4 rich real-world anonymized Public Sample Docket cases (explicitly marked is_sample=True)
PUBLIC_SAMPLE_DOCKETS: List[Dict[str, Any]] = [
    {
        "id": "sample-ts-bns-2025",
        "cnr": "TSHY010048212025",
        "title": "State of Telangana vs. Anonymized Accused (BNS Sec. 318(4) Cheating & Cyber Fraud)",
        "court": "XII Additional Chief Judicial Magistrate, Hyderabad",
        "state_code": "TS",
        "state_name": "Telangana",
        "stage": "Charge Sheet Filed — Cognizance & Framing of Charges (BNSS Sec. 262)",
        "next_hearing": "2026-05-14",
        "notes": "Post-July 1, 2024 FIR registered under BNS 318(4) & IT Act Sec. 66D. FSL digital evidence report awaited.",
        "ecourts_url": ECOURTS_DEEP_LINK,
        "is_sample": True,
        "badge": "Public Sample Docket",
        "created_at": "2025-02-10T09:30:00Z",
    },
    {
        "id": "sample-dl-ni138-2024",
        "cnr": "DLCT020193452024",
        "title": "M/s Shakti Traders vs. Anonymized Proprietor (NI Act Sec. 138 Cheque Dishonour)",
        "court": "Judicial Magistrate First Class (NI Act), Tis Hazari Courts, Delhi",
        "state_code": "DL",
        "state_name": "Delhi",
        "stage": "Complainant Evidence — Cross-Examination under Sec. 145(2)",
        "next_hearing": "2026-05-22",
        "notes": "Interim compensation of 20% under Sec. 143A NI Act ordered; mediation referral pending.",
        "ecourts_url": ECOURTS_DEEP_LINK,
        "is_sample": True,
        "badge": "Public Sample Docket",
        "created_at": "2024-08-18T11:15:00Z",
    },
    {
        "id": "sample-mh-civil-2023",
        "cnr": "MHPU010076122023",
        "title": "Anonymized Flat Buyer vs. Horizon Developers (RERA / Specific Performance Civil Suit)",
        "court": "Civil Judge Senior Division, Pune, Maharashtra",
        "state_code": "MH",
        "state_name": "Maharashtra",
        "stage": "Interim Injunction Decided — Issues Framed (CPC Order XIV)",
        "next_hearing": "2026-06-03",
        "notes": "Status quo on third-party alienation maintained; plaintiff affidavit of evidence filed.",
        "ecourts_url": ECOURTS_DEEP_LINK,
        "is_sample": True,
        "badge": "Public Sample Docket",
        "created_at": "2023-11-05T10:00:00Z",
    },
    {
        "id": "sample-ka-quash-2025",
        "cnr": "KAHC010129042025",
        "title": "Anonymized Petitioner vs. State of Karnataka (BNSS Sec. 528 Quashing Petition)",
        "court": "High Court of Karnataka, Bengaluru Bench",
        "state_code": "KA",
        "state_name": "Karnataka",
        "stage": "Notice Issued — Interim Stay on Investigation",
        "next_hearing": "2026-05-29",
        "notes": "Commercial dispute allegedly given criminal colour; interim stay granted citing Supreme Court precedents.",
        "ecourts_url": ECOURTS_DEEP_LINK,
        "is_sample": True,
        "badge": "Public Sample Docket",
        "created_at": "2025-01-24T14:20:00Z",
    },
]

# 10-minute TTL cache for live court news
_NEWS_CACHE_TTL_SEC = 600.0
_news_cache_lock = threading.RLock()
_news_cache: Dict[str, Tuple[float, Dict[str, Any]]] = {}


def parse_cnr_number(raw_cnr: str) -> Dict[str, Any]:
    """Validate and decode a 16-character Indian eCourts CNR (^[A-Z]{4}\\d{12}$)."""
    cleaned = re.sub(r"[\s\-]+", "", (raw_cnr or "").strip().upper())
    if not CNR_REGEX.match(cleaned):
        return {
            "cnr": cleaned,
            "valid": False,
            "error": (
                "Invalid CNR format. An official eCourts CNR must be 16 characters: "
                "4 uppercase letters (State + District) followed by 12 digits "
                "(e.g. TSHY010048212025)."
            ),
            "ecourts_url": ECOURTS_DEEP_LINK,
        }

    state_code = cleaned[0:2]
    district_code = cleaned[2:4]
    establishment_code = cleaned[4:6]
    case_serial = cleaned[6:12]
    year = cleaned[12:16]

    state_name = INDIAN_STATE_CODES.get(state_code, f"Unknown State Code ({state_code})")
    year_int = int(year)
    current_year = datetime.now(timezone.utc).year
    if year_int < 1950 or year_int > current_year + 1:
        return {
            "cnr": cleaned,
            "valid": False,
            "state_code": state_code,
            "state_name": state_name,
            "district_code": district_code,
            "establishment_code": establishment_code,
            "case_serial": case_serial,
            "case_number": case_serial,
            "year": year,
            "error": f"Registration year '{year}' is out of valid range (1950-{current_year + 1}).",
            "ecourts_url": ECOURTS_DEEP_LINK,
        }

    return {
        "cnr": cleaned,
        "valid": True,
        "state_code": state_code,
        "state_name": state_name,
        "district_code": district_code,
        "establishment_code": establishment_code,
        "case_serial": case_serial,
        "case_number": case_serial,
        "year": year,
        "ecourts_url": ECOURTS_DEEP_LINK,
    }


def _ics_escape(value: str) -> str:
    return (
        (value or "")
        .replace("\\", "\\\\")
        .replace(";", "\\;")
        .replace(",", "\\,")
        .replace("\r\n", "\\n")
        .replace("\n", "\\n")
    )


def _normalize_ics_date(date_str: Optional[str]) -> Optional[str]:
    """Parse common date strings (YYYY-MM-DD, DD-MM-YYYY, DD/MM/YYYY) into YYYYMMDD."""
    if not date_str:
        return None
    s = date_str.strip()
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%Y/%m/%d", "%d.%m.%Y", "%B %d, %Y", "%d %B %Y", "%d %b %Y"):
        try:
            dt = datetime.strptime(s, fmt)
            return dt.strftime("%Y%m%d")
        except ValueError:
            continue
    m = re.search(r"\b(20\d{2}|19\d{2})-(0?[1-9]|1[0-2])-(0?[1-9]|[12]\d|3[01])\b", s)
    if m:
        return f"{int(m.group(1)):04d}{int(m.group(2)):02d}{int(m.group(3)):02d}"
    m = re.search(r"\b(0?[1-9]|[12]\d|3[01])[/\-.](0?[1-9]|1[0-2])[/\-.](20\d{2}|19\d{2})\b", s)
    if m:
        return f"{int(m.group(3)):04d}{int(m.group(2)):02d}{int(m.group(1)):02d}"
    return None


def generate_ics_calendar(
    *,
    case_title: str,
    court: str,
    next_hearing_date: Optional[str],
    events: List[Dict[str, Any]],
) -> str:
    """Generate a valid RFC 5545 .ics iCalendar string for court hearings and procedural deadlines."""
    dtstamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    lines: List[str] = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//NyayaMitra AI//Indian Court Case Tracker//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
    ]

    added_events = 0

    # Primary VEVENT for next hearing date if present
    nh_ymd = _normalize_ics_date(next_hearing_date)
    if nh_ymd:
        lines.extend(
            [
                "BEGIN:VEVENT",
                f"UID:nyayamitra-hearing-{uuid.uuid4().hex[:12]}@nyayamitra.ai",
                f"DTSTAMP:{dtstamp}",
                f"DTSTART;VALUE=DATE:{nh_ymd}",
                f"SUMMARY:{_ics_escape(f'Next Court Hearing: {case_title}')}",
                f"LOCATION:{_ics_escape(court or 'Indian Court')}",
                f"DESCRIPTION:{_ics_escape(f'Scheduled next hearing for {case_title} at {court}. Generated by NyayaMitra AI.')}",
                "END:VEVENT",
            ]
        )
        added_events += 1

    # Additional VEVENTs for dated order timeline events
    for idx, ev in enumerate(events or [], start=1):
        ev_ymd = _normalize_ics_date(ev.get("date"))
        if not ev_ymd:
            continue
        ev_title = str(ev.get("event") or f"Court Event {idx}")
        ev_desc_parts = [
            str(ev.get("order_summary") or ""),
            f"Next action: {ev['next_action']}" if ev.get("next_action") else "",
        ]
        ev_desc = " | ".join(p for p in ev_desc_parts if p)
        lines.extend(
            [
                "BEGIN:VEVENT",
                f"UID:nyayamitra-ev{idx}-{uuid.uuid4().hex[:10]}@nyayamitra.ai",
                f"DTSTAMP:{dtstamp}",
                f"DTSTART;VALUE=DATE:{ev_ymd}",
                f"SUMMARY:{_ics_escape(f'{case_title}: {ev_title}')}",
                f"LOCATION:{_ics_escape(court or 'Indian Court')}",
                f"DESCRIPTION:{_ics_escape(ev_desc or ev_title)}",
                "END:VEVENT",
            ]
        )
        added_events += 1

    # Ensure calendar always has at least one reminder VEVENT if no dates could be parsed
    if added_events == 0:
        today_ymd = datetime.now(timezone.utc).strftime("%Y%m%d")
        lines.extend(
            [
                "BEGIN:VEVENT",
                f"UID:nyayamitra-reminder-{uuid.uuid4().hex[:12]}@nyayamitra.ai",
                f"DTSTAMP:{dtstamp}",
                f"DTSTART;VALUE=DATE:{today_ymd}",
                f"SUMMARY:{_ics_escape(f'Court Order Review: {case_title}')}",
                f"LOCATION:{_ics_escape(court or 'Indian Court')}",
                f"DESCRIPTION:{_ics_escape('Review extracted court order timeline and verify next hearing date on eCourts.')}",
                "END:VEVENT",
            ]
        )

    lines.append("END:VCALENDAR")
    return "\r\n".join(lines) + "\r\n"


class TrackerService:
    """Provides CNR parsing, Public Sample + User Docket management, Live Court News, and Order Timeline Extraction."""

    def __init__(self) -> None:
        self.judgments_meta_path = DATA_DIR / "judgments" / "metadata.json"

    def parse_cnr(self, cnr: str) -> Dict[str, Any]:
        return parse_cnr_number(cnr)

    def get_public_sample_dockets(self) -> List[Dict[str, Any]]:
        return [dict(item) for item in PUBLIC_SAMPLE_DOCKETS]

    # ------------------------------------------------------------------
    # Live Court News (Gemini Google Search Grounding + SC Open Data, 10-min TTL)
    # ------------------------------------------------------------------

    def get_court_news(
        self,
        *,
        topic: Optional[str] = None,
        limit: int = 10,
        api_key_override: Optional[str] = None,
    ) -> Dict[str, Any]:
        norm_topic = (topic or "Supreme Court of India & High Courts").strip()
        cache_key = f"{norm_topic.lower()}::{limit}"
        now = time.monotonic()

        with _news_cache_lock:
            cached = _news_cache.get(cache_key)
            if cached and (now - cached[0]) < _NEWS_CACHE_TTL_SEC:
                payload = dict(cached[1])
                payload["cached"] = True
                return payload

        with ThreadPoolExecutor(max_workers=2) as pool:
            fut_live = pool.submit(
                self._fetch_gemini_grounded_news,
                norm_topic,
                max(4, limit // 2 + 2),
                api_key_override,
            )
            fut_sc = pool.submit(
                self._fetch_sc_open_data_recent,
                norm_topic,
                max(4, limit // 2),
            )
            live_items = fut_live.result()
            sc_items = fut_sc.result()

        combined: List[Dict[str, Any]] = []
        seen_titles = set()
        for item in live_items + sc_items:
            t_key = str(item.get("title", "")).strip().lower()[:80]
            if not t_key or t_key in seen_titles:
                continue
            seen_titles.add(t_key)
            combined.append(item)
            if len(combined) >= limit:
                break

        result = {
            "news": combined,
            "count": len(combined),
            "topic": norm_topic,
            "cached": False,
            "sources": [
                "Gemini Google Search Grounding" if live_items else "Gemini Search (unavailable/fallback)",
                "AWS Open Data Supreme Court Judgments (e-SCR)",
            ],
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }

        with _news_cache_lock:
            _news_cache[cache_key] = (now, result)

        return result

    def _fetch_gemini_grounded_news(
        self,
        topic: str,
        count: int,
        api_key_override: Optional[str],
    ) -> List[Dict[str, Any]]:
        try:
            client = get_genai_client(api_key_override=api_key_override, api_version="v1")
            prompt = (
                f"Find the {count} most recent and notable Indian court updates, Supreme Court of India rulings, "
                f"and High Court legal news about: {topic}. "
                "Focus on authoritative legal sources (Supreme Court of India, Bar & Bench, LiveLaw, SCC Online, PIB). "
                "Return ONLY a JSON array of objects with keys: "
                '"title", "court", "source", "published_at", "url", "summary".'
            )
            interaction = client.interactions.create(
                model=MODEL_FAST,
                input=prompt,
                tools=[{"type": "google_search"}],
                generation_config={"thinking_level": "low"},
            )
            raw_text = (getattr(interaction, "output_text", None) or "").strip()

            # Collect grounded URL citations from interaction steps as backup links
            grounded_urls: List[Tuple[str, str]] = []
            for step in getattr(interaction, "steps", None) or []:
                if getattr(step, "type", "") == "model_output":
                    for part in getattr(step, "content", None) or []:
                        for ann in getattr(part, "annotations", None) or []:
                            url = getattr(ann, "url", None)
                            title = getattr(ann, "title", None) or ""
                            if url:
                                grounded_urls.append((title, url))

            # Extract JSON array from text (handling optional markdown code fences)
            json_match = re.search(r"\[[\s\S]*\]", raw_text)
            if json_match:
                parsed = json.loads(json_match.group(0))
                if isinstance(parsed, list):
                    items: List[Dict[str, Any]] = []
                    for idx, entry in enumerate(parsed[:count]):
                        if not isinstance(entry, dict):
                            continue
                        url = str(entry.get("url") or "")
                        if not url and idx < len(grounded_urls):
                            url = grounded_urls[idx][1]
                        items.append(
                            {
                                "title": str(entry.get("title") or "Indian Court Update"),
                                "court": str(entry.get("court") or "Supreme Court of India"),
                                "source": str(entry.get("source") or "Google Search Grounding"),
                                "published_at": str(entry.get("published_at") or datetime.now(timezone.utc).strftime("%Y-%m-%d")),
                                "url": url,
                                "summary": str(entry.get("summary") or ""),
                                "badge": "Live Legal News",
                            }
                        )
                    return items

            # If model returned prose instead of JSON, synthesize items from grounded URLs
            if grounded_urls:
                return [
                    {
                        "title": title or "Indian Legal Update",
                        "court": "Supreme Court / High Courts",
                        "source": "Google Search Grounding",
                        "published_at": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
                        "url": url,
                        "summary": raw_text[:220],
                        "badge": "Live Legal News",
                    }
                    for title, url in grounded_urls[:count]
                ]
        except Exception as exc:
            logger.warning("TrackerService: Gemini Google Search news fetch failed (%s).", exc)
        return []

    def _fetch_sc_open_data_recent(self, topic: str, count: int) -> List[Dict[str, Any]]:
        """Read recent Supreme Court judgments from local AWS Open Data SC metadata snapshot."""
        if not self.judgments_meta_path.exists():
            return []
        try:
            raw = json.loads(self.judgments_meta_path.read_text(encoding="utf-8"))
            if not isinstance(raw, list):
                return []

            topic_tokens = set(re.findall(r"[a-z0-9]+", topic.lower())) - {
                "supreme", "court", "of", "india", "high", "courts", "and", "the", "news", "latest"
            }

            def _sort_key(doc: Dict[str, Any]) -> Tuple[int, str]:
                text = f"{doc.get('title', '')} {doc.get('summary_text', '')}".lower()
                overlap = sum(1 for tok in topic_tokens if tok in text) if topic_tokens else 0
                d_str = str(doc.get("decision_date") or "")
                iso = _normalize_ics_date(d_str) or "00000000"
                return (overlap, iso)

            ordered = sorted(raw, key=_sort_key, reverse=True)[:count]
            items: List[Dict[str, Any]] = []
            for doc in ordered:
                summary = str(doc.get("summary_text") or "")
                snippet = (summary[:240] + "...") if len(summary) > 240 else summary
                items.append(
                    {
                        "title": f"{doc.get('case_id', '')}: {doc.get('title', 'Supreme Court Ruling')}".strip(": "),
                        "court": "Supreme Court of India",
                        "source": f"e-SCR / AWS Open Data ({doc.get('citation', 'SC')})",
                        "published_at": str(doc.get("decision_date") or ""),
                        "url": str(doc.get("e_scr_url") or "https://digiscr.sci.gov.in/"),
                        "summary": snippet,
                        "disposal_nature": str(doc.get("disposal_nature") or ""),
                        "badge": "SC Judgment (e-SCR)",
                    }
                )
            return items
        except Exception as exc:
            logger.warning("TrackerService: SC Open Data metadata read failed (%s).", exc)
            return []

    # ------------------------------------------------------------------
    # Court Order PDF / Text Timeline Extractor + .ics Calendar Generator
    # ------------------------------------------------------------------

    def extract_order_timeline(
        self,
        *,
        pdf_bytes: Optional[bytes] = None,
        filename: Optional[str] = None,
        mime_type: Optional[str] = None,
        text: Optional[str] = None,
        language: str = "en",
        api_key_override: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Extract structured case timeline from a court order PDF or text and generate an .ics calendar."""
        if not pdf_bytes and not (text and text.strip()):
            raise ValueError("Provide either a court order PDF file or order text.")

        schema = {
            "type": "object",
            "properties": {
                "case_title": {"type": "string", "description": "Case title / parties name."},
                "court": {"type": "string", "description": "Name of the court."},
                "judge": {"type": "string", "description": "Presiding judge or bench name."},
                "current_stage": {"type": "string", "description": "Current procedural stage of the case."},
                "next_hearing_date": {
                    "type": "string",
                    "description": "Next hearing date in YYYY-MM-DD format, or empty string if not specified.",
                },
                "summary": {"type": "string", "description": "Concise citizen-friendly summary of the order."},
                "events": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "date": {"type": "string", "description": "Date in YYYY-MM-DD format if known."},
                            "event": {"type": "string", "description": "Short title of the court event or direction."},
                            "order_summary": {"type": "string", "description": "What happened or was directed."},
                            "next_action": {"type": "string", "description": "Action required by party or counsel."},
                        },
                        "required": ["event"],
                    },
                },
            },
            "required": ["case_title", "court", "current_stage", "summary", "events"],
        }

        prompt = (
            "You are NyayaMitra AI, an Indian Court Order & Docket Analyst. "
            "Extract the structured procedural timeline from the provided Indian court order. "
            "Use YYYY-MM-DD for all dates when discernible. Be accurate and never fabricate dates. "
            f"Write the summary and event descriptions in language code '{language}'."
        )

        input_parts: List[Dict[str, Any]] = []
        if pdf_bytes:
            doc_mime = mime_type or (
                "application/pdf" if (filename or "").lower().endswith(".pdf") else "application/pdf"
            )
            if doc_mime.startswith("image/"):
                input_parts.append(
                    {
                        "type": "image",
                        "data": base64.b64encode(pdf_bytes).decode("ascii"),
                        "mime_type": doc_mime,
                    }
                )
            else:
                input_parts.append(
                    {
                        "type": "document",
                        "data": base64.b64encode(pdf_bytes).decode("ascii"),
                        "mime_type": "application/pdf",
                    }
                )

        if text and text.strip():
            input_parts.append({"type": "text", "text": f"Court Order Text:\n{text.strip()[:25000]}"})
        input_parts.append({"type": "text", "text": prompt})

        client = get_genai_client(api_key_override=api_key_override, api_version="v1")
        interaction = client.interactions.create(
            model=MODEL_FAST,
            input=input_parts,
            response_format={
                "type": "text",
                "mime_type": "application/json",
                "schema": schema,
            },
            generation_config={"thinking_level": "low"},
        )

        raw_json = (getattr(interaction, "output_text", None) or "").strip()
        parsed = json.loads(raw_json)

        case_title = str(parsed.get("case_title") or "Indian Court Order")
        court = str(parsed.get("court") or "Indian Court")
        judge = str(parsed.get("judge") or "Not specified")
        current_stage = str(parsed.get("current_stage") or "Order Passed")
        next_hearing_date = str(parsed.get("next_hearing_date") or "").strip() or None
        summary = str(parsed.get("summary") or "")
        events = [
            {
                "date": str(ev.get("date") or ""),
                "event": str(ev.get("event") or "Court Proceeding"),
                "order_summary": str(ev.get("order_summary") or ""),
                "next_action": str(ev.get("next_action") or ""),
            }
            for ev in (parsed.get("events") or [])
            if isinstance(ev, dict)
        ]

        ics_content = generate_ics_calendar(
            case_title=case_title,
            court=court,
            next_hearing_date=next_hearing_date,
            events=events,
        )
        safe_slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", case_title)[:40].strip("_") or "court_hearing"

        return {
            "case_title": case_title,
            "court": court,
            "judge": judge,
            "current_stage": current_stage,
            "next_hearing_date": next_hearing_date,
            "summary": summary,
            "events": events,
            "ics_content": ics_content,
            "ics_filename": f"{safe_slug}.ics",
        }
