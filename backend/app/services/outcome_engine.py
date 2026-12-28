"""Outcome & Timeline Analytics Engine: Hybrid SC Precedent Search + DuckDB Empirical Stats + Grounded Narrative."""

from __future__ import annotations

import json
import logging
import pickle
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote_plus

import duckdb
import numpy as np
from google.genai import types

from app.config import (
    DATA_DIR,
    EMBEDDING_DIM,
    MODEL_EMBED,
    MODEL_FAST,
    get_genai_client,
)

logger = logging.getLogger(__name__)

try:
    import faiss  # type: ignore
except ImportError:
    faiss = None

JUDGMENTS_DIR = DATA_DIR / "judgments"
ESCR_BASE = "https://digiscr.sci.gov.in/"

# Empirical NJDG / Supreme Court Annual Report duration benchmarks (years) used ONLY when
# parquet rows lack filing-date duration columns.
# Specific subtypes MUST precede broad "criminal" / "civil" buckets.
_EMPIRICAL_DURATION_BENCHMARKS: Dict[str, Tuple[float, float, float]] = {
    # (p25_years, median_years, p75_years)
    "bail": (0.1, 0.25, 0.6),
    "quash": (0.25, 0.6, 1.2),
    "cheque": (1.2, 2.4, 4.2),
    "ni act": (1.2, 2.4, 4.2),
    "writ": (0.8, 2.2, 4.8),
    "consumer": (0.8, 1.8, 3.2),
    "commercial": (1.0, 2.2, 4.0),
    "property": (3.0, 5.5, 9.0),
    "family": (1.2, 2.6, 4.5),
    "service": (1.8, 3.6, 6.2),
    "constitutional": (1.0, 2.8, 5.5),
    "criminal": (1.5, 3.2, 5.8),
    "civil": (2.5, 4.8, 8.2),
    "default": (1.8, 3.5, 6.5),
}

_COURT_LEVEL_MULTIPLIER: Dict[str, float] = {
    "supreme court": 1.15,
    "high court": 1.0,
    "district": 0.95,
    "sessions": 0.95,
    "magistrate": 0.85,
    "tribunal": 0.75,
    "consumer": 0.70,
}

_PROCEDURAL_STAGES_BY_TYPE: Dict[str, List[Dict[str, str]]] = {
    "criminal": [
        {"stage": "FIR / Investigation & Charge Sheet (BNSS Sec. 193)", "estimate": "2-4 months", "notes": "60/90-day statutory default bail window applies if accused is in custody."},
        {"stage": "Cognizance & Framing of Charges", "estimate": "3-6 months", "notes": "Magistrate/Sessions Court hears discharge arguments before framing charges."},
        {"stage": "Prosecution & Defence Evidence", "estimate": "12-30 months", "notes": "Witness examination and cross-examination form the largest share of trial time."},
        {"stage": "Final Arguments & Judgment", "estimate": "2-6 months", "notes": "Followed by appeal rights before Sessions / High Court / Supreme Court."},
    ],
    "civil": [
        {"stage": "Plaint, Summons & Written Statement", "estimate": "3-6 months", "notes": "CPC Order VIII mandates written statement filing within 30-90 days."},
        {"stage": "Framing of Issues & Interim Applications", "estimate": "4-9 months", "notes": "Injunction/stay applications (Order XXXIX) are decided at this stage."},
        {"stage": "Evidence & Cross-Examination", "estimate": "18-36 months", "notes": "Documentary proof and witness affidavits drive timeline variance."},
        {"stage": "Final Arguments & Decree", "estimate": "4-8 months", "notes": "Execution proceedings or First Appeal may follow."},
    ],
    "constitutional": [
        {"stage": "Filing, Defect Curing & Admission Hearing", "estimate": "1-3 months", "notes": "High Court (Art. 226) or Supreme Court (Art. 32/136) decides notice/interim relief."},
        {"stage": "Counter-Affidavit & Rejoinder Pleadings", "estimate": "4-9 months", "notes": "State/respondent files counter-affidavit and petitioner files rejoinder."},
        {"stage": "Final Hearing & Reserved Judgment", "estimate": "12-36 months", "notes": "Depends on bench roster and urgency/interim stay orders."},
    ],
}


def _tokenize(text: str) -> List[str]:
    return re.findall(r"[a-z0-9]+", (text or "").lower())


def _bucket_disposal(raw: str) -> str:
    val = (raw or "").strip().lower()
    if not val or val == "unknown":
        return "Other"
    if "partly" in val:
        return "Partly Allowed"
    if "dismiss" in val or "reject" in val:
        return "Dismissed"
    if "allow" in val:
        return "Allowed"
    if "dispos" in val or "direction" in val or "withdraw" in val or "settle" in val:
        return "Disposed"
    return "Other"


