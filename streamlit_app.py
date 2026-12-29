"""NyayaMitra AI — Full-Featured Streamlit Community Cloud Edition.

Runs 100% in-process directly on Streamlit Community Cloud (free hosting) by importing
the upgraded FastAPI backend services (RAG v2, Multi-Turn Memory + Clarifying Questions,
Guardrails, FIR OCR + Triage + Bilingual PDF, SC Outcome + Comparison Matrix, CNR Tracker,
and all 5 Legal Toolkit modules).
"""

from __future__ import annotations

import hashlib
import os
import sys
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import streamlit as st

# Ensure backend/ is importable
ROOT = Path(__file__).resolve().parent
BACKEND_DIR = ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

# Bridge Streamlit Cloud Secrets -> environment BEFORE importing backend config
try:
    if "GEMINI_API_KEY" in st.secrets and not os.getenv("GEMINI_API_KEY"):
        os.environ["GEMINI_API_KEY"] = str(st.secrets["GEMINI_API_KEY"]).strip()
    if "GOOGLE_CLOUD_PROJECT" in st.secrets and not os.getenv("GOOGLE_CLOUD_PROJECT"):
        os.environ["GOOGLE_CLOUD_PROJECT"] = str(st.secrets["GOOGLE_CLOUD_PROJECT"]).strip()
except Exception:
    pass

from app.db.firestore_repo import WorkspaceRepository  # noqa: E402
from app.services.fir_analyzer import FirAnalyzerService  # noqa: E402
from app.services.gemini_copilot import GeminiLegalCopilot  # noqa: E402
from app.services.guardrails import evaluate_input_guardrails, get_guardrails_policy, sanitize_output_guardrails  # noqa: E402
from app.services.hybrid_rag import HybridRAGEngine  # noqa: E402
from app.services.outcome_engine import OutcomeEngine  # noqa: E402
from app.services.pdf_service import generate_bilingual_action_plan_pdf  # noqa: E402
from app.services.toolkit_service import ToolkitService  # noqa: E402
from app.services.tracker_service import (  # noqa: E402
    PUBLIC_SAMPLE_DOCKETS,
    TrackerService,
    parse_cnr_number,
)
from app.services.voice_service import VoiceService  # noqa: E402

st.set_page_config(
    page_title="NyayaMitra AI — Indian Legal Intelligence",
    page_icon="⚖️",
    layout="wide",
    initial_sidebar_state="expanded",
)

# Obsidian + Ivory + Antique Gold civic-legal styling
st.markdown(
    """
    <style>
      .stApp { background-color: #FAF9F6; color: #0F172A; }
      section[data-testid="stSidebar"] { background-color: #070B14; color: #F8FAFC; }
      section[data-testid="stSidebar"] * { color: #E2E8F0; }
      .nm-hero {
        background: linear-gradient(135deg, #070B14 0%, #111827 65%, #1E293B 100%);
        color: #FFFFFF; padding: 1.5rem 2rem; border-radius: 16px;
        border: 1px solid rgba(245, 158, 11, 0.35); margin-bottom: 1rem;
      }
      .nm-badge {
        display: inline-block; padding: 2px 10px; border-radius: 999px;
        font-size: 0.75rem; font-weight: 600; background: rgba(16,185,129,0.18);
        color: #34D399; border: 1px solid rgba(16,185,129,0.4); margin-right: 6px;
      }
      .nm-disclaimer {
        background: #070B14; color: #CBD5E1; padding: 0.55rem 1rem;
        border-radius: 10px; font-size: 0.8rem; border-left: 3px solid #D97706;
        margin-bottom: 1rem;
      }
    </style>
    """,
    unsafe_allow_html=True,
)


@st.cache_resource(show_spinner="Loading Bare Acts (1,843 chunks) & Supreme Court Index (300 cases)...")
def load_engines():
    repo = WorkspaceRepository()
    rag = HybridRAGEngine()
    copilot = GeminiLegalCopilot(rag_engine=rag)
    fir = FirAnalyzerService(rag_engine=rag, repo=repo)
    outcome = OutcomeEngine()
    toolkit = ToolkitService()
    tracker = TrackerService()
    voice = VoiceService()
    return rag, copilot, fir, outcome, toolkit, tracker, voice


