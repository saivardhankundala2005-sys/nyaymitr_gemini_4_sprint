"""Benchmarks NyayaMitra AI HybridRAGEngine recall@5 & MRR across 8 hard English & Indic legal queries."""

from __future__ import annotations

import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.services.hybrid_rag import HybridRAGEngine  # noqa: E402

TESTS = [
    ("IPC 420 -> BNS 318", "IPC 420 cheating online fraud", ("BNS", "318")),
    ("Zero FIR (Hindi)", "पुलिस गलत अधिकार क्षेत्र बताकर FIR दर्ज करने से मना कर रही है", ("BNSS", "173")),
    ("UPI Fraud (Telugu)", "ఆన్‌లైన్ UPI మోసం ద్వారా డబ్బు పోయింది ఏ BNS సెక్షన్ వర్తిస్తుంది", ("BNS", "318")),
    ("Anticipatory Bail CrPC 438 -> BNSS 482", "How to apply for anticipatory bail under CrPC 438?", ("BNSS", "482")),
    ("Electronic Evidence 65B -> BSA 63", "Is WhatsApp screenshot admissible without 65B certificate?", ("BSA", "63")),
    ("Default Bail 60/90d -> BNSS 187", "Police did not file chargesheet within 60 days default bail", ("BNSS", "187")),
    ("Murder IPC 302 -> BNS 103", "Punishment for murder IPC 302", ("BNS", "103")),
    ("Arrest Rights -> COI Art 22", "Fundamental rights during police arrest Article 21 and 22", ("COI", "22")),
]


def main():
    rag = HybridRAGEngine()
    hits_at_1 = 0
    hits_at_5 = 0
    sc_total = 0
    total_ms = 0

    for label, query, (exp_act, exp_sec) in TESTS:
        t0 = time.perf_counter()
        chunks = rag.retrieve(query, top_k=5)
        ms = round((time.perf_counter() - t0) * 1000)
        total_ms += ms

        rank_hit = None
        for idx, c in enumerate(chunks, start=1):
            act = str(c.get("act", "")).upper()
            sec = str(c.get("section", "")).upper()
            txt = str(c.get("text", "")).upper()
            if exp_act in act and (sec.startswith(exp_sec) or f"SECTION {exp_sec}" in txt or f"ARTICLE {exp_sec}" in txt or f"\n{exp_sec}." in txt):
                rank_hit = idx
                break
        if rank_hit == 1:
            hits_at_1 += 1
        if rank_hit is not None:
            hits_at_5 += 1

        sc_hits = [c for c in chunks if c.get("source_type") == "judgment" or c.get("act") == "SC"]
        sc_total += len(sc_hits)

        summary = " | ".join(
            f"{c.get('act')} {c.get('section')} (rr={c.get('rerank_score', 0):.2f}, d={c.get('dense_score', 0):.2f}, b={c.get('bm25_score', 0):.1f})"
            for c in chunks[:5]
        )
        print(f"[{'HIT@'+str(rank_hit) if rank_hit else 'MISS':5s}] {label:38s} ({ms:4d}ms) -> {summary}")

    print(f"\nSUMMARY: Hit@1 = {hits_at_1}/{len(TESTS)} | Hit@5 = {hits_at_5}/{len(TESTS)} | SC Judgments Retrieved = {sc_total} | Avg Latency = {total_ms//len(TESTS)} ms")


if __name__ == "__main__":
    main()
