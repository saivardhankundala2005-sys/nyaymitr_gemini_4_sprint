# ⚖️ NyayaMitra AI — Multilingual Indian Legal Intelligence Platform

> **Built for the Google Gemini 4 Sprint** · *Kundala Sai Vardhan · NIT Warangal*

## 🌐 Live Deployments & Demo Video (Both Editions Available — Use Accordingly)

- **🎬 Full 1080p Narrated Demo Video (YouTube):** **[https://youtu.be/AuTlJFLmgRw](https://youtu.be/AuTlJFLmgRw)**

| Edition | Tech Stack | Live URL | When to Use |
| :--- | :--- | :--- | :--- |
| **Flagship Web App (Google Cloud Run)** | Next.js 15 + FastAPI + Framer Motion + WebRTC Voice | **[https://nyayamitra-frontend-nbdwazfgna-el.a.run.app](https://nyayamitra-frontend-nbdwazfgna-el.a.run.app)** · [API Docs](https://nyayamitra-backend-nbdwazfgna-el.a.run.app/docs) | Full resizable 3-column ChatGPT/Gemini interface, futuristic Home Page, multi-turn memory + clarifying questions, and live WebRTC Voice Orb *(subject to GCP credit quota)*. |
| **Free Always-On Mirror (Streamlit Cloud)** | Pure Python (`streamlit_app.py`) + Same Gemini 4 RAG v2 & Toolkit | **[https://nyaymitrgemini4sprint.streamlit.app](https://nyaymitrgemini4sprint.streamlit.app)** | 100% free backup running the exact same backend services in-process (RAG v2, multi-turn memory, clarifying questions + Skip, FIR OCR, BSA § 63, NyayaClock, SC Matrix). |

> **Note:** Both editions share the exact same Gemini 4 backend services (`backend/app/services/`). If Google Cloud Run credits are exhausted, use the **Streamlit Community Cloud** edition (or add an optional BYOK Gemini API key in Settings/Sidebar).

---

## 🎯 Real Problems in the Indian Legal System We Are Solving

| # | Real-World Indian Legal Bottleneck | Why Citizens & Advocates Struggle Today | How NyayaMitra AI Solves It |
| :--- | :--- | :--- | :--- |
| **1** | **The July 1, 2024 Dual-Regime Trap** | Offenses before July 1, 2024 stay under **IPC / CrPC / IEA**, while offenses on/after July 1, 2024 fall under **BNS / BNSS / BSA 2023**. Wrong section citations (e.g., `IPC 420` vs `BNS 318(4)`, `IPC 302` vs `BNS 103`) cause rejected filings and bail delays. | **Reactive Dual-Regime Time-Machine** + **142-entry IPC↔BNS / CrPC↔BNSS / IEA↔BSA crosswalk** automatically locks the right statutory regime from the offense date. |
| **2** | **FIR & Vernacular Jargon Illiteracy** | Police FIRs and legal notices arrive as skewed scans packed with opaque Urdu/Persian/colonial policing terms (*Roznamcha, Fard, Bayan, Takmeel, Panchnama*) in formal English that 800M+ Tier-2/3 citizens cannot read. | **Multimodal 288 DPI FIR OCR Studio** extracts fields, decodes jargon in **English, हिन्दी, తెలుగు, or தமிழ்**, masks PII under the **DPDP Act 2023**, and exports a **Bilingual Indic PDF Action Plan**. |
| **3** | **Electronic Evidence Rejection in Court** | Indian trial courts routinely throw out raw WhatsApp screenshots, UPI receipts, and call logs unless accompanied by a mandatory **BSA § 63(4) Schedule Certificate (Part A & B)** with cryptographic hash integrity. | **BSA § 63(4) Evidence Sealer** computes a real browser **Web Crypto SHA-256** hash + UTC manifest, flags cropped screenshots, and generates a court-formatted Schedule Certificate PDF. |
| **4** | **Missed Statutory Limitation Clocks** | Litigants permanently lose enforceable rights by missing silent deadlines: **30-day** Sec 138 cheque notice, **15-day** cure window, **3-day (72h)** e-FIR signing (`BNSS § 173(1)(ii)`), and **60/90-day** Default Bail (`BNSS § 187`). | **NyayaClock** runs 100% **deterministic** statutory date math (never LLM arithmetic) with traffic-light countdowns, procedural trap warnings, and **`.ics` calendar alarms**. |
| **5** | **No Visibility Into Case Duration or Odds** | With **5 crore+ pending cases**, litigants have no idea how long similar cases take or how courts historically disposed of them — while generic chatbots fabricate fake Supreme Court citations. | **Empirical SC Outcome Engine** queries **43,333 real Supreme Court records (1950–2025, AWS Open Data CC-BY-4.0)** via DuckDB for median/IQR duration & disposal distributions + clickable **e-SCR** precedents. |
| **6** | **Predatory Contracts, Bonds & Loan Apps** | Citizens blindly sign rental leases forfeiting deposits, ₹5L IT employment bonds withholding original degree certificates (`ICA §§ 23, 27, 74`), and digital loans violating **RBI KFS** rules. | **Contract & Loan Red-Flag Scanner** flags risky clauses (**Red / Amber / Green**) with exact quoted spans, Indian statutory anchors, and 1-click **Pushback / Counter-Clause** drafts. |
| **7** | **Under-Utilized Free Legal Aid & ADR** | Over 80% of Indians qualify for 100% free representation under **NALSA § 12** (every woman, child, SC/ST, workman, detainee, low-income citizen) and fee-free **Lok Adalat**, yet don't know how to apply. | **NALSA § 12 & ADR Router** runs a 60-second deterministic eligibility check, warns on mandatory **Commercial Courts Act § 12A** mediation, and generates a ready-to-submit **DLSA Referral Letter**. |
| **8** | **AI Citation Hallucinations & Unsafe Prompts** | Indian High Courts now sanction fabricated AI citations, and legal chatbots can fail during domestic violence, POCSO, or live UPI cyber-fraud emergencies. | **Programmatic Citation Verifier** checks every cited section against official Bare Acts, while our **Indian Legal-AI Guardrails Engine** blocks evidence forgery/evasion and escalates crises with verified 24x7 Indian helplines (`112, 1091, 1098, 1930, 14416, 15100`). |

---

## 🚀 What NyayaMitra AI Is Capable Of (Complete Feature Map)

### 1. Flagship Civic-Legal Home (`/`)
- 3-slide cinematic AI-generated background showcase, cursor-tracking parallax legal compass, scroll progress bar, 8-module spotlight feature bento, interactive **Citizen ⇄ Advocate** deliverables preview, and live feedback wired to `POST /api/feedback`.

### 2. Resizable 3-Column Ask & Live Voice Copilot (`/chat`)
- **ChatGPT/Gemini-Style 3-Column Workspace:** Draggable vertical resize handles between **Left** (History Sessions & Case Folders persisted in `localStorage`), **Center** (independent-scroll chat with clean Markdown rendering, auto-growing `<textarea>`, and bottom **`View Sources (N)`** button), and **Right** (tabbed **`Sources`**, **`Voice & Regime`**, and **`Tools`** rail).
- **Bulletproof Multi-Turn Session Memory:** Forwards both `previous_interaction_id` and `<conversation_history>` (survives serverless cold starts) and enriches follow-up RAG queries with prior-turn case context.
- **Interactive Clarifying Questions with 1-Click Skip:** When critical facts are missing (e.g., *"A road accident happened"*), provides urgent rights immediately and asks 2–4 targeted questions (when, where, injury/loss, FIR/MLC status) with **1-click quick-option pills**, **Submit Details →**, or **Skip & Give Full Answer Now**.
- **Dual-Mode Persona Toggle:** Switch globally between **Citizen Plain Mode** (empathetic, plain language, helplines) and **Advocate Pro Mode** (dense `iDRAF` legal structure: Issue / Facts / Rule / Application / Procedural Traps & Rebuttals).
- **Audio-Reactive Live Voice Studio:** Multi-layered fluid plasma sphere powered by **`gemini-live-1`** (ephemeral WebRTC tokens, 70+ languages) + Push-to-Talk fallback using **`gemini-transcribe-1`** (with **79 Indian legal custom vocabulary terms**) and **`gemini-3.8-flash-lite-tts`**.
- **Reactive Dual-Regime Time-Machine:** Locks into **Legacy Amber** (`< 2024-07-01`: IPC/CrPC/IEA) or **Modern Emerald** (`>= 2024-07-01`: BNS/BNSS/BSA) with an interactive 3D **`IPC 420 ⇄ BNS 318`** flip-pill.

### 3. FIR & Legal Notice OCR Studio (`/fir`)
- Upload scanned FIR images (`PNG/JPG/WEBP`) or PDFs → **`gemini-helium`** 288 DPI OCR extracts FIR number, police station, offense date, regime, and sections.
- **Calibrated Legal Triage (`gemini-decision-2`):** Semicircular SVG gauges scoring cognizability, bail eligibility, anticipatory bail urgency, mandatory BNSS forensics, and PII sensitivity.
- **Vernacular Jargon Decoder:** Explains *Roznamcha, Fard, Bayan, Takmeel, Panchnama, Challan* in the user's chosen language (`EN/HI/TE/TA`).
- **DPDP Act 2023 PII Redaction Toggle:** Masks phone numbers, Aadhaar, emails, UPI IDs, and personal names before persistence.
- **Bilingual Indic PDF Export:** Generates crisp side-by-side English + Hindi/Telugu/Tamil Action Plan PDFs with Noto Sans / Nirmala Indic fonts.

### 4. Legal Toolkit Command Hub (`/toolkit`)
1. **Guided Legal Drafter:** Generates court/portal-ready drafts for **Zero-FIR / e-FIR (`BNSS § 173`)**, **Sec 138 Cheque Bounce Notice**, **RTI Application (`RTI Act § 6(1)`)**, **e-Jagriti Consumer Complaint (`CPA 2019 § 35`)**, and **Default Bail (`BNSS § 187`)** → Bilingual PDF download.
2. **BSA § 63(4) Electronic Evidence Sealer:** Client-side Web Crypto **SHA-256** hashing + server verification + cropped-screenshot admissibility warning + court-formatted **Schedule Part A & B Certificate PDF**.
3. **NyayaClock Limitation Engine:** Deterministic deadline calculator (`NI Act §§ 138/142`, `BNSS § 187` 60/90d, `BNSS § 173` 72h e-FIR, `CPA § 69` 2-yr, Appeals 30/90d) + **`.ics` calendar alarms**.
4. **Contract, Rental Lease, Bond & Digital Loan Scanner:** Flags **Red / Amber / Green** predatory clauses with quoted spans, exact **ICA §§ 23/27/74** & **RBI KFS** anchors, counter-clauses, and a copyable pushback notice.
5. **NALSA § 12 Free Legal Aid & Lok Adalat Router:** Deterministic free-aid screener + **Commercial Courts Act § 12A** mandatory mediation warning + ready-to-submit **DLSA Referral Letter**.

### 5. Supreme Court Outcome Analytics & Precedent Matrix (`/predict`)
- **Empirical Duration & Disposal Engine:** Queries **43,333 real Supreme Court records** (`sc_stats_1950_2025.parquet`, AWS Open Data CC-BY-4.0) via DuckDB for interquartile duration (`P25 / Median / P75`) and historical disposal distributions (never fake deterministic "win %" promises).
- **Side-by-Side Supreme Court Precedent Comparison Matrix (`/predict#compare`):** Search and compare 2–3 real SC judgments across Neutral Citation, Bench/Year, Issue, Statutes, Ratio Decidendi, Disposal, **Post-BNS 2023 Applicability Badge**, and clickable **e-SCR** links.

### 6. Live Case Tracker (`/tracker`) & My Cases Workspace (`/cases`)
- **16-Digit eCourts CNR Validator & 36-State Decoder** with official eCourts portal handoff + badged Public Sample Dockets + 5-stage judicial progress stepper.
- **Court Order PDF Timeline Importer:** Extracts procedural history, judge, next hearing date, and exports **RFC 5545 `.ics`** calendar reminders.
- **Live Court News:** Powered by native Gemini **Google Search Grounding** + AWS Open Data recent SC updates.
- **User-Isolated My Cases Workspace:** Backed by **Google Cloud Firestore** (with automatic local SQLite WAL fallback) + instant IPC↔BNS crosswalk search.

---

## 🧠 Gemini 4 Tech Stack & Verified Benchmarks

| Workload | Model / Tool | Role in NyayaMitra AI |
| :--- | :--- | :--- |
| **Core Legal Chat, OCR & Drafting** | `gemini-helium` (`Interactions API v1`) | Fast multilingual reasoning, 288 DPI scanned FIR OCR, structured JSON drafting & contract auditing |
| **Deep Legal Strategy** | `gemini-4-neon` (`Interactions API v1`) | High-depth Advocate Pro `iDRAF` analysis & complex dual-regime strategy |
| **Cross-Lingual RAG Query Rewriter** | `gemini-3.5-flash-lite` (`thinking_level="minimal"`) | Translates Hindi/Telugu/Tamil & layperson phrasing into exact Gazette statutory terms |
| **Calibrated Reranking & Triage** | `gemini-decision-2` (`Decisions API v1beta`) | Single-pass calibrated `[0, 1]` RAG reranking + 5-dimension FIR legal triage |
| **Unified Semantic Indexing** | `gemini-embedding-2` (`1536-d MRL`) | Hybrid FAISS + BM25 + RRF over 1,843 Bare Act chunks & 300 SC judgments |
| **Real-Time Regional Voice** | `gemini-live-1` + `gemini-transcribe-1` + `gemini-3.8-flash-lite-tts` | Full-duplex WebRTC voice + 79-term Indian legal STT + regional WAV TTS |

### Verified Quality Metrics
- **Dual-Corpus RAG v2 Benchmark (`scripts/benchmark_rag.py`):** **Recall@5 = `100%` (`8/8`)**, **Hit@1 = `87.5%` (`7/8`)** across English, Hindi, Telugu & legacy IPC/CrPC/IEA queries, returning verified Bare Acts + real Supreme Court judgments on **8/8** queries.
- **Automated Backend Tests (`pytest`):** **21 / 21 PASSED** (RAG, citation verifier, multi-turn memory, clarifying questions, guardrails, DPDP PII redaction, bilingual Indic PDFs, NyayaClock, NALSA § 12, CNR/ICS, user isolation).
- **Live End-to-End Verification (`scripts/test_every_feature_e2e.py`):** **34 / 34 live HTTP `200 OK`** across all 7 Next.js routes and every backend endpoint using real test documents in `test_samples/`.

---

## 🛠️ Quick Start (Local)

### 1. Environment
Create a `.env` file in the repository root (never commit it):
```env
GEMINI_API_KEY=your_gemini_api_key
GOOGLE_CLOUD_PROJECT=your_gcp_project_id
```

### 2. Run Full Web Stack (Next.js + FastAPI)
```powershell
# Terminal 1 — FastAPI Backend (http://localhost:8000)
python -m venv backend\.venv
backend\.venv\Scripts\pip install -r backend\requirements.txt
backend\.venv\Scripts\uvicorn.exe app.main:app --app-dir backend --reload --port 8000

# Terminal 2 — Next.js 15 Frontend (http://localhost:3000)
cd frontend
npm install
npm run dev
```

### 3. Run Free Streamlit Edition Locally
```powershell
pip install -r requirements.txt
streamlit run streamlit_app.py
```

### 4. Run Automated Tests
```powershell
backend\.venv\Scripts\python.exe -m pytest backend\tests\test_nyayamitra.py -v
```

---

## ☁️ Deployment Guides
- **Streamlit Community Cloud (100% Free):** Deploy directly from GitHub at [share.streamlit.io](https://share.streamlit.io) with main file `streamlit_app.py` and `GEMINI_API_KEY` in App Secrets.
- **Google Cloud Run (Full Next.js + FastAPI):** Run `bash deploy/deploy_cloud_shell.sh` in Google Cloud Shell (mounts `GEMINI_API_KEY` via Secret Manager).

---

## ⚖️ Legal & Privacy Disclaimer
*NyayaMitra AI provides legal information, not legal advice, and is not a substitute for an enrolled Advocate under the Advocates Act, 1961. Empirical duration and precedent statistics reflect historical court records and are never guarantees of case outcomes. For emergencies in India, call **112** (Police), **1091 / 181** (Women), **1098** (Childline), **1930** (Cyber Crime), **14416** (Tele-MANAS), or **15100** (NALSA Free Legal Aid).*