rag_engine, copilot, fir_service, outcome_engine, toolkit_service, tracker_service, voice_service = load_engines()

# Session state defaults
if "chat_messages" not in st.session_state:
    st.session_state.chat_messages = []
if "interaction_id" not in st.session_state:
    st.session_state.interaction_id = None
if "pending_clarify" not in st.session_state:
    st.session_state.pending_clarify = []

# Sidebar controls
with st.sidebar:
    st.markdown("## ⚖️ NyayaMitra AI")
    st.caption("Indian Legal Intelligence · Gemini 4")

    page = st.radio(
        "Navigate",
        [
            "Home",
            "Ask & Voice Copilot",
            "FIR & Notice OCR",
            "Legal Toolkit",
            "SC Outcome & Matrix",
            "Case Tracker",
        ],
        index=1,
    )

    st.divider()
    language = st.selectbox(
        "Language",
        options=["en", "hi", "te", "ta"],
        format_func=lambda c: {"en": "English", "hi": "हिन्दी (Hindi)", "te": "తెలుగు (Telugu)", "ta": "தமிழ் (Tamil)"}[c],
    )
    persona_mode = st.radio(
        "Mode",
        options=["citizen", "advocate"],
        format_func=lambda m: "Citizen Plain Mode" if m == "citizen" else "Advocate Pro (iDRAF)",
        horizontal=True,
    )
    model_mode = st.radio(
        "Model",
        options=["fast", "deep"],
        format_func=lambda m: "Gemini Helium (Fast)" if m == "fast" else "Gemini 4 Neon (Deep)",
        horizontal=True,
    )
    use_web_search = st.toggle("Google Search Grounding", value=False)
    byok_key = st.text_input("Optional Gemini API Key (BYOK)", type="password", placeholder="Uses server key if blank")
    api_key_override = byok_key.strip() or None

    st.divider()
    st.caption("Cloud Run (Next.js) & Streamlit Cloud (Free Mirror) both powered by the same Gemini 4 RAG v2 engine.")

st.markdown(
    '<div class="nm-disclaimer">⚖️ <b>Legal Information, Not Legal Advice</b> — NyayaMitra AI is not a substitute for an enrolled Advocate under the Advocates Act, 1961. Emergency Helplines: <b>112</b> (Police) · <b>1091</b> (Women) · <b>1930</b> (Cyber Fraud) · <b>15100</b> (NALSA Free Legal Aid).</div>',
    unsafe_allow_html=True,
)


def _run_chat_turn(user_text: str, incident_date: str = "", skip_clarification: bool = False):
    gr = evaluate_input_guardrails(user_text)
    if not gr["allowed"]:
        st.session_state.chat_messages.append({"role": "user", "content": user_text})
        st.session_state.chat_messages.append(
            {"role": "assistant", "content": f"### Request Blocked\n\n{gr['refusal_message']}", "citations": [], "clarifying_questions": []}
        )
        st.session_state.pending_clarify = []
        return

    history_payload = [
        {"role": m["role"], "content": m["content"]}
        for m in st.session_state.chat_messages[-10:]
    ]
    st.session_state.chat_messages.append({"role": "user", "content": user_text})

    with st.spinner("Searching Bare Acts & Supreme Court precedents..."):
        res = copilot.generate_response(
            user_query=user_text,
            mode=model_mode,
            language=language,
            persona_mode=persona_mode,
            incident_date=incident_date or None,
            use_web_search=use_web_search,
            previous_interaction_id=st.session_state.interaction_id,
            history=history_payload,
            skip_clarification=skip_clarification,
            api_key_override=api_key_override,
        )

    ans = sanitize_output_guardrails(res.get("answer", ""))["text"]
    if gr["status"] == "ESCALATED" and gr.get("crisis_banners"):
        banner = "\n".join(f"> **Urgent Helpline Alert:** {b}" for b in gr["crisis_banners"])
        ans = f"{banner}\n\n{ans}"

    st.session_state.interaction_id = res.get("interaction_id")
    clarify_qs = res.get("clarifying_questions") or []
    st.session_state.pending_clarify = clarify_qs
    st.session_state.chat_messages.append(
        {
            "role": "assistant",
            "content": ans,
            "citations": res.get("citations") or [],
            "confidence": res.get("confidence") or {},
            "regime": res.get("regime_analysis") or {},
            "clarifying_questions": clarify_qs,
        }
    )


