import os
import sys
import html
import streamlit as st
from dotenv import load_dotenv
from PIL import Image
from google import genai
from google.genai import types
import faiss
import json

_APP_DIR = os.path.dirname(os.path.abspath(__file__))
if _APP_DIR not in sys.path:
    sys.path.insert(0, _APP_DIR)

from storage import load_workspace, save_workspace
from auth import register_user, authenticate_user, get_user_workspace_path
from llm_providers import PROVIDERS, generate_brain_response, stream_brain_response
from assets import lucide_icon
from agents import STATUTE_CROSSWALK
from legal_sources import fetch_sc_judgments_aws
from views_workspace import render_home
from views_tools import (
    render_my_cases_page,
    render_new_case_page,
    render_legal_research_page,
    render_case_law_search_page,
    render_bare_acts_page,
    render_precedent_or_authority_page,
    render_document_analyzer_page,
    render_drafter_page,
    render_learning_page,
    render_calendar_and_deadlines,
    render_court_updates_page,
    render_settings_page,
)

# ---------------------------------------------------------------------------
# Page Config
# ---------------------------------------------------------------------------
st.set_page_config(
    page_title="NyayaMitra — AI Legal Workspace",
    layout="wide",
    initial_sidebar_state="expanded",
)

load_dotenv()

AVAILABLE_MODELS = PROVIDERS["Google Gemini"]["models"]
MODEL_LABELS = PROVIDERS["Google Gemini"]["labels"]

SIDEBAR_GROUPS = [
    ("WORKSPACE", ["Home", "My Cases", "New Case", "AI Legal Assistant"]),
    ("LEGAL INTELLIGENCE", ["Legal Research", "Case Law Search", "Bare Acts & Statutes", "Precedent Finder", "Authority Check"]),
    ("DOCUMENTS", ["Document Analyzer", "Draft Legal Documents", "My Documents", "Templates"]),
    ("CASE MANAGEMENT", ["Court Updates", "Hearing Calendar", "Deadlines & Reminders", "Case Timeline"]),
    ("LEARNING", ["Legal Learning Hub", "Judgment Explainer"]),
    ("SYSTEM", ["Help & Support", "Settings"]),
]

