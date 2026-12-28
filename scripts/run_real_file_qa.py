"""Runs every file in test_samples/ and multilingual queries through the live
NyayaMitra AI FastAPI + Gemini 4 backend, saving full results + latencies for QA swarm review."""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.main import app  # noqa: E402

OUT_FILE = Path(r"C:\Users\saiva\.gemini\antigravity\brain\eae48a32-c10c-4f71-8ca4-79fee2dde650\scratch\qa_run_results.json")
OUT_FILE.parent.mkdir(parents=True, exist_ok=True)
SAMPLES = ROOT / "test_samples"

client = TestClient(app)
results: dict = {"tests": []}


def record(name: str, t0: float, status: int, payload: dict | str, extra: dict | None = None):
    elapsed_ms = round((time.perf_counter() - t0) * 1000)
    entry = {
        "test": name,
        "status": status,
        "latency_ms": elapsed_ms,
        "response": payload,
    }
    if extra:
        entry["extra"] = extra
    results["tests"].append(entry)
    print(f"[{status}] {name} ({elapsed_ms} ms)")


# 1. FIR Scan PNG (Post-July 2024 BNS/BNSS + DPDP PII redaction + Hindi output)
t0 = time.perf_counter()
png_path = SAMPLES / "sample_fir_post_2024_bns_scan.png"
with png_path.open("rb") as f:
    r = client.post(
        "/api/fir/analyze",
        headers={"X-User-Id": "qa-citizen-1"},
        files={"file": (png_path.name, f, "image/png")},
        data={"language": "hi", "redact_pii": "true"},
    )
d_fir_bns = r.json() if r.headers.get("content-type", "").startswith("application/json") else r.text
record("fir_scan_post_2024_bns_png_hi", t0, r.status_code, d_fir_bns)

# 2. Generate Bilingual Hindi PDF from the live FIR analysis
if r.status_code == 200 and isinstance(d_fir_bns, dict):
    t0 = time.perf_counter()
    r_pdf = client.post("/api/fir/pdf", json={**d_fir_bns, "language": "hi"})
    record(
        "fir_bilingual_pdf_hi",
        t0,
        r_pdf.status_code,
        {"bytes": len(r_pdf.content), "is_pdf": r_pdf.content.startswith(b"%PDF-"), "content_type": r_pdf.headers.get("content-type")},
    )

# 3. Pre-July 2024 FIR PDF (Dual-Regime IPC 420 / CrPC 154 test)
t0 = time.perf_counter()
pre_pdf = SAMPLES / "sample_fir_pre_2024_ipc_420.pdf"
with pre_pdf.open("rb") as f:
    r = client.post(
        "/api/fir/analyze",
        headers={"X-User-Id": "qa-citizen-1"},
        files={"file": (pre_pdf.name, f, "application/pdf")},
        data={"language": "en", "redact_pii": "true"},
    )
record("fir_pre_2024_ipc_420_pdf_en", t0, r.status_code, r.json() if "json" in r.headers.get("content-type", "") else r.text)

# 4. Section 138 Cheque Bounce Legal Notice PDF (Telugu output)
t0 = time.perf_counter()
notice_pdf = SAMPLES / "sample_legal_notice_sec138_cheque_bounce.pdf"
with notice_pdf.open("rb") as f:
    r = client.post(
        "/api/fir/analyze",
        headers={"X-User-Id": "qa-citizen-1"},
        files={"file": (notice_pdf.name, f, "application/pdf")},
        data={"language": "te", "redact_pii": "false"},
    )
record("legal_notice_sec138_pdf_te", t0, r.status_code, r.json() if "json" in r.headers.get("content-type", "") else r.text)

# 5. Court Order PDF -> /api/tracker/order-timeline + .ics calendar extraction
t0 = time.perf_counter()
order_pdf = SAMPLES / "sample_court_order_timeline.pdf"
with order_pdf.open("rb") as f:
    r = client.post(
        "/api/tracker/order-timeline",
        headers={"X-User-Id": "qa-citizen-1"},
        files={"file": (order_pdf.name, f, "application/pdf")},
    )
record("tracker_court_order_timeline_pdf", t0, r.status_code, r.json() if "json" in r.headers.get("content-type", "") else r.text)

# 6. CNR Validation
t0 = time.perf_counter()
r = client.post("/api/tracker/cnr", json={"cnr": "TSHY010045822025"})
record("tracker_cnr_validation", t0, r.status_code, r.json())

# 7. Multilingual Chat Copilot (Telugu UPI fraud query)
t0 = time.perf_counter()
r = client.post(
    "/api/chat",
    headers={"X-User-Id": "qa-citizen-1"},
    json={
        "message": "నా దగ్గర నుండి 10 ఫిబ్రవరి 2025న ఆన్‌లైన్ UPI మోసం ద్వారా రూ. 1,45,000 దోచుకున్నారు. BNS 318 మరియు BNSS 173 ప్రకారం నేను ఏమి చేయాలి?",
        "language": "te",
        "model": "gemini-helium",
        "stream": False,
    },
)
record("chat_copilot_telugu_upi_fraud", t0, r.status_code, r.json() if "json" in r.headers.get("content-type", "") else r.text)

# 8. Outcome & Duration Engine using real 2025 SC record facts
t0 = time.perf_counter()
r = client.post(
    "/api/outcome/estimate",
    json={
        "case_type": "Criminal",
        "court_level": "High Court",
        "state": "Telangana",
        "sections": ["BNS 318(4)", "IPC 420"],
        "facts": "Criminal petition seeking quashing / anticipatory bail in a Rs 1.45 lakh UPI cheating FIR where accused has cooperated with Section 35(3) BNSS notice.",
        "language": "en",
    },
)
record("outcome_estimate_criminal_bail", t0, r.status_code, r.json() if "json" in r.headers.get("content-type", "") else r.text)

# 9. Live Voice Token (Tamil)
t0 = time.perf_counter()
r = client.post("/api/voice/live-token", json={"language": "ta"})
d_v = r.json() if "json" in r.headers.get("content-type", "") else r.text
if isinstance(d_v, dict) and d_v.get("token"):
    d_v = {**d_v, "token": f"<REDACTED_TOKEN len={len(str(d_v['token']))}>"}
record("voice_live_token_tamil", t0, r.status_code, d_v)

OUT_FILE.write_text(json.dumps(results, indent=2, ensure_ascii=False), encoding="utf-8")
print(f"\nSaved full QA harness results ({len(results['tests'])} tests) -> {OUT_FILE}")