# ==============================================================================
# 1. HOME
# ==============================================================================
if page == "Home":
    st.markdown(
        """
        <div class="nm-hero">
          <span class="nm-badge">BNS / BNSS / BSA 2023 READY</span>
          <span class="nm-badge">4 INDIAN LANGUAGES</span>
          <span class="nm-badge">43,333 SC RECORDS</span>
          <h1 style="margin:0.6rem 0 0.4rem 0; color:#FFFFFF;">NyayaMitra AI — Justice, Demystified</h1>
          <p style="color:#CBD5E1; font-size:1.02rem; margin:0;">
            Multilingual Indian legal intelligence powered by Gemini 4: verified Bare Acts & Supreme Court RAG,
            FIR/Notice OCR, BSA § 63(4) SHA-256 evidence sealing, deterministic NyayaClock deadlines, and NALSA § 12 free legal aid.
          </p>
        </div>
        """,
        unsafe_allow_html=True,
    )
    img_path = ROOT / "frontend" / "public" / "images" / "hero-supreme-court.png"
    if img_path.exists():
        st.image(str(img_path), use_container_width=True)

    c1, c2, c3, c4 = st.columns(4)
    c1.metric("Bare Acts Indexed", "1,843", "COI · BNS · BNSS · BSA")
    c2.metric("SC Empirical Records", "43,333", "AWS Open Data (1950–2025)")
    c3.metric("IPC ⇄ BNS Crosswalks", "142", "July 1, 2024 Dual-Regime")
    c4.metric("RAG v2 Recall@5", "100%", "8/8 English & Indic")

    st.subheader("All Modules Included")
    st.markdown(
        """
        - **Ask & Voice Copilot:** Multi-turn session memory, clarifying questions with 1-click Skip, regional voice input, and on-demand primary sources.
        - **FIR & Notice OCR Studio:** Upload scanned FIR/notice photos or PDFs → DPDP PII redaction, vernacular jargon decoder (*Roznamcha, Fard, Bayan*), calibrated legal triage, and Bilingual PDF export.
        - **Legal Toolkit:** Guided Legal Drafter (Zero-FIR, Sec 138, RTI, e-Jagriti, Default Bail), BSA § 63(4) SHA-256 Electronic Evidence Sealer, NyayaClock Limitation Calculator (`.ics`), Contract/Loan Red-Flag Scanner, and NALSA § 12 Free Aid Router.
        - **SC Outcome & Comparison Matrix:** Empirical duration quartiles, historical disposal distributions, and side-by-side Supreme Court precedent comparison.
        - **Case Tracker:** 36-state 16-digit eCourts CNR decoder & Court Order PDF timeline `.ics` extractor.
        """
    )