# ---------------------------------------------------------------------------
# Dual Theme Design System (Light & Dark with verified contrast)
# ---------------------------------------------------------------------------
def inject_theme_css(theme_mode: str):
    is_dark = theme_mode == "Dark"
    t = {
        "bg": "#0B1120" if is_dark else "#F6F7FC",
        "surface": "#131C31" if is_dark else "#FFFFFF",
        "input_bg": "#18233C" if is_dark else "#FFFFFF",
        "border": "#26334D" if is_dark else "#E5E9F2",
        "divider": "#1E293B" if is_dark else "#F1F5F9",
        "text": "#F1F5F9" if is_dark else "#172033",
        "muted": "#94A3B8" if is_dark else "#5B667E",
        "accent": "#8B7CF6" if is_dark else "#635BDB",
        "accent_btn": "#635BDB",
        "user_bg": "#1E294B" if is_dark else "#EEF2FF",
        "user_border": "#3B4978" if is_dark else "#D8DCFA",
        "sb_top": "#070C18" if is_dark else "#111B35",
        "sb_bot": "#0D1528" if is_dark else "#162242",
        "sb_border": "#1E293B" if is_dark else "#1C2A4A",
    }

    st.markdown(f"""
<style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');

    :root {{
        --nm-bg: {t['bg']};
        --nm-surface: {t['surface']};
        --nm-input-bg: {t['input_bg']};
        --nm-border: {t['border']};
        --nm-divider: {t['divider']};
        --nm-text: {t['text']};
        --nm-muted: {t['muted']};
        --nm-accent: {t['accent']};
    }}

    html, body, [class*="css"] {{
        font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        -webkit-font-smoothing: antialiased;
    }}

    #MainMenu {{visibility: hidden;}}
    footer {{visibility: hidden;}}
    header[data-testid="stHeader"] {{background: transparent;}}

    .stApp {{
        background-color: {t['bg']} !important;
        color: {t['text']} !important;
    }}
    .block-container {{
        max-width: 1420px !important;
        padding: 2.3rem 1.75rem 2.5rem 1.75rem !important;
    }}

    /* Main area text contrast */
    section[data-testid="stMain"] p,
    section[data-testid="stMain"] span,
    section[data-testid="stMain"] label,
    section[data-testid="stMain"] li,
    section[data-testid="stMain"] small,
    section[data-testid="stMain"] summary,
    section[data-testid="stMain"] td,
    section[data-testid="stMain"] th,
    section[data-testid="stMain"] h1,
    section[data-testid="stMain"] h2,
    section[data-testid="stMain"] h3,
    section[data-testid="stMain"] h4 {{
        color: {t['text']};
    }}
    section[data-testid="stMain"] [data-testid="stCaptionContainer"] p,
    section[data-testid="stMain"] [data-testid="stFileUploaderDropzoneInstructions"] small {{
        color: {t['muted']} !important;
    }}

    /* Inputs, Selectboxes, Textareas, Placeholders, File Uploaders */
    section[data-testid="stMain"] input,
    section[data-testid="stMain"] textarea,
    section[data-testid="stMain"] div[data-baseweb="select"] > div,
    section[data-testid="stMain"] div[data-baseweb="input"] > div,
    section[data-testid="stMain"] div[data-baseweb="base-input"] {{
        background-color: {t['input_bg']} !important;
        color: {t['text']} !important;
        border-color: {t['border']} !important;
    }}
    section[data-testid="stMain"] input::placeholder,
    section[data-testid="stMain"] textarea::placeholder {{
        color: {t['muted']} !important;
        opacity: 0.85 !important;
    }}
    section[data-testid="stMain"] div[data-baseweb="select"] svg,
    section[data-testid="stMain"] [data-testid="stExpander"] summary svg {{
        fill: {t['text']} !important;
        color: {t['text']} !important;
    }}
    section[data-testid="stMain"] div[data-testid="stFileUploader"] section,
    section[data-testid="stMain"] div[data-testid="stFileUploaderDropzone"] {{
        background-color: {t['input_bg']} !important;
        border-color: {t['border']} !important;
        color: {t['text']} !important;
    }}
    section[data-testid="stMain"] div[data-testid="stFileUploaderDropzone"] button {{
        background-color: {t['surface']} !important;
        color: {t['text']} !important;
        border: 1px solid {t['border']} !important;
    }}

    /* Root-level BaseWeb Popovers / Dropdown Menus (rendered outside stMain!) */
    div[data-baseweb="popover"],
    div[data-baseweb="popover"] > div,
    ul[role="listbox"],
    ul[data-testid="stSelectboxVirtualDropdown"] {{
        background-color: {t['surface']} !important;
        color: {t['text']} !important;
        border: 1px solid {t['border']} !important;
    }}
    li[role="option"] {{
        background-color: {t['surface']} !important;
        color: {t['text']} !important;
    }}
    li[role="option"]:hover,
    li[role="option"][aria-selected="true"] {{
        background-color: {t['user_bg']} !important;
        color: {t['text']} !important;
    }}

    /* Expanders, Alerts, Tables, Code */
    section[data-testid="stMain"] details,
    section[data-testid="stMain"] [data-testid="stExpander"] {{
        background-color: {t['surface']} !important;
        border-color: {t['border']} !important;
        border-radius: 10px !important;
    }}
    section[data-testid="stMain"] [data-testid="stExpander"] summary {{
        background-color: {t['surface']} !important;
        color: {t['text']} !important;
    }}
    section[data-testid="stMain"] table {{
        background-color: {t['surface']} !important;
        color: {t['text']} !important;
    }}
    section[data-testid="stMain"] th,
    section[data-testid="stMain"] td {{
        background-color: {t['surface']} !important;
        border-color: {t['border']} !important;
    }}
    section[data-testid="stMain"] code {{
        background-color: {t['input_bg']} !important;
        color: {t['accent']} !important;
        border: 1px solid {t['border']};
        padding: 0.1rem 0.35rem;
        border-radius: 4px;
    }}
    section[data-testid="stMain"] [data-testid="stAlert"] {{
        background-color: {t['surface']} !important;
        border: 1px solid {t['border']} !important;
        color: {t['text']} !important;
    }}
    section[data-testid="stMain"] button[data-baseweb="tab"] {{
        color: {t['muted']} !important;
    }}
    section[data-testid="stMain"] button[data-baseweb="tab"][aria-selected="true"] {{
        color: {t['accent']} !important;
    }}

    /* Sidebar */
    section[data-testid="stSidebar"] {{
        background: linear-gradient(180deg, {t['sb_top']} 0%, {t['sb_bot']} 100%) !important;
        border-right: 1px solid {t['sb_border']};
    }}
    section[data-testid="stSidebar"] .block-container {{
        padding: 1rem 0.85rem !important;
    }}
    .sb-brand {{
        padding: 0.25rem 0.5rem 0.85rem 0.5rem;
        border-bottom: 1px solid rgba(255, 255, 255, 0.08);
        margin-bottom: 0.5rem;
    }}
    .sb-brand-name {{
        font-size: 1.15rem;
        font-weight: 700;
        color: #FFFFFF !important;
        letter-spacing: -0.02em;
    }}
    .sb-brand-tag {{
        font-size: 0.72rem;
        color: #94A3B8 !important;
        margin-top: 0.1rem;
    }}
    .sb-group-label {{
        font-size: 0.65rem;
        font-weight: 700;
        letter-spacing: 0.08em;
        color: #64748B !important;
        padding: 0.7rem 0.55rem 0.25rem 0.55rem;
    }}
    section[data-testid="stSidebar"] div.stButton > button {{
        background-color: transparent !important;
        border: 1px solid transparent !important;
        color: #CBD5E1 !important;
        text-align: left !important;
        justify-content: flex-start !important;
        padding: 0.38rem 0.65rem !important;
        border-radius: 8px !important;
        font-size: 0.82rem !important;
        font-weight: 500 !important;
        box-shadow: none !important;
        margin-bottom: 0.05rem;
    }}
    section[data-testid="stSidebar"] div.stButton > button p {{
        color: #CBD5E1 !important;
    }}
    section[data-testid="stSidebar"] div.stButton > button:hover {{
        background-color: #1C2A4A !important;
        color: #FFFFFF !important;
    }}
    section[data-testid="stSidebar"] div.stButton > button:hover p {{
        color: #FFFFFF !important;
    }}
    section[data-testid="stSidebar"] div.stButton > button[kind="primary"] {{
        background-color: #635BDB !important;
        color: #FFFFFF !important;
        font-weight: 600 !important;
    }}
    section[data-testid="stSidebar"] div.stButton > button[kind="primary"] p {{
        color: #FFFFFF !important;
    }}

    .sb-profile {{
        margin-top: 0.9rem;
        padding: 0.7rem 0.55rem;
        border-top: 1px solid rgba(255, 255, 255, 0.08);
        display: flex;
        align-items: center;
        gap: 0.6rem;
    }}
    .sb-avatar {{
        width: 32px;
        height: 32px;
        border-radius: 50%;
        background: #635BDB;
        color: #FFFFFF !important;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 0.74rem;
        font-weight: 700;
        flex-shrink: 0;
    }}

    /* Main Surfaces */
    section[data-testid="stMain"] div[data-testid="stVerticalBlockBorderWrapper"] {{
        background-color: {t['surface']} !important;
        border-color: {t['border']} !important;
        border-radius: 14px !important;
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.06);
    }}

    section[data-testid="stMain"] div.stButton > button,
    section[data-testid="stMain"] div[data-testid="stDownloadButton"] > button,
    section[data-testid="stMain"] div[data-testid="stLinkButton"] > a {{
        border-radius: 10px !important;
        border: 1px solid {t['border']} !important;
        background-color: {t['surface']} !important;
        color: {t['text']} !important;
        font-weight: 500 !important;
        font-size: 0.81rem !important;
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
    }}
    section[data-testid="stMain"] div.stButton > button:hover {{
        border-color: {t['accent']} !important;
        color: {t['accent']} !important;
    }}
    section[data-testid="stMain"] div.stButton > button[kind="primary"] {{
        background-color: {t['accent_btn']} !important;
        border-color: {t['accent_btn']} !important;
        color: #FFFFFF !important;
        font-weight: 600 !important;
    }}
    section[data-testid="stMain"] div.stButton > button[kind="primary"] p {{
        color: #FFFFFF !important;
    }}

    /* Top Nav Pills */
    .top-badge {{
        display: inline-flex;
        align-items: center;
        gap: 0.4rem;
        background: {t['surface']};
        border: 1px solid {t['border']};
        border-radius: 999px;
        padding: 0.36rem 0.8rem;
        font-size: 0.76rem;
        font-weight: 600;
        color: {t['text']};
    }}
    .dot-green {{
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #16A37A;
        display: inline-block;
    }}

    /* Right Panel */
    .panel-heading {{
        font-size: 0.7rem;
        font-weight: 700;
        letter-spacing: 0.07em;
        color: {t['muted']};
        margin-bottom: 0.55rem;
    }}
    .kv-row {{
        display: flex;
        justify-content: space-between;
        font-size: 0.78rem;
        padding: 0.25rem 0;
        border-bottom: 1px solid {t['divider']};
    }}
    .kv-k {{ color: {t['muted']}; }}
    .kv-v {{ color: {t['text']}; font-weight: 600; text-align: right; }}

    /* Chat Messages */
    .user-msg {{
        background: {t['user_bg']};
        color: {t['text']};
        border: 1px solid {t['user_border']};
        border-radius: 12px 12px 2px 12px;
        padding: 0.7rem 0.95rem;
        font-size: 0.87rem;
        line-height: 1.5;
        margin: 0.4rem 0 0.4rem auto;
        max-width: 84%;
    }}
    .ai-msg-meta {{
        font-size: 0.7rem;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: {t['accent']};
        margin-top: 0.5rem;
        margin-bottom: 0.2rem;
    }}
</style>
""", unsafe_allow_html=True)


