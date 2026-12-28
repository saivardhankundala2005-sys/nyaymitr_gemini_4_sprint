"""FIR / Legal Notice Multimodal OCR, Dual-Regime Crosswalk Enrichment, Gemini Decision 2 Triage, and DPDP PII Redaction."""

from __future__ import annotations

import base64
import json
import logging
import re
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Dict, List, Optional, Tuple

from app.config import MODEL_DECISION, MODEL_FAST, get_genai_client
from app.db.firestore_repo import WorkspaceRepository
from app.services.hybrid_rag import HybridRAGEngine

logger = logging.getLogger(__name__)

SUPPORTED_LANGUAGES: Dict[str, str] = {
    "en": "English",
    "hi": "Hindi (Devanagari script)",
    "te": "Telugu (Telugu script)",
    "ta": "Tamil (Tamil script)",
}

DEFAULT_EMERGENCY_HELPLINES: List[Dict[str, str]] = [
    {
        "name": "National Emergency Response (Police / Fire / Ambulance)",
        "number": "112",
        "description": "24x7 pan-India emergency response support system.",
    },
    {
        "name": "Women Helpline",
        "number": "1091",
        "description": "24x7 assistance for women in distress or facing violence/harassment.",
    },
    {
        "name": "National Cyber Crime Helpline",
        "number": "1930",
        "description": "Immediate reporting for online financial fraud and cyber offences (cybercrime.gov.in).",
    },
    {
        "name": "NALSA Free Legal Aid Helpline",
        "number": "15100",
        "description": "National Legal Services Authority free legal aid and panel advocate assistance.",
    },
]

# Plain JSON Schema dict for Interactions API response_format (v1)
FIR_EXTRACTION_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "document_type": {
            "type": "string",
            "description": "Type of legal document: FIR, Section 41A / 35 BNSS Notice, Court Summons, Legal Notice, Charge Sheet, or Other.",
        },
        "fir_number": {"type": "string"},
        "police_station": {"type": "string"},
        "district_state": {"type": "string"},
        "date_of_offense": {
            "type": "string",
            "description": "ISO YYYY-MM-DD if clear, otherwise exact date string from document or 'Unknown'.",
        },
        "date_of_fir": {
            "type": "string",
            "description": "ISO YYYY-MM-DD if clear, otherwise exact date string from document or 'Unknown'.",
        },
        "regime": {
            "type": "string",
            "enum": ["PRE_JULY_2024", "POST_JULY_2024", "UNKNOWN"],
        },
        "complainant_name": {
            "type": "string",
            "description": "Personal name of complainant/informant if present (used for optional DPDP redaction).",
        },
        "accused_names": {
            "type": "array",
            "items": {"type": "string"},
            "description": "Personal names of accused persons if present (used for optional DPDP redaction).",
        },
        "sections_cited": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "code": {"type": "string", "description": "e.g. IPC, BNS, CrPC, BNSS, IT Act, NDPS, POCSO, NI Act"},
                    "section": {"type": "string", "description": "Section number e.g. 420, 318(4), 35(3)"},
                    "offence": {"type": "string"},
                    "bailable": {"type": "string", "description": "Bailable / Non-Bailable / Depends on sub-section"},
                    "cognizable": {"type": "string", "description": "Cognizable / Non-Cognizable / Unknown"},
                    "punishment": {"type": "string"},
                },
                "required": ["code", "section", "offence"],
            },
        },
        "plain_language_summary": {
            "type": "string",
            "description": "Clear, empathetic, jargon-free explanation in the user's requested language.",
        },
        "english_summary": {
            "type": "string",
            "description": "Clear, accurate plain-English summary of the FIR/notice allegations and legal posture.",
        },
        "jargon_glossary": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "term": {"type": "string"},
                    "meaning": {"type": "string"},
                },
                "required": ["term", "meaning"],
            },
            "description": "Glossary decoding Urdu/Persian/police/court jargon found in or relevant to the document (e.g. Fardbeyan, Panchnama, Rojnamcha, Challan, Istighasa, Tehrir).",
        },
        "citizen_rights": {
            "type": "array",
            "items": {"type": "string"},
        },
        "immediate_next_steps": {
            "type": "array",
            "items": {"type": "string"},
        },
        "emergency_helplines": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "name": {"type": "string"},
                    "number": {"type": "string"},
                    "description": {"type": "string"},
                },
                "required": ["name", "number"],
            },
        },
        "raw_extracted_text": {
            "type": "string",
            "description": "Full verbatim OCR/transcribed text extracted from the document.",
        },
    },
    "required": [
        "fir_number",
        "police_station",
        "district_state",
        "date_of_offense",
        "date_of_fir",
        "regime",
        "sections_cited",
        "plain_language_summary",
        "english_summary",
        "jargon_glossary",
        "citizen_rights",
        "immediate_next_steps",
        "emergency_helplines",
        "raw_extracted_text",
    ],
}