# ==============================================================================
# 2. ASK & VOICE COPILOT (MULTI-TURN MEMORY + CLARIFYING QUESTIONS + SKIP)
# ==============================================================================
elif page == "Ask & Voice Copilot":
    col_head, col_reset = st.columns([5, 1])
    with col_head:
        st.title("Ask & Voice Legal Copilot")
    with col_reset:
        if st.button("New Session", use_container_width=True):
            st.session_state.chat_messages = []
            st.session_state.interaction_id = None
            st.session_state.pending_clarify = []
            st.rerun()

    top_c1, top_c2 = st.columns([2, 2])
    with top_c1:
        inc_date = st.text_input("Optional Offense Date (YYYY-MM-DD)", placeholder="e.g., 2025-02-10 for July 1, 2024 regime lock")
    with top_c2:
        audio_file = st.audio_input("Regional Voice Input (EN / हिं / తె / த)")
        if audio_file is not None and st.button("Transcribe & Ask Voice Query"):
            with st.spinner("Transcribing regional legal audio..."):
                tr = voice_service.transcribe_audio(
                    audio_bytes=audio_file.getvalue(),
                    mime_type="audio/wav",
                    language=language,
                    api_key_override=api_key_override,
                )
            spoken = tr.get("text", "").strip()
            if spoken:
                _run_chat_turn(spoken, incident_date=inc_date)
                st.rerun()

    # Quick scenario buttons when chat is empty
    if not st.session_state.chat_messages:
        st.caption("Quick Legal Scenarios:")
        q1, q2, q3 = st.columns(3)
        if q1.button("Road accident happened — what to do?", use_container_width=True):
            _run_chat_turn("A road accident happened just now, what should I do legally?", incident_date=inc_date)
            st.rerun()
        if q2.button("Police refused FIR citing wrong jurisdiction", use_container_width=True):
            _run_chat_turn("Police refused to register my FIR citing wrong jurisdiction on 2025-01-20. What are my rights under BNSS 173?", incident_date="2025-01-20")
            st.rerun()
        if q3.button("Online UPI fraud of Rs 1,45,000", use_container_width=True):
            _run_chat_turn("Someone cheated me of Rs 1,45,000 via UPI on 2025-02-10. Which BNS section applies and how do I recover it?", incident_date="2025-02-10")
            st.rerun()

    # Conversation history display
    for idx, msg in enumerate(st.session_state.chat_messages):
        with st.chat_message(msg["role"]):
            st.markdown(msg["content"])
            if msg["role"] == "assistant":
                cits = msg.get("citations") or []
                if cits:
                    with st.expander(f"View Sources & Bare Acts ({len(cits)})"):
                        for c in cits:
                            title = f"{c.get('act', '')} {c.get('section', '')}".strip() or c.get("title", "Source")
                            url = c.get("url", "")
                            st.markdown(f"**{title}** — {c.get('title', '')} {'([Verify Official Source](' + url + '))' if url else ''}")
                            if c.get("excerpt"):
                                st.caption(c["excerpt"][:350])

    # Interactive Clarifying Questions Card with 1-Click Skip
    if st.session_state.pending_clarify:
        with st.container(border=True):
            st.markdown("#### A few quick details for a complete legal plan (optional)")
            answers: Dict[str, str] = {}
            for q in st.session_state.pending_clarify:
                qid = str(q.get("id", q.get("question", "")))
                qtext = str(q.get("question", ""))
                opts = q.get("quick_options") or []
                if opts:
                    chosen = st.pills(qtext, options=opts, key=f"pill_{qid}_{len(st.session_state.chat_messages)}")
                    typed = st.text_input("Or type details:", key=f"inp_{qid}_{len(st.session_state.chat_messages)}", placeholder=q.get("placeholder", ""))
                    answers[qtext] = typed.strip() or (str(chosen) if chosen else "")
                else:
                    answers[qtext] = st.text_input(qtext, key=f"inp_{qid}_{len(st.session_state.chat_messages)}", placeholder=q.get("placeholder", ""))

            b1, b2 = st.columns([2, 2])
            if b1.button("Submit Details for Complete Plan →", type="primary", use_container_width=True):
                lines = [f"- {k}: {v}" for k, v in answers.items() if v]
                if lines:
                    followup = "Here are the additional details:\n" + "\n".join(lines)
                    st.session_state.pending_clarify = []
                    _run_chat_turn(followup, incident_date=inc_date, skip_clarification=False)
                    st.rerun()
            if b2.button("Skip & Give Full Answer Now", use_container_width=True):
                st.session_state.pending_clarify = []
                _run_chat_turn(
                    "Please skip the clarifying questions and give me the complete step-by-step legal procedure covering the main scenarios.",
                    incident_date=inc_date,
                    skip_clarification=True,
                )
                st.rerun()

    prompt = st.chat_input("Ask any Indian legal question in English, हिन्दी, తెలుగు, or தமிழ்...")
    if prompt:
        _run_chat_turn(prompt, incident_date=inc_date)
        st.rerun()

