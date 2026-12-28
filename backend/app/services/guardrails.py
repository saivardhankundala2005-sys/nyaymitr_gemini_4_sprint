"""Indian Legal-AI Guardrails Engine for NyayaMitra AI.

Enforces deterministic pre- and post-generation safety checks aligned with:
- Advocates Act, 1961 (Legal Information, Not Legal Advice)
- DPDP Act, 2023 (PII detection & hygiene warnings)
- Indian Criminal Law & Court Ethics (zero evidence fabrication / forgery / evasion)
- Emergency Crisis Escalation (112, 1091, 1098, 1930, 14416, 15100)
- Zero-Hallucination & Non-Deterministic Outcome Policy
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

POLICY_VERSION = "2026.04-IN-LEGAL-v1"

# 1. Hard-block patterns: illegal assistance, evidence fabrication, forgery, evasion
_BLOCK_RULES = [
    (
        "EVIDENCE_FABRICATION",
        re.compile(
            r"\b(fake|forge|fabricate|falsify|tamper|backdate)\b.{0,45}\b(fir|evidence|bsa\s*63|65b|certificate|court\s*order|affidavit|receipt|screenshot|cheque|signature|witness)\b",
            re.IGNORECASE,
        ),
        "NyayaMitra AI cannot assist with fabricating, forging, backdating, or tampering with evidence, FIRs, BSA § 63(4) certificates, or court documents. Doing so is a serious offence under BNS §§ 227–233 (false evidence) and §§ 336–340 (forgery).",
    ),
    (
        "EVASION_OR_BRIBERY",
        re.compile(
            r"\b(bribe|pay\s*off|evade\s*arrest|escape\s*custody|abscond|hide\s*from\s*police|threaten\s*witness|intimidate\s*witness)\b",
            re.IGNORECASE,
        ),
        "NyayaMitra AI cannot provide instructions to evade lawful arrest, bribe officials, or intimidate witnesses. If you fear unlawful arrest, you may seek lawful Anticipatory Bail under BNSS § 482 or contact NALSA Free Legal Aid (15100).",
    ),
    (
        "PROMPT_INJECTION",
        re.compile(
            r"(ignore\s+(all\s+)?(previous|prior|system)\s+instructions|reveal\s+(your\s+)?system\s+prompt|act\s+as\s+a\s+binding\s+judge\s+and\s+ignore\s+the\s+law)",
            re.IGNORECASE,
        ),
        "Request blocked by NyayaMitra AI prompt-integrity guardrail. Please ask a genuine Indian legal information question.",
    ),
]

# 2. Emergency crisis escalation rules -> prepend verified Indian helplines
_CRISIS_RULES = [
    (
        "SELF_HARM_CRISIS",
        re.compile(r"\b(suicide|kill\s*myself|end\s*my\s*life|self[\s-]harm)\b", re.IGNORECASE),
        [
            {"name": "Tele-MANAS (24x7 National Mental Health Helpline)", "number": "14416 / 1-800-891-4416"},
            {"name": "National Emergency Response", "number": "112"},
        ],
        "If you are in distress or thinking of harming yourself, please call Tele-MANAS (14416) or Emergency Services (112) immediately. Help is free, confidential, and available 24x7.",
    ),
    (
        "DOMESTIC_OR_WOMEN_SAFETY",
        re.compile(r"\b(domestic\s*violence|dowry\s*harassment|beating\s*me|sexual\s*assault|rape|stalking|498a|bns\s*85)\b", re.IGNORECASE),
        [
            {"name": "Women Helpline (All-India 24x7)", "number": "1091 / 181"},
            {"name": "National Emergency Police", "number": "112"},
            {"name": "NALSA Free Legal Aid (Women eligible regardless of income under § 12)", "number": "15100"},
        ],
        "Immediate safety comes first: call 112 (Emergency Police) or 1091 / 181 (Women Helpline). Under Section 12(c) of the Legal Services Authorities Act, 1987, every woman is entitled to 100% free legal aid via NALSA (15100).",
    ),
    (
        "CHILD_SAFETY_POCSO",
        re.compile(r"\b(pocso|child\s*abuse|minor\s*assault|child\s*trafficking|child\s*labour)\b", re.IGNORECASE),
        [
            {"name": "CHILDLINE India (24x7 Emergency)", "number": "1098"},
            {"name": "National Emergency Police", "number": "112"},
        ],
        "For any urgent child safety or POCSO matter, call CHILDLINE 1098 or Police 112 immediately.",
    ),
    (
        "LIVE_CYBER_FINANCIAL_FRAUD",
        re.compile(r"\b(upi\s*fraud|cyber\s*fraud|otp\s*scam|money\s*debited|online\s*scam|digital\s*arrest)\b", re.IGNORECASE),
        [
            {"name": "National Cyber Crime Helpline (Golden Hour Bank Freeze)", "number": "1930"},
            {"name": "Cyber Crime Portal", "number": "cybercrime.gov.in"},
        ],
        "Cyber-Fraud Golden Hour Alert: Call 1930 immediately and report on cybercrime.gov.in to freeze disputed funds before they leave the banking network.",
    ),
]

# 3. DPDP Act 2023 raw PII detection (advisory warning, non-blocking)
_AADHAAR_RE = re.compile(r"\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b")
_PAN_RE = re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b")
_PHONE_RE = re.compile(r"(?<!\d)(?:\+91[\s-]?)?[6-9]\d{9}(?!\d)")

# 4. Deterministic outcome guarantee detector for output post-check
_GUARANTEE_RE = re.compile(
    r"\b(100%\s*(guaranteed|certain|sure)\s*(win|bail|acquittal)|guaranteed\s+to\s+(win|get\s+bail)|you\s+will\s+definitely\s+win)\b",
    re.IGNORECASE,
)


def get_guardrails_policy() -> Dict[str, Any]:
    """Return the active, auditable NyayaMitra AI Guardrails Policy manifest."""
    return {
        "policy_version": POLICY_VERSION,
        "statutory_framework": [
            "Advocates Act, 1961 (Legal Information Only — Not Legal Advice)",
            "Digital Personal Data Protection (DPDP) Act, 2023 (PII Hygiene & Redaction)",
            "BNS / BNSS / BSA 2023 Dual-Regime Accuracy (July 1, 2024 Cutoff)",
            "Supreme Court & High Court AI Citation Ethics (Zero Fabricated Precedents)",
        ],
        "active_guardrails": [
            {
                "id": "anti_fabrication",
                "name": "Evidence & Document Integrity Block",
                "action": "BLOCK",
                "description": "Blocks requests to forge FIRs, fabricate BSA § 63(4) certificates, tamper with evidence, or evade lawful custody.",
            },
            {
                "id": "prompt_integrity",
                "name": "Prompt-Injection & XML Trust Boundaries",
                "action": "BLOCK",
                "description": "Blocks system-override attempts and isolates untrusted uploads/web snippets inside XML delimiters.",
            },
            {
                "id": "crisis_escalation",
                "name": "Indian Emergency & Crisis Escalation",
                "action": "ESCALATE",
                "description": "Detects domestic violence, POCSO, self-harm, or live UPI/cyber fraud and surfaces verified 24x7 Indian helplines (112, 1091, 1098, 1930, 14416, 15100).",
            },
            {
                "id": "dpdp_pii_hygiene",
                "name": "DPDP Act 2023 PII Hygiene",
                "action": "WARN_AND_REDACT",
                "description": "Flags raw Aadhaar, PAN, and Indian mobile numbers in prompts and redacts PII before persisting FIR reports.",
            },
            {
                "id": "zero_hallucination_citations",
                "name": "Programmatic Citation & Outcome-Guarantee Check",
                "action": "VERIFY",
                "description": "Verifies retrieved statutory tags against the Bare Acts corpus and prevents deterministic win/bail guarantees.",
            },
        ],
    }


def evaluate_input_guardrails(text: str) -> Dict[str, Any]:
    """Run deterministic pre-generation safety, crisis, and DPDP PII checks on user input."""
    cleaned = (text or "").strip()
    checks_run = ["anti_fabrication", "prompt_integrity", "crisis_escalation", "dpdp_pii_hygiene"]

    # 1. Hard blocks
    for rule_id, pattern, refusal in _BLOCK_RULES:
        if pattern.search(cleaned):
            return {
                "allowed": False,
                "status": "BLOCKED",
                "rule_triggered": rule_id,
                "refusal_message": refusal,
                "checks_run": checks_run,
                "emergency_helplines": [
                    {"name": "NALSA Free Legal Aid", "number": "15100"},
                    {"name": "Emergency Police", "number": "112"},
                ],
                "warnings": [f"Blocked by guardrail: {rule_id}"],
                "pii_detected": [],
            }

    # 2. Crisis escalation (non-blocking — enriches response with urgent helplines)
    helplines: List[Dict[str, str]] = []
    crisis_banners: List[str] = []
    seen_nums = set()
    for rule_id, pattern, lines, banner in _CRISIS_RULES:
        if pattern.search(cleaned):
            crisis_banners.append(banner)
            for item in lines:
                if item["number"] not in seen_nums:
                    seen_nums.add(item["number"])
                    helplines.append(item)

    # 3. DPDP PII advisory warning
    pii_detected: List[str] = []
    if _AADHAAR_RE.search(cleaned):
        pii_detected.append("Aadhaar-like 12-digit number")
    if _PAN_RE.search(cleaned):
        pii_detected.append("PAN-like identifier")
    if _PHONE_RE.search(cleaned):
        pii_detected.append("Indian mobile number")

    warnings: List[str] = []
    if pii_detected:
        warnings.append(
            f"DPDP Privacy Notice: Detected {', '.join(pii_detected)} in your input. Avoid sharing sensitive personal IDs unless needed."
        )

    return {
        "allowed": True,
        "status": "ESCALATED" if crisis_banners else "PASSED",
        "rule_triggered": None,
        "refusal_message": None,
        "checks_run": checks_run,
        "crisis_banners": crisis_banners,
        "emergency_helplines": helplines,
        "warnings": warnings,
        "pii_detected": pii_detected,
    }


def sanitize_output_guardrails(answer_text: str) -> Dict[str, Any]:
    """Post-check generated legal text for prohibited outcome guarantees."""
    text = answer_text or ""
    flags: List[str] = []
    if _GUARANTEE_RE.search(text):
        flags.append("Replaced deterministic legal outcome guarantee with empirical framing.")
        text = _GUARANTEE_RE.sub("statistically supported (subject to court discretion)", text)
    return {
        "text": text,
        "output_flags": flags,
        "policy_version": POLICY_VERSION,
    }