# DPDP Act PII Redaction Patterns
_AADHAAR_RE = re.compile(r"(?<!\d)\d{4}[\s\-]?\d{4}[\s\-]?\d{4}(?!\d)")
_PHONE_RE = re.compile(r"(?<!\d)(?:\+91[\s\-]?|0)?[6-9]\d{4}[\s\-]?\d{5}(?!\d)")
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b")
_UPI_RE = re.compile(r"\b[a-zA-Z0-9._-]{2,}@[a-zA-Z]{2,}\b")
_LABELED_NAME_RE = re.compile(
    r"\b((?i:(?:complainant|informant|accused|suspect|victim|petitioner|respondent)"
    r"(?:\s*/\s*(?:complainant|informant|accused|suspect|victim|petitioner|respondent))?"
    r"(?:\s*[:\-]\s*name\s*[:\-]\s*|\s+name\s*[:\-]\s*|\s*[:\-]\s*)))"
    r"(?!(?i:name|address|phone|mobile|email|age|gender|occupation|unknown|redacted)\b)"
    r"([A-Z][a-z]+(?:\s+(?:[A-Z][a-z]+|[A-Z]\.?)){0,4})"
)
_RELATION_NAME_RE = re.compile(
    r"\b((?i:(?:S/o|D/o|W/o|C/o|son\s+of|daughter\s+of|wife\s+of)\s+))"
    r"([A-Z][a-z]+(?:\s+(?:[A-Z][a-z]+|[A-Z]\.?)){0,4})"
)

_CROSSWALK_ELIGIBLE_CODES = {"IPC", "BNS", "CRPC", "CR.P.C.", "BNSS", "IEA", "BSA"}
_SPECIAL_ACT_LABELS: Dict[str, str] = {
    "NIACT": "NI Act, 1881",
    "ITACT": "IT Act, 2000",
    "NDPS": "NDPS Act, 1985",
    "POCSO": "POCSO Act, 2012",
}


def _pick_valid_date(*candidates: Any) -> str:
    for cand in candidates:
        val = str(cand or "").strip()
        if val and val.lower() not in ("n/a", "na", "unknown", "none", "not mentioned", "-"):
            return val
    return "Unknown"

TRIAGE_QUESTIONS: Dict[str, Dict[str, str]] = {
    "is_cognizable": {
        "type": "noul",
        "instructions": (
            "Based on this Indian FIR or legal notice and the cited IPC/BNS/special-act sections, "
            "is at least one alleged offence a COGNIZABLE offence (where police may arrest without warrant under CrPC/BNSS)?"
        ),
    },
    "likely_bailable": {
        "type": "noul",
        "instructions": (
            "Based on the sections cited and allegations in this Indian FIR or legal notice, "
            "are the alleged offences likely BAILABLE (as opposed to non-bailable offences)?"
        ),
    },
    "urgent_anticipatory_bail_needed": {
        "type": "noul",
        "instructions": (
            "Does this FIR or legal notice indicate an urgent risk of arrest where the accused should "
            "immediately consult an advocate for Anticipatory Bail (Section 482 BNSS / Section 438 CrPC) "
            "or protection under Arnesh Kumar / Section 35(3) BNSS?"
        ),
    },
    "mandatory_bnss_forensic_or_videography": {
        "type": "noul",
        "instructions": (
            "Under BNSS 2023 (e.g. Section 176(3) mandatory forensic expert visit for offences punishable with 7+ years, "
            "or Section 105 mandatory audio-video recording of search and seizure), does this matter likely trigger "
            "mandatory forensic inspection or videography safeguards?"
        ),
    },
    "high_pii_sensitivity": {
        "type": "noul",
        "instructions": (
            "Does this document contain high-sensitivity personal data under India's DPDP Act or statutory identity-protection rules "
            "(such as Aadhaar numbers, phone numbers, home addresses, financial account details, medical/minor/sexual-offence victim details)?"
        ),
    },
}


def _score_label(score: float) -> str:
    if score >= 0.70:
        return "High"
    if score >= 0.35:
        return "Medium"
    return "Low"


def _normalize_mime_type(mime_type: Optional[str], filename: Optional[str]) -> str:
    mt = (mime_type or "").strip().lower()
    if mt in ("image/jpg", "image/pjpeg"):
        return "image/jpeg"
    if mt in ("application/pdf", "image/png", "image/jpeg", "image/webp", "text/plain"):
        return mt
    fname = (filename or "").lower()
    if fname.endswith(".pdf"):
        return "application/pdf"
    if fname.endswith(".png"):
        return "image/png"
    if fname.endswith((".jpg", ".jpeg")):
        return "image/jpeg"
    if fname.endswith(".webp"):
        return "image/webp"
    if fname.endswith((".txt", ".md")):
        return "text/plain"
    return mt or "application/pdf"