# ==============================================================================
# 3. FIR & LEGAL NOTICE OCR STUDIO
# ==============================================================================
elif page == "FIR & Notice OCR":
    st.title("FIR & Legal Notice OCR Studio")
    redact_pii = st.toggle("DPDP Act 2023 PII Redaction (masks phone, Aadhaar, email, UPI & names)", value=True)
    uploaded = st.file_uploader("Upload FIR / Legal Notice (PNG, JPG, PDF)", type=["png", "jpg", "jpeg", "webp", "pdf"])
    pasted = st.text_area("Or paste FIR / Legal Notice text", height=120)

    if st.button("Analyze Document", type="primary"):
        if not uploaded and not pasted.strip():
            st.warning("Upload a file or paste text first.")
        else:
            with st.spinner("Running 288 DPI OCR + Calibrated Legal Triage..."):
                report = fir_service.analyze(
                    file_bytes=uploaded.getvalue() if uploaded else None,
                    filename=uploaded.name if uploaded else None,
                    mime_type=uploaded.type if uploaded else None,
                    text=pasted.strip() or None,
                    language=language,
                    redact_pii=redact_pii,
                    api_key_override=api_key_override,
                )
            st.session_state["last_fir_report"] = report

    report = st.session_state.get("last_fir_report")
    if report:
        c1, c2, c3 = st.columns(3)
        c1.metric("FIR / Notice No.", report.get("fir_number") or "N/A")
        c2.metric("Police Station", report.get("police_station") or "N/A")
        c3.metric("Legal Regime", report.get("regime") or "UNKNOWN")

        st.subheader("Plain-Language Summary")
        st.write(report.get("plain_language_summary") or report.get("english_summary"))

        triage = report.get("triage") or {}
        if triage:
            st.subheader("Calibrated Legal Triage")
            tcols = st.columns(min(len(triage), 5))
            for i, (k, v) in enumerate(triage.items()):
                if isinstance(v, dict):
                    tcols[i % len(tcols)].metric(k.replace("_", " ").title(), f"{round(float(v.get('score', 0))*100)}%", v.get("label", ""))

        glossary = report.get("jargon_glossary") or []
        if glossary:
            st.subheader("Vernacular & Police Jargon Decoder")
            for g in glossary:
                st.markdown(f"- **{g.get('term', '')}:** {g.get('meaning', '')}")

        st.subheader("Citizen Rights & Immediate Next Steps")
        for s in report.get("immediate_next_steps") or []:
            st.markdown(f"- {s}")

        pdf_bytes = generate_bilingual_action_plan_pdf(report, language=language)
        st.download_button(
            "Download Bilingual Action Plan PDF",
            data=pdf_bytes,
            file_name="nyayamitra-action-plan.pdf",
            mime="application/pdf",
            type="primary",
        )