# ---------------------------------------------------------------------------
# Cached Resources & AI Helpers
# ---------------------------------------------------------------------------
@st.cache_resource
def load_vector_store():
    vector_store_dir = "vector_store"
    if not os.path.exists(vector_store_dir) and os.path.exists("nyayamitra/vector_store"):
        vector_store_dir = "nyayamitra/vector_store"
    index_path = os.path.join(vector_store_dir, "index.faiss")
    metadata_path = os.path.join(vector_store_dir, "metadata.json")
    if not os.path.exists(index_path) or not os.path.exists(metadata_path):
        return None, []
    index = faiss.read_index(index_path)
    with open(metadata_path, "r", encoding="utf-8") as f:
        metadata = json.load(f)
    if len(metadata) > index.ntotal:
        metadata = metadata[:index.ntotal]
    return index, metadata


@st.cache_resource
def get_genai_client():
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        try:
            api_key = st.secrets["GEMINI_API_KEY"]
        except Exception:
            api_key = None
    if not api_key:
        return None
    return genai.Client(api_key=api_key)


@st.cache_data(ttl=3600, show_spinner=False)
def cached_sc_judgments(year, query):
    return fetch_sc_judgments_aws(year=year, query=query, max_keys=40, limit=12)


def generate_with_fallback(client, primary_model, contents, config=None):
    provider = st.session_state.get("selected_provider", "Google Gemini")
    custom_key = st.session_state.get("brain_api_keys", {}).get(provider, "")
    return generate_brain_response(client, provider, primary_model, contents, config=config, custom_key=custom_key)