def redact_pii_text(
    text: str,
    personal_names: Optional[List[str]] = None,
) -> Tuple[str, Dict[str, int]]:
    """Apply DPDP-aligned PII redaction for Indian mobile numbers, Aadhaar, emails, UPI IDs, and personal names."""
    if not text:
        return "", {"aadhaar": 0, "phone": 0, "email": 0, "upi": 0, "names": 0}

    counts = {"aadhaar": 0, "phone": 0, "email": 0, "upi": 0, "names": 0}
    redacted = text

    redacted, n_aadhaar = _AADHAAR_RE.subn("[REDACTED_AADHAAR]", redacted)
    counts["aadhaar"] += n_aadhaar

    redacted, n_phone = _PHONE_RE.subn("[REDACTED_PHONE]", redacted)
    counts["phone"] += n_phone

    redacted, n_email = _EMAIL_RE.subn("[REDACTED_EMAIL]", redacted)
    counts["email"] += n_email

    redacted, n_upi = _UPI_RE.subn("[REDACTED_UPI]", redacted)
    counts["upi"] += n_upi

    # Redact explicitly extracted complainant/accused names (including trailing initials & full name without initials)
    name_variants: List[str] = []
    seen_variants = set()
    for raw_name in personal_names or []:
        raw_stripped = (raw_name or "").strip()
        clean_name = raw_stripped.rstrip(".,;:!?").strip()
        if len(clean_name) < 3 or clean_name.lower() in ("unknown", "n/a", "none", "not mentioned", "unidentified"):
            continue
        candidates = [raw_stripped, clean_name]
        no_initials = " ".join(tok for tok in clean_name.split() if len(tok.rstrip(".")) > 1).strip()
        if len(no_initials) >= 3 and no_initials.lower() != clean_name.lower():
            candidates.append(no_initials)
        for cand in candidates:
            key = cand.lower()
            if len(cand) >= 3 and key not in seen_variants:
                seen_variants.add(key)
                name_variants.append(cand)

    # Redact longest variants first so "Suresh Reddy K." is matched before "Suresh Reddy"
    for variant in sorted(name_variants, key=len, reverse=True):
        pattern = re.compile(rf"(?<!\w){re.escape(variant)}(?!\w)", re.IGNORECASE)
        redacted, n_hits = pattern.subn("[REDACTED_NAME]", redacted)
        counts["names"] += n_hits

    # Redact labeled complainant/accused/relation names
    redacted, n_lbl = _LABELED_NAME_RE.subn(r"\1[REDACTED_NAME]", redacted)
    counts["names"] += n_lbl
    redacted, n_rel = _RELATION_NAME_RE.subn(r"\1[REDACTED_NAME]", redacted)
    counts["names"] += n_rel

    return redacted, counts


def _ensure_emergency_helplines(extracted: Any) -> List[Dict[str, str]]:
    """Guarantee that 112, 1091, 1930, and 15100 are always present in emergency_helplines."""
    result: List[Dict[str, str]] = []
    seen_numbers = set()

    if isinstance(extracted, list):
        for item in extracted:
            if not isinstance(item, dict):
                continue
            num = str(item.get("number", "")).strip()
            name = str(item.get("name", "")).strip()
            if not num or not name:
                continue
            if num not in seen_numbers:
                seen_numbers.add(num)
                result.append(
                    {
                        "name": name,
                        "number": num,
                        "description": str(item.get("description", "")).strip(),
                    }
                )

    for default_item in DEFAULT_EMERGENCY_HELPLINES:
        if default_item["number"] not in seen_numbers:
            seen_numbers.add(default_item["number"])
            result.append(dict(default_item))

    return result


def _strip_json_fences(raw_text: str) -> str:
    text = (raw_text or "").strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    return text.strip()