# ==============================================================================
# 4. LEGAL TOOLKIT (ALL 5 MODULES)
# ==============================================================================
elif page == "Legal Toolkit":
    st.title("Indian Legal Toolkit")
    t1, t2, t3, t4, t5 = st.tabs(
        ["Guided Drafter", "BSA § 63(4) Evidence", "NyayaClock Deadlines", "Contract Shield", "NALSA § 12 & ADR"]
    )

    with t1:
        draft_type = st.selectbox(
            "Document Type",
            ["zero_fir", "sec138_notice", "rti_application", "consumer_ejagriti", "default_bail_bnss187"],
            format_func=lambda x: {
                "zero_fir": "Zero-FIR / e-FIR Complaint (BNSS § 173)",
                "sec138_notice": "Section 138 Cheque Bounce Demand Notice",
                "rti_application": "RTI Application (RTI Act § 6(1))",
                "consumer_ejagriti": "e-Jagriti Consumer Complaint (CPA 2019 § 35)",
                "default_bail_bnss187": "Default Bail Application (BNSS § 187)",
            }[x],
        )
        applicant = st.text_input("Applicant Name", "Suresh Reddy")
        respondent = st.text_input("Respondent / Opposite Party", "Unknown Cyber Fraudster")
        forum = st.text_input("Police Station / Forum / PIO", "Hanamkonda Police Station, Warangal")
        facts = st.text_area("Facts of the Matter", "Lost Rs 1,45,000 via unauthorized UPI transfers on 10-02-2025.")
        if st.button("Generate Legal Draft", type="primary"):
            gr = evaluate_input_guardrails(facts)
            if not gr["allowed"]:
                st.error(gr["refusal_message"])
            else:
                with st.spinner("Drafting statutory document..."):
                    res = toolkit_service.generate_legal_draft(
                        draft_type=draft_type,
                        facts=facts,
                        parties={"applicant_name": applicant, "respondent_name": respondent, "police_station_or_forum": forum},
                        language=language,
                        persona_mode=persona_mode,
                        api_key_override=api_key_override,
                    )
                st.markdown(f"### {res.get('title', 'Legal Draft')}")
                st.caption(res.get("statutory_header", ""))
                st.text_area("Draft Body", res.get("draft_body", ""), height=260)
                pdf_b = toolkit_service.render_legal_draft_pdf(res)
                st.download_button("Download Draft PDF", data=pdf_b, file_name="nyayamitra-legal-draft.pdf", mime="application/pdf")

    with t2:
        st.caption("Compute cryptographic SHA-256 hash and generate a court-ready BSA § 63(4) Schedule Certificate.")
        ev_file = st.file_uploader("Upload WhatsApp / UPI / Screenshot / PDF Evidence", key="bsa63_up")
        cust = st.text_input("Custodian Name", "Suresh Reddy")
        dev = st.text_input("Device Description", "Samsung Galaxy S23 (Android 15)")
        plat = st.selectbox("Source Platform", ["WhatsApp", "UPI / Bank App", "Email", "CCTV / Call Recording"])
        desc = st.text_area("Evidence Description", "UPI payment confirmation and WhatsApp chat showing Rs 1,45,000 transfer.")
        if st.button("Seal Evidence & Build BSA § 63(4) Certificate", type="primary"):
            fbytes = ev_file.getvalue() if ev_file else None
            c_sha = hashlib.sha256(fbytes).hexdigest() if fbytes else None
            with st.spinner("Computing SHA-256 seal & drafting Schedule Certificate..."):
                res = toolkit_service.seal_bsa63_evidence(
                    file_bytes=fbytes,
                    filename=ev_file.name if ev_file else "evidence.txt",
                    mime_type=ev_file.type if ev_file else "text/plain",
                    client_sha256=c_sha,
                    custodian_name=cust,
                    device_description=dev,
                    evidence_description=desc,
                    source_platform=plat,
                    language=language,
                    api_key_override=api_key_override,
                )
            st.code(f"SHA-256: {res.get('sha256')}\nUTC: {res.get('utc_timestamp')}", language="text")
            if res.get("is_cropped_screenshot"):
                st.warning("Cropped screenshot detected — export the full unedited chat/file for strongest admissibility.")
            st.markdown("**Part A (Custodian Declaration):** " + str(res.get("part_a_declaration", "")))
            st.markdown("**Part B (Technical Validation):** " + str(res.get("part_b_technical_note", "")))
            pdf_b = toolkit_service.render_bsa63_certificate_pdf(res)
            st.download_button("Download BSA § 63(4) Certificate PDF", data=pdf_b, file_name="bsa63-certificate.pdf", mime="application/pdf")

    with t3:
        track = st.selectbox(
            "Statutory Clock",
            ["ni_act_138", "bnss_187_default_bail", "bnss_173_efir", "consumer_cpa69", "appeal_limitation"],
        )
        trig = st.date_input("Trigger Date", value=date.today())
        max_yrs = st.selectbox("Max Offence Punishment (for BNSS § 187)", [7, 10])
        if st.button("Calculate Statutory Deadlines", type="primary"):
            res = toolkit_service.calculate_limitation(
                track=track, trigger_date=trig.isoformat(), offence_max_years=max_yrs
            )
            st.caption(res.get("statutory_anchor", ""))
            for m in res.get("milestones", []):
                st.info(f"**{m['label']}** — Due: `{m['due_date']}` ({m['days_remaining']} days remaining) · Status: **{m['status']}**\n\n{m.get('note', '')}")
            if res.get("ics_content"):
                st.download_button("Download .ics Calendar Alerts", data=res["ics_content"], file_name=res.get("ics_filename", "deadlines.ics"), mime="text/calendar")

    with t4:
        doc_type = st.selectbox("Agreement Type", ["employment_bond", "rental_lease", "digital_loan_kfs", "general_contract"])
        c_text = st.text_area(
            "Paste clauses (or upload PDF/image below)",
            "Employee agrees to pay Rs 5,00,000 penalty if resigning within 3 years and company retains original degree certificates.",
            height=130,
        )
        c_file = st.file_uploader("Or upload Contract PDF/Image", type=["pdf", "png", "jpg", "jpeg"], key="contract_up")
        if st.button("Scan for Predatory Clauses", type="primary"):
            with st.spinner("Auditing clauses against Indian Contract Act & RBI guidelines..."):
                res = toolkit_service.scan_contract(
                    file_bytes=c_file.getvalue() if c_file else None,
                    filename=c_file.name if c_file else None,
                    mime_type=c_file.type if c_file else None,
                    text=c_text,
                    doc_type=doc_type,
                    language=language,
                    api_key_override=api_key_override,
                )
            st.metric("Overall Risk", res.get("overall_risk", "MEDIUM"))
            st.write(res.get("summary", ""))
            for cl in res.get("clauses", []):
                badge = "🔴" if cl.get("risk") == "RED" else ("🟡" if cl.get("risk") == "AMBER" else "🟢")
                with st.expander(f"{badge} {cl.get('clause_title', 'Clause')} — {cl.get('statutory_anchor', '')}"):
                    st.markdown(f"> {cl.get('quoted_span', '')}")
                    st.write(cl.get("plain_explanation", ""))
                    st.success(f"**Suggested Counter-Clause:** {cl.get('counter_clause', '')}")

    with t5:
        cats = st.multiselect(
            "NALSA § 12 Statutory Categories (select any that apply)",
            ["woman", "child", "sc_st", "industrial_workman", "custody", "disability", "disaster_trafficking"],
        )
        income = st.number_input("Annual Income (INR)", min_value=0, value=250000, step=25000)
        state_in = st.text_input("State / UT", "Telangana")
        dispute = st.selectbox("Dispute Type", ["criminal_compoundable", "cheque_bounce", "bank_utility", "family", "commercial", "consumer", "other"])
        claim = st.number_input("Claim Value (INR)", min_value=0, value=300000, step=50000)
        if st.button("Check Free Legal Aid & ADR Eligibility", type="primary"):
            res = toolkit_service.evaluate_nalsa_and_adr(
                categories=cats, annual_income_inr=int(income), state=state_in, dispute_type=dispute, claim_value_inr=int(claim)
            )
            if res.get("eligible_for_free_aid"):
                st.success("✅ Eligible for 100% Free Legal Aid under Section 12, Legal Services Authorities Act, 1987 (Helpline: 15100)")
            else:
                st.info("Standard fee-paying bracket — check state DLSA thresholds or Lok Adalat free settlement.")
            if res.get("commercial_12a_warning"):
                st.warning(res["commercial_12a_warning"])
            st.markdown(f"**ADR Recommendation:** {res.get('adr_recommendation', '')}")
            st.text_area("Ready-to-Submit DLSA Referral Letter", res.get("dlsa_referral_letter", ""), height=220)

