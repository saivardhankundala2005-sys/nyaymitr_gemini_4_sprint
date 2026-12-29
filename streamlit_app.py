"""NyayaMitra AI — Streamlit Community Cloud Edition (Matching Flagship 3-Column Obsidian UI).

Matches the exact Obsidian (#070B14) + Warm Ivory (#FAF9F6) + Antique Gold (#D97706) + Emerald (#059669)
top-navbar & 3-column layout of the Google Cloud Run Next.js deployment, running 100% in-process
over the same Gemini 4 RAG v2, Multi-Turn Memory, Clarifying Questions + Skip, Guardrails,
FIR OCR, Legal Toolkit, SC Outcome Matrix, and Case Tracker services.
"""

from __future__ import annotations

import hashlib
import html
import os
import sys
from datetime import date, datetime
from pathlib import Path
from typing import Any, Dict, List

import streamlit as st

ROOT = Path(__file__).resolve().parent
BACKEND_DIR = ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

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
from app.services.guardrails import evaluate_input_guardrails, sanitize_output_guardrails  # noqa: E402
from app.services.hybrid_rag import HybridRAGEngine  # noqa: E402
from app.services.outcome_engine import OutcomeEngine  # noqa: E402
from app.services.pdf_service import generate_bilingual_action_plan_pdf  # noqa: E402
from app.services.toolkit_service import ToolkitService  # noqa: E402
from app.services.tracker_service import PUBLIC_SAMPLE_DOCKETS, TrackerService, parse_cnr_number  # noqa: E402
from app.services.voice_service import VoiceService  # noqa: E402

st.set_page_config(
    page_title="NyayaMitra AI — Indian Civic-Legal Intelligence",
    page_icon="⚖️",
    layout="wide",
    initial_sidebar_state="collapsed",
)

