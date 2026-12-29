# NyayaMitra AI — Multilingual Indian Legal Intelligence Platform (Gemini 4 Sprint)

## Live Deployments (Both Editions Available — Use Accordingly)

| Edition | Stack | Live URL | When to Use |
| :--- | :--- | :--- | :--- |
| **Flagship Web App (Google Cloud Run)** | Next.js 15 + FastAPI + WebRTC Voice | **[https://nyayamitra-frontend-kbghb55byq-el.a.run.app](https://nyayamitra-frontend-kbghb55byq-el.a.run.app)** · [API Docs](https://nyayamitra-backend-kbghb55byq-el.a.run.app/docs) | Full 3-column resizable UI, Framer Motion Command Center & live WebRTC Voice Orb *(subject to GCP credit quota)*. |
| **Free Mirror (Streamlit Community Cloud)** | Pure Python (`streamlit_app.py`) + Same RAG v2 & Toolkit | **Deploy at [share.streamlit.io](https://share.streamlit.io)** *(Main file: `streamlit_app.py`)* | 100% free always-on backup with the exact same Gemini 4 RAG v2, multi-turn memory, clarifying questions + Skip, FIR OCR, BSA § 63, NyayaClock & SC Matrix. |

> **Note:** Both links share the exact same Gemini 4 backend services (`backend/app/services/`). If Google Cloud Run credits are exhausted, use the **Streamlit Community Cloud** edition (or add your own Gemini API key in the sidebar).

**NyayaMitra AI** is a multilingual Indian civic-legal intelligence platform built with **Next.js 15**, **FastAPI**, **Streamlit**, **Google Cloud Firestore**, and the **Google Gemini 4 API** (`gemini-helium`, `gemini-4-neon`, `gemini-decision-2`, `gemini-embedding-2`, `gemini-live-1`, `gemini-transcribe-1`, `gemini-3.8-flash-lite-tts`).

Designed for both everyday citizens and advocates across **English, हिन्दी (Hindi), తెలుగు (Telugu), and தமிழ் (Tamil)**, NyayaMitra AI delivers verified primary-source legal guidance, real-time regional voice, FIR/notice OCR, Supreme Court empirical analytics, and court-ready legal drafting.

---

## Core Capabilities

- **Flagship Civic-Legal Home (`/`):** Futuristic 3-slide AI-generated showcase, cursor parallax, interactive feature bento, Citizen ⇄ Advocate mode preview, and live feedback.
- **3-Column Ask & Live Voice Copilot (`/chat`):** Resizable 3-panel ChatGPT/Gemini-style interface with session history & folders, fluid plasma **Live Voice Studio** (`gemini-live-1` + `gemini-transcribe-1` with 79 Indian legal vocabulary terms), **July 1, 2024 Dual-Regime Time-Machine** (`IPC/CrPC/IEA ⇄ BNS/BNSS/BSA`), and on-demand **Sources** inspector.
- **Dual-Corpus RAG v2 (`100% Recall@5`):** Combines `gemini-embedding-2` (1536-d), BM25, crosswalk-safe exact boosting, `gemini-3.5-flash-lite` cross-lingual query rewriting, and `gemini-decision-2` batch reranking across **1,843 Bare Act chunks** (Constitution, BNS, BNSS, BSA) + **300 Supreme Court judgments**.
- **FIR & Legal Notice OCR Studio (`/fir`):** Multimodal 288 DPI OCR (`gemini-helium`), vernacular police/Urdu jargon decoder (*Roznamcha, Fard, Bayan, Takmeel*), calibrated legal triage (`gemini-decision-2`), **DPDP Act 2023 PII redaction**, and **Bilingual Indic PDF** export.
- **Supreme Court Outcome & Precedent Matrix (`/predict`):** DuckDB empirical disposal/duration analytics across **43,333 Supreme Court records (1950–2025, AWS Open Data CC-BY-4.0)** + **Side-by-Side Precedent Comparison Matrix** with clickable e-SCR verification links.
- **Live Case Tracker (`/tracker`):** 16-digit eCourts CNR validator & 36-state decoder, court-order PDF timeline extractor with **`.ics` calendar export**, and live court news via Gemini Google Search Grounding.
- **Legal Toolkit (`/toolkit`):**
  - **Guided Legal Drafter:** Zero-FIR (`BNSS § 173`), Sec 138 Cheque Notice, RTI (`§ 6(1)`), e-Jagriti Consumer Complaint, Default Bail (`BNSS § 187`) → Bilingual PDF.
  - **BSA § 63(4) Electronic Evidence Sealer:** Client-side Web Crypto **SHA-256** hashing + court-formatted Schedule Certificate (Part A & B) PDF.
  - **NyayaClock:** 100% deterministic statutory limitation & deadline engine (`NI Act`, `BNSS § 187`, `BNSS § 173` 72h e-FIR, `CPA § 69`, Appeals) + `.ics` alarms.
  - **Contract & Loan Red-Flag Scanner:** Clause-level risk analysis (`ICA §§ 23, 27, 74`, `RBI Digital Lending KFS`) + pushback notice generator.
  - **NALSA § 12 Free Legal Aid & Lok Adalat Router:** Deterministic eligibility screener + Commercial Courts Act `§ 12A` warning + DLSA referral letter.
- **Indian Legal-AI Guardrails (`GET /api/guardrails/policy`):** Blocks evidence forgery/fabrication/evasion/prompt-injection, escalates emergencies with verified 24x7 Indian helplines (`112`, `1091`, `1098`, `1930`, `14416`, `15100`), and enforces Advocates Act, 1961 non-advice boundaries.

---

## Quick Start (Local)

### 1. Environment
Create a `.env` file in the repository root (never commit it):
```env
GEMINI_API_KEY=your_gemini_api_key
GOOGLE_CLOUD_PROJECT=your_gcp_project_id
```

### 2. Backend (FastAPI — `http://localhost:8000`)
```powershell
python -m venv backend\.venv
backend\.venv\Scripts\pip install -r backend\requirements.txt
backend\.venv\Scripts\uvicorn.exe app.main:app --app-dir backend --reload --port 8000
```

### 3. Frontend (Next.js 15 — `http://localhost:3000`)
```powershell
cd frontend
npm install
npm run dev
```

### 4. Tests
```powershell
backend\.venv\Scripts\python.exe -m pytest backend\tests\test_nyayamitra.py -v
```

### 5. Deploy to Google Cloud Run
```powershell
.\deploy\deploy_cloud_run.ps1 -ProjectId gemini-sprints26hyd-1280 -Region asia-south1
```

---

## Disclaimer
*NyayaMitra AI provides legal information, not legal advice, and is not a substitute for an enrolled Advocate under the Advocates Act, 1961.*