# ==============================================================================
# 5. SC OUTCOME ANALYTICS & PRECEDENT COMPARISON MATRIX
# ==============================================================================
elif page == "SC Outcome & Matrix":
    st.title("Supreme Court Outcome Analytics & Precedent Matrix")
    case_type = st.selectbox("Case Type", ["Criminal", "Bail", "Civil", "Writ Petition", "Cheque Bounce", "Consumer"])
    facts_in = st.text_area("Case Facts", "Criminal petition seeking anticipatory bail in a cheating case under BNS 318 / IPC 420.")
    if st.button("Estimate Empirical Duration & Precedents", type="primary"):
        with st.spinner("Querying 43,333 Supreme Court records & precedents..."):
            out = outcome_engine.estimate(case_type=case_type, facts=facts_in, language=language, api_key_override=api_key_override)
        dur = out.get("empirical_duration") or {}
        c1, c2, c3, c4 = st.columns(4)
        c1.metric("25th Percentile", f"{dur.get('p25_years', 0)} yrs")
        c2.metric("Median Duration", f"{dur.get('median_years', 0)} yrs")
        c3.metric("75th Percentile", f"{dur.get('p75_years', 0)} yrs")
        c4.metric("SC Sample Size (n)", f"{dur.get('sample_size', 43333):,}")
        st.write(out.get("summary") or out.get("narrative", ""))
        for p in out.get("similar_precedents") or []:
            st.markdown(f"- **{p.get('citation', '')}** — {p.get('title', '')} ({p.get('disposal_nature', '')}) [e-SCR]({p.get('e_scr_url', 'https://digiscr.sci.gov.in/')})")

    st.divider()
    st.subheader("Side-by-Side Supreme Court Precedent Comparison Matrix")
    comp_q = st.text_input("Compare top 3 SC judgments on topic:", "anticipatory bail cheating IPC 420 BNS 318")
    if st.button("Generate 3-Case Comparison Matrix"):
        with st.spinner("Comparing Supreme Court precedents..."):
            comp = outcome_engine.compare_judgments(case_ids=[], focus_question=comp_q, language=language, api_key_override=api_key_override)
        st.write(comp.get("comparison_summary", ""))
        matrix = comp.get("matrix") or []
        if matrix:
            st.dataframe(matrix, use_container_width=True)