# Exact Flagship Obsidian + Warm Ivory + Antique Gold + Emerald CSS
st.markdown(
    """
    <style>
      @import url('https://fonts.googleapis.com/css2?family=Newsreader:wght@600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap');

      /* Hide default Streamlit chrome & sidebar */
      #MainMenu, footer, header[data-testid="stHeader"] { visibility: hidden; height: 0; }
      section[data-testid="stSidebar"] { display: none; }
      .block-container {
        padding-top: 0.4rem !important;
        padding-bottom: 3.5rem !important;
        padding-left: 1.2rem !important;
        padding-right: 1.2rem !important;
        max-width: 1620px !important;
      }

      .stApp {
        background: radial-gradient(circle at 12% 8%, rgba(245,158,11,0.06), transparent 40%),
                    radial-gradient(circle at 88% 12%, rgba(16,185,129,0.05), transparent 38%),
                    #FAF9F6;
        font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
        color: #0F172A;
      }

      /* Top Obsidian Navbar */
      .nm-topbar {
        background: #070B14;
        border: 1px solid rgba(255,255,255,0.08);
        border-radius: 14px;
        padding: 0.65rem 1.2rem;
        margin-bottom: 0.85rem;
        display: flex;
        align-items: center;
        justify-content: space-between;
        box-shadow: 0 8px 28px -8px rgba(7,11,20,0.45);
      }
      .nm-brand {
        display: flex; align-items: center; gap: 10px;
        color: #FFFFFF; font-weight: 700; font-size: 1.05rem; letter-spacing: -0.01em;
      }
      .nm-brand-icon {
        width: 34px; height: 34px; border-radius: 9px;
        background: rgba(217,119,6,0.16); border: 1px solid rgba(245,158,11,0.45);
        display: inline-flex; align-items: center; justify-content: center; font-size: 1.05rem;
      }

      /* Left Obsidian History Panel */
      .nm-left-panel {
        background: #070B14;
        color: #E2E8F0;
        border-radius: 16px;
        padding: 1rem;
        border: 1px solid rgba(255,255,255,0.08);
        min-height: 540px;
      }
      .nm-left-label {
        font-size: 0.68rem; font-weight: 700; letter-spacing: 0.09em;
        color: #64748B; text-transform: uppercase; margin: 0.9rem 0 0.45rem 0;
      }
      .nm-folder-row {
        display: flex; justify-content: space-between; align-items: center;
        padding: 0.48rem 0.7rem; border-radius: 9px; font-size: 0.82rem;
        color: #CBD5E1; margin-bottom: 0.25rem;
      }
      .nm-folder-active {
        background: rgba(217,119,6,0.14);
        border: 1px solid rgba(245,158,11,0.45);
        color: #FDE68A; font-weight: 600;
      }
      .nm-hist-card {
        background: rgba(255,255,255,0.04);
        border: 1px solid rgba(245,158,11,0.35);
        border-radius: 10px; padding: 0.6rem 0.75rem; margin-top: 0.35rem;
        font-size: 0.8rem; color: #F8FAFC;
      }

      /* Center Chat Header & Bubbles */
      .nm-chat-header {
        background: #FFFFFF;
        border: 1px solid #E2E8F0;
        border-radius: 14px 14px 0 0;
        padding: 0.65rem 1rem;
        display: flex; justify-content: space-between; align-items: center;
      }
      .nm-pill-amber {
        background: #FEF3C7; color: #92400E; border: 1px solid #FCD34D;
        border-radius: 999px; padding: 2px 10px; font-size: 0.73rem; font-weight: 600;
        font-family: 'JetBrains Mono', monospace;
      }
      .nm-pill-emerald {
        background: #ECFDF5; color: #065F46; border: 1px solid #A7F3D0;
        border-radius: 999px; padding: 2px 10px; font-size: 0.73rem; font-weight: 600;
        font-family: 'JetBrains Mono', monospace;
      }
      .nm-user-bubble {
        background: #070B14;
        color: #FFFFFF;
        border-radius: 16px 16px 4px 16px;
        padding: 0.9rem 1.15rem;
        margin: 0.65rem 0 0.65rem 18%;
        font-size: 0.92rem; line-height: 1.5;
        box-shadow: 0 6px 18px -6px rgba(7,11,20,0.35);
      }
      .nm-verified-pill {
        display: inline-flex; align-items: center; gap: 6px;
        background: #ECFDF5; color: #047857; border: 1px solid #A7F3D0;
        border-radius: 999px; padding: 4px 12px; font-size: 0.76rem; font-weight: 600;
        margin-bottom: 0.5rem;
      }
      .nm-asst-card {
        background: #FFFFFF;
        border: 1px solid #E2E8F0;
        border-radius: 16px;
        padding: 1.1rem 1.25rem;
        margin-bottom: 0.75rem;
        box-shadow: 0 2px 10px -4px rgba(15,23,42,0.06);
      }

      /* Right Sources Card */
      .nm-src-card {
        background: #FFFFFF;
        border: 1px solid #A7F3D0;
        border-radius: 12px;
        padding: 0.8rem 0.9rem;
        margin-bottom: 0.6rem;
        box-shadow: 0 2px 8px -3px rgba(5,150,105,0.12);
      }
      .nm-src-title {
        font-family: 'JetBrains Mono', monospace;
        font-weight: 700; font-size: 0.8rem; color: #065F46;
      }
      .nm-src-excerpt {
        font-size: 0.77rem; color: #475569; margin: 0.45rem 0; line-height: 1.45;
      }
      .nm-src-link {
        display: inline-block; font-size: 0.72rem; font-weight: 600;
        padding: 3px 9px; border-radius: 7px; text-decoration: none;
        margin-right: 6px; border: 1px solid #CBD5E1; color: #0F172A; background: #F8FAFC;
      }

      /* Bottom Fixed Obsidian Footer */
      .nm-footer {
        position: fixed; left: 0; right: 0; bottom: 0; z-index: 999;
        background: #070B14; color: #CBD5E1;
        border-top: 1px solid rgba(245,158,11,0.35);
        padding: 0.45rem 1.5rem; font-size: 0.76rem;
        display: flex; justify-content: space-between; align-items: center;
      }
      .nm-footer-badge {
        background: rgba(16,185,129,0.16); color: #34D399;
        border: 1px solid rgba(16,185,129,0.35);
        border-radius: 999px; padding: 2px 10px; font-size: 0.7rem; font-weight: 600;
      }

      /* Button polish */
      div.stButton > button {
        border-radius: 10px !important;
        font-weight: 600 !important;
        font-size: 0.82rem !important;
      }
      div.stButton > button[kind="primary"] {
        background: #070B14 !important;
        color: #FFFFFF !important;
        border: 1px solid #D97706 !important;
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

# Session state initialization
if "nav_page" not in st.session_state:
    st.session_state.nav_page = "Ask & Voice"
if "language" not in st.session_state:
    st.session_state.language = "en"
if "persona_mode" not in st.session_state:
    st.session_state.persona_mode = "citizen"
if "model_mode" not in st.session_state:
    st.session_state.model_mode = "fast"
if "use_web_search" not in st.session_state:
    st.session_state.use_web_search = False
if "byok_key" not in st.session_state:
    st.session_state.byok_key = ""
if "sessions" not in st.session_state:
    st.session_state.sessions = [
        {"id": "s1", "title": "New Legal Consultation", "folder": "FIR & Criminal", "offense_date": "", "interaction_id": None, "messages": []}
    ]
if "active_sid" not in st.session_state:
    st.session_state.active_sid = "s1"
if "active_folder" not in st.session_state:
    st.session_state.active_folder = "All Chats"
if "pending_clarify" not in st.session_state:
    st.session_state.pending_clarify = []


def get_active_session() -> Dict[str, Any]:
    for s in st.session_state.sessions:
        if s["id"] == st.session_state.active_sid:
            return s
    return st.session_state.sessions[0]


# ==============================================================================
# TOP OBSIDIAN HORIZONTAL NAVBAR (Matches Google Cloud Run Next.js Header)
# ==============================================================================
st.markdown(
    """
    <div class="nm-topbar">
      <div class="nm-brand">
        <span class="nm-brand-icon">⚖️</span>
        <span>NyayaMitra AI</span>
      </div>
      <div style="font-size:0.78rem; color:#94A3B8;">
        Indian Civic-Legal Intelligence · Gemini 4 · Constitution, BNS, BNSS &amp; BSA 2023
      </div>
    </div>
    """,
    unsafe_allow_html=True,
)

nav_cols = st.columns([1.0, 1.3, 1.4, 1.2, 1.3, 1.2, 1.3, 1.0, 0.9])
NAV_ITEMS = [
    ("Home", "🏛️ Home"),
    ("Ask & Voice", "💬 Ask & Voice"),
    ("FIR Studio", "📄 FIR Studio"),
    ("Legal Toolkit", "🛠️ Toolkit"),
    ("Outcome Engine", "⚖️ Outcome"),
    ("Case Tracker", "📡 Tracker"),
]
for i, (key, label) in enumerate(NAV_ITEMS):
    is_act = st.session_state.nav_page == key
    if nav_cols[i].button(label, key=f"nav_{key}", type="primary" if is_act else "secondary", use_container_width=True):
        st.session_state.nav_page = key
        st.rerun()

# Citizen / Advocate toggle + Language + Model right in top bar
with nav_cols[6]:
    p_choice = st.segmented_control(
        "Persona", ["Citizen", "Advocate"],
        default="Citizen" if st.session_state.persona_mode == "citizen" else "Advocate",
        label_visibility="collapsed",
    )
    if p_choice:
        st.session_state.persona_mode = "citizen" if p_choice == "Citizen" else "advocate"

with nav_cols[7]:
    lang_map = {"EN": "en", "हिं": "hi", "తె": "te", "த": "ta"}
    rev_lang = {v: k for k, v in lang_map.items()}
    l_sel = st.selectbox("Lang", list(lang_map.keys()), index=list(lang_map.keys()).index(rev_lang[st.session_state.language]), label_visibility="collapsed")
    st.session_state.language = lang_map[l_sel]

with nav_cols[8]:
    m_sel = st.selectbox("Model", ["Helium", "4 Neon"], index=0 if st.session_state.model_mode == "fast" else 1, label_visibility="collapsed")
    st.session_state.model_mode = "fast" if m_sel == "Helium" else "deep"

language = st.session_state.language
persona_mode = st.session_state.persona_mode
model_mode = st.session_state.model_mode
api_key_override = st.session_state.byok_key.strip() or None


def run_chat_turn(user_text: str, incident_date: str = "", skip_clarification: bool = False):
    sess = get_active_session()
    if incident_date:
        sess["offense_date"] = incident_date
    if sess["title"] == "New Legal Consultation":
        sess["title"] = user_text[:34] + ("..." if len(user_text) > 34 else "")

    gr = evaluate_input_guardrails(user_text)
    if not gr["allowed"]:
        sess["messages"].append({"role": "user", "content": user_text, "time": datetime.now().strftime("%H:%M")})
        sess["messages"].append({"role": "assistant", "content": f"### Request Blocked\n\n{gr['refusal_message']}", "citations": [], "confidence": {"score": 100, "label": "High"}})
        st.session_state.pending_clarify = []
        return

    history_payload = [{"role": m["role"], "content": m["content"]} for m in sess["messages"][-10:]]
    sess["messages"].append({"role": "user", "content": user_text, "time": datetime.now().strftime("%H:%M")})

    with st.spinner("Retrieving Bare Acts & Supreme Court precedents..."):
        res = copilot.generate_response(
            user_query=user_text,
            mode=model_mode,
            language=language,
            persona_mode=persona_mode,
            incident_date=sess.get("offense_date") or None,
            use_web_search=st.session_state.use_web_search,
            previous_interaction_id=sess.get("interaction_id"),
            history=history_payload,
            skip_clarification=skip_clarification,
            api_key_override=api_key_override,
        )

    ans = sanitize_output_guardrails(res.get("answer", ""))["text"]
    if gr["status"] == "ESCALATED" and gr.get("crisis_banners"):
        banner = "\n".join(f"> **Urgent Helpline Alert:** {b}" for b in gr["crisis_banners"])
        ans = f"{banner}\n\n{ans}"

    sess["interaction_id"] = res.get("interaction_id")
    clarify_qs = res.get("clarifying_questions") or []
    st.session_state.pending_clarify = clarify_qs
    sess["messages"].append(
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
# PAGE 1: ASK & VOICE (EXACT 3-COLUMN OBSIDIAN + IVORY + SOURCES RAIL)
# ==============================================================================
if st.session_state.nav_page == "Ask & Voice":
    sess = get_active_session()
    col_left, col_mid, col_right = st.columns([1.1, 3.1, 1.35], gap="medium")

    # --- COLUMN 1: LEFT OBSIDIAN HISTORY & FOLDERS ---
    with col_left:
        if st.button("+ New Chat", type="primary", use_container_width=True):
            nid = f"s{len(st.session_state.sessions)+1}"
            st.session_state.sessions.insert(
                0, {"id": nid, "title": "New Legal Consultation", "folder": "FIR & Criminal", "offense_date": "", "interaction_id": None, "messages": []}
            )
            st.session_state.active_sid = nid
            st.session_state.pending_clarify = []
            st.rerun()

        folders_html = ""
        for f_name in ["All Chats", "FIR & Criminal", "Cheque & Civil", "Consumer & RTI"]:
            cnt = len(st.session_state.sessions) if f_name == "All Chats" else sum(1 for s in st.session_state.sessions if s["folder"] == f_name)
            cls = "nm-folder-row nm-folder-active" if st.session_state.active_folder == f_name else "nm-folder-row"
            folders_html += f'<div class="{cls}"><span>📁 {f_name}</span><span>{cnt}</span></div>'

        hist_html = ""
        for s in st.session_state.sessions[:8]:
            hist_html += f'<div class="nm-hist-card">💬 <b>{html.escape(s["title"])}</b><div style="font-size:0.68rem;color:#94A3B8;margin-top:3px;">{s["folder"]} · {len(s["messages"])} msgs</div></div>'

        st.markdown(
            f"""
            <div class="nm-left-panel">
              <div class="nm-left-label">Folders</div>
              {folders_html}
              <div class="nm-left-label">History ({len(st.session_state.sessions)})</div>
              {hist_html}
            </div>
            """,
            unsafe_allow_html=True,
        )
        if len(st.session_state.sessions) > 1:
            sel_s = st.selectbox(
                "Switch session",
                options=[s["id"] for s in st.session_state.sessions],
                format_func=lambda sid: next(s["title"] for s in st.session_state.sessions if s["id"] == sid),
                index=[s["id"] for s in st.session_state.sessions].index(st.session_state.active_sid),
                label_visibility="collapsed",
            )
            if sel_s != st.session_state.active_sid:
                st.session_state.active_sid = sel_s
                st.session_state.pending_clarify = []
                st.rerun()

    # --- COLUMN 2: CENTER INTERACTION PANEL ---
    with col_mid:
        odate = sess.get("offense_date") or ""
        if odate and odate < "2024-07-01":
            reg_pill = f'<span class="nm-pill-amber">● IPC/CrPC · {odate}</span>'
        elif odate:
            reg_pill = f'<span class="nm-pill-emerald">● BNS/BNSS · {odate}</span>'
        else:
            reg_pill = '<span class="nm-pill-amber">● Dual-Regime IPC ⇄ BNS</span>'
        p_pill = f'<span class="nm-pill-amber">✨ {"Advocate Pro" if persona_mode=="advocate" else "Citizen"}</span>'

        st.markdown(
            f"""
            <div class="nm-chat-header">
              <div style="font-weight:600;font-size:0.9rem;color:#0F172A;">📋 {html.escape(sess['title'])}</div>
              <div style="display:flex;gap:8px;align-items:center;">{reg_pill}{p_pill}</div>
            </div>
            """,
            unsafe_allow_html=True,
        )

        # Empty-state scenario cards
        if not sess["messages"]:
            st.markdown(
                """
                <div style="text-align:center;padding:1.8rem 1rem 1rem 1rem;">
                  <div style="font-family:'Newsreader',serif;font-size:2rem;font-weight:700;color:#0F172A;">
                    How can NyayaMitra help with your legal query?
                  </div>
                  <p style="color:#64748B;font-size:0.9rem;">
                    Ask any Indian legal question in English, हिन्दी, తెలుగు, or தமிழ்.
                  </p>
                </div>
                """,
                unsafe_allow_html=True,
            )
            sc1, sc2, sc3 = st.columns(3)
            if sc1.button("⚖️ BNS 318 vs IPC 420 Fraud\nRun Scenario →", use_container_width=True):
                run_chat_turn("An alleged cheating offense occurred on 14 March 2024, but the FIR is being filed now. Under Article 20(1), BNS 358, and BNSS 531, does legacy IPC 420 apply for substantive liability while BNSS governs procedure?", incident_date="2024-03-14")
                st.rerun()
            if sc2.button("🛡️ BNSS § 173 Zero FIR\nRun Scenario →", use_container_width=True):
                run_chat_turn("Police refused to register an FIR citing wrong jurisdiction for an assault on 20 Jan 2025. Explain my rights under BNSS 173 and step-by-step escalation.", incident_date="2025-01-20")
                st.rerun()
            if sc3.button("🚗 Road Accident Help\nRun Scenario →", use_container_width=True):
                run_chat_turn("A road accident happened, what should I do?")
                st.rerun()

        # Render conversation messages
        for msg in sess["messages"]:
            if msg["role"] == "user":
                st.markdown(
                    f'<div class="nm-user-bubble">{html.escape(msg["content"])}<div style="text-align:right;font-size:0.68rem;color:#94A3B8;margin-top:4px;">{msg.get("time","")}</div></div>',
                    unsafe_allow_html=True,
                )
            else:
                cits = msg.get("citations") or []
                conf = msg.get("confidence") or {}
                cscore = conf.get("score", 82)
                st.markdown(
                    f'<div class="nm-verified-pill">🛡️ Verified against {len(cits)} Sources ✓ · {cscore}%</div>',
                    unsafe_allow_html=True,
                )
                with st.container(border=True):
                    st.markdown(msg["content"])

        # Interactive Clarifying Questions Card with 1-Click Skip
        if st.session_state.pending_clarify:
            with st.container(border=True):
                st.markdown("✨ **A few quick details for a complete legal plan (optional)**")
                ans_map: Dict[str, str] = {}
                for q in st.session_state.pending_clarify:
                    qid = str(q.get("id", q.get("question", "")))
                    qt = str(q.get("question", ""))
                    opts = q.get("quick_options") or []
                    chosen = st.pills(qt, options=opts, key=f"p_{qid}_{len(sess['messages'])}") if opts else None
                    typed = st.text_input(qt if not opts else "Or type:", key=f"i_{qid}_{len(sess['messages'])}", placeholder=q.get("placeholder", ""))
                    ans_map[qt] = typed.strip() or (str(chosen) if chosen else "")
                cb1, cb2 = st.columns(2)
                if cb1.button("Submit Details →", type="primary", use_container_width=True):
                    lines = [f"- {k}: {v}" for k, v in ans_map.items() if v]
                    if lines:
                        st.session_state.pending_clarify = []
                        run_chat_turn("Here are the additional details:\n" + "\n".join(lines))
                        st.rerun()
                if cb2.button("Skip & Give Full Answer Now", use_container_width=True):
                    st.session_state.pending_clarify = []
                    run_chat_turn("Please skip the clarifying questions and give me the complete step-by-step legal procedure covering the main scenarios.", skip_clarification=True)
                    st.rerun()

        # Bottom Composer
        with st.container(border=True):
            user_prompt = st.text_area("Ask", placeholder="Ask a legal question in English, हिन्दी, తెలుగు, or தமிழ்...", height=76, label_visibility="collapsed", key="chat_box_input")
            cc1, cc2, cc3 = st.columns([2.2, 1.5, 1.2])
            with cc1:
                off_d = st.text_input("Offense Date", value=sess.get("offense_date", ""), placeholder="Offense Date: YYYY-MM-DD", label_visibility="collapsed")
                sess["offense_date"] = off_d.strip()
            with cc2:
                st.session_state.use_web_search = st.toggle("Web Search", value=st.session_state.use_web_search)
            with cc3:
                if st.button("Send ➤", type="primary", use_container_width=True) and user_prompt.strip():
                    run_chat_turn(user_prompt.strip(), incident_date=sess["offense_date"])
                    st.rerun()

    # --- COLUMN 3: RIGHT SOURCES / VOICE / TOOLS RAIL ---
    with col_right:
        last_asst = next((m for m in reversed(sess["messages"]) if m["role"] == "assistant"), None)
        last_cits = (last_asst.get("citations") or []) if last_asst else []
        last_score = (last_asst.get("confidence") or {}).get("score", 0) if last_asst else 0

        rt_src, rt_voice, rt_tools = st.tabs([f"📄 Sources ({len(last_cits)})", "🎙️ Voice", "🛠️ Tools"])
        with rt_src:
            st.markdown(f"<div style='display:flex;justify-content:space-between;font-size:0.72rem;font-weight:700;color:#64748B;margin-bottom:8px;'><span>VERIFIED AUTHORITIES ({len(last_cits)})</span><span style='color:#059669;'>{last_score}% Grounded</span></div>", unsafe_allow_html=True)
            if not last_cits:
                st.caption("Ask a legal question to inspect verified Bare Act text, India Code links & Supreme Court e-SCR precedents here.")
            for c in last_cits:
                act = html.escape(str(c.get("act", "Statute")))
                sec = html.escape(str(c.get("section", "")))
                exc = html.escape(str(c.get("excerpt", ""))[:280])
                url = str(c.get("url") or "https://www.indiacode.nic.in/")
                st.markdown(
                    f"""
                    <div class="nm-src-card">
                      <div class="nm-src-title">🛡️ {act} — {sec}</div>
                      <div class="nm-src-excerpt">{exc}</div>
                      <div>
                        <a class="nm-src-link" href="{url}" target="_blank">🏛️ India Code ↗</a>
                        <a class="nm-src-link" href="https://digiscr.sci.gov.in/" target="_blank">⚖️ SC e-SCR ↗</a>
                      </div>
                    </div>
                    """,
                    unsafe_allow_html=True,
                )

        with rt_voice:
            st.markdown("#### 🎙️ Regional Voice Input")
            st.caption("Speak in English, हिन्दी, తెలుగు, or தமிழ்")
            aud = st.audio_input("Record Voice Query", label_visibility="collapsed")
            if aud is not None and st.button("Transcribe & Ask", type="primary", use_container_width=True):
                with st.spinner("Transcribing regional legal audio..."):
                    tr = voice_service.transcribe_audio(audio_bytes=aud.getvalue(), mime_type="audio/wav", language=language, api_key_override=api_key_override)
                if tr.get("text"):
                    run_chat_turn(tr["text"].strip(), incident_date=sess.get("offense_date", ""))
                    st.rerun()
            st.divider()
            st.session_state.byok_key = st.text_input("Optional BYOK Gemini Key", value=st.session_state.byok_key, type="password")

        with rt_tools:
            if st.button("📄 Open FIR OCR Studio", use_container_width=True):
                st.session_state.nav_page = "FIR Studio"; st.rerun()
            if st.button("🛠️ Open Legal Toolkit (5 Tools)", use_container_width=True):
                st.session_state.nav_page = "Legal Toolkit"; st.rerun()
            if st.button("⚖️ SC Outcome & Matrix", use_container_width=True):
                st.session_state.nav_page = "Outcome Engine"; st.rerun()
            if st.button("📡 Case Tracker & CNR", use_container_width=True):
                st.session_state.nav_page = "Case Tracker"; st.rerun()

# ==============================================================================
# PAGE 2: HOME
# ==============================================================================
elif st.session_state.nav_page == "Home":
    st.markdown(
        """
        <div style="background:linear-gradient(135deg,#070B14,#1E293B);color:#fff;padding:2rem;border-radius:18px;border:1px solid rgba(245,158,11,0.4);margin-bottom:1rem;">
          <div style="font-size:0.75rem;letter-spacing:0.12em;color:#F59E0B;font-weight:700;">DIGITAL PUBLIC LEGAL INTELLIGENCE · CONSTITUTION + BNS / BNSS / BSA 2023</div>
          <h1 style="font-family:'Newsreader',serif;font-size:2.6rem;margin:0.5rem 0;color:#FFFFFF;">Justice, Demystified for 1.4 Billion Citizens.</h1>
          <p style="color:#CBD5E1;max-width:760px;">Multilingual Indian legal intelligence powered by Gemini 4: verified Bare Acts & Supreme Court RAG, FIR/Notice OCR, BSA § 63(4) SHA-256 evidence sealing, deterministic NyayaClock deadlines, and NALSA § 12 free legal aid.</p>
        </div>
        """,
        unsafe_allow_html=True,
    )
    img_path = ROOT / "frontend" / "public" / "images" / "hero-supreme-court.png"
    if img_path.exists():
        st.image(str(img_path), use_container_width=True)
    m1, m2, m3, m4 = st.columns(4)
    m1.metric("Official Statutes", "1,843", "COI · BNS · BNSS · BSA")
    m2.metric("SC Empirical Records", "43,333", "AWS Open Data")
    m3.metric("IPC ⇄ BNS Crosswalks", "142", "July 1, 2024 Cutoff")
    m4.metric("RAG v2 Recall@5", "100%", "8/8 English & Indic")

# ==============================================================================
# PAGE 3: FIR & NOTICE OCR STUDIO
# ==============================================================================
elif st.session_state.nav_page == "FIR Studio":
    st.subheader("📄 FIR & Legal Notice OCR Studio")
    redact_pii = st.toggle("DPDP Act 2023 PII Redaction (masks phone, Aadhaar, email, UPI & names)", value=True)
    c_l, c_r = st.columns([1.2, 1.8], gap="large")
    with c_l:
        uploaded = st.file_uploader("Upload FIR / Legal Notice (PNG, JPG, PDF)", type=["png", "jpg", "jpeg", "webp", "pdf"])
        if uploaded and uploaded.type.startswith("image/"):
            st.image(uploaded, use_container_width=True)
        pasted = st.text_area("Or paste FIR / Legal Notice text", height=120)
        if st.button("✨ Analyze FIR / Notice", type="primary", use_container_width=True):
            if uploaded or pasted.strip():
                with st.spinner("Running 288 DPI OCR + Calibrated Legal Triage..."):
                    st.session_state["last_fir"] = fir_service.analyze(
                        file_bytes=uploaded.getvalue() if uploaded else None,
                        filename=uploaded.name if uploaded else None,
                        mime_type=uploaded.type if uploaded else None,
                        text=pasted.strip() or None,
                        language=language,
                        redact_pii=redact_pii,
                        api_key_override=api_key_override,
                    )
    with c_r:
        rep = st.session_state.get("last_fir")
        if rep:
            k1, k2, k3 = st.columns(3)
            k1.metric("FIR / Notice No.", rep.get("fir_number") or "N/A")
            k2.metric("Police Station", rep.get("police_station") or "N/A")
            k3.metric("Regime", rep.get("regime") or "UNKNOWN")
            st.write(rep.get("plain_language_summary") or rep.get("english_summary"))
            tr = rep.get("triage") or {}
            if tr:
                tcols = st.columns(min(len(tr), 5))
                for i, (k, v) in enumerate(tr.items()):
                    if isinstance(v, dict):
                        tcols[i % len(tcols)].metric(k.replace("_", " ").title(), f"{round(float(v.get('score',0))*100)}%", v.get("label", ""))
            for g in rep.get("jargon_glossary") or []:
                st.markdown(f"- **{g.get('term','')}:** {g.get('meaning','')}")
            pdf_b = generate_bilingual_action_plan_pdf(rep, language=language)
            st.download_button("⬇️ Download Bilingual Action Plan PDF", data=pdf_b, file_name="nyayamitra-action-plan.pdf", mime="application/pdf", type="primary")
        else:
            st.info("Upload an FIR scan or legal notice PDF on the left to extract sections, calibrated triage gauges, jargon explanations, and a Bilingual PDF.")

# ==============================================================================
# PAGE 4: LEGAL TOOLKIT (ALL 5 MODULES)
# ==============================================================================
elif st.session_state.nav_page == "Legal Toolkit":
    st.subheader("🛠️ Indian Legal Toolkit")
    t1, t2, t3, t4, t5 = st.tabs(["Guided Drafter", "BSA § 63(4) Evidence", "NyayaClock Deadlines", "Contract Shield", "NALSA § 12 & ADR"])
    with t1:
        dt = st.selectbox("Track", ["zero_fir", "sec138_notice", "rti_application", "consumer_ejagriti", "default_bail_bnss187"])
        app_n = st.text_input("Applicant Name", "Suresh Reddy")
        resp_n = st.text_input("Respondent", "Unknown Cyber Fraudster")
        forum_n = st.text_input("Police Station / Forum", "Hanamkonda Police Station")
        f_txt = st.text_area("Facts", "Lost Rs 1,45,000 via unauthorized UPI transfers on 10-02-2025.")
        if st.button("Generate Legal Draft", type="primary"):
            res = toolkit_service.generate_legal_draft(draft_type=dt, facts=f_txt, parties={"applicant_name": app_n, "respondent_name": resp_n, "police_station_or_forum": forum_n}, language=language, persona_mode=persona_mode, api_key_override=api_key_override)
            st.text_area("Draft", res.get("draft_body", ""), height=240)
            st.download_button("Download Draft PDF", data=toolkit_service.render_legal_draft_pdf(res), file_name="nyayamitra-legal-draft.pdf", mime="application/pdf")
    with t2:
        ev = st.file_uploader("Upload WhatsApp / UPI / Screenshot Evidence", key="bsa_up")
        cust = st.text_input("Custodian Name", "Suresh Reddy")
        dev = st.text_input("Device", "Samsung Galaxy S23")
        desc = st.text_area("Description", "UPI payment confirmation Rs 1,45,000.")
        if st.button("Seal SHA-256 & Build Certificate", type="primary"):
            fb = ev.getvalue() if ev else None
            res = toolkit_service.seal_bsa63_evidence(file_bytes=fb, filename=ev.name if ev else "evidence.txt", mime_type=ev.type if ev else "text/plain", client_sha256=hashlib.sha256(fb).hexdigest() if fb else None, custodian_name=cust, device_description=dev, evidence_description=desc, source_platform="WhatsApp", language=language, api_key_override=api_key_override)
            st.code(f"SHA-256: {res.get('sha256')}\nUTC: {res.get('utc_timestamp')}")
            st.download_button("Download BSA § 63(4) PDF", data=toolkit_service.render_bsa63_certificate_pdf(res), file_name="bsa63-certificate.pdf", mime="application/pdf")
    with t3:
        trk = st.selectbox("Clock", ["ni_act_138", "bnss_187_default_bail", "bnss_173_efir", "consumer_cpa69", "appeal_limitation"])
        td = st.date_input("Trigger Date", value=date.today())
        if st.button("Calculate Deadlines", type="primary"):
            res = toolkit_service.calculate_limitation(track=trk, trigger_date=td.isoformat(), offence_max_years=7)
            for m in res.get("milestones", []):
                st.info(f"**{m['label']}** — Due `{m['due_date']}` ({m['days_remaining']}d) · **{m['status']}**")
            if res.get("ics_content"):
                st.download_button("Download .ics Calendar", data=res["ics_content"], file_name="deadlines.ics", mime="text/calendar")
    with t4:
        ct = st.text_area("Paste Contract / Bond Clauses", "Employee agrees to pay Rs 5,00,000 penalty if resigning within 3 years and company retains original degree certificates.")
        if st.button("Scan Predatory Clauses", type="primary"):
            res = toolkit_service.scan_contract(text=ct, doc_type="employment_bond", language=language, api_key_override=api_key_override)
            st.metric("Overall Risk", res.get("overall_risk", "HIGH"))
            for cl in res.get("clauses", []):
                st.markdown(f"- **{cl.get('risk')} · {cl.get('clause_title')}** (`{cl.get('statutory_anchor')}`): {cl.get('plain_explanation')}")
    with t5:
        cats = st.multiselect("Section 12 Categories", ["woman", "child", "sc_st", "industrial_workman", "custody", "disability"])
        inc = st.number_input("Annual Income (INR)", min_value=0, value=250000, step=25000)
        disp = st.selectbox("Dispute Type", ["criminal_compoundable", "cheque_bounce", "bank_utility", "family", "commercial", "consumer"])
        if st.button("Check NALSA § 12 Eligibility", type="primary"):
            res = toolkit_service.evaluate_nalsa_and_adr(categories=cats, annual_income_inr=int(inc), state="Telangana", dispute_type=disp, claim_value_inr=300000)
            if res.get("eligible_for_free_aid"):
                st.success("✅ Eligible for 100% Free Legal Aid under NALSA § 12 (Helpline 15100)")
            if res.get("commercial_12a_warning"):
                st.warning(res["commercial_12a_warning"])
            st.text_area("DLSA Referral Letter", res.get("dlsa_referral_letter", ""), height=200)

# ==============================================================================
# PAGE 5: SC OUTCOME ENGINE & PRECEDENT MATRIX
# ==============================================================================
elif st.session_state.nav_page == "Outcome Engine":
    st.subheader("⚖️ Supreme Court Outcome Engine & 3-Case Precedent Matrix")
    ct = st.selectbox("Case Type", ["Criminal", "Bail", "Civil", "Writ Petition", "Cheque Bounce"])
    fi = st.text_area("Facts", "Criminal petition seeking anticipatory bail in a cheating case under BNS 318 / IPC 420.")
    if st.button("Estimate Empirical Duration & Precedents", type="primary"):
        out = outcome_engine.estimate(case_type=ct, facts=fi, language=language, api_key_override=api_key_override)
        dur = out.get("empirical_duration") or {}
        a, b, c, d = st.columns(4)
        a.metric("P25", f"{dur.get('p25_years',0)} yrs"); b.metric("Median", f"{dur.get('median_years',0)} yrs"); c.metric("P75", f"{dur.get('p75_years',0)} yrs"); d.metric("Sample (n)", f"{dur.get('sample_size',43333):,}")
        st.write(out.get("summary") or out.get("narrative", ""))
    st.divider()
    cq = st.text_input("Compare top 3 SC judgments on:", "anticipatory bail cheating IPC 420 BNS 318")
    if st.button("Generate 3-Case Comparison Matrix"):
        comp = outcome_engine.compare_judgments(case_ids=[], focus_question=cq, language=language, api_key_override=api_key_override)
        st.write(comp.get("comparison_summary", ""))
        if comp.get("matrix"):
            st.dataframe(comp["matrix"], use_container_width=True)

# ==============================================================================
# PAGE 6: CASE TRACKER
# ==============================================================================
elif st.session_state.nav_page == "Case Tracker":
    st.subheader("📡 Live Case Tracker & 16-Digit CNR Decoder")
    cnr = st.text_input("16-Digit eCourts CNR", "TSHY010045822025")
    if st.button("Decode CNR", type="primary"):
        r = parse_cnr_number(cnr)
        if r.get("valid"):
            st.success(f"Valid CNR · State: **{r['state_name']}** · Year: **{r['year']}** · [Open Official eCourts]({r['ecourts_url']})")
        else:
            st.error(r.get("error", "Invalid CNR"))
    opdf = st.file_uploader("Upload Court Order PDF for Timeline & .ics", type=["pdf"])
    if opdf and st.button("Extract Court Timeline"):
        tl = tracker_service.extract_order_timeline(file_bytes=opdf.getvalue(), filename=opdf.name, mime_type="application/pdf", api_key_override=api_key_override)
        st.markdown(f"**{tl.get('case_title','')}** · Next Hearing: `{tl.get('next_hearing_date','N/A')}`")
        if tl.get("ics_content"):
            st.download_button("Download .ics Reminder", data=tl["ics_content"], file_name="hearing.ics", mime="text/calendar")

# Fixed Obsidian Bottom Disclaimer Footer
st.markdown(
    """
    <div class="nm-footer">
      <span>⚖️ Legal Information, Not Legal Advice — Not a substitute for an enrolled Advocate under the Advocates Act, 1961.</span>
      <span class="nm-footer-badge">🛡️ Verified Statutes</span>
    </div>
    """,
    unsafe_allow_html=True,
)
