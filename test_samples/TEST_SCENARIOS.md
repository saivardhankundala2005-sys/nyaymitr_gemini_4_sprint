# NyayaMitra AI — Real Test Pack & Demo Scenarios

## Files in `test_samples/`
1. **`sample_fir_post_2024_bns_scan.png`** -> Upload to **`/fir`**
   - Tests: `gemini-helium` 288 DPI OCR on a rotated Form-IF1 FIR scan, **Post-July 1, 2024 BNS/BNSS regime**, Urdu/police jargon decoder (*Roznamcha*, *Fard*, *Bayan*, *Takmeel*), **`gemini-decision-2` calibrated triage**, **DPDP PII redaction** (masks mobile `9848012345`, Aadhaar `4521 8890 3312`, email), and **Bilingual PDF download** in Hindi / Telugu / Tamil!
2. **`sample_fir_pre_2024_ipc_420.pdf`** -> Upload to **`/fir`**
   - Tests: **Pre-July 1, 2024 Dual-Regime Guardrail** (offense date `14-03-2024` -> legacy IPC 420 / 406 / 120B applies + automatic BNS 318(4) / 316(2) / 61 crosswalk).
3. **`sample_legal_notice_sec138_cheque_bounce.pdf`** -> Upload to **`/fir`**
   - Tests: Section 138 NI Act cheque bounce legal notice parsing, 15-day statutory demand deadline extraction, and next-step citizen checklist.
4. **`sample_court_order_timeline.pdf`** -> Upload to **`/tracker`**
   - Tests: Court Order PDF Timeline Importer -> extracts 4 procedural dates, next hearing `18-05-2026`, Judge name, and generates downloadable **`.ics` calendar file**.
5. **`real_sc_judgments/`** -> Real public Supreme Court records from **AWS Open Data (CC-BY-4.0)**:
- **2025INSC31** — JIT VINAYAK AROLKAR versus STATE OF GOA & ORS. (05-01-2025, Appeal(s) allowed)
- **2025INSC34** — SANJAY DUTT & ORS. versus THE STATE OF HARYANA & ANR. (01-01-2025, Appeal(s) allowed)
- **2025INSC27** — OMI @ OMKAR RATHORE & ANR. versus THE STATE OF MADHYA PRADESH & ANR. (02-01-2025, Dismissed)

## Live Demo Queries (Copy-Paste into `/` Copilot, Voice, `/predict`, `/tracker`)
- **English (Post-July 2024):** `Someone cheated me of Rs 1,45,000 via UPI on 2025-02-10. Which BNS section applies and how do I file a Zero-FIR under BNSS 173?`
- **Hindi (हिन्दी):** `मेरे साथ 10 फरवरी 2025 को ऑनलाइन UPI फ्रॉड हुआ है, BNS की कौन सी धारा लगेगी और पुलिस FIR दर्ज न करे तो मेरे क्या अधिकार हैं?`
- **Telugu (తెలుగు):** `నా దగ్గర నుండి ఆన్‌లైన్ UPI మోసం ద్వారా రూ. 1,45,000 దోచుకున్నారు. BNS 318 మరియు BNSS 173 ప్రకారం నేను ఏమి చేయాలి?`
- **Tamil (தமிழ்):** `ஆன்லைன் UPI மோசடியில் ரூ.1,45,000 இழந்தேன். BNS பிரிவு 318 மற்றும் Zero-FIR பதிவு செய்வது எப்படி?`
- **Outcome Engine (`/predict`):** Category `Criminal`, Facts: `Criminal appeal challenging conviction for cheating and forgery under IPC 420 / BNS 318 with 3 years custody undergone, seeking bail and sentence modification.`
- **CNR Validator (`/tracker`):** `TSHY010045822025` (Telangana High Court, 2025) or `DLHC010099122024` (Delhi, 2024).
