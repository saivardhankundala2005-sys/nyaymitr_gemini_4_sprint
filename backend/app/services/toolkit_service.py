"""NyayaMitra AI Phase 2 Legal Toolkit Service:
1. Guided Legal Drafter (Zero FIR, NI § 138 Notice, RTI, e-Jagriti Consumer, BNSS § 187 Default Bail) + Indic PDF
2. BSA § 63(4) Electronic Evidence Sealer (Server SHA-256 + Gemini Multimodal Extraction + Schedule Certificate PDF)
3. NyayaClock — 100% Deterministic Statutory Limitation Engine + .ics Generator
4. Contract, Rental Lease, Employment Bond & Digital Loan Red-Flag Scanner
5. NALSA § 12 Free Legal Aid & Lok Adalat / Mediation ADR Router (100% Deterministic)
"""

from __future__ import annotations

import base64
import calendar
import hashlib
import html
import io
import json
import logging
import re
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    HRFlowable,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.config import MODEL_FAST, get_genai_client
from app.services.pdf_service import _register_indic_fonts
from app.services.tracker_service import generate_ics_calendar

logger = logging.getLogger(__name__)


def _esc(val: Any) -> str:
    return html.escape(str(val or "").strip(), quote=False)


def _add_months(base: date, months: int) -> date:
    """Exact calendar-month addition (clamping day to end of target month)."""
    total_months = (base.year * 12 + (base.month - 1)) + months
    target_year = total_months // 12
    target_month = (total_months % 12) + 1
    last_day = calendar.monthrange(target_year, target_month)[1]
    return date(target_year, target_month, min(base.day, last_day))


def _parse_iso_date(raw: str, field_name: str = "trigger_date") -> date:
    cleaned = (raw or "").strip()
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%Y/%m/%d"):
        try:
            return datetime.strptime(cleaned, fmt).date()
        except ValueError:
            continue
    raise ValueError(f"Invalid {field_name} '{raw}'. Expected YYYY-MM-DD format.")


def _milestone_status(days_remaining: int) -> str:
    if days_remaining < 0:
        return "OVERDUE"
    if days_remaining <= 7:
        return "URGENT"
    if days_remaining <= 30:
        return "ACTIVE"
    return "UPCOMING"


# ======================================================================
# 1. Guided Legal Drafter
# ======================================================================

DRAFT_TYPE_META: Dict[str, Dict[str, Any]] = {
    "zero_fir": {
        "label": "Zero FIR / e-FIR Criminal Complaint (BNSS § 173(1))",
        "statutory_header": "COMPLAINT FOR REGISTRATION OF ZERO FIR / e-FIR UNDER SECTION 173(1) OF THE BHARATIYA NAGARIK SURAKSHA SANHITA (BNSS), 2023",
        "filing_portal_url": "https://digitalpolice.gov.in/",
        "default_checklist": [
            "Print and sign two copies of the complaint; obtain a stamped receiving copy (DD/GD entry number) from the Police Station.",
            "If submitted electronically (e-FIR), sign physically or digitally within 3 days as mandated by BNSS § 173(1)(ii).",
            "Attach supporting evidence (screenshots, bank statements, medical/MLC report, BSA § 63(4) certificate for electronic proof).",
            "Demand a free copy of the registered FIR forthwith under BNSS § 173(2).",
            "If the SHO refuses registration, send this complaint by Registered Post to the Superintendent of Police under BNSS § 173(4).",
        ],
    },
    "sec138_notice": {
        "label": "NI Act § 138 Statutory Demand Notice (Cheque Dishonour)",
        "statutory_header": "STATUTORY LEGAL DEMAND NOTICE UNDER SECTION 138(b) OF THE NEGOTIABLE INSTRUMENTS ACT, 1881",
        "filing_portal_url": "https://services.ecourts.gov.in/ecourtindia_v6/",
        "default_checklist": [
            "Dispatch within strictly 30 days from receipt of the Bank Cheque Return Memo via Registered Post AD AND Speed Post (keep postal receipts & tracking report).",
            "Attach photocopy of the dishonoured cheque and bank return memo for reference (retain originals safely for court).",
            "Wait the full 15-day statutory cure period after delivery before filing the criminal complaint under NI Act § 142(1)(b).",
            "File the Magistrate complaint within 1 calendar month after the 15-day cure window expires.",
        ],
    },
    "rti_application": {
        "label": "RTI Application under Section 6(1), Right to Information Act, 2005",
        "statutory_header": "APPLICATION FOR INFORMATION UNDER SECTION 6(1) OF THE RIGHT TO INFORMATION ACT, 2005",
        "filing_portal_url": "https://rtionline.gov.in/",
        "default_checklist": [
            "Pay the ₹10 statutory application fee (online via rtionline.gov.in, IPO, Demand Draft, or State Treasury Challan; BPL applicants are exempt under § 7(5) with BPL card copy).",
            "Keep questions specific, factual, and time-bound; request certified copies of records/file notings under § 2(j).",
            "Track the 30-day statutory reply window (§ 7(1)) or 48-hour window if life/liberty is involved.",
            "If no reply or unsatisfactory reply is received, file First Appeal under § 19(1) within 30 days.",
        ],
    },
    "consumer_ejagriti": {
        "label": "Consumer Complaint for e-Jagriti Portal (CPA 2019 § 35)",
        "statutory_header": "CONSUMER COMPLAINT UNDER SECTION 35 OF THE CONSUMER PROTECTION ACT, 2019 (FOR FILING ON e-JAGRITI PORTAL)",
        "filing_portal_url": "https://e-jagriti.gov.in/",
        "default_checklist": [
            "Verify pecuniary jurisdiction: District Commission (paid consideration ≤ ₹50 lakh), State Commission (₹50 lakh – ₹2 crore), NCDRC (> ₹2 crore).",
            "Attach invoice/payment receipts, warranty/agreement, prior grievance emails/legal notice, and indexed list of documents.",
            "Include notarised supporting affidavit and verification clause as required on e-Jagriti.",
            "Ensure filing is within 2 years from the date of cause of action under CPA 2019 § 69.",
        ],
    },
    "default_bail_bnss187": {
        "label": "Statutory Default Bail Application (BNSS § 187(2)/(3))",
        "statutory_header": "APPLICATION FOR STATUTORY DEFAULT BAIL UNDER SECTION 187(2) & 187(3) OF THE BHARATIYA NAGARIK SURAKSHA SANHITA (BNSS), 2023",
        "filing_portal_url": "https://efiling.ecourts.gov.in/",
        "default_checklist": [
            "Verify exact custody count from the date of first judicial remand (60 days for offences punishable < 10 years; 90 days for death/life/≥ 10 years).",
            "File this application IMMEDIATELY on day 61/91 BEFORE the police file the chargesheet (BNSS § 193) — once chargesheet is filed first, the indefeasible right lapses.",
            "Attach remand order copies, FIR copy, and readiness-to-furnish-surety undertaking.",
            "Keep solvent surety documents / bail bond ready for immediate release upon court order.",
        ],
    },
}