class FirAnalyzerService:
    """Multimodal FIR / Legal Notice Analyzer with Dual-Regime Crosswalk & Gemini Decision 2 Triage."""

    def __init__(self, rag_engine: HybridRAGEngine, repo: WorkspaceRepository) -> None:
        self.rag = rag_engine
        self.repo = repo

    def _build_extraction_prompt(
        self,
        language: str,
        extra_text: Optional[str] = None,
        redact_pii: bool = True,
    ) -> str:
        lang_name = SUPPORTED_LANGUAGES.get(language, "English")
        text_section = (
            f"\n\nADDITIONAL / PASTED DOCUMENT TEXT:\n{extra_text.strip()}\n"
            if extra_text and extra_text.strip()
            else ""
        )
        localization_rule = ""
        if language in ("hi", "te", "ta"):
            localization_rule = (
                f"\n- FULL LOCALIZATION ({lang_name}): Write `plain_language_summary`, every `jargon_glossary` item's "
                f"`meaning`, every item in `citizen_rights`, and every item in `immediate_next_steps` in natural, "
                f"empathetic {lang_name} (keep `english_summary` in clear English and keep statutory section numbers readable)."
            )
        privacy_rule = ""
        if redact_pii:
            privacy_rule = (
                "\n- DPDP PII PRIVACY: In `plain_language_summary` and `english_summary`, refer to individuals strictly "
                "by legal role (e.g., 'the Complainant', 'the Accused' — or natural localized equivalents in Hindi/Telugu/Tamil) "
                "instead of repeating personal names, phone numbers, Aadhaar numbers, emails, or UPI IDs."
            )
        return (
            "You are NyayaMitra AI, an expert Indian criminal-law analyst and FIR / Legal Notice decoder.\n"
            "Analyze the attached FIR, Section 41A CrPC / Section 35(3) BNSS police notice, summons, or legal document.\n"
            "Extract all structured fields accurately in JSON matching the required schema:\n"
            "1. Extract fir_number, police_station, district_state, date_of_offense, date_of_fir, complainant_name, accused_names.\n"
            "2. Determine regime based on date_of_offense (July 1, 2024 criminal law reform cutoff):\n"
            "   - PRE_JULY_2024 if offense occurred before 2024-07-01\n"
            "   - POST_JULY_2024 if offense occurred on or after 2024-07-01\n"
            "   - UNKNOWN if date cannot be determined.\n"
            "3. Extract every statutory section cited (IPC, BNS, CrPC, BNSS, IEA, BSA, IT Act, NDPS, POCSO, NI Act, etc.).\n"
            "4. Provide `english_summary` in clear, accurate plain English.\n"
            f"5. Provide `plain_language_summary` in {lang_name}. Use natural, accessible phrasing for an ordinary Indian citizen.\n"
            "6. Populate `jargon_glossary` decoding any Urdu/Persian/police/court jargon present in the document (e.g. Fardbeyan, Panchnama, Rojnamcha, Tehrir, Challan, Naksha Mauka, Istighasa, Cognizable, Non-Bailable).\n"
            "7. Provide concrete `citizen_rights` (e.g. right to free copy of FIR under Sec. 173 BNSS / Sec. 154 CrPC, Arnesh Kumar / Sec. 35(3) BNSS notice safeguards, right to advocate under Article 22(1), right to inform family/friend).\n"
            "8. Provide actionable `immediate_next_steps` and `emergency_helplines` (include 112, 1091, 1930, 15100).\n"
            "9. Put the full verbatim OCR/transcribed text in `raw_extracted_text`.\n"
            "Never fabricate section numbers or facts not supported by the document."
            f"{localization_rule}"
            f"{privacy_rule}"
            f"{text_section}"
        )

    def _build_multimodal_input(
        self,
        *,
        prompt: str,
        file_bytes: Optional[bytes],
        mime_type: Optional[str],
        filename: Optional[str],
    ) -> List[Dict[str, Any]]:
        parts: List[Dict[str, Any]] = []
        if file_bytes:
            norm_mime = _normalize_mime_type(mime_type, filename)
            if norm_mime == "application/pdf":
                parts.append(
                    {
                        "type": "document",
                        "data": base64.b64encode(file_bytes).decode("utf-8"),
                        "mime_type": "application/pdf",
                    }
                )
            elif norm_mime.startswith("image/"):
                parts.append(
                    {
                        "type": "image",
                        "data": base64.b64encode(file_bytes).decode("utf-8"),
                        "mime_type": norm_mime,
                    }
                )
            else:
                decoded = file_bytes.decode("utf-8", errors="replace")
                prompt = f"{prompt}\n\nDOCUMENT CONTENT ({filename or 'uploaded.txt'}):\n{decoded}"

        parts.append({"type": "text", "text": prompt})
        return parts

    def _run_gemini_extraction(
        self,
        *,
        file_bytes: Optional[bytes],
        mime_type: Optional[str],
        filename: Optional[str],
        text: Optional[str],
        language: str,
        redact_pii: bool = True,
        api_key_override: Optional[str],
    ) -> Dict[str, Any]:
        client = get_genai_client(api_key_override=api_key_override, api_version="v1")
        prompt = self._build_extraction_prompt(language=language, extra_text=text, redact_pii=redact_pii)
        mm_input = self._build_multimodal_input(
            prompt=prompt,
            file_bytes=file_bytes,
            mime_type=mime_type,
            filename=filename,
        )

        # Interactions API v1 with top-level response_format (NO GenerateContentConfig, NO temperature/top_k)
        interaction = client.interactions.create(
            model=MODEL_FAST,
            input=mm_input,
            response_format={
                "type": "text",
                "mime_type": "application/json",
                "schema": FIR_EXTRACTION_SCHEMA,
            },
            generation_config={
                "thinking_level": "low",
                "max_output_tokens": 8192,
            },
        )
        raw_output = getattr(interaction, "output_text", None) or "{}"
        cleaned = _strip_json_fences(raw_output)
        parsed = json.loads(cleaned)
        if not isinstance(parsed, dict):
            raise ValueError("Gemini extraction returned non-object JSON payload.")
        return parsed

    def _run_decision_triage(
        self,
        *,
        file_bytes: Optional[bytes],
        mime_type: Optional[str],
        filename: Optional[str],
        text: Optional[str],
        api_key_override: Optional[str],
    ) -> Optional[Dict[str, Dict[str, Any]]]:
        """Call gemini-decision-2 (v1beta, client.decisions.create) for calibrated [0, 1] triage scores."""
        try:
            client_beta = get_genai_client(api_key_override=api_key_override, api_version="v1beta")
            decision_input: Any
            if file_bytes:
                norm_mime = _normalize_mime_type(mime_type, filename)
                blocks: List[Dict[str, Any]] = []
                if norm_mime == "application/pdf":
                    blocks.append(
                        {
                            "type": "document",
                            "data": base64.b64encode(file_bytes).decode("utf-8"),
                            "mime_type": "application/pdf",
                        }
                    )
                elif norm_mime.startswith("image/"):
                    blocks.append(
                        {
                            "type": "image",
                            "data": base64.b64encode(file_bytes).decode("utf-8"),
                            "mime_type": norm_mime,
                        }
                    )
                else:
                    blocks.append({"type": "text", "text": file_bytes.decode("utf-8", errors="replace")})
                if text and text.strip():
                    blocks.append({"type": "text", "text": text.strip()})
                decision_input = blocks
            else:
                decision_input = (text or "").strip()

            result = client_beta.decisions.create(
                model=MODEL_DECISION,
                input=decision_input,
                questions=TRIAGE_QUESTIONS,
            )
            answers = getattr(result, "answers", None) or {}
            scores: Dict[str, Dict[str, Any]] = {}
            for key in TRIAGE_QUESTIONS:
                ans = answers.get(key) if isinstance(answers, dict) else getattr(answers, key, None)
                if ans is None:
                    continue
                raw_score = getattr(ans, "noul", None)
                if raw_score is None and isinstance(ans, dict):
                    raw_score = ans.get("noul")
                raw_conf = getattr(ans, "confidence", None)
                if raw_conf is None and isinstance(ans, dict):
                    raw_conf = ans.get("confidence")
                sc = max(0.0, min(1.0, float(raw_score if raw_score is not None else 0.5)))
                cf = max(0.0, min(1.0, float(raw_conf if raw_conf is not None else 0.5)))
                scores[key] = {
                    "score": round(sc, 4),
                    "confidence": round(cf, 4),
                    "label": _score_label(sc),
                }
            return scores if scores else None
        except Exception as exc:
            logger.warning("gemini-decision-2 triage failed (%s); falling back to legal heuristic triage.", exc)
            return None

    def _heuristic_triage(
        self,
        extracted: Dict[str, Any],
        pii_counts: Dict[str, int],
    ) -> Dict[str, Dict[str, Any]]:
        """Deterministic legal fallback if gemini-decision-2 is unavailable."""
        sections = extracted.get("sections_cited") or []
        cog_hits = 0
        non_bail_hits = 0
        serious_hits = 0

        for sec in sections:
            if not isinstance(sec, dict):
                continue
            cog_str = str(sec.get("cognizable", "")).lower()
            bail_str = str(sec.get("bailable", "")).lower()
            pun_str = str(sec.get("punishment", "")).lower()
            if "cognizable" in cog_str and "non-cognizable" not in cog_str:
                cog_hits += 1
            if "non-bailable" in bail_str or "non bailable" in bail_str:
                non_bail_hits += 1
            if any(k in pun_str for k in ("7 year", "10 year", "life", "death", "rigorous")):
                serious_hits += 1

        is_cog = 0.85 if cog_hits > 0 else 0.50
        likely_bail = 0.20 if non_bail_hits > 0 else (0.75 if sections else 0.50)
        urgent_ab = 0.85 if non_bail_hits > 0 else (0.45 if cog_hits > 0 else 0.25)
        bnss_forensic = 0.82 if (serious_hits > 0 and extracted.get("regime") == "POST_JULY_2024") else (0.55 if serious_hits > 0 else 0.30)
        total_pii = sum(pii_counts.values())
        pii_sens = 0.90 if total_pii >= 2 else (0.65 if total_pii == 1 else 0.30)

        return {
            "is_cognizable": {"score": is_cog, "confidence": 0.60, "label": _score_label(is_cog)},
            "likely_bailable": {"score": likely_bail, "confidence": 0.60, "label": _score_label(likely_bail)},
            "urgent_anticipatory_bail_needed": {"score": urgent_ab, "confidence": 0.58, "label": _score_label(urgent_ab)},
            "mandatory_bnss_forensic_or_videography": {"score": bnss_forensic, "confidence": 0.55, "label": _score_label(bnss_forensic)},
            "high_pii_sensitivity": {"score": pii_sens, "confidence": 0.70, "label": _score_label(pii_sens)},
        }

    def _enrich_sections_and_regime(
        self,
        extracted: Dict[str, Any],
    ) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], str, Dict[str, Any]]:
        """Enrich extracted sections via hybrid_rag crosswalk lookup & verify July 1, 2024 regime."""
        crosswalk_fn = getattr(self.rag, "detect_crosswalks", None) or self.rag.lookup_crosswalk
        raw_sections = extracted.get("sections_cited") or []
        enriched_sections: List[Dict[str, Any]] = []
        all_crosswalks: List[Dict[str, Any]] = []
        seen_cw_keys = set()

        for item in raw_sections:
            if isinstance(item, str):
                sec_obj: Dict[str, Any] = {"code": "", "section": item, "offence": ""}
            elif isinstance(item, dict):
                sec_obj = dict(item)
            else:
                continue

            code = str(sec_obj.get("code", "")).strip()
            sec_num = str(sec_obj.get("section", "")).strip()
            offence = str(sec_obj.get("offence", "")).strip()

            norm_code = re.sub(r"\s+", "", code.upper())
            clean_code = norm_code.replace(".", "")
            is_crosswalk_code = norm_code in _CROSSWALK_ELIGIBLE_CODES or clean_code in _CROSSWALK_ELIGIBLE_CODES

            primary: Optional[Dict[str, Any]] = None
            verified_matches: List[Dict[str, Any]] = []
            if is_crosswalk_code and sec_num:
                lookup_q = f"{code} {sec_num}".strip()
                matches = crosswalk_fn(lookup_q, limit=3)
                sec_upper = sec_num.upper()
                sec_base = re.sub(r"\(.*?\)", "", sec_upper).strip()
                for m in matches:
                    m_old_code = re.sub(r"[\.\s]+", "", str(m.get("old_code") or m.get("legacy_act") or "").upper())
                    m_new_code = re.sub(r"[\.\s]+", "", str(m.get("new_code") or m.get("new_act") or "").upper())
                    m_old_sec = str(m.get("old_section") or m.get("legacy_section") or "").strip().upper()
                    m_new_sec = str(m.get("new_section") or "").strip().upper()
                    m_old_base = re.sub(r"\(.*?\)", "", m_old_sec).strip()
                    m_new_base = re.sub(r"\(.*?\)", "", m_new_sec).strip()
                    old_exact = clean_code == m_old_code and (sec_upper == m_old_sec or (sec_base and sec_base == m_old_base))
                    new_exact = clean_code == m_new_code and (sec_upper == m_new_sec or (sec_base and sec_base == m_new_base))
                    if old_exact or new_exact:
                        verified_matches.append(m)
                primary = verified_matches[0] if verified_matches else None

            if is_crosswalk_code:
                old_act = (
                    str(primary.get("old_code") or primary.get("legacy_act") or "")
                    if primary
                    else (code if clean_code in ("IPC", "CRPC", "IEA") else "")
                )
                old_sec = (
                    str(primary.get("old_section") or primary.get("legacy_section") or "")
                    if primary
                    else (sec_num if old_act else "")
                )
                new_act = (
                    str(primary.get("new_code") or primary.get("new_act") or "")
                    if primary
                    else (code if clean_code in ("BNS", "BNSS", "BSA") else "")
                )
                new_sec = (
                    str(primary.get("new_section") or "")
                    if primary
                    else (sec_num if new_act else "")
                )
            else:
                old_act = ""
                old_sec = ""
                new_act = ""
                new_sec = ""

            enriched_item = {
                "code": code or old_act or new_act,
                "section": sec_num or old_sec or new_sec,
                "old_act": old_act,
                "old_section": old_sec,
                "new_act": new_act,
                "new_section": new_sec,
                "offence": offence or (primary.get("title") or primary.get("offence") or "" if primary else ""),
                "bailable": str(sec_obj.get("bailable", "") or (primary.get("bailable", "") if primary else "") or "Check Bare Act"),
                "cognizable": str(sec_obj.get("cognizable", "") or (primary.get("cognizable", "") if primary else "") or "Check Bare Act"),
                "punishment": str(sec_obj.get("punishment", "") or (primary.get("punishment", "") if primary else "") or "Refer to statute"),
                "india_code_url": primary.get("india_code_url", "") if primary else "",
                "crosswalk_verified": primary is not None,
            }
            enriched_sections.append(enriched_item)

            for cw in verified_matches:
                cw_key = (
                    str(cw.get("old_code") or cw.get("legacy_act") or ""),
                    str(cw.get("old_section") or cw.get("legacy_section") or ""),
                    str(cw.get("new_code") or cw.get("new_act") or ""),
                    str(cw.get("new_section") or ""),
                )
                if cw_key not in seen_cw_keys:
                    seen_cw_keys.add(cw_key)
                    all_crosswalks.append(cw)

        # Regime check anchored on date_of_offense (substantive law cutoff: July 1, 2024)
        date_of_offense = str(extracted.get("date_of_offense", "") or "").strip()
        date_of_fir = str(extracted.get("date_of_fir", "") or "").strip()
        combined_text = " ".join(
            [
                str(extracted.get("english_summary", "")),
                " ".join(f"{s['code']} {s['section']}" for s in enriched_sections),
                date_of_offense,
                date_of_fir,
            ]
        )
        incident_hint = date_of_offense if date_of_offense.lower() not in ("", "unknown", "n/a") else None
        regime_analysis = self.rag.detect_regime(combined_text, incident_date=incident_hint)

        rag_regime = regime_analysis.get("regime")
        if rag_regime == "legacy_pre_july_2024":
            normalized_regime = "PRE_JULY_2024"
        elif rag_regime == "new_post_july_2024":
            normalized_regime = "POST_JULY_2024"
        else:
            llm_regime = str(extracted.get("regime", "UNKNOWN")).upper()
            normalized_regime = llm_regime if llm_regime in ("PRE_JULY_2024", "POST_JULY_2024", "UNKNOWN") else "UNKNOWN"

        return enriched_sections, all_crosswalks, normalized_regime, regime_analysis

    def analyze(
        self,
        *,
        file_bytes: Optional[bytes] = None,
        filename: Optional[str] = None,
        mime_type: Optional[str] = None,
        text: Optional[str] = None,
        language: str = "en",
        redact_pii: bool = True,
        case_id: Optional[str] = None,
        user_id: str = "default_user",
        api_key_override: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Run end-to-end FIR OCR, Dual-Regime Crosswalk, Decision-2 Triage, DPDP Redaction, and persistence."""
        if not file_bytes and not (text and text.strip()):
            raise ValueError("Provide either an uploaded FIR/notice file (PDF/PNG/JPG/WEBP) or pasted document text.")

        lang = (language or "en").strip().lower()
        if lang not in SUPPORTED_LANGUAGES:
            lang = "en"

        # Execute Gemini Helium extraction and Gemini Decision 2 triage in parallel
        with ThreadPoolExecutor(max_workers=2) as pool:
            extract_future = pool.submit(
                self._run_gemini_extraction,
                file_bytes=file_bytes,
                mime_type=mime_type,
                filename=filename,
                text=text,
                language=lang,
                redact_pii=redact_pii,
                api_key_override=api_key_override,
            )
            decision_future = pool.submit(
                self._run_decision_triage,
                file_bytes=file_bytes,
                mime_type=mime_type,
                filename=filename,
                text=text,
                api_key_override=api_key_override,
            )

            extracted = extract_future.result()
            triage_scores = decision_future.result()

        # Enrich sections with IPC<->BNS crosswalk and July 1, 2024 regime check
        enriched_sections, crosswalk_matches, regime, regime_analysis = self._enrich_sections_and_regime(extracted)

        # Collect personal names for DPDP PII redaction
        personal_names: List[str] = []
        comp_name = str(extracted.get("complainant_name") or "").strip()
        if comp_name:
            personal_names.append(comp_name)
        for acc in extracted.get("accused_names") or []:
            if isinstance(acc, str) and acc.strip():
                personal_names.append(acc.strip())

        raw_text = str(extracted.get("raw_extracted_text") or (text or "")).strip()
        plain_summary = str(extracted.get("plain_language_summary") or "").strip()
        english_summary = str(extracted.get("english_summary") or plain_summary).strip()
        if not plain_summary:
            plain_summary = english_summary

        redaction_summary = {"aadhaar": 0, "phone": 0, "email": 0, "upi": 0, "names": 0}
        if redact_pii:
            raw_text, c1 = redact_pii_text(raw_text, personal_names)
            plain_summary, c2 = redact_pii_text(plain_summary, personal_names)
            english_summary, c3 = redact_pii_text(english_summary, personal_names)
            for k in redaction_summary:
                redaction_summary[k] = c1[k] + c2[k] + c3[k]
        else:
            # Measure PII counts for heuristic fallback without modifying output
            _, redaction_summary = redact_pii_text(raw_text, personal_names)

        if not triage_scores:
            triage_scores = self._heuristic_triage(
                {**extracted, "sections_cited": enriched_sections, "regime": regime},
                redaction_summary,
            )

        helplines = _ensure_emergency_helplines(extracted.get("emergency_helplines"))
        citizen_rights = [str(r).strip() for r in (extracted.get("citizen_rights") or []) if str(r).strip()]
        immediate_next_steps = [str(s).strip() for s in (extracted.get("immediate_next_steps") or []) if str(s).strip()]
        jargon_glossary = [
            {
                "term": str(g.get("term", "")).strip(),
                "meaning": str(g.get("meaning", "")).strip(),
            }
            for g in (extracted.get("jargon_glossary") or [])
            if isinstance(g, dict) and str(g.get("term", "")).strip()
        ]

        # Build concise legal warnings for the UI banner
        warnings: List[str] = []
        core_codes = {"IPC", "BNS", "CRPC", "BNSS", "IEA", "BSA"}
        cited_raw_codes = [str(s.get("code", "")).strip() for s in enriched_sections if str(s.get("code", "")).strip()]
        cited_norm_codes = [re.sub(r"[\.\s]+", "", c.upper()) for c in cited_raw_codes]
        all_special_statutes = bool(cited_norm_codes) and all(c not in core_codes for c in cited_norm_codes)

        if all_special_statutes:
            unique_labels: List[str] = []
            for raw_c, norm_c in zip(cited_raw_codes, cited_norm_codes):
                lbl = _SPECIAL_ACT_LABELS.get(norm_c, raw_c)
                if lbl not in unique_labels:
                    unique_labels.append(lbl)
            acts_str = ", ".join(unique_labels)
            if regime == "POST_JULY_2024":
                warnings.append(
                    f"Substantive offence governed by {acts_str}; post-July 1, 2024 procedural/evidentiary rules under BNSS/BSA 2023."
                )
            elif regime == "PRE_JULY_2024":
                warnings.append(
                    f"Substantive offence governed by {acts_str}; pre-July 1, 2024 procedural/evidentiary rules under CrPC 1973 / IEA 1872."
                )
            else:
                warnings.append(
                    f"Substantive offence governed by {acts_str}; verify incident date for CrPC/IEA vs. BNSS/BSA 2023 procedural rules."
                )
        elif regime == "PRE_JULY_2024":
            warnings.append(
                "Pre-July 1, 2024 Offence Detected: Substantive liability is governed by IPC 1860 (Article 20(1) Constitution & BNS Sec. 358)."
            )
        elif regime == "POST_JULY_2024":
            warnings.append(
                "Post-July 1, 2024 Regime: Governed by Bharatiya Nyaya Sanhita (BNS), BNSS, and BSA 2023."
            )
        else:
            warnings.append(
                "Date of Offence Unclear: Confirm whether the alleged incident occurred before or after July 1, 2024 to determine IPC vs. BNS applicability."
            )

        if triage_scores.get("urgent_anticipatory_bail_needed", {}).get("score", 0.0) >= 0.65:
            warnings.append(
                "High Arrest Risk Signal: Consult an advocate immediately regarding Anticipatory Bail (Sec. 482 BNSS / Sec. 438 CrPC) or Sec. 35(3) BNSS notice compliance."
            )
        if triage_scores.get("mandatory_bnss_forensic_or_videography", {}).get("score", 0.0) >= 0.65:
            warnings.append(
                "BNSS Procedural Safeguard: Verify compliance with mandatory forensic visit (Sec. 176(3) BNSS) and search/seizure videography (Sec. 105 BNSS)."
            )

        report_payload: Dict[str, Any] = {
            "case_id": case_id,
            "filename": filename or "pasted-text.txt",
            "document_type": str(extracted.get("document_type") or "FIR / Legal Notice"),
            "language": lang,
            "fir_number": str(extracted.get("fir_number") or "Unknown"),
            "police_station": str(extracted.get("police_station") or "Unknown"),
            "district_state": str(extracted.get("district_state") or "Unknown"),
            "date_of_offense": str(extracted.get("date_of_offense") or "Unknown"),
            "date_of_fir": str(extracted.get("date_of_fir") or "Unknown"),
            "regime": regime,
            "regime_analysis": regime_analysis,
            "sections_cited": enriched_sections,
            "crosswalk_matches": crosswalk_matches,
            "plain_language_summary": plain_summary,
            "english_summary": english_summary,
            "jargon_glossary": jargon_glossary,
            "citizen_rights": citizen_rights,
            "immediate_next_steps": immediate_next_steps,
            "emergency_helplines": helplines,
            "triage_scores": triage_scores,
            "raw_extracted_text": raw_text,
            "pii_redacted": bool(redact_pii),
            "redaction_summary": redaction_summary if redact_pii else {"aadhaar": 0, "phone": 0, "email": 0, "upi": 0, "names": 0},
            # Frontend FirAnalysisResponse compatibility aliases
            "summary": plain_summary,
            "date": _pick_valid_date(extracted.get("date_of_fir"), extracted.get("date_of_offense")),
            "sections": enriched_sections,
            "immediate_steps": immediate_next_steps,
            "rights": citizen_rights,
            "warnings": warnings,
            "raw_text": raw_text,
        }

        saved = self.repo.save_fir_report(user_id=user_id, data=report_payload)
        report_payload["id"] = saved["id"]
        report_payload["report_id"] = saved["id"]
        report_payload["created_at"] = saved.get("created_at")
        return report_payload