def generate_stream_with_fallback(client, primary_model, contents, config=None):
    provider = st.session_state.get("selected_provider", "Google Gemini")
    custom_key = st.session_state.get("brain_api_keys", {}).get(provider, "")
    yield from stream_brain_response(client, provider, primary_model, contents, config=config, custom_key=custom_key)


def process_multimodal_file(client, uploaded_file, model_name="gemini-4-hydrogen"):
    mime_type = uploaded_file.type or ""
    try:
        if mime_type.startswith("image/"):
            img = Image.open(uploaded_file)
            resp, _ = generate_with_fallback(
                client,
                model_name,
                ["Extract all legal facts, parties, dates, sections, and arguments from this legal document image.", img],
            )
            return resp.text
        elif mime_type == "application/pdf":
            pdf_bytes = uploaded_file.getvalue()
            resp, _ = generate_with_fallback(
                client,
                model_name,
                [
                    "Extract all legal facts, parties, dates, sections, and arguments from this PDF.",
                    types.Part.from_bytes(data=pdf_bytes, mime_type="application/pdf"),
                ],
            )
            return resp.text
    except Exception as e:
        st.error(f"Document extraction error: {e}")
    return None


def init_session():
    if "auth_user" not in st.session_state:
        st.session_state.auth_user = None
    if "workspace_path" not in st.session_state:
        st.session_state.workspace_path = None
    if "ws" not in st.session_state:
        st.session_state.ws = load_workspace(st.session_state.workspace_path)
    if "nav_page" not in st.session_state:
        st.session_state.nav_page = "Home"
    if "selected_agent" not in st.session_state:
        st.session_state.selected_agent = "Legal Research Agent"
    if "selected_provider" not in st.session_state:
        st.session_state.selected_provider = st.session_state.ws.get("user_profile", {}).get("provider", "Google Gemini")
    if "selected_model" not in st.session_state:
        st.session_state.selected_model = st.session_state.ws.get("user_profile", {}).get("model", AVAILABLE_MODELS[0])
    if "brain_api_keys" not in st.session_state:
        st.session_state.brain_api_keys = {}
    if "enable_web_search" not in st.session_state:
        st.session_state.enable_web_search = True
    if "ik_token" not in st.session_state:
        st.session_state.ik_token = os.getenv("INDIAN_KANOON_API_TOKEN", "")
    if "pending_prompt" not in st.session_state:
        st.session_state.pending_prompt = None
    if "open_case_ws" not in st.session_state:
        st.session_state.open_case_ws = False
    if "ui_theme" not in st.session_state:
        st.session_state.ui_theme = st.session_state.ws.get("user_profile", {}).get("theme", "Light")