# ==============================================================================
# 6. CASE TRACKER
# ==============================================================================
elif page == "Case Tracker":
    st.title("Case Tracker & Court Order Timeline")
    cnr_in = st.text_input("16-Digit eCourts CNR Number", "TSHY010045822025")
    if st.button("Decode CNR"):
        res = parse_cnr_number(cnr_in)
        if res.get("valid"):
            st.success(f"Valid CNR · State: **{res.get('state_name')}** · Year: **{res.get('year')}** · [Open Official eCourts Portal]({res.get('ecourts_url')})")
        else:
            st.error(res.get("error", "Invalid 16-digit CNR format."))

    st.subheader("Extract Timeline & .ics Calendar from Court Order PDF")
    order_pdf = st.file_uploader("Upload Court Order PDF", type=["pdf"], key="order_up")
    if order_pdf and st.button("Extract Court Timeline", type="primary"):
        with st.spinner("Extracting hearing dates & stages..."):
            tl = tracker_service.extract_order_timeline(
                file_bytes=order_pdf.getvalue(),
                filename=order_pdf.name,
                mime_type="application/pdf",
                api_key_override=api_key_override,
            )
        st.markdown(f"**{tl.get('case_title', '')}** · Next Hearing: `{tl.get('next_hearing_date', 'N/A')}` · Judge: {tl.get('judge', 'N/A')}")
        for ev in tl.get("events", []):
            st.markdown(f"- `{ev.get('date', '')}` — **{ev.get('title', '')}**: {ev.get('description', '')}")
        if tl.get("ics_content"):
            st.download_button("Download .ics Hearing Reminder", data=tl["ics_content"], file_name=tl.get("ics_filename", "hearing.ics"), mime="text/calendar")

    st.subheader("Public Sample Dockets")
    for d in PUBLIC_SAMPLE_DOCKETS:
        st.markdown(f"- **`{d.get('cnr', '')}`** — {d.get('title', '')} ({d.get('stage', '')}) · *Public Sample Docket*")