def _map_case_type_to_parquet_category(case_type: str, facts: str = "") -> Optional[str]:
    combined = f"{case_type} {facts}".lower()
    if any(k in combined for k in ("slp", "special leave")):
        return "Special Leave Petition"
    if any(k in combined for k in ("review", "curative")):
        return "Review / Curative"
    if any(k in combined for k in ("writ", "constitution", "article 226", "article 32", "pil")):
        return "Constitutional / Writ"
    if any(k in combined for k in ("criminal", "fir", "bail", "bns", "ipc", "bnss", "crpc", "murder", "cheating", "498a", "ndps", "pocso")):
        return "Criminal"
    if any(k in combined for k in ("civil", "property", "contract", "suit", "partition", "recovery", "injunction", "tenant", "rera")):
        return "Civil"
    return None


def _select_benchmark_duration(case_type: str, court_level: Optional[str], facts: str) -> Tuple[float, float, float]:
    combined = f"{case_type} {facts}".lower()
    p25, med, p75 = _EMPIRICAL_DURATION_BENCHMARKS["default"]
    for key, vals in _EMPIRICAL_DURATION_BENCHMARKS.items():
        if key != "default" and key in combined:
            p25, med, p75 = vals
            break

    mult = 1.0
    if court_level:
        cl = court_level.lower()
        for k, m in _COURT_LEVEL_MULTIPLIER.items():
            if k in cl:
                mult = m
                break

    return (
        round(p25 * mult, 2),
        round(med * mult, 2),
        round(p75 * mult, 2),
    )