def _activate_user_session(email: str, name: str, role: str, is_guest: bool = False):
    ws_path = None if is_guest else get_user_workspace_path(email)
    ws = load_workspace(ws_path)
    ws["user_profile"]["name"] = name
    ws["user_profile"]["role"] = role
    ws["user_profile"]["onboarded"] = True
    save_workspace(ws, ws_path)
    st.session_state.auth_user = {"email": email, "name": name, "role": role, "is_guest": is_guest}
    st.session_state.workspace_path = ws_path
    st.session_state.ws = ws
    st.session_state.selected_provider = ws["user_profile"].get("provider", "Google Gemini")
    st.session_state.selected_model = ws["user_profile"].get("model", AVAILABLE_MODELS[0])
    st.session_state.ui_theme = ws["user_profile"].get("theme", st.session_state.ui_theme)


def render_auth_screen():
    _, center, _ = st.columns([1.1, 1.6, 1.1])
    with center:
        brand_ico = lucide_icon("scale", "#635BDB", 28)
        st.markdown(f"""
        <div style="text-align:center; padding: 1.5rem 0 1rem 0;">
            {brand_ico}
            <div style="font-size:1.65rem; font-weight:700; color:var(--nm-text); margin-top:0.35rem;">NyayaMitra</div>
            <div style="font-size:0.88rem; color:var(--nm-muted);">Indian Legal Research, Case Management &amp; AI Workspace</div>
        </div>
        """, unsafe_allow_html=True)

        with st.container(border=True):
            t_in, t_up = st.tabs(["Sign In", "Create Account"])
            with t_in:
                with st.form("login_form"):
                    email = st.text_input("Email", placeholder="advocate@example.com")
                    pwd = st.text_input("Password", type="password")
                    if st.form_submit_button("Sign In", type="primary", use_container_width=True):
                        ok, res = authenticate_user(email, pwd)
                        if ok:
                            _activate_user_session(res["email"], res["name"], res["role"], is_guest=False)
                            st.rerun()
                        else:
                            st.error(res)

            with t_up:
                with st.form("signup_form"):
                    name = st.text_input("Full Name", placeholder="Sai Vardhan")
                    email_up = st.text_input("Email Address", placeholder="you@example.com")
                    role_up = st.selectbox("Primary Role", ["Lawyer", "General Public", "Law Student"])
                    pwd_up = st.text_input("Password (min 6 chars)", type="password")
                    if st.form_submit_button("Create Account", type="primary", use_container_width=True):
                        ok, res = register_user(email_up, pwd_up, name, role_up)
                        if ok:
                            _activate_user_session(res["email"], res["name"], res["role"], is_guest=False)
                            st.rerun()
                        else:
                            st.error(res)

            st.divider()
            if st.button("Continue as Guest", key="guest_login_btn", use_container_width=True):
                _activate_user_session("guest@local", "Guest User", "Lawyer", is_guest=True)
                st.rerun()