class ToolkitService:
    """Implements all Phase 2 NyayaMitra AI Legal Toolkit engines."""

    # ------------------------------------------------------------------
    # 1. Guided Legal Drafter
    # ------------------------------------------------------------------

    def generate_legal_draft(
        self,
        *,
        draft_type: str,
        facts: str,
        parties: Optional[Dict[str, Any]] = None,
        language: str = "en",
        persona_mode: str = "citizen",
        api_key_override: Optional[str] = None,
    ) -> Dict[str, Any]:
        dtype = (draft_type or "").strip().lower()
        if dtype not in DRAFT_TYPE_META:
            raise ValueError(
                f"Unsupported draft_type '{draft_type}'. Supported types: {', '.join(DRAFT_TYPE_META.keys())}."
            )
        if not (facts or "").strip():
            raise ValueError("Please provide the material facts to generate the legal draft.")

        meta = DRAFT_TYPE_META[dtype]
        p = parties or {}
        applicant = str(p.get("applicant_name") or "[APPLICANT / COMPLAINANT NAME]").strip()
        respondent = str(p.get("respondent_name") or "[RESPONDENT / OPPOSITE PARTY NAME]").strip()
        forum = str(p.get("police_station_or_forum") or "[POLICE STATION / COURT / AUTHORITY]").strip()
        amount_or_details = str(p.get("amount_or_details") or "[AMOUNT / CHEQUE / CASE DETAILS]").strip()
        incident_date = str(p.get("incident_date") or "[DATE OF INCIDENT / CAUSE OF ACTION]").strip()
        persona = (persona_mode or "citizen").strip().lower()

        schema = {
            "type": "object",
            "properties": {
                "title": {"type": "string"},
                "statutory_header": {"type": "string"},
                "draft_body": {"type": "string"},
                "verification_clause": {"type": "string"},
                "prayer": {"type": "string"},
                "submission_checklist": {"type": "array", "items": {"type": "string"}},
                "filing_portal_url": {"type": "string"},
                "warnings": {"type": "array", "items": {"type": "string"}},
            },
            "required": [
                "title",
                "statutory_header",
                "draft_body",
                "verification_clause",
                "prayer",
                "submission_checklist",
                "filing_portal_url",
                "warnings",
            ],
        }

        style_note = (
            "Use formal Indian court pleading precision (Advocate Pro Mode) with numbered paragraphs, exact statutory ingredients, and procedural maintainability safeguards."
            if persona == "advocate"
            else "Use clear, formal yet accessible Indian legal drafting suitable for a citizen filing directly or reviewing with an advocate."
        )

        prompt = f"""You are NyayaMitra AI, an expert Indian Legal Drafting Copilot.
Draft a complete, filing-ready Indian legal document for draft_type="{dtype}" ({meta['label']}).

STRICT RULES:
1. Respect India's July 1, 2024 criminal law transition (BNS/BNSS/BSA 2023 for post-July 1, 2024 offences; IPC/CrPC/IEA for pre-July 1, 2024 offences).
2. NEVER invent fake FIR numbers, fake cheque numbers, fake addresses, or fake dates — use clean bracketed placeholders like [ADDRESS], [PHONE], [CHEQUE NO.] wherever a detail was not provided.
3. {style_note}
4. Write the draft in language code "{language}" (default English if "en").
5. Use "{meta['filing_portal_url']}" as filing_portal_url unless a more specific official Indian government portal applies.

PARTY & CASE DETAILS:
- Draft Type: {dtype} — {meta['label']}
- Applicant / Complainant: {applicant}
- Respondent / Opposite Party / Accused: {respondent}
- Police Station / Court / Forum / Public Authority: {forum}
- Amount / Key Reference Details: {amount_or_details}
- Incident / Trigger Date: {incident_date}

FACTS PROVIDED BY USER:
{facts.strip()[:8000]}

Return strictly valid JSON matching the required schema with:
- "title": Formal document title.
- "statutory_header": Court/Authority & statutory section heading (e.g. "{meta['statutory_header']}").
- "draft_body": Full numbered-paragraph body (To/Before header, Subject, numbered chronological facts, legal grounds, jurisdiction & limitation averment).
- "verification_clause": Standard Indian court/statutory verification & signature block.
- "prayer": Formal Prayer / Reliefs sought clause.
- "submission_checklist": 4-6 concrete filing & enclosure steps.
- "filing_portal_url": Official Indian government portal URL.
- "warnings": 2-4 critical procedural traps or statutory deadline warnings.
"""

        try:
            client = get_genai_client(api_key_override=api_key_override, api_version="v1")
            interaction = client.interactions.create(
                model=MODEL_FAST,
                input=prompt,
                response_format={
                    "type": "text",
                    "mime_type": "application/json",
                    "schema": schema,
                },
                generation_config={"thinking_level": "low"},
            )
            raw = (getattr(interaction, "output_text", None) or "").strip()
            parsed = json.loads(raw)
            return {
                "draft_type": dtype,
                "title": str(parsed.get("title") or meta["label"]),
                "statutory_header": str(parsed.get("statutory_header") or meta["statutory_header"]),
                "draft_body": str(parsed.get("draft_body") or ""),
                "verification_clause": str(parsed.get("verification_clause") or ""),
                "prayer": str(parsed.get("prayer") or ""),
                "submission_checklist": [str(x) for x in (parsed.get("submission_checklist") or meta["default_checklist"])],
                "filing_portal_url": str(parsed.get("filing_portal_url") or meta["filing_portal_url"]),
                "warnings": [str(x) for x in (parsed.get("warnings") or [])],
            }
        except Exception as exc:
            logger.exception("Guided legal draft generation failed")
            raise RuntimeError(f"Legal draft generation failed: {exc}") from exc

    def render_legal_draft_pdf(self, draft: Dict[str, Any], language: str = "en") -> bytes:
        """Render an Indic-safe court-ready PDF for a generated legal draft."""
        reg_font, bold_font = _register_indic_fonts()
        buf = io.BytesIO()
        title = str(draft.get("title") or "NyayaMitra AI — Legal Draft")

        doc = SimpleDocTemplate(
            buf,
            pagesize=A4,
            leftMargin=18 * mm,
            rightMargin=18 * mm,
            topMargin=16 * mm,
            bottomMargin=16 * mm,
            title=title,
            author="NyayaMitra AI",
        )

        styles = getSampleStyleSheet()
        navy = colors.HexColor("#0F172A")
        saffron = colors.HexColor("#D97706")
        slate_bg = colors.HexColor("#F8FAFC")
        border_col = colors.HexColor("#CBD5E1")
        warn_bg = colors.HexColor("#FEF3C7")

        st_banner = ParagraphStyle("Banner", parent=styles["Normal"], fontName=bold_font, fontSize=13, leading=17, textColor=colors.white)
        st_banner_sub = ParagraphStyle("BannerSub", parent=styles["Normal"], fontName=reg_font, fontSize=8.5, leading=12, textColor=colors.HexColor("#E2E8F0"))
        st_stat = ParagraphStyle("StatHdr", parent=styles["Normal"], fontName=bold_font, fontSize=10, leading=14, textColor=navy, alignment=TA_CENTER, spaceBefore=6, spaceAfter=8)
        st_h2 = ParagraphStyle("H2", parent=styles["Normal"], fontName=bold_font, fontSize=10, leading=14, textColor=navy, spaceBefore=10, spaceAfter=4)
        st_body = ParagraphStyle("Body", parent=styles["Normal"], fontName=reg_font, fontSize=9.2, leading=14, textColor=navy, spaceAfter=5)
        st_warn = ParagraphStyle("Warn", parent=styles["Normal"], fontName=reg_font, fontSize=8.2, leading=12, textColor=colors.HexColor("#78350F"))

        page_w = A4[0] - 36 * mm
        story: List[Any] = []

        ts = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
        banner = Table(
            [
                [Paragraph(_esc(title), st_banner)],
                [Paragraph(f"Generated by NyayaMitra AI Legal Drafter  |  {ts}  |  Language: {_esc(language)}", st_banner_sub)],
            ],
            colWidths=[page_w],
        )
        banner.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), navy),
                    ("LINEBELOW", (0, -1), (-1, -1), 3, saffron),
                    ("PADDING", (0, 0), (-1, -1), 8),
                ]
            )
        )
        story.append(banner)
        story.append(Spacer(1, 8))

        statutory_header = str(draft.get("statutory_header") or "").strip()
        if statutory_header:
            story.append(Paragraph(_esc(statutory_header), st_stat))
            story.append(HRFlowable(width="100%", thickness=0.8, color=border_col))
            story.append(Spacer(1, 6))

        draft_body = str(draft.get("draft_body") or "")
        for para in draft_body.split("\n"):
            cleaned = para.strip()
            if cleaned:
                story.append(Paragraph(_esc(cleaned), st_body))
            else:
                story.append(Spacer(1, 4))

        prayer = str(draft.get("prayer") or "").strip()
        if prayer:
            story.append(Paragraph("PRAYER / RELIEF SOUGHT", st_h2))
            for para in prayer.split("\n"):
                if para.strip():
                    story.append(Paragraph(_esc(para.strip()), st_body))

        verification = str(draft.get("verification_clause") or "").strip()
        if verification:
            story.append(Paragraph("VERIFICATION & SIGNATURE", st_h2))
            for para in verification.split("\n"):
                if para.strip():
                    story.append(Paragraph(_esc(para.strip()), st_body))

        checklist = [str(x) for x in (draft.get("submission_checklist") or []) if str(x).strip()]
        if checklist:
            story.append(Spacer(1, 6))
            story.append(HRFlowable(width="100%", thickness=1, color=saffron))
            story.append(Paragraph("FILING & SUBMISSION CHECKLIST", st_h2))
            for item in checklist:
                story.append(Paragraph(f"[ ] {_esc(item)}", st_body))

        portal = str(draft.get("filing_portal_url") or "").strip()
        if portal:
            story.append(Paragraph(f"<b>Official Filing Portal:</b> {_esc(portal)}", st_body))

        warnings_list = [str(x) for x in (draft.get("warnings") or []) if str(x).strip()]
        disclaimer = (
            "DISCLAIMER: This draft was generated by NyayaMitra AI for legal preparedness and citizen assistance. "
            "Review all facts, dates, and bracketed placeholders carefully and consult a qualified Advocate before filing."
        )
        warn_rows = [[Paragraph(f"• {_esc(w)}", st_warn)] for w in warnings_list]
        warn_rows.append([Paragraph(_esc(disclaimer), st_warn)])
        warn_table = Table(warn_rows, colWidths=[page_w])
        warn_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), warn_bg),
                    ("LINEBEFORE", (0, 0), (0, -1), 3, saffron),
                    ("PADDING", (0, 0), (-1, -1), 6),
                ]
            )
        )
        story.append(Spacer(1, 8))
        story.append(warn_table)

        doc.build(story)
        return buf.getvalue()

    # ------------------------------------------------------------------
    # 2. BSA § 63(4) Electronic Evidence Sealer
    # ------------------------------------------------------------------

    def seal_bsa63_evidence(
        self,
        *,
        file_bytes: Optional[bytes] = None,
        filename: Optional[str] = None,
        mime_type: Optional[str] = None,
        client_sha256: Optional[str] = None,
        custodian_name: str = "",
        device_description: str = "",
        evidence_description: str = "",
        source_platform: str = "",
        language: str = "en",
        api_key_override: Optional[str] = None,
    ) -> Dict[str, Any]:
        sealed_at_utc = datetime.now(timezone.utc).isoformat()
        file_provided = bool(file_bytes)
        effective_mime = (mime_type or "").strip() or (
            "application/pdf"
            if (filename or "").lower().endswith(".pdf")
            else "application/octet-stream"
        )

        if file_provided and file_bytes is not None:
            server_sha256 = hashlib.sha256(file_bytes).hexdigest()
            file_size_bytes = len(file_bytes)
        else:
            canonical = json.dumps(
                {
                    "custodian_name": custodian_name,
                    "device_description": device_description,
                    "evidence_description": evidence_description,
                    "source_platform": source_platform,
                    "sealed_at_utc": sealed_at_utc,
                },
                sort_keys=True,
            ).encode("utf-8")
            server_sha256 = hashlib.sha256(canonical).hexdigest()
            file_size_bytes = len(canonical)
            effective_mime = "application/json"

        cleaned_client_hash = (client_sha256 or "").strip().lower() or None
        hash_match: Optional[bool] = (
            (cleaned_client_hash == server_sha256.lower()) if cleaned_client_hash else None
        )

        default_part_a = (
            f"I, {custodian_name or '[CUSTODIAN NAME]'}, hereby declare under Section 63(4)(c) of the Bharatiya Sakshya "
            f"Adhiniyam (BSA), 2023 (Schedule — Part A) that the electronic record described as "
            f"'{evidence_description or filename or 'Electronic Evidence'}' originating from "
            f"'{source_platform or '[SOURCE PLATFORM]'}' was produced/reproduced from the computer/communication device "
            f"described as '{device_description or '[DEVICE MAKE/MODEL/SERIAL]'}', which was operating properly in the "
            f"ordinary course of activities at the material time, and the electronic record has not been tampered with."
        )
        default_part_b = (
            f"Technical Verification Note (BSA § 63(4) Schedule — Part B): Cryptographic SHA-256 hash digest "
            f"{server_sha256} was computed on {sealed_at_utc} over {file_size_bytes} bytes "
            f"(MIME: {effective_mime}, File: {filename or 'metadata-manifest'}). "
            "Part B must be counter-signed by a qualified digital forensics / IT expert before tender in court."
        )
        default_warnings = [
            "Preserve the original device and native export (do not delete original WhatsApp/email/SMS thread).",
            "Under BSA § 63(4) Schedule, BOTH Part A (party/custodian) and Part B (technical expert) signatures are mandatory for admissibility.",
        ]
        if hash_match is False:
            default_warnings.insert(
                0,
                "CRITICAL HASH MISMATCH: Client-computed SHA-256 does NOT match the server-computed SHA-256. Re-upload the unmodified original file.",
            )

        extraction: Dict[str, Any] = {
            "extracted_facts": evidence_description or "No file uploaded for multimodal extraction; sealed metadata manifest only.",
            "sender_receiver": "Not detected",
            "detected_timestamps": sealed_at_utc,
            "amount_detected": "None detected",
            "is_cropped_screenshot": False,
            "admissibility_warnings": default_warnings,
            "part_a_declaration": default_part_a,
            "part_b_technical_note": default_part_b,
        }

        # Run Gemini Helium multimodal extraction when an image, PDF, or text file is uploaded
        is_image = effective_mime.startswith("image/")
        is_pdf = effective_mime == "application/pdf" or (filename or "").lower().endswith(".pdf")
        is_text = effective_mime.startswith("text/") or (filename or "").lower().endswith(
            (".txt", ".csv", ".json", ".log", ".eml", ".md")
        )

        if file_provided and file_bytes is not None and (is_image or is_pdf or is_text):
            schema = {
                "type": "object",
                "properties": {
                    "extracted_facts": {"type": "string"},
                    "sender_receiver": {"type": "string"},
                    "detected_timestamps": {"type": "string"},
                    "amount_detected": {"type": "string"},
                    "is_cropped_screenshot": {"type": "boolean"},
                    "admissibility_warnings": {"type": "array", "items": {"type": "string"}},
                    "part_a_declaration": {"type": "string"},
                    "part_b_technical_note": {"type": "string"},
                },
                "required": [
                    "extracted_facts",
                    "sender_receiver",
                    "detected_timestamps",
                    "amount_detected",
                    "is_cropped_screenshot",
                    "admissibility_warnings",
                    "part_a_declaration",
                    "part_b_technical_note",
                ],
            }

            prompt = f"""You are NyayaMitra AI, an Indian Electronic Evidence & BSA § 63(4) Admissibility Analyst.
Inspect the uploaded electronic evidence file carefully and return structured JSON for a Bharatiya Sakshya Adhiniyam (BSA), 2023 Section 63(4) Schedule Certificate.

CONTEXT PROVIDED BY CUSTODIAN:
- Custodian Name: {custodian_name or '[Not provided]'}
- Device Description: {device_description or '[Not provided]'}
- Source Platform: {source_platform or '[Not provided]'}
- Evidence Description: {evidence_description or '[Not provided]'}
- File Name: {filename or 'uploaded_file'}
- Verified Server SHA-256: {server_sha256}
- Sealed Timestamp (UTC): {sealed_at_utc}
- Response Language: {language}

INSTRUCTIONS:
1. Extract factual contents ("extracted_facts"), visible sender/receiver handles or phone numbers ("sender_receiver"), visible message/transaction timestamps ("detected_timestamps"), and any monetary amount ("amount_detected").
2. Set "is_cropped_screenshot" to true if the image appears to be a cropped screenshot missing full phone number/header/URL bar/status bar, and add a specific warning in "admissibility_warnings".
3. Draft a formal, court-ready "part_a_declaration" (Custodian declaration under BSA § 63(4) Schedule Part A) and "part_b_technical_note" (Technical hash & device integrity note under Schedule Part B referencing the exact SHA-256 hash {server_sha256}).
"""
            input_parts: List[Dict[str, Any]] = []
            if is_image:
                input_parts.append(
                    {
                        "type": "image",
                        "data": base64.b64encode(file_bytes).decode("ascii"),
                        "mime_type": effective_mime,
                    }
                )
            elif is_pdf:
                input_parts.append(
                    {
                        "type": "document",
                        "data": base64.b64encode(file_bytes).decode("ascii"),
                        "mime_type": "application/pdf",
                    }
                )
            else:
                decoded_text = file_bytes.decode("utf-8", errors="replace")[:20000]
                input_parts.append({"type": "text", "text": f"Uploaded Electronic Record Text:\n{decoded_text}"})
            input_parts.append({"type": "text", "text": prompt})

            try:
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
                raw = (getattr(interaction, "output_text", None) or "").strip()
                parsed = json.loads(raw)
                warnings_out = [str(x) for x in (parsed.get("admissibility_warnings") or default_warnings)]
                if hash_match is False and not any("MISMATCH" in w.upper() for w in warnings_out):
                    warnings_out.insert(
                        0,
                        "CRITICAL HASH MISMATCH: Client-computed SHA-256 does NOT match the server-computed SHA-256.",
                    )
                extraction = {
                    "extracted_facts": str(parsed.get("extracted_facts") or extraction["extracted_facts"]),
                    "sender_receiver": str(parsed.get("sender_receiver") or "Not detected"),
                    "detected_timestamps": str(parsed.get("detected_timestamps") or sealed_at_utc),
                    "amount_detected": str(parsed.get("amount_detected") or "None detected"),
                    "is_cropped_screenshot": bool(parsed.get("is_cropped_screenshot", False)),
                    "admissibility_warnings": warnings_out,
                    "part_a_declaration": str(parsed.get("part_a_declaration") or default_part_a),
                    "part_b_technical_note": str(parsed.get("part_b_technical_note") or default_part_b),
                }
            except Exception as exc:
                logger.warning("BSA § 63 multimodal extraction fell back (%s).", exc)

        return {
            "statutory_authority": "Bharatiya Sakshya Adhiniyam (BSA), 2023 — Section 63(4) & Schedule (Part A & Part B)",
            "file_provided": file_provided,
            "file_name": filename or "metadata-manifest.json",
            "file_size_bytes": file_size_bytes,
            "mime_type": effective_mime,
            "sha256": server_sha256,
            "client_sha256": cleaned_client_hash,
            "hash_match": hash_match,
            "sealed_at_utc": sealed_at_utc,
            "custodian_name": custodian_name,
            "device_description": device_description,
            "evidence_description": evidence_description,
            "source_platform": source_platform,
            **extraction,
        }

    def render_bsa63_certificate_pdf(self, cert: Dict[str, Any]) -> bytes:
        """Render court-formatted BSA § 63(4) Schedule Certificate (Part A & Part B) + SHA-256 Manifest PDF."""
        reg_font, bold_font = _register_indic_fonts()
        buf = io.BytesIO()
        doc = SimpleDocTemplate(
            buf,
            pagesize=A4,
            leftMargin=16 * mm,
            rightMargin=16 * mm,
            topMargin=14 * mm,
            bottomMargin=14 * mm,
            title="BSA Section 63(4) Electronic Evidence Certificate",
            author="NyayaMitra AI",
        )

        styles = getSampleStyleSheet()
        navy = colors.HexColor("#0F172A")
        saffron = colors.HexColor("#D97706")
        emerald = colors.HexColor("#059669")
        slate_bg = colors.HexColor("#F8FAFC")
        border_col = colors.HexColor("#CBD5E1")
        warn_bg = colors.HexColor("#FEF3C7")

        st_title = ParagraphStyle("T", parent=styles["Normal"], fontName=bold_font, fontSize=13, leading=17, textColor=colors.white)
        st_sub = ParagraphStyle("Sub", parent=styles["Normal"], fontName=reg_font, fontSize=8.5, leading=12, textColor=colors.HexColor("#E2E8F0"))
        st_h2 = ParagraphStyle("H2", parent=styles["Normal"], fontName=bold_font, fontSize=10, leading=14, textColor=navy, spaceBefore=9, spaceAfter=4)
        st_cell_b = ParagraphStyle("CB", parent=styles["Normal"], fontName=bold_font, fontSize=8.2, leading=11.5, textColor=navy)
        st_cell = ParagraphStyle("C", parent=styles["Normal"], fontName=reg_font, fontSize=8.2, leading=11.5, textColor=navy)
        st_mono = ParagraphStyle("Mono", parent=styles["Normal"], fontName="Courier-Bold", fontSize=8.2, leading=11, textColor=colors.HexColor("#065F46"))
        st_body = ParagraphStyle("Body", parent=styles["Normal"], fontName=reg_font, fontSize=8.9, leading=13.5, textColor=navy, spaceAfter=4)
        st_warn = ParagraphStyle("Warn", parent=styles["Normal"], fontName=reg_font, fontSize=8, leading=11.5, textColor=colors.HexColor("#78350F"))

        page_w = A4[0] - 32 * mm
        story: List[Any] = []

        banner = Table(
            [
                [Paragraph("CERTIFICATE UNDER SECTION 63(4) OF THE BHARATIYA SAKSHYA ADHINIYAM, 2023", st_title)],
                [Paragraph("THE SCHEDULE — PART A (PARTY/CUSTODIAN) & PART B (EXPERT) + SHA-256 HASH MANIFEST", st_sub)],
            ],
            colWidths=[page_w],
        )
        banner.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), navy),
                    ("LINEBELOW", (0, -1), (-1, -1), 3, saffron),
                    ("PADDING", (0, 0), (-1, -1), 8),
                ]
            )
        )
        story.append(banner)
        story.append(Spacer(1, 8))

        # Cryptographic Hash Manifest Table
        story.append(Paragraph("1. CRYPTOGRAPHIC SHA-256 EVIDENCE MANIFEST", st_h2))
        sha_val = str(cert.get("sha256") or "Not computed")
        client_sha = str(cert.get("client_sha256") or "Not provided")
        match_flag = cert.get("hash_match")
        match_label = (
            "VERIFIED MATCH" if match_flag is True else ("MISMATCH — CHECK INTEGRITY" if match_flag is False else "Server-Computed Only")
        )
        manifest_rows = [
            [Paragraph("File Name", st_cell_b), Paragraph(_esc(cert.get("file_name") or "—"), st_cell)],
            [Paragraph("MIME Type / Size", st_cell_b), Paragraph(_esc(f"{cert.get('mime_type') or '—'}  |  {cert.get('file_size_bytes', 0)} bytes"), st_cell)],
            [Paragraph("Sealed Timestamp (UTC)", st_cell_b), Paragraph(_esc(cert.get("sealed_at_utc") or datetime.now(timezone.utc).isoformat()), st_cell)],
            [Paragraph("Server SHA-256 Hash", st_cell_b), Paragraph(_esc(sha_val), st_mono)],
            [Paragraph("Client SHA-256 / Status", st_cell_b), Paragraph(_esc(f"{client_sha} ({match_label})"), st_cell)],
            [Paragraph("Custodian Name", st_cell_b), Paragraph(_esc(cert.get("custodian_name") or "[CUSTODIAN NAME]"), st_cell)],
            [Paragraph("Device Description", st_cell_b), Paragraph(_esc(cert.get("device_description") or "[DEVICE MAKE / MODEL / SERIAL]"), st_cell)],
            [Paragraph("Source Platform", st_cell_b), Paragraph(_esc(cert.get("source_platform") or "[PLATFORM / APP / URL]"), st_cell)],
        ]
        m_table = Table(manifest_rows, colWidths=[page_w * 0.28, page_w * 0.72])
        m_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (0, -1), slate_bg),
                    ("GRID", (0, 0), (-1, -1), 0.5, border_col),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("PADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.append(m_table)

        # Extracted Evidence Summary
        story.append(Paragraph("2. EXTRACTED ELECTRONIC RECORD METADATA", st_h2))
        story.append(Paragraph(f"<b>Extracted Facts:</b> {_esc(cert.get('extracted_facts') or cert.get('evidence_description') or '—')}", st_body))
        story.append(Paragraph(f"<b>Sender / Receiver:</b> {_esc(cert.get('sender_receiver') or '—')}  |  <b>Timestamps:</b> {_esc(cert.get('detected_timestamps') or '—')}  |  <b>Amount:</b> {_esc(cert.get('amount_detected') or 'None')}", st_body))

        # Schedule Part A
        story.append(HRFlowable(width="100%", thickness=0.8, color=emerald))
        story.append(Paragraph("3. SCHEDULE — PART A (TO BE FILLED & SIGNED BY THE PARTY / CUSTODIAN)", st_h2))
        story.append(Paragraph(_esc(cert.get("part_a_declaration") or ""), st_body))
        story.append(Spacer(1, 6))
        story.append(Paragraph("Signature of Custodian / Party: ___________________________    Date: _______________    Place: _______________", st_body))

        # Schedule Part B
        story.append(Spacer(1, 4))
        story.append(HRFlowable(width="100%", thickness=0.8, color=emerald))
        story.append(Paragraph("4. SCHEDULE — PART B (TO BE FILLED & SIGNED BY THE TECHNICAL EXPERT)", st_h2))
        story.append(Paragraph(_esc(cert.get("part_b_technical_note") or ""), st_body))
        story.append(Spacer(1, 6))
        story.append(Paragraph("Signature & Designation of Expert: ________________________    Date: _______________    Seal / Reg. No.: ________", st_body))

        # Admissibility Warnings
        warnings_list = [str(x) for x in (cert.get("admissibility_warnings") or []) if str(x).strip()]
        if warnings_list:
            story.append(Spacer(1, 6))
            w_rows = [[Paragraph("<b>ADMISSIBILITY & CHAIN-OF-CUSTODY CHECKLIST</b>", st_warn)]]
            for w in warnings_list:
                w_rows.append([Paragraph(f"• {_esc(w)}", st_warn)])
            w_table = Table(w_rows, colWidths=[page_w])
            w_table.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, -1), warn_bg),
                        ("LINEBEFORE", (0, 0), (0, -1), 3, saffron),
                        ("PADDING", (0, 0), (-1, -1), 5),
                    ]
                )
            )
            story.append(w_table)

        doc.build(story)
        return buf.getvalue()

    # ------------------------------------------------------------------
    # 3. NyayaClock — 100% Deterministic Statutory Limitation Engine
    # ------------------------------------------------------------------

    def calculate_limitation(
        self,
        *,
        track: str,
        trigger_date: str,
        secondary_date: Optional[str] = None,
        offence_max_years: Optional[int] = None,
        title: Optional[str] = None,
    ) -> Dict[str, Any]:
        tr = (track or "").strip().lower()
        t_date = _parse_iso_date(trigger_date, "trigger_date")
        s_date = _parse_iso_date(secondary_date, "secondary_date") if (secondary_date and secondary_date.strip()) else None
        today = date.today()

        milestones_raw: List[Dict[str, Any]] = []
        critical_traps: List[str] = []
        statutory_anchor = ""
        default_title = ""

        if tr == "ni_act_138":
            statutory_anchor = "Negotiable Instruments Act, 1881 — Sections 138(b), 138(c) & 142(1)(b)"
            default_title = "NI Act § 138 Cheque Dishonour Limitation"
            notice_due = t_date + timedelta(days=30)
            cure_expiry = (s_date + timedelta(days=15)) if s_date else (t_date + timedelta(days=45))
            complaint_due = _add_months(cure_expiry, 1)

            milestones_raw = [
                {
                    "label": "Statutory Demand Notice Deadline (+30 days)",
                    "due_date": notice_due,
                    "note": "Written demand notice must be dispatched within 30 days of receiving the Bank Return Memo (NI Act § 138(b)).",
                },
                {
                    "label": "15-Day Drawer Cure Window Expiry",
                    "due_date": cure_expiry,
                    "note": (
                        "15 days from notice receipt date (secondary_date) under NI Act § 138(c)."
                        if s_date
                        else "Estimated 15-day cure window expiry (+45 days from return memo; update secondary_date once postal delivery date is known)."
                    ),
                },
                {
                    "label": "Magistrate Complaint Filing Deadline (+1 Calendar Month)",
                    "due_date": complaint_due,
                    "note": "Complaint before JMFC/MM must be filed within 1 calendar month after the 15-day cure period expires (NI Act § 142(1)(b)).",
                },
            ]
            critical_traps = [
                "NEVER file the criminal complaint before the 15-day cure period expires — premature complaints are non-maintainable (Yogendra Pratap Singh v. Savitri Pandey).",
                "Send notice by Registered Post AD / Speed Post and preserve both dispatch receipt and India Post delivery tracking proof.",
                "If filing after the 1-month deadline, a separate condonation of delay application showing sufficient cause is mandatory under § 142(1)(b) proviso.",
            ]

        elif tr == "bnss_187_default_bail":
            statutory_anchor = "Bharatiya Nagarik Suraksha Sanhita (BNSS), 2023 — Section 187(2) & 187(3) (formerly CrPC § 167(2))"
            limit_days = 60 if (offence_max_years is not None and offence_max_years < 10) else 90
            default_title = f"BNSS § 187 Default Bail ({limit_days}-Day Custody Clock)"
            pc_window = t_date + timedelta(days=40 if limit_days == 60 else 60)
            bail_due = t_date + timedelta(days=limit_days)

            milestones_raw = [
                {
                    "label": f"Police Custody Staggered Window Outer Limit (+{40 if limit_days == 60 else 60} days)",
                    "due_date": pc_window,
                    "note": "Under BNSS § 187(2), up to 15 days of police custody in aggregate can be authorized within the initial 40-day (60d offences) or 60-day (90d offences) period.",
                },
                {
                    "label": f"Indefeasible Default Bail Trigger (+{limit_days} days)",
                    "due_date": bail_due,
                    "note": f"If chargesheet (BNSS § 193) is not filed within {limit_days} days of first remand, accused acquires an indefeasible statutory right to Default Bail.",
                },
            ]
            critical_traps = [
                "CRITICAL TRAP: You MUST file a written Default Bail application BEFORE the police file the chargesheet — if the chargesheet is filed first, the indefeasible right is extinguished (Sanjay Dutt / M. Ravindran).",
                "Custody count starts from the date of FIRST judicial remand by the Magistrate (excluding the date of remand per settled SC computation rules — double-check with counsel on Day 60/90).",
                "Default bail is a statutory right irrespective of offence gravity, but the accused must be prepared to furnish bail bonds immediately.",
            ]

        elif tr == "bnss_173_efir":
            statutory_anchor = "Bharatiya Nagarik Suraksha Sanhita (BNSS), 2023 — Section 173(1)(ii) & 173(3)"
            default_title = "BNSS § 173 e-FIR Signature & Preliminary Enquiry Clock"
            sign_due = t_date + timedelta(days=3)
            pe_due = t_date + timedelta(days=14)

            milestones_raw = [
                {
                    "label": "Mandatory e-FIR Signature Deadline (+3 days)",
                    "due_date": sign_due,
                    "note": "Under BNSS § 173(1)(ii), information given electronically MUST be signed (physically or digitally) by the informant within 3 days to be taken on record as an FIR.",
                },
                {
                    "label": "Preliminary Enquiry Outer Limit (+14 days)",
                    "due_date": pe_due,
                    "note": "For cognizable offences punishable 3 to 7 years, DSP-approved preliminary enquiry under BNSS § 173(3) must conclude within 14 days.",
                },
            ]
            critical_traps = [
                "An unsigned e-FIR lapses after 3 days — visit the police station or complete e-Sign within 72 hours and collect your free FIR copy (BNSS § 173(2)).",
                "If the SHO refuses to register a cognizable offence, escalate in writing to the Superintendent of Police (BNSS § 173(4)) and thereafter move the Magistrate under BNSS § 175(3).",
            ]

        elif tr == "consumer_cpa69":
            statutory_anchor = "Consumer Protection Act, 2019 — Section 69"
            default_title = "Consumer Complaint Limitation (CPA 2019 § 69)"
            notice_adv = t_date + timedelta(days=30)
            filing_due = _add_months(t_date, 24)

            milestones_raw = [
                {
                    "label": "Advisory Pre-Filing Legal Notice Window (+30 days)",
                    "due_date": notice_adv,
                    "note": "Recommended window to serve a written grievance/legal notice on the opposite party before filing on e-Jagriti.",
                },
                {
                    "label": "Statutory Limitation Deadline (+2 Years)",
                    "due_date": filing_due,
                    "note": "Consumer complaint must be filed within 2 years from the date on which the cause of action arose (CPA 2019 § 69(1)).",
                },
            ]
            critical_traps = [
                "Delay beyond 2 years is barred unless the Consumer Commission records sufficient cause in writing on a formal Condonation of Delay application (§ 69(2)).",
                "Repeated follow-up emails or reminders do NOT automatically extend limitation unless there is a continuing cause of action (e.g., non-delivery of flat possession).",
                "Check pecuniary jurisdiction before filing on e-Jagriti: District (≤ ₹50L), State (₹50L–₹2Cr), NCDRC (> ₹2Cr).",
            ]

        elif tr == "appeal_limitation":
            statutory_anchor = "Limitation Act, 1963 — Articles 114, 115, 116 & Sections 5, 12(2)"
            default_title = "Court Appeal Limitation Clock"
            district_due = t_date + timedelta(days=30)
            hc_due = t_date + timedelta(days=90)

            milestones_raw = [
                {
                    "label": "District / Sessions Court Appeal Deadline (+30 days)",
                    "due_date": district_due,
                    "note": "Standard 30-day limitation for appeals to a District Court / Court of Session from an order or decree.",
                },
                {
                    "label": "High Court Appeal / Revision Deadline (+90 days)",
                    "due_date": hc_due,
                    "note": "Standard 90-day limitation for First Appeal / Criminal Appeal / Revision before the High Court (check special statute overrides like Commercial Courts Act 60 days or IBC 30 days).",
                },
            ]
            critical_traps = [
                "Apply for a Certified Copy of the impugned order IMMEDIATELY — time requisite for obtaining the certified copy is excluded under Limitation Act § 12(2).",
                "Special statutes (e.g., Commercial Courts Act § 13: 60 days; Arbitration Act § 34: 3 months + 30 days hard cap; Consumer Appeal: 45 days) override general Limitation Act periods.",
                "Any delay beyond limitation requires a Section 5 Condonation of Delay application explaining each day of delay with documentary proof.",
            ]

        else:
            raise ValueError(
                f"Unsupported limitation track '{track}'. Supported tracks: "
                "ni_act_138, bnss_187_default_bail, bnss_173_efir, consumer_cpa69, appeal_limitation."
            )

        milestones: List[Dict[str, Any]] = []
        ics_events: List[Dict[str, Any]] = []
        for m in milestones_raw:
            due: date = m["due_date"]
            days_rem = (due - today).days
            iso_due = due.isoformat()
            milestones.append(
                {
                    "label": m["label"],
                    "due_date": iso_due,
                    "days_remaining": days_rem,
                    "status": _milestone_status(days_rem),
                    "note": m["note"],
                }
            )
            ics_events.append(
                {
                    "date": iso_due,
                    "event": m["label"],
                    "order_summary": m["note"],
                    "next_action": statutory_anchor,
                }
            )

        case_title = (title or "").strip() or default_title
        ics_content = generate_ics_calendar(
            case_title=case_title,
            court=statutory_anchor,
            next_hearing_date=None,
            events=ics_events,
        )
        slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", f"nyayaclock_{tr}")[:48]

        return {
            "track": tr,
            "title": case_title,
            "statutory_anchor": statutory_anchor,
            "trigger_date": t_date.isoformat(),
            "today": today.isoformat(),
            "milestones": milestones,
            "critical_traps": critical_traps,
            "ics_content": ics_content,
            "ics_filename": f"{slug}.ics",
        }

    # ------------------------------------------------------------------
    # 4. Contract, Rental Lease, Employment Bond & Digital Loan Scanner
    # ------------------------------------------------------------------

    def scan_contract(
        self,
        *,
        file_bytes: Optional[bytes] = None,
        filename: Optional[str] = None,
        mime_type: Optional[str] = None,
        text: Optional[str] = None,
        doc_type: str = "general_contract",
        language: str = "en",
        api_key_override: Optional[str] = None,
    ) -> Dict[str, Any]:
        if not file_bytes and not (text and text.strip()):
            raise ValueError("Provide either a contract/agreement file (PDF/image/text) or pasted contract text.")

        dtype = (doc_type or "general_contract").strip().lower()
        doc_anchors = {
            "rental_lease": (
                "Transfer of Property Act, 1882 (§ 105–117), Registration Act, 1908 (§ 17 — leases > 11 months require registration), "
                "Model Tenancy Act 2021 / State Rent Control Acts (excessive security deposit, arbitrary forfeiture, landlord entry without notice, unilateral eviction)."
            ),
            "employment_bond": (
                "Indian Contract Act, 1872 § 27 (post-employment non-compete / restraint of trade is VOID in India — Percept D'Mark / Niranjan Shankar Golikari), "
                "§ 73–74 (unconscionable bond penalties unenforceable; employer can recover only reasonable actual training expenditure), Payment of Wages Act."
            ),
            "digital_loan_kfs": (
                "RBI Digital Lending Directions 2022/2023 (mandatory Key Fact Statement / KFS, APR disclosure, cooling-off/look-up period, "
                "direct RE-to-borrower bank disbursal, ban on contact-list/photo scraping and coercive recovery), DPDP Act 2023."
            ),
            "general_contract": (
                "Indian Contract Act, 1872 (§ 10, § 16 undue influence, § 23 unlawful object, § 27 restraint of trade, § 28 restraint of legal proceedings, § 73–74 liquidated damages vs penalty), "
                "Arbitration & Conciliation Act, 1996 (unilateral arbitrator appointment invalid under Perkins Eastman)."
            ),
        }
        anchor_guide = doc_anchors.get(dtype, doc_anchors["general_contract"])

        schema = {
            "type": "object",
            "properties": {
                "overall_risk": {"type": "string", "enum": ["HIGH", "MEDIUM", "LOW"]},
                "summary": {"type": "string"},
                "clauses": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "clause_title": {"type": "string"},
                            "risk": {"type": "string", "enum": ["RED", "AMBER", "GREEN"]},
                            "quoted_span": {"type": "string"},
                            "statutory_anchor": {"type": "string"},
                            "plain_explanation": {"type": "string"},
                            "counter_clause": {"type": "string"},
                        },
                        "required": [
                            "clause_title",
                            "risk",
                            "quoted_span",
                            "statutory_anchor",
                            "plain_explanation",
                            "counter_clause",
                        ],
                    },
                },
                "pushback_notice": {"type": "string"},
            },
            "required": ["overall_risk", "summary", "clauses", "pushback_notice"],
        }

        prompt = f"""You are NyayaMitra AI, an Indian Contract & Consumer Protection Red-Flag Scanner (ContractNLI style).
Analyze the provided {dtype} document strictly under Indian law.

APPLICABLE INDIAN STATUTORY ANCHORS:
{anchor_guide}

INSTRUCTIONS:
1. Identify 4 to 8 key clauses (prioritizing RED predatory/void/illegal clauses, AMBER negotiable risks, and 1-2 GREEN fair/protective clauses).
2. For each clause, quote the exact short span from the document ("quoted_span"), cite the exact Indian statute or RBI guideline ("statutory_anchor"), explain in plain citizen-friendly terms why it is risky or fair ("plain_explanation"), and draft a balanced replacement ("counter_clause").
3. Draft a polite, firm, ready-to-send "pushback_notice" (email/letter) requesting revision of the RED and AMBER clauses citing Indian law.
4. Respond in language code "{language}" (default English if "en").
"""
        input_parts: List[Dict[str, Any]] = []
        if file_bytes:
            eff_mime = (mime_type or "").strip() or (
                "application/pdf" if (filename or "").lower().endswith(".pdf") else "application/pdf"
            )
            if eff_mime.startswith("image/"):
                input_parts.append(
                    {
                        "type": "image",
                        "data": base64.b64encode(file_bytes).decode("ascii"),
                        "mime_type": eff_mime,
                    }
                )
            elif eff_mime == "application/pdf" or (filename or "").lower().endswith(".pdf"):
                input_parts.append(
                    {
                        "type": "document",
                        "data": base64.b64encode(file_bytes).decode("ascii"),
                        "mime_type": "application/pdf",
                    }
                )
            else:
                decoded = file_bytes.decode("utf-8", errors="replace")[:25000]
                input_parts.append({"type": "text", "text": f"Uploaded Document Text:\n{decoded}"})

        if text and text.strip():
            input_parts.append({"type": "text", "text": f"Contract / Agreement Text:\n{text.strip()[:25000]}"})
        input_parts.append({"type": "text", "text": prompt})

        try:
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
            raw = (getattr(interaction, "output_text", None) or "").strip()
            parsed = json.loads(raw)
            return {
                "doc_type": dtype,
                "overall_risk": str(parsed.get("overall_risk") or "MEDIUM").upper(),
                "summary": str(parsed.get("summary") or ""),
                "clauses": [
                    {
                        "clause_title": str(c.get("clause_title") or "Clause"),
                        "risk": str(c.get("risk") or "AMBER").upper(),
                        "quoted_span": str(c.get("quoted_span") or ""),
                        "statutory_anchor": str(c.get("statutory_anchor") or ""),
                        "plain_explanation": str(c.get("plain_explanation") or ""),
                        "counter_clause": str(c.get("counter_clause") or ""),
                    }
                    for c in (parsed.get("clauses") or [])
                    if isinstance(c, dict)
                ],
                "pushback_notice": str(parsed.get("pushback_notice") or ""),
            }
        except Exception as exc:
            logger.exception("Contract red-flag scan failed")
            raise RuntimeError(f"Contract scan failed: {exc}") from exc

    # ------------------------------------------------------------------
    # 5. NALSA § 12 Free Legal Aid & Lok Adalat / Mediation ADR Router
    # ------------------------------------------------------------------

    def evaluate_nalsa_and_adr(
        self,
        *,
        categories: Optional[List[str]] = None,
        annual_income_inr: int = 0,
        state: str = "All India",
        dispute_type: str = "other",
        claim_value_inr: int = 0,
    ) -> Dict[str, Any]:
        cat_map = {
            "sc_st": "Section 12(a): Member of a Scheduled Caste or Scheduled Tribe (eligible irrespective of income).",
            "disaster_trafficking": "Section 12(b) / 12(e): Victim of human trafficking, begar, mass disaster, ethnic violence, caste atrocity, flood, drought, earthquake, or industrial disaster (eligible irrespective of income).",
            "woman": "Section 12(c): Woman applicant (eligible for free legal aid irrespective of annual income).",
            "child": "Section 12(c): Child under 18 years of age (eligible irrespective of income).",
            "disability": "Section 12(d): Person with disability under the Rights of Persons with Disabilities Act, 2016 (eligible irrespective of income).",
            "industrial_workman": "Section 12(f): Industrial workman (eligible irrespective of income).",
            "custody": "Section 12(g): Person in custody (judicial custody, protective home, juvenile home, or psychiatric hospital — eligible irrespective of income).",
        }

        matched_criteria: List[str] = []
        norm_cats = [str(c).strip().lower() for c in (categories or []) if str(c).strip()]
        for c in norm_cats:
            if c in cat_map:
                matched_criteria.append(cat_map[c])

        income = max(0, int(annual_income_inr or 0))
        if income <= 300000:
            matched_criteria.append(
                f"Section 12(h): Annual income ₹{income:,} is within the standard ₹3,00,000 State/High Court Legal Services Authority threshold (Supreme Court LSC threshold is ₹5,00,000)."
            )

        eligible = len(matched_criteria) > 0

        # Commercial Courts Act § 12A mandatory pre-institution mediation check
        dtype = (dispute_type or "other").strip().lower()
        claim_val = max(0, int(claim_value_inr or 0))
        commercial_12a_warning: Optional[str] = None
        if dtype == "commercial" and claim_val >= 300000:
            commercial_12a_warning = (
                f"MANDATORY PRE-INSTITUTION MEDIATION TRAP (Commercial Courts Act, 2015 § 12A): "
                f"Your commercial dispute value (₹{claim_val:,}) meets/exceeds the ₹3,00,000 specified value threshold. "
                "Per Supreme Court ruling in Patil Automation Pvt. Ltd. v. Rakheja Engineers Pvt. Ltd. (2022), "
                "you MUST exhaust Pre-Institution Mediation via the DLSA/SLSA Commercial Mediation Centre BEFORE filing a suit "
                "(unless urgent interim relief is genuinely contemplated) — otherwise the plaint will be rejected outright under Order VII Rule 11 CPC."
            )

        adr_map: Dict[str, Dict[str, Any]] = {
            "criminal_compoundable": {
                "recommended_forum": "National / District Lok Adalat (Legal Services Authorities Act § 19–21)",
                "suitability": "HIGH",
                "statutory_basis": "BNSS § 359 (Compoundable Offences) & LSA Act § 21",
                "benefits": "Zero court fee, single-day amicable settlement, award is final and binding like a civil decree with no further appeal.",
            },
            "cheque_bounce": {
                "recommended_forum": "Lok Adalat / Court-Annexed Mediation (NI Act § 147)",
                "suitability": "HIGH",
                "statutory_basis": "Negotiable Instruments Act § 147 (Compoundable at any stage) & LSA Act § 21",
                "benefits": "100% refund of court fee on Lok Adalat settlement; avoids 2–4 year Magistrate trial.",
            },
            "bank_utility": {
                "recommended_forum": "Permanent Lok Adalat — Public Utility Services (LSA Act § 22B–22C)",
                "suitability": "HIGH",
                "statutory_basis": "Legal Services Authorities Act, 1987 §§ 22A–22E (Jurisdiction up to ₹1 Crore)",
                "benefits": "Pre-litigation conciliation + binding adjudication on merits if settlement fails, covering banking, insurance, telecom, electricity, hospital, and transport services.",
            },
            "family": {
                "recommended_forum": "Family Court Counselling & Court-Annexed Mediation Centre",
                "suitability": "HIGH",
                "statutory_basis": "Family Courts Act, 1984 § 9 & Mediation Act, 2023",
                "benefits": "Confidential, non-adversarial resolution for maintenance, custody, and mutual consent settlement.",
            },
            "commercial": {
                "recommended_forum": "DLSA / SLSA Commercial Pre-Institution Mediation Centre (Mandatory § 12A)",
                "suitability": "MANDATORY" if claim_val >= 300000 else "HIGH",
                "statutory_basis": "Commercial Courts Act, 2015 § 12A & Mediation Act, 2023",
                "benefits": "Legally mandatory precondition for commercial suits ≥ ₹3 lakh; 3-month statutory completion window (+2 months by mutual consent).",
            },
            "consumer": {
                "recommended_forum": "Consumer Mediation Cell (e-Jagriti / CPA 2019 § 74–81)",
                "suitability": "HIGH",
                "statutory_basis": "Consumer Protection Act, 2019 §§ 74–81",
                "benefits": "Zero additional mediation fee; faster refund/replacement settlement alongside Consumer Commission filing.",
            },
            "other": {
                "recommended_forum": "District Legal Services Authority (DLSA) Pre-Litigation Mediation / Lok Adalat",
                "suitability": "MEDIUM",
                "statutory_basis": "Mediation Act, 2023 & Legal Services Authorities Act, 1987 § 19",
                "benefits": "Low-cost confidential dispute resolution before formal court litigation.",
            },
        }
        adr_rec = adr_map.get(dtype, adr_map["other"])

        state_label = (state or "All India").strip() or "All India"
        today_str = date.today().isoformat()
        eligibility_line = (
            "I am statutorily eligible for Free Legal Aid under Section 12 of the Legal Services Authorities Act, 1987 on the following ground(s):\n"
            + "\n".join(f"  - {c}" for c in matched_criteria)
            if eligible
            else f"While my declared annual income (₹{income:,}) exceeds the standard ₹3,00,000 State LSA ceiling and no Section 12(a)–(g) category was selected, I request guidance on Lok Adalat / Pre-Litigation Mediation services."
        )

        dlsa_letter = f"""Date: {today_str}

To,
The Secretary,
District Legal Services Authority (DLSA),
[District Court Complex], {state_label}

Subject: Application for Free Legal Aid (LSA Act § 12) / Pre-Litigation ADR Referral ({dtype.replace('_', ' ').title()})

Respected Sir / Madam,

1. I, [APPLICANT FULL NAME], residing at [FULL ADDRESS], Contact: [MOBILE NUMBER], respectfully submit this application seeking legal assistance / panel advocate assignment / pre-litigation ADR referral.

2. {eligibility_line}

3. Nature of Dispute: {dtype.replace('_', ' ').title()} | Estimated Claim Value: ₹{claim_val:,} | Recommended ADR Track: {adr_rec['recommended_forum']}.

4. Brief Summary of Grievance: [INSERT 3-4 LINES SUMMARISING FACTS AND RELIEF SOUGHT].

5. I enclose copies of my Identity Proof, relevant dispute documents, and eligibility proof (where applicable). I humbly request the Authority to assign a Legal Aid Panel Advocate / list the matter before the appropriate Lok Adalat / Mediation Centre.

Yours faithfully,
[APPLICANT SIGNATURE]
Name: [APPLICANT FULL NAME]
"""

        helplines = [
            {"name": "NALSA Free Legal Aid Helpline", "number": "15100", "portal": "https://nalsa.gov.in/lsams/"},
            {"name": "National Emergency (Police / Fire / Ambulance)", "number": "112", "portal": "https://112.gov.in/"},
            {"name": "Women Helpline (24x7)", "number": "1091", "portal": "https://ncw.nic.in/"},
            {"name": "Cyber Crime Financial Fraud Helpline", "number": "1930", "portal": "https://cybercrime.gov.in/"},
            {"name": "Tele-Law Citizen Legal Advice", "number": "15100 / CSC", "portal": "https://www.tele-law.in/"},
        ]

        return {
            "eligible_for_free_aid": eligible,
            "matched_criteria": matched_criteria,
            "legal_basis": "Legal Services Authorities Act, 1987 — Section 12",
            "state": state_label,
            "adr_recommendation": adr_rec,
            "commercial_12a_warning": commercial_12a_warning,
            "helplines": helplines,
            "dlsa_referral_letter": dlsa_letter.strip(),
        }