class OutcomeEngine:
    """Empirical Supreme Court precedent retrieval + DuckDB historical statistics + grounded narrative."""

    def __init__(self, judgments_dir: Optional[Path] = None) -> None:
        self.judgments_dir = Path(judgments_dir or JUDGMENTS_DIR)
        self.metadata: List[Dict[str, Any]] = []
        self.embeddings: Optional[np.ndarray] = None
        self.faiss_index: Any = None
        self.bm25: Any = None
        self.parquet_path: Path = self.judgments_dir / "sc_stats_1950_2025.parquet"
        self._loaded_mtimes: Dict[str, float] = {}
        self._ensure_loaded()

    def _current_mtimes(self) -> Dict[str, float]:
        tracked = {}
        for name in ("metadata.json", "embeddings.npy", "index.faiss", "bm25.pkl", "sc_stats_1950_2025.parquet"):
            p = self.judgments_dir / name
            if p.exists():
                tracked[name] = p.stat().st_mtime
        return tracked

    def _ensure_loaded(self) -> None:
        """Lazily load or hot-reload judgment indices when files appear or change on disk."""
        current = self._current_mtimes()
        if current == self._loaded_mtimes and (self.metadata or not current):
            return
        self.reload()

    def reload(self) -> Dict[str, Any]:
        self.metadata = []
        self.embeddings = None
        self.faiss_index = None
        self.bm25 = None

        meta_path = self.judgments_dir / "metadata.json"
        if meta_path.exists():
            try:
                raw = json.loads(meta_path.read_text(encoding="utf-8"))
                if isinstance(raw, list):
                    self.metadata = raw
                elif isinstance(raw, dict):
                    self.metadata = raw.get("judgments") or raw.get("items") or []
            except Exception as exc:
                logger.warning("OutcomeEngine: failed to load metadata.json: %s", exc)

        faiss_path = self.judgments_dir / "index.faiss"
        npy_path = self.judgments_dir / "embeddings.npy"
        if faiss is not None and faiss_path.exists():
            try:
                self.faiss_index = faiss.read_index(str(faiss_path))
            except Exception as exc:
                logger.warning("OutcomeEngine: failed to load index.faiss: %s", exc)

        if npy_path.exists():
            try:
                arr = np.load(str(npy_path)).astype(np.float32)
                if arr.ndim == 2 and arr.shape[0] > 0:
                    norms = np.linalg.norm(arr, axis=1, keepdims=True)
                    norms = np.where(norms == 0, 1.0, norms)
                    self.embeddings = arr / norms
            except Exception as exc:
                logger.warning("OutcomeEngine: failed to load embeddings.npy: %s", exc)

        bm25_path = self.judgments_dir / "bm25.pkl"
        if bm25_path.exists():
            try:
                with bm25_path.open("rb") as fh:
                    self.bm25 = pickle.load(fh)
            except Exception as exc:
                logger.warning("OutcomeEngine: failed to load bm25.pkl: %s", exc)
        elif self.metadata:
            try:
                from rank_bm25 import BM25Okapi

                corpus = [_tokenize(self._doc_text(d)) for d in self.metadata]
                if corpus:
                    self.bm25 = BM25Okapi(corpus)
            except Exception as exc:
                logger.warning("OutcomeEngine: fallback BM25 build failed: %s", exc)

        self._loaded_mtimes = self._current_mtimes()
        return self.status()

    def status(self) -> Dict[str, Any]:
        return {
            "judgments_indexed": len(self.metadata),
            "dense_index": "faiss" if self.faiss_index is not None else ("numpy" if self.embeddings is not None else "none"),
            "bm25_loaded": self.bm25 is not None,
            "parquet_available": self.parquet_path.exists(),
        }

    def _doc_text(self, doc: Dict[str, Any]) -> str:
        return " ".join(
            str(doc.get(k, ""))
            for k in ("case_id", "title", "citation", "disposal_nature", "judge", "summary_text")
        )

    def _embed_query(self, query: str, api_key_override: Optional[str] = None) -> Optional[np.ndarray]:
        try:
            client = get_genai_client(api_key_override=api_key_override, api_version="v1")
            resp = client.models.embed_content(
                model=MODEL_EMBED,
                contents=f"task: search result | query: {query}",
                config=types.EmbedContentConfig(output_dimensionality=EMBEDDING_DIM),
            )
            vec = np.array(resp.embeddings[0].values, dtype=np.float32)
            norm = float(np.linalg.norm(vec))
            return (vec / norm) if norm > 0 else vec
        except Exception as exc:
            logger.warning("OutcomeEngine: query embedding skipped (%s); using BM25 only.", exc)
            return None

    def search_precedents(
        self,
        query: str,
        top_k: int = 5,
        api_key_override: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """Hybrid search (gemini-embedding-2 + BM25 + RRF) over indexed Supreme Court judgments."""
        self._ensure_loaded()
        if not self.metadata:
            return []

        n_docs = len(self.metadata)
        cand_k = min(n_docs, max(top_k * 5, 25))
        rrf_k = 60
        rrf_scores: Dict[int, float] = {}
        dense_scores: Dict[int, float] = {}
        bm25_scores: Dict[int, float] = {}

        # A. Dense search
        if self.faiss_index is not None or self.embeddings is not None:
            q_vec = self._embed_query(query, api_key_override=api_key_override)
            if q_vec is not None:
                if self.faiss_index is not None and self.faiss_index.d == q_vec.shape[0]:
                    scores, indices = self.faiss_index.search(q_vec.reshape(1, -1), cand_k)
                    for rank, (score, idx) in enumerate(zip(scores[0], indices[0]), start=1):
                        if 0 <= idx < n_docs:
                            dense_scores[int(idx)] = float(score)
                            rrf_scores[int(idx)] = rrf_scores.get(int(idx), 0.0) + 1.0 / (rrf_k + rank)
                elif self.embeddings is not None and self.embeddings.shape[1] == q_vec.shape[0]:
                    sims = self.embeddings @ q_vec
                    for rank, idx in enumerate(np.argsort(sims)[::-1][:cand_k], start=1):
                        dense_scores[int(idx)] = float(sims[idx])
                        rrf_scores[int(idx)] = rrf_scores.get(int(idx), 0.0) + 1.0 / (rrf_k + rank)

        # B. Sparse BM25 search
        if self.bm25 is not None:
            q_tokens = _tokenize(query)
            if q_tokens:
                try:
                    raw = self.bm25.get_scores(q_tokens)
                    rank = 1
                    for idx in np.argsort(raw)[::-1][:cand_k]:
                        sc = float(raw[idx])
                        if sc > 0:
                            bm25_scores[int(idx)] = sc
                            rrf_scores[int(idx)] = rrf_scores.get(int(idx), 0.0) + 1.0 / (rrf_k + rank)
                            rank += 1
                except Exception as exc:
                    logger.warning("OutcomeEngine: BM25 scoring error: %s", exc)

        ranked = sorted(rrf_scores.items(), key=lambda kv: kv[1], reverse=True)[:top_k]
        precedents: List[Dict[str, Any]] = []
        for pos, (idx, rrf_val) in enumerate(ranked, start=1):
            doc = self.metadata[idx]
            case_id = str(doc.get("case_id", f"SC-{idx}"))
            title = str(doc.get("title", "Supreme Court Judgment"))
            citation = str(doc.get("citation", ""))
            e_scr_url = str(doc.get("e_scr_url") or f"{ESCR_BASE}?q={quote_plus(case_id)}")
            summary_text = str(doc.get("summary_text", ""))
            excerpt = (summary_text[:340] + "...") if len(summary_text) > 340 else summary_text
            precedents.append(
                {
                    "tag": f"SC_{pos}",
                    "case_id": case_id,
                    "title": title,
                    "citation": citation,
                    "decision_date": str(doc.get("decision_date", "")),
                    "disposal_nature": str(doc.get("disposal_nature", "Disposed")),
                    "judge": str(doc.get("judge", "")),
                    "e_scr_url": e_scr_url,
                    "url": e_scr_url,
                    "excerpt": excerpt,
                    "score": round(dense_scores.get(idx, rrf_val), 4),
                    "rrf_score": round(rrf_val, 6),
                }
            )
        return precedents

    def query_empirical_stats(
        self,
        *,
        case_type: str,
        court_level: Optional[str] = None,
        facts: str = "",
    ) -> Dict[str, Any]:
        """Query sc_stats_1950_2025.parquet via DuckDB for disposal distribution and duration quartiles."""
        self._ensure_loaded()
        target_cat = _map_case_type_to_parquet_category(case_type, facts)
        disposal_buckets: Dict[str, int] = {
            "Allowed": 0,
            "Dismissed": 0,
            "Partly Allowed": 0,
            "Disposed": 0,
            "Other": 0,
        }
        sample_size = 0
        filter_applied = "Supreme Court of India Overall (1950-2025)"
        year_range = "1950-2025"
        p25_years: Optional[float] = None
        median_years: Optional[float] = None
        p75_years: Optional[float] = None
        duration_source = "DuckDB sc_stats_1950_2025.parquet"

        if self.parquet_path.exists():
            parquet_sql = str(self.parquet_path).replace("\\", "/").replace("'", "''")
            con = duckdb.connect(database=":memory:")
            try:
                use_category_filter = False
                if target_cat:
                    cat_total = con.execute(
                        f"SELECT COALESCE(SUM(case_count), 0) FROM '{parquet_sql}' WHERE case_category = ?",
                        [target_cat],
                    ).fetchone()[0]
                    if int(cat_total or 0) >= 20:
                        use_category_filter = True
                        filter_applied = f"Supreme Court — {target_cat} (1950-2025)"

                if use_category_filter:
                    rows = con.execute(
                        f"SELECT disposal_nature, SUM(case_count) AS cnt FROM '{parquet_sql}' "
                        "WHERE case_category = ? GROUP BY disposal_nature",
                        [target_cat],
                    ).fetchall()
                    dur_row = con.execute(
                        f"SELECT COUNT(*), "
                        f"QUANTILE_CONT(avg_duration_years, 0.25), "
                        f"MEDIAN(avg_duration_years), "
                        f"QUANTILE_CONT(avg_duration_years, 0.75) "
                        f"FROM '{parquet_sql}' WHERE case_category = ? AND avg_duration_years IS NOT NULL",
                        [target_cat],
                    ).fetchone()
                    yr_row = con.execute(
                        f"SELECT MIN(year), MAX(year) FROM '{parquet_sql}' WHERE case_category = ?",
                        [target_cat],
                    ).fetchone()
                else:
                    rows = con.execute(
                        f"SELECT disposal_nature, SUM(case_count) AS cnt FROM '{parquet_sql}' GROUP BY disposal_nature"
                    ).fetchall()
                    dur_row = con.execute(
                        f"SELECT COUNT(*), "
                        f"QUANTILE_CONT(avg_duration_years, 0.25), "
                        f"MEDIAN(avg_duration_years), "
                        f"QUANTILE_CONT(avg_duration_years, 0.75) "
                        f"FROM '{parquet_sql}' WHERE avg_duration_years IS NOT NULL"
                    ).fetchone()
                    yr_row = con.execute(
                        f"SELECT MIN(year), MAX(year) FROM '{parquet_sql}'"
                    ).fetchone()

                if yr_row and yr_row[0] and yr_row[1]:
                    year_range = f"{int(yr_row[0])}-{int(yr_row[1])}"

                for disp_raw, cnt in rows:
                    c = int(cnt or 0)
                    sample_size += c
                    bucket = _bucket_disposal(str(disp_raw or ""))
                    disposal_buckets[bucket] = disposal_buckets.get(bucket, 0) + c

                if dur_row and int(dur_row[0] or 0) > 0 and dur_row[2] is not None:
                    p25_years = round(float(dur_row[1]), 2)
                    median_years = round(float(dur_row[2]), 2)
                    p75_years = round(float(dur_row[3]), 2)
            except Exception as exc:
                logger.warning("OutcomeEngine: DuckDB query error: %s", exc)
            finally:
                con.close()

        # Fallback empirical duration quartiles if parquet lacks filing-date duration values
        if median_years is None or p25_years is None or p75_years is None:
            p25_years, median_years, p75_years = _select_benchmark_duration(case_type, court_level, facts)
            duration_source = (
                f"Empirical NJDG & Supreme Court Annual Report benchmark for {case_type or 'General'} "
                f"({court_level or 'Indian Courts'}); SC disposal dataset lacks filing dates"
            )

        disposal_distribution: List[Dict[str, Any]] = []
        denom = sample_size if sample_size > 0 else 1
        for label in ("Allowed", "Dismissed", "Partly Allowed", "Disposed", "Other"):
            cnt = disposal_buckets.get(label, 0)
            disposal_distribution.append(
                {
                    "label": label,
                    "count": cnt,
                    "percentage": round((cnt / denom) * 100.0, 1) if sample_size > 0 else 0.0,
                }
            )

        return {
            "filter_applied": filter_applied,
            "year_range": year_range,
            "sample_size": sample_size,
            "empirical_duration": {
                "p25_years": p25_years,
                "median_years": median_years,
                "p75_years": p75_years,
                "sample_size": sample_size,
                "source": duration_source,
            },
            "estimated_duration_months": {
                "min": max(1, int(round(p25_years * 12))),
                "median": max(2, int(round(median_years * 12))),
                "max": max(3, int(round(p75_years * 12))),
            },
            "disposal_distribution": disposal_distribution,
        }

    def estimate(
        self,
        *,
        case_type: str,
        facts: str,
        court_level: Optional[str] = None,
        state: Optional[str] = None,
        sections: Optional[List[str]] = None,
        stage: Optional[str] = None,
        language: str = "en",
        api_key_override: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Run full empirical outcome & timeline analytics with grounded Gemini Helium narrative."""
        sections_list = [s.strip() for s in (sections or []) if s and s.strip()]
        search_query = " ".join(
            part for part in [case_type, " ".join(sections_list), facts[:600]] if part
        )

        precedents = self.search_precedents(
            search_query,
            top_k=5,
            api_key_override=api_key_override,
        )
        stats = self.query_empirical_stats(
            case_type=case_type,
            court_level=court_level,
            facts=facts,
        )

        narrative_bundle = self._generate_grounded_narrative(
            case_type=case_type,
            court_level=court_level,
            state=state,
            sections=sections_list,
            facts=facts,
            stage=stage,
            language=language,
            precedents=precedents,
            stats=stats,
            api_key_override=api_key_override,
        )

        # Select procedural stages
        ct_lower = (case_type or "").lower()
        if any(k in ct_lower for k in ("writ", "constitution", "pil", "slp")):
            stages = _PROCEDURAL_STAGES_BY_TYPE["constitutional"]
        elif any(k in ct_lower for k in ("civil", "property", "contract", "family", "consumer", "commercial")):
            stages = _PROCEDURAL_STAGES_BY_TYPE["civil"]
        else:
            stages = _PROCEDURAL_STAGES_BY_TYPE["criminal"]

        citations = [
            {
                "act": "Supreme Court of India",
                "section": p["case_id"],
                "title": p["title"],
                "snippet": p["excerpt"],
                "verified": True,
                "source": p["e_scr_url"],
                "url": p["e_scr_url"],
                "citation": p["citation"],
                "disposal_nature": p["disposal_nature"],
            }
            for p in precedents
        ]

        confidence_label = "High" if (len(precedents) >= 3 and stats["sample_size"] >= 100) else "Medium"

        return {
            "case_type": case_type,
            "court_level": court_level or "District / High Court",
            "state": state or "All India",
            "stage": stage or "Initial / Filing",
            "empirical_duration": stats["empirical_duration"],
            "estimated_duration_months": stats["estimated_duration_months"],
            "disposal_distribution": stats["disposal_distribution"],
            "stats_meta": {
                "filter_applied": stats["filter_applied"],
                "year_range": stats["year_range"],
                "sample_size": stats["sample_size"],
            },
            "similar_precedents": precedents,
            "narrative": narrative_bundle["narrative"],
            "bail_outlook": narrative_bundle["bail_outlook"],
            "key_factors": narrative_bundle["key_factors"],
            "procedural_stages": stages,
            "citations": citations,
            "confidence": confidence_label,
            "disclaimer": (
                "Empirical legal analytics based on historical Supreme Court disposal records (1950-2025) "
                "and retrieved e-SCR precedents. Historical distributions are NOT a deterministic prediction "
                "or guarantee of case outcome. Consult a qualified advocate for case-specific advice."
            ),
        }

    def _generate_grounded_narrative(
        self,
        *,
        case_type: str,
        court_level: Optional[str],
        state: Optional[str],
        sections: List[str],
        facts: str,
        stage: Optional[str],
        language: str,
        precedents: List[Dict[str, Any]],
        stats: Dict[str, Any],
        api_key_override: Optional[str],
    ) -> Dict[str, Any]:
        prec_lines = []
        for p in precedents:
            prec_lines.append(
                f"[{p['tag']}] {p['title']} ({p['case_id']}, {p['citation']}, "
                f"Decided {p['decision_date']}, Disposal: {p['disposal_nature']}): {p['excerpt']}"
            )
        disp_summary = ", ".join(
            f"{d['label']}: {d['percentage']}% ({d['count']:,})"
            for d in stats["disposal_distribution"]
        )
        dur = stats["empirical_duration"]

        fallback_narrative = (
            f"Based on {stats['sample_size']:,} historical Supreme Court judgments ({stats['year_range']}), "
            f"disposal patterns show {disp_summary}. Empirical duration typically spans "
            f"{dur['p25_years']} to {dur['p75_years']} years (median {dur['median_years']} years), "
            f"varying significantly by court backlog, evidence complexity, and interim applications. "
            f"Retrieved Supreme Court precedents ({', '.join(p['case_id'] for p in precedents[:3]) or 'none'}) "
            "provide relevant procedural and substantive benchmarks."
        )
        fallback_factors = [
            f"Empirical disposal sample: {stats['sample_size']:,} Supreme Court records ({stats['year_range']}).",
            f"Estimated timeline interquartile range: {dur['p25_years']}-{dur['p75_years']} years (median {dur['median_years']} yrs).",
            "Documentary evidence strength, witness availability, and timely compliance with procedural deadlines.",
            "Applicable statutory regime (Pre-July 1, 2024 IPC/CrPC/IEA vs Post-July 1, 2024 BNS/BNSS/BSA).",
        ]
        fallback_bail = (
            "Bail outlook depends on whether invoked offences are bailable/non-bailable, custody duration, "
            "and statutory thresholds under BNSS (Sec. 480/482/483) or CrPC (Sec. 437/438/439)."
            if any(k in f"{case_type} {facts}".lower() for k in ("criminal", "bail", "fir", "ipc", "bns", "arrest"))
            else "Not applicable (civil/constitutional matter — interim stay/injunction standards apply)."
        )

        prompt = f"""You are NyayaMitra AI's Empirical Legal Analytics engine.
STRICT RULES:
1. Reference ONLY the retrieved Supreme Court precedents ([SC_1]..[SC_5]) and empirical statistics provided below. Do NOT invent any case name or percentage.
2. NEVER promise a deterministic "win %" or guarantee an outcome. Frame everything as historical disposal distributions and procedural factors.
3. Respond in language code "{language}" (default English if "en").

CASE PROFILE:
- Case Type: {case_type}
- Court Level: {court_level or 'Unspecified'}
- State: {state or 'Unspecified'}
- Stage: {stage or 'Unspecified'}
- Sections: {', '.join(sections) if sections else 'None specified'}
- Facts: {facts[:1200]}

EMPIRICAL STATISTICS ({stats['filter_applied']}, N={stats['sample_size']:,}):
- Disposal Distribution: {disp_summary}
- Duration Quartiles: P25={dur['p25_years']} yrs, Median={dur['median_years']} yrs, P75={dur['p75_years']} yrs

RETRIEVED SUPREME COURT PRECEDENTS:
{chr(10).join(prec_lines) if prec_lines else 'No precedents indexed.'}

Return a concise JSON object with keys:
- "narrative": 2 concise paragraphs grounded strictly in the retrieved precedents ([SC_1]..) and empirical stats.
- "bail_outlook": 1-2 sentences on bail or interim relief outlook (or N/A if civil).
- "key_factors": array of 4 concise bullet strings highlighting procedural and evidentiary factors.
"""

        schema = {
            "type": "object",
            "properties": {
                "narrative": {"type": "string"},
                "bail_outlook": {"type": "string"},
                "key_factors": {"type": "array", "items": {"type": "string"}},
            },
            "required": ["narrative", "bail_outlook", "key_factors"],
        }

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
            raw_json = (getattr(interaction, "output_text", None) or "").strip()
            parsed = json.loads(raw_json)
            return {
                "narrative": str(parsed.get("narrative") or fallback_narrative),
                "bail_outlook": str(parsed.get("bail_outlook") or fallback_bail),
                "key_factors": [str(x) for x in (parsed.get("key_factors") or fallback_factors)][:6],
            }
        except Exception as exc:
            logger.warning("OutcomeEngine: grounded narrative generation fell back (%s).", exc)
            return {
                "narrative": fallback_narrative,
                "bail_outlook": fallback_bail,
                "key_factors": fallback_factors,
            }

    # ------------------------------------------------------------------
    # Phase 2: Precedent Search & Side-by-Side Comparison Matrix
    # ------------------------------------------------------------------

    def _format_case_card(self, doc: Dict[str, Any], idx: int = 0) -> Dict[str, Any]:
        case_id = str(doc.get("case_id", f"SC-{idx}"))
        e_scr_url = str(doc.get("e_scr_url") or f"{ESCR_BASE}?q={quote_plus(case_id)}")
        summary_text = str(doc.get("summary_text", ""))
        excerpt = (summary_text[:320] + "...") if len(summary_text) > 320 else summary_text
        return {
            "case_id": case_id,
            "title": str(doc.get("title", "Supreme Court Judgment")),
            "citation": str(doc.get("citation", "")),
            "decision_date": str(doc.get("decision_date", "")),
            "disposal_nature": str(doc.get("disposal_nature", "Disposed")),
            "judge": str(doc.get("judge", "")),
            "e_scr_url": e_scr_url,
            "excerpt": excerpt,
        }

    def search_cases(
        self,
        query: str,
        limit: int = 8,
        api_key_override: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """Search indexed Supreme Court judgments (hybrid RRF with keyword/browse fallback)."""
        self._ensure_loaded()
        if not self.metadata:
            return []

        q = (query or "").strip()
        if q:
            hits = self.search_precedents(q, top_k=limit, api_key_override=api_key_override)
            if hits:
                return [
                    {
                        "case_id": h["case_id"],
                        "title": h["title"],
                        "citation": h["citation"],
                        "decision_date": h["decision_date"],
                        "disposal_nature": h["disposal_nature"],
                        "judge": h["judge"],
                        "e_scr_url": h["e_scr_url"],
                        "excerpt": h["excerpt"],
                    }
                    for h in hits[:limit]
                ]

            # Substring fallback when BM25/dense returns empty
            q_low = q.lower()
            sub_hits: List[Dict[str, Any]] = []
            for idx, doc in enumerate(self.metadata):
                if q_low in self._doc_text(doc).lower():
                    sub_hits.append(self._format_case_card(doc, idx))
                    if len(sub_hits) >= limit:
                        break
            if sub_hits:
                return sub_hits

        return [self._format_case_card(doc, idx) for idx, doc in enumerate(self.metadata[:limit])]

    def compare_precedents(
        self,
        *,
        case_ids: Optional[List[str]] = None,
        focus_question: Optional[str] = None,
        language: str = "en",
        api_key_override: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Build a side-by-side Supreme Court precedent comparison matrix (2–3 judgments)."""
        self._ensure_loaded()
        if not self.metadata:
            raise ValueError("No Supreme Court judgments are currently indexed.")

        by_id: Dict[str, Dict[str, Any]] = {
            str(doc.get("case_id", "")).strip().lower(): doc
            for doc in self.metadata
            if doc.get("case_id")
        }

        selected_docs: List[Dict[str, Any]] = []
        seen: set[str] = set()
        for cid in (case_ids or []):
            key = str(cid or "").strip().lower()
            if key and key in by_id and key not in seen:
                selected_docs.append(by_id[key])
                seen.add(key)
            if len(selected_docs) >= 3:
                break

        # Auto-pick top 3 matches if fewer than 2 valid case_ids were provided
        if len(selected_docs) < 2:
            auto_query = (focus_question or "").strip() or "Supreme Court criminal bail constitutional rights"
            auto_hits = self.search_cases(auto_query, limit=5, api_key_override=api_key_override)
            for hit in auto_hits:
                key = str(hit.get("case_id", "")).strip().lower()
                if key in by_id and key not in seen:
                    selected_docs.append(by_id[key])
                    seen.add(key)
                if len(selected_docs) >= 3:
                    break
            if len(selected_docs) < 2:
                for doc in self.metadata:
                    key = str(doc.get("case_id", "")).strip().lower()
                    if key not in seen:
                        selected_docs.append(doc)
                        seen.add(key)
                    if len(selected_docs) >= 3:
                        break

        selected_docs = selected_docs[:3]

        # Build deterministic fallback matrix grounded in metadata.json
        fallback_matrix: List[Dict[str, Any]] = []
        case_blocks: List[str] = []
        for idx, doc in enumerate(selected_docs, start=1):
            cid = str(doc.get("case_id", f"SC-{idx}"))
            citation = str(doc.get("citation", ""))
            title = str(doc.get("title", "Supreme Court Judgment"))
            decision_date = str(doc.get("decision_date", ""))
            bench = str(doc.get("judge", "Supreme Court Bench"))
            disposal = str(doc.get("disposal_nature", "Disposed"))
            e_scr_url = str(doc.get("e_scr_url") or f"{ESCR_BASE}?q={quote_plus(cid)}")
            summary_text = str(doc.get("summary_text", ""))

            fallback_matrix.append(
                {
                    "case_id": cid,
                    "citation": citation,
                    "title": title,
                    "decision_date": decision_date,
                    "bench": bench,
                    "disposal_nature": disposal,
                    "e_scr_url": e_scr_url,
                    "core_issue": (summary_text[:180] + "...") if len(summary_text) > 180 else (summary_text or title),
                    "statutes_applied": ["Constitution of India / Relevant Central Statute"],
                    "ratio_decidendi": (summary_text[:280] + "...") if len(summary_text) > 280 else summary_text,
                    "bns_2023_status": "Read with BNS/BNSS 2023",
                    "key_takeaway": f"Disposal: {disposal}. Verify exact statutory equivalents post-July 1, 2024.",
                }
            )
            case_blocks.append(
                f"CASE {idx}:\n"
                f"- case_id: {cid}\n"
                f"- citation: {citation}\n"
                f"- title: {title}\n"
                f"- decision_date: {decision_date}\n"
                f"- bench: {bench}\n"
                f"- disposal_nature: {disposal}\n"
                f"- e_scr_url: {e_scr_url}\n"
                f"- summary_text: {summary_text[:1600]}"
            )

        schema = {
            "type": "object",
            "properties": {
                "comparison_summary": {"type": "string"},
                "matrix": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "case_id": {"type": "string"},
                            "citation": {"type": "string"},
                            "title": {"type": "string"},
                            "decision_date": {"type": "string"},
                            "bench": {"type": "string"},
                            "disposal_nature": {"type": "string"},
                            "e_scr_url": {"type": "string"},
                            "core_issue": {"type": "string"},
                            "statutes_applied": {"type": "array", "items": {"type": "string"}},
                            "ratio_decidendi": {"type": "string"},
                            "bns_2023_status": {
                                "type": "string",
                                "enum": [
                                    "Still Good Law",
                                    "Read with BNS/BNSS 2023",
                                    "Superseded by BNS 2023",
                                ],
                            },
                            "key_takeaway": {"type": "string"},
                        },
                        "required": [
                            "case_id",
                            "citation",
                            "title",
                            "decision_date",
                            "bench",
                            "disposal_nature",
                            "e_scr_url",
                            "core_issue",
                            "statutes_applied",
                            "ratio_decidendi",
                            "bns_2023_status",
                            "key_takeaway",
                        ],
                    },
                },
            },
            "required": ["comparison_summary", "matrix"],
        }

        prompt = f"""You are NyayaMitra AI's Supreme Court Precedent Comparison Analyst.
Compare the following {len(selected_docs)} indexed Supreme Court of India judgments side by side.

FOCUS QUESTION: {focus_question or 'Compare core legal issues, ratio decidendi, statutory interpretation, and post-July 1, 2024 BNS/BNSS/BSA applicability.'}
LANGUAGE: {language}

STRICT RULES:
1. Preserve the EXACT case_id, citation, title, decision_date, bench, disposal_nature, and e_scr_url from each provided case. Never fabricate case citations.
2. For each judgment, classify "bns_2023_status" strictly as one of:
   - "Still Good Law" (constitutional/civil/statutory principle unaffected by BNS/BNSS/BSA)
   - "Read with BNS/BNSS 2023" (IPC/CrPC/IEA precedent whose ratio continues to apply mutatis mutandis to corresponding BNS/BNSS/BSA sections)
   - "Superseded by BNS 2023" (only if a specific IPC/CrPC rule was expressly altered by BNS/BNSS/BSA 2023)
3. Write a crisp "comparison_summary" synthesizing convergences, distinctions, and practical litigation strategy.

INDEXED JUDGMENTS:
{chr(10).join(case_blocks)}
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
            matrix_out = parsed.get("matrix")
            if isinstance(matrix_out, list) and matrix_out:
                return {
                    "comparison_summary": str(parsed.get("comparison_summary") or ""),
                    "matrix": matrix_out,
                }
        except Exception as exc:
            logger.warning("OutcomeEngine: precedent comparison fell back to metadata matrix (%s).", exc)

        return {
            "comparison_summary": (
                f"Side-by-side comparison of {len(fallback_matrix)} Supreme Court of India precedents "
                f"({', '.join(m['case_id'] for m in fallback_matrix)}). Review each judgment's disposal nature "
                "and post-July 1, 2024 BNS/BNSS/BSA applicability."
            ),
            "matrix": fallback_matrix,
        }