# ---------------------------------------------------------------------------
# Sidebar & Top Navigation
# ---------------------------------------------------------------------------
def render_sidebar(ws):
    with st.sidebar:
        brand_icon = lucide_icon("scale", "#8B7CF6", 22)
        st.markdown(f"""
        <div class="sb-brand" style="display:flex; align-items:center; gap:0.6rem;">
            {brand_icon}
            <div>
                <div class="sb-brand-name">NyayaMitra</div>
                <div class="sb-brand-tag">Research. Analyse. Win.</div>
            </div>
        </div>
        """, unsafe_allow_html=True)

        for group_name, items in SIDEBAR_GROUPS:
            st.markdown(f'<div class="sb-group-label">{group_name}</div>', unsafe_allow_html=True)
            for item in items:
                is_active = st.session_state.nav_page == item
                if st.button(item, key=f"sb_{item}", use_container_width=True, type="primary" if is_active else "secondary"):
                    st.session_state.nav_page = item
                    if item != "My Cases":
                        st.session_state.open_case_ws = False
                    st.rerun()

        profile = ws["user_profile"]
        initials = "".join([w[0].upper() for w in profile["name"].split()[:2]]) or "NM"
        st.markdown(f"""
        <div class="sb-profile">
            <div class="sb-avatar">{html.escape(initials)}</div>
            <div>
                <div style="font-size:0.82rem; font-weight:600; color:#FFFFFF;">{html.escape(profile['name'])}</div>
                <div style="font-size:0.7rem; color:#94A3B8;">{html.escape(profile['role'])}</div>
            </div>
        </div>
        """, unsafe_allow_html=True)
        if st.button("Sign Out", key="sb_sign_out", use_container_width=True):
            st.session_state.auth_user = None
            st.session_state.workspace_path = None
            st.session_state.ws = load_workspace(None)
            st.rerun()


def render_top_bar(ws):
    c_search, c_theme, c_notif, c_model, c_prof = st.columns([3.0, 0.8, 0.8, 1.3, 1.0], gap="small")
    with c_search:
        gq = st.text_input(
            "Global Search",
            placeholder="Global legal search: cases, sections, documents, conversations... (Ctrl + K)",
            label_visibility="collapsed",
            key="top_global_search",
        )
    with c_theme:
        next_theme = "Dark" if st.session_state.ui_theme == "Light" else "Light"
        if st.button(next_theme, key="top_theme_toggle", use_container_width=True, help="Switch Light / Dark theme"):
            st.session_state.ui_theme = next_theme
            ws["user_profile"]["theme"] = next_theme
            save_workspace(ws)
            st.rerun()
    with c_notif:
        if st.button("Alerts", key="top_alerts_btn", use_container_width=True):
            st.session_state.nav_page = "Deadlines & Reminders"
            st.rerun()
    with c_model:
        cur_prov = st.session_state.get("selected_provider", "Google Gemini")
        prov_labels = PROVIDERS.get(cur_prov, {}).get("labels", {})
        m_label = prov_labels.get(st.session_state.selected_model, st.session_state.selected_model)
        st.markdown(f'<div class="top-badge"><span class="dot-green"></span>{html.escape(m_label)}</div>', unsafe_allow_html=True)
    with c_prof:
        if st.button(ws["user_profile"]["role"], key="top_role_btn", use_container_width=True):
            st.session_state.nav_page = "Settings"
            st.rerun()

    # Live Global Search Dropdown Results
    if gq and gq.strip():
        ql = gq.strip().lower()
        with st.container(border=True):
            st.markdown(f"**Search Results for `{gq.strip()}`**")
            found_any = False

            # 1. Cases
            for c in ws["cases"]:
                if ql in c["title"].lower() or ql in c.get("case_number", "").lower() or ql in c.get("description", "").lower():
                    found_any = True
                    if st.button(f"Case: {c['title']} ({c.get('case_number', '')})", key=f"gs_c_{c['id']}"):
                        ws["active_case_id"] = c["id"]
                        st.session_state.nav_page = "My Cases"
                        st.session_state.open_case_ws = True
                        st.rerun()

            # 2. Statutory Crosswalk
            for (code, sec), (new_sec, desc) in STATUTE_CROSSWALK.items():
                if ql in sec or ql in code or ql in new_sec.lower() or ql in desc.lower():
                    found_any = True
                    st.caption(f"Statute: {code.upper()} Sec. {sec.upper()} -> {new_sec} ({desc})")

            # 3. Documents
            for d in ws.get("documents_library", []):
                if ql in d["name"].lower() or ql in d.get("text", "").lower():
                    found_any = True
                    if st.button(f"Document: {d['name']}", key=f"gs_d_{d['id']}"):
                        st.session_state.nav_page = "Document Analyzer"
                        st.rerun()

            # 4. Conversations
            for conv in ws.get("conversations", []):
                if ql in conv["title"].lower() or any(ql in m["content"].lower() for m in conv.get("messages", [])):
                    found_any = True
                    if st.button(f"Conversation: {conv['title']}", key=f"gs_conv_{conv['id']}"):
                        ws["active_conv_id"] = conv["id"]
                        st.session_state.nav_page = "Home"
                        st.rerun()

            if not found_any:
                if st.button(f"Ask NyayaMitra AI about '{gq.strip()}'", type="primary"):
                    st.session_state.pending_prompt = gq.strip()
                    st.session_state.nav_page = "Home"
                    st.rerun()


# ---------------------------------------------------------------------------
# Main Router
# ---------------------------------------------------------------------------
def main():
    init_session()
    ws = st.session_state.ws
    inject_theme_css(st.session_state.ui_theme)

    if not st.session_state.get("auth_user"):
        render_auth_screen()
        return

    render_sidebar(ws)
    render_top_bar(ws)

    index, metadata = load_vector_store()
    client = get_genai_client()

    page = st.session_state.nav_page
    if page in ("Home", "AI Legal Assistant"):
        render_home(ws, client, index, metadata, generate_with_fallback, process_multimodal_file, cached_sc_judgments, generate_stream_with_fallback)
    elif page == "My Cases":
        render_my_cases_page(ws, client, index, metadata, generate_with_fallback, process_multimodal_file)
    elif page == "New Case":
        render_new_case_page(ws)
    elif page == "Legal Research":
        render_legal_research_page(ws, client, index, metadata, generate_with_fallback)
    elif page == "Case Law Search":
        render_case_law_search_page(ws, cached_sc_judgments)
    elif page == "Bare Acts & Statutes":
        render_bare_acts_page(ws, client, index, metadata, generate_with_fallback)
    elif page in ("Precedent Finder", "Authority Check"):
        render_precedent_or_authority_page(ws, client, index, metadata, generate_with_fallback, page)
    elif page in ("Document Analyzer", "My Documents"):
        render_document_analyzer_page(ws, client, index, metadata, generate_with_fallback, process_multimodal_file)
    elif page in ("Draft Legal Documents", "Templates"):
        render_drafter_page(ws, client, generate_with_fallback)
    elif page == "Court Updates":
        render_court_updates_page()
    elif page in ("Hearing Calendar", "Deadlines & Reminders", "Case Timeline"):
        render_calendar_and_deadlines(ws, page)
    elif page in ("Legal Learning Hub", "Judgment Explainer"):
        render_learning_page(ws, client, index, metadata, generate_with_fallback, page)
    elif page == "Help & Support":
        st.subheader("Help & Support")
        st.markdown(
            "- **Statutory Corpus**: Constitution of India, BNS 2023, BNSS 2023, BSA 2023 indexed locally in FAISS.\n"
            "- **External Sources**: AWS Open Data Supreme Court S3, Indian Kanoon API (optional token in Settings), Live Indian Legal Web, eSCR, eCourts, NJDG, and India Code.\n"
            "- **Disclaimer**: NyayaMitra provides AI-assisted legal research and drafting support. Always verify citations and drafts with a qualified advocate before court filing."
        )
    elif page == "Settings":
        render_settings_page(ws, AVAILABLE_MODELS, MODEL_LABELS, client=client)


if __name__ == "__main__":
    main()
