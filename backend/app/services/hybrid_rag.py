"""Hybrid RAG Engine v2: Crosswalk-Aware Query Expansion + gemini-3.5-flash-lite Rewriter +
gemini-embedding-2 + BM25 + Safe Exact Section Boost + RRF + gemini-decision-2 Calibrated Reranker +
Dual-Corpus Retrieval (Bare Acts + Supreme Court Judgments) + July 1, 2024 Crosswalk + Citation Verifier."""

from __future__ import annotations

from collections import OrderedDict
import json
import logging
import pickle
import re
from datetime import date
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple
from urllib.parse import quote_plus

import numpy as np
from google.genai import types

from app.config import (
    COSINE_FLOOR,
    CROSSWALK_PATH,
    DATA_DIR,
    EMBEDDING_DIM,
    MODEL_DECISION,
    MODEL_EMBED,
    STATUTES_DIR,
    get_genai_client,
)

logger = logging.getLogger(__name__)

# Optional FAISS support (falls back cleanly to NumPy cosine dot-product on Windows/Python 3.14)
try:
    import faiss  # type: ignore
except ImportError:
    faiss = None

CRIMINAL_REFORM_CUTOFF = date(2024, 7, 1)
JUDGMENTS_DIR = DATA_DIR / "judgments"
MODEL_REWRITER = "gemini-3.5-flash-lite"
_REWRITE_CACHE_MAX = 256

_LEGACY_CODES = frozenset({"IPC", "CRPC", "IEA"})
_NEW_CODES = frozenset({"BNS", "BNSS", "BSA", "COI"})

# Bounded-proximity regexes for Indian legal code + section extraction
_CODE_NAMES = r"(?:IPC|BNS|Cr\.?P\.?C\.?|BNSS|IEA|BSA|COI|IT\s+Act|NDPS|POCSO|NI\s+Act|CPC|Constitution)"
_SECTION_NEAR_CODE_BEFORE = re.compile(
    rf"\b(?P<code>{_CODE_NAMES})\b[^\n.,;:]{{0,24}}?(?:Section|Sec\.?|S\.?|Art\.?|Article)?\s*(?P<section>\d{{1,4}}[A-Za-z]?(?:\(\d+\))?)\b",
    re.IGNORECASE,
)
_SECTION_NEAR_CODE_AFTER = re.compile(
    rf"\b(?:Section|Sec\.?|S\.?|Art\.?|Article)\s*(?P<section>\d{{1,4}}[A-Za-z]?(?:\(\d+\))?)\b[^\n.,;:]{{0,24}}?\b(?P<code>{_CODE_NAMES})\b",
    re.IGNORECASE,
)
_ARTICLE_RE = re.compile(
    r"\b(?:Article|Art\.?)\s*(\d{1,3}[A-Za-z]?)(?:\s*(?:and|&|,)\s*(\d{1,3}[A-Za-z]?))?\b",
    re.IGNORECASE,
)
_GENERIC_SECTION_RE = re.compile(
    r"\b(?:Section|Sec\.?|S\.?)\s*(\d{1,4}[A-Za-z]?)\b",
    re.IGNORECASE,
)
_STANDALONE_65B_RE = re.compile(r"\b65B\b", re.IGNORECASE)
_SOURCE_TAG_RE = re.compile(r"\[(SOURCE|SC)_(\d+)\]")

# Gazette noise scrubbing patterns
_GAZETTE_UNDERSCORES_RE = re.compile(r"_{4,}")
_GAZETTE_HEADER_RE = re.compile(
    r"(?im)^[^\n]*THE\s+GAZETTE\s+OF\s+INDIA\s+EXTRAORDINARY[^\n]*$"
)
_GAZETTE_INLINE_RE = re.compile(
    r"(?i)\bTHE\s+GAZETTE\s+OF\s+INDIA\s+EXTRAORDINARY\b"
)
_EXCESS_NEWLINES_RE = re.compile(r"\n{3,}")

# Date parsing patterns for July 1, 2024 Dual-Regime Detector
_ISO_DATE_RE = re.compile(r"\b(20\d{2}|19\d{2})-(0?[1-9]|1[0-2])-(0?[1-9]|[12]\d|3[01])\b")
_DMY_DATE_RE = re.compile(r"\b(0?[1-9]|[12]\d|3[01])[/\-.](0?[1-9]|1[0-2])[/\-.](20\d{2}|19\d{2})\b")
_MONTH_MAP = {
    "jan": 1, "january": 1, "feb": 2, "february": 2, "mar": 3, "march": 3,
    "apr": 4, "april": 4, "may": 5, "jun": 6, "june": 6, "jul": 7, "july": 7,
    "aug": 8, "august": 8, "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10, "nov": 11, "november": 11, "dec": 12, "december": 12,
}
_TEXT_DATE_RE = re.compile(
    r"\b(?:(0?[1-9]|[12]\d|3[01])(?:st|nd|rd|th)?\s+)?(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+(0?[1-9]|[12]\d|3[01])(?:st|nd|rd|th)?)?,?\s+(19\d{2}|20\d{2})\b",
    re.IGNORECASE,
)
_YEAR_CONTEXT_RE = re.compile(r"\b(?:in|dated|on|from|since|year)\s+(20\d{2}|19\d{2})\b", re.IGNORECASE)

INDIA_CODE_BASE = "https://www.indiacode.nic.in/handle/123456789/1362/simple-search?query="
ESCR_BASE = "https://digiscr.sci.gov.in/"


def _normalize_code(raw: str) -> str:
    cleaned = re.sub(r"[\.\s]+", "", raw.upper())
    if cleaned == "CRPC":
        return "CrPC"
    if cleaned in ("CONSTITUTION", "COI"):
        return "COI"
    if cleaned in ("IPC", "BNS", "BNSS", "IEA", "BSA", "CPC", "NDPS", "POCSO"):
        return cleaned
    if cleaned == "ITACT":
        return "IT Act"
    if cleaned == "NIACT":
        return "NI Act"
    return raw.strip()


def _base_section(sec: str) -> str:
    """Normalize subsection parens, e.g. '318(4)' -> '318'."""
    s = (sec or "").strip().upper()
    return re.sub(r"\(.*?\)", "", s).strip()


def _doc_section_tokens(doc_sec: str) -> Set[str]:
    """Split comma/slash-separated section strings like '102, 103, 105' into normalized tokens."""
    tokens: Set[str] = set()
    if not doc_sec:
        return tokens
    for part in re.split(r"[,;/]+", doc_sec):
        p = part.strip().upper()
        if not p:
            continue
        tokens.add(p)
        base = _base_section(p)
        if base:
            tokens.add(base)
    return tokens


def _clean_gazette_text(text: str) -> str:
    """Strip Gazette of India boilerplate, underscore rules, and excess blank lines."""
    if not text:
        return ""
    cleaned = _GAZETTE_UNDERSCORES_RE.sub("", text)
    cleaned = _GAZETTE_HEADER_RE.sub("", cleaned)
    cleaned = _GAZETTE_INLINE_RE.sub("", cleaned)
    cleaned = "\n".join(line.rstrip() for line in cleaned.splitlines())
    cleaned = _EXCESS_NEWLINES_RE.sub("\n\n", cleaned)
    return cleaned.strip()


def _is_toc_like_chunk(doc: Dict[str, Any]) -> bool:
    """Heuristic: detect Table-of-Contents / Contents index chunks (e.g. COI pages 4-10)."""
    sec = _doc_section(doc)
    parts = [p.strip() for p in sec.split(",") if p.strip()]
    if len(parts) >= 4:
        return True
    txt = str(doc.get("text", doc.get("content", "")))
    if "CONTENTS" in txt[:160].upper() and txt.count("\n") > 8:
        return True
    return False


def _doc_act(doc: Dict[str, Any], default: str = "") -> str:
    return str(
        doc.get("act_short")
        or doc.get("act")
        or doc.get("code")
        or doc.get("act_name")
        or default
    )


def _doc_section(doc: Dict[str, Any]) -> str:
    return str(doc.get("section") or doc.get("section_number") or "").strip()


def _extract_crosswalk_fields(entry: Dict[str, Any]) -> Tuple[str, str, str, str]:
    old_code = _normalize_code(
        str(
            entry.get("legacy_act")
            or entry.get("old_code")
            or entry.get("legacy_code")
            or entry.get("from_code")
            or ""
        )
    )
    new_code = _normalize_code(
        str(
            entry.get("new_act")
            or entry.get("new_code")
            or entry.get("current_code")
            or entry.get("to_code")
            or ""
        )
    )
    old_sec = str(
        entry.get("legacy_section")
        or entry.get("old_section")
        or entry.get("ipc_section")
        or entry.get("from_section")
        or ""
    ).strip().upper()
    new_sec = str(
        entry.get("new_section")
        or entry.get("current_section")
        or entry.get("bns_section")
        or entry.get("to_section")
        or ""
    ).strip().upper()
    return old_code, new_code, old_sec, new_sec


_CROSSWALK_STOPWORDS = {
    "of", "the", "in", "by", "for", "to", "act", "and", "or", "a", "an",
    "with", "on", "under", "from", "is", "are", "as", "at", "be", "section", "sec",
}


def _tokenize(text: str) -> List[str]:
    return re.findall(r"[a-z0-9]+", text.lower())


def _extract_code_sections(text: str) -> List[Tuple[str, str]]:
    """Bounded-proximity extraction of (code, section) pairs, including Constitution Articles."""
    found: List[Tuple[str, str]] = []
    seen: Set[Tuple[str, str]] = set()
    for pattern in (_SECTION_NEAR_CODE_BEFORE, _SECTION_NEAR_CODE_AFTER):
        for match in pattern.finditer(text):
            code = _normalize_code(match.group("code"))
            sec = match.group("section").upper()
            key = (code, sec)
            if key not in seen:
                seen.add(key)
                found.append(key)
    for match in _ARTICLE_RE.finditer(text):
        for grp in (match.group(1), match.group(2)):
            if grp:
                key = ("COI", grp.upper())
                if key not in seen:
                    seen.add(key)
                    found.append(key)
    return found


def _parse_date_from_text(text: str) -> Optional[date]:
    if not text:
        return None
    m = _ISO_DATE_RE.search(text)
    if m:
        try:
            return date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
        except ValueError:
            pass
    m = _DMY_DATE_RE.search(text)
    if m:
        try:
            return date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
        except ValueError:
            pass
    m = _TEXT_DATE_RE.search(text)
    if m:
        day_str = m.group(1) or m.group(3) or "1"
        month_num = _MONTH_MAP.get(m.group(2).lower(), 1)
        year_num = int(m.group(4))
        try:
            return date(year_num, month_num, int(day_str))
        except ValueError:
            pass
    m = _YEAR_CONTEXT_RE.search(text)
    if m:
        year_num = int(m.group(1))
        if year_num < 2024:
            return date(year_num, 6, 15)
        if year_num > 2024:
            return date(year_num, 1, 15)
    return None


def _build_official_url(act: str, section: str, source_type: str = "statute") -> str:
    if source_type.lower() in ("sc", "judgment", "case_law", "precedent"):
        return ESCR_BASE
    query = f"{act} Section {section}".strip() if section else (act or "Bharatiya Nyaya Sanhita")
    return f"{INDIA_CODE_BASE}{quote_plus(query)}"


def _extract_interaction_text(interaction: Any) -> str:
    """Safely extract text from an Interactions API response."""
    out = getattr(interaction, "output_text", None)
    if isinstance(out, str) and out.strip():
        return out.strip()
    parts: List[str] = []
    for attr in ("outputs", "steps"):
        items = getattr(interaction, attr, None) or []
        for item in items:
            itype = str(getattr(item, "type", "") or "").lower()
            if itype == "text":
                t = getattr(item, "text", None)
                if isinstance(t, str) and t:
                    parts.append(t)
                continue
            contents = getattr(item, "content", None)
            if isinstance(contents, list):
                for c in contents:
                    if str(getattr(c, "type", "") or "").lower() == "text":
                        t = getattr(c, "text", None)
                        if isinstance(t, str) and t:
                            parts.append(t)
        if parts:
            break
    return "".join(parts).strip()


class HybridRAGEngine:
    """Loads statute + SC judgment indices & crosswalk data and runs RAG v2 Hybrid Retrieval + Reranking."""

    def __init__(
        self,
        statutes_dir: Optional[Path] = None,
        crosswalk_path: Optional[Path] = None,
        judgments_dir: Optional[Path] = None,
    ) -> None:
        self.statutes_dir = Path(statutes_dir or STATUTES_DIR)
        self.crosswalk_path = Path(crosswalk_path or CROSSWALK_PATH)
        self.judgments_dir = Path(judgments_dir or JUDGMENTS_DIR)

        self.metadata: List[Dict[str, Any]] = []
        self.embeddings: Optional[np.ndarray] = None
        self.faiss_index: Any = None
        self.bm25: Any = None
        self.crosswalk_entries: List[Dict[str, Any]] = []

        # Dual-corpus: Supreme Court Judgments
        self.judgments_metadata: List[Dict[str, Any]] = []
        self.judgments_embeddings: Optional[np.ndarray] = None
        self.judgments_faiss_index: Any = None
        self.judgments_bm25: Any = None

        # LRU cache for LLM query rewrites
        self._rewrite_cache: OrderedDict[str, str] = OrderedDict()

        self._load_warnings: List[str] = []
        self.reload()

    def reload(self) -> Dict[str, Any]:
        """Load or reload statute indices, SC judgment indices, and crosswalk JSON gracefully."""
        self.metadata = []
        self.embeddings = None
        self.faiss_index = None
        self.bm25 = None
        self.crosswalk_entries = []
        self.judgments_metadata = []
        self.judgments_embeddings = None
        self.judgments_faiss_index = None
        self.judgments_bm25 = None
        self._load_warnings = []

        # 1. Load statute metadata.json
        meta_path = self.statutes_dir / "metadata.json"
        if meta_path.exists():
            try:
                raw = json.loads(meta_path.read_text(encoding="utf-8"))
                if isinstance(raw, list):
                    self.metadata = raw
                elif isinstance(raw, dict):
                    self.metadata = raw.get("chunks") or raw.get("documents") or raw.get("items") or []
            except Exception as exc:
                self._load_warnings.append(f"Failed to load metadata.json: {exc}")
        else:
            self._load_warnings.append(f"Statute metadata not found at {meta_path} (cold boot).")

        # 2. Load statute FAISS or NumPy embeddings
        faiss_path = self.statutes_dir / "index.faiss"
        npy_path = self.statutes_dir / "embeddings.npy"
        if faiss is not None and faiss_path.exists():
            try:
                self.faiss_index = faiss.read_index(str(faiss_path))
            except Exception as exc:
                self._load_warnings.append(f"Failed to load index.faiss: {exc}")
        if npy_path.exists():
            try:
                arr = np.load(str(npy_path)).astype(np.float32)
                if arr.ndim == 2 and arr.shape[0] > 0:
                    norms = np.linalg.norm(arr, axis=1, keepdims=True)
                    norms = np.where(norms == 0, 1.0, norms)
                    self.embeddings = arr / norms
            except Exception as exc:
                self._load_warnings.append(f"Failed to load embeddings.npy: {exc}")
        elif self.faiss_index is None:
            self._load_warnings.append(f"No dense vector index (embeddings.npy / index.faiss) in {self.statutes_dir}.")

        # 3. Load statute BM25 pickle
        bm25_path = self.statutes_dir / "bm25.pkl"
        if bm25_path.exists():
            try:
                with bm25_path.open("rb") as fh:
                    self.bm25 = pickle.load(fh)
            except Exception as exc:
                self._load_warnings.append(f"Failed to load bm25.pkl: {exc}")
        elif self.metadata:
            try:
                from rank_bm25 import BM25Okapi

                corpus = [_tokenize(self._chunk_search_text(doc)) for doc in self.metadata]
                if corpus:
                    self.bm25 = BM25Okapi(corpus)
            except Exception as exc:
                self._load_warnings.append(f"Could not build fallback BM25 index: {exc}")

        # 4. Load crosswalk_data.json
        if self.crosswalk_path.exists():
            try:
                raw_cw = json.loads(self.crosswalk_path.read_text(encoding="utf-8"))
                self.crosswalk_entries = self._normalize_crosswalk_data(raw_cw)
            except Exception as exc:
                self._load_warnings.append(f"Failed to load crosswalk_data.json: {exc}")
        else:
            self._load_warnings.append(f"Crosswalk file not found at {self.crosswalk_path} (cold boot).")

        # 5. Load optional Supreme Court Judgments corpus (Dual-Corpus Retrieval)
        self._load_judgments_corpus()

        for w in self._load_warnings:
            logger.warning("HybridRAGEngine: %s", w)
        return self.status()

    def _load_judgments_corpus(self) -> None:
        """Gracefully load backend/data/judgments/ if present."""
        j_meta = self.judgments_dir / "metadata.json"
        if not j_meta.exists():
            return
        try:
            raw = json.loads(j_meta.read_text(encoding="utf-8"))
            if isinstance(raw, list):
                self.judgments_metadata = raw
            elif isinstance(raw, dict):
                self.judgments_metadata = raw.get("judgments") or raw.get("items") or []
        except Exception as exc:
            self._load_warnings.append(f"Failed to load judgments metadata.json: {exc}")
            return

        j_faiss = self.judgments_dir / "index.faiss"
        j_npy = self.judgments_dir / "embeddings.npy"
        if faiss is not None and j_faiss.exists():
            try:
                self.judgments_faiss_index = faiss.read_index(str(j_faiss))
            except Exception as exc:
                self._load_warnings.append(f"Failed to load judgments index.faiss: {exc}")

        if j_npy.exists():
            try:
                arr = np.load(str(j_npy)).astype(np.float32)
                if arr.ndim == 2 and arr.shape[0] > 0:
                    norms = np.linalg.norm(arr, axis=1, keepdims=True)
                    norms = np.where(norms == 0, 1.0, norms)
                    self.judgments_embeddings = arr / norms
            except Exception as exc:
                self._load_warnings.append(f"Failed to load judgments embeddings.npy: {exc}")

        j_bm25 = self.judgments_dir / "bm25.pkl"
        if j_bm25.exists():
            try:
                with j_bm25.open("rb") as fh:
                    self.judgments_bm25 = pickle.load(fh)
            except Exception as exc:
                self._load_warnings.append(f"Failed to load judgments bm25.pkl: {exc}")
        elif self.judgments_metadata:
            try:
                from rank_bm25 import BM25Okapi

                corpus = [_tokenize(self._judgment_search_text(d)) for d in self.judgments_metadata]
                if corpus:
                    self.judgments_bm25 = BM25Okapi(corpus)
            except Exception as exc:
                self._load_warnings.append(f"Could not build fallback judgments BM25: {exc}")

    def _normalize_crosswalk_data(self, raw: Any) -> List[Dict[str, Any]]:
        """Accept list-of-dicts or nested dict schemas for crosswalk_data.json."""
        entries: List[Dict[str, Any]] = []
        if isinstance(raw, list):
            entries = [e for e in raw if isinstance(e, dict)]
        elif isinstance(raw, dict):
            for key in ("mappings", "entries", "crosswalk", "items", "ipc_to_bns", "crpc_to_bnss", "iea_to_bsa"):
                val = raw.get(key)
                if isinstance(val, list):
                    for item in val:
                        if isinstance(item, dict):
                            item_copy = dict(item)
                            if key == "ipc_to_bns":
                                item_copy.setdefault("old_code", "IPC")
                                item_copy.setdefault("new_code", "BNS")
                            elif key == "crpc_to_bnss":
                                item_copy.setdefault("old_code", "CrPC")
                                item_copy.setdefault("new_code", "BNSS")
                            elif key == "iea_to_bsa":
                                item_copy.setdefault("old_code", "IEA")
                                item_copy.setdefault("new_code", "BSA")
                            entries.append(item_copy)
        return entries

    def _chunk_search_text(self, doc: Dict[str, Any]) -> str:
        parts = [
            _doc_act(doc),
            _doc_section(doc),
            str(doc.get("title", doc.get("heading", ""))),
            str(doc.get("text", doc.get("content", ""))),
        ]
        return " ".join(p for p in parts if p)

    def _judgment_search_text(self, doc: Dict[str, Any]) -> str:
        return " ".join(
            str(doc.get(k, ""))
            for k in ("case_id", "title", "citation", "disposal_nature", "judge", "summary_text")
        )

    def status(self) -> Dict[str, Any]:
        return {
            "ready": len(self.metadata) > 0,
            "statute_chunks": len(self.metadata),
            "judgments_indexed": len(self.judgments_metadata),
            "dense_index": "faiss" if self.faiss_index is not None else ("numpy" if self.embeddings is not None else "none"),
            "bm25_loaded": self.bm25 is not None,
            "crosswalk_entries": len(self.crosswalk_entries),
            "statutes_dir": str(self.statutes_dir),
            "crosswalk_path": str(self.crosswalk_path),
            "warnings": list(self._load_warnings),
        }

    # ------------------------------------------------------------------
    # 1. Crosswalk Expansion, LLM Query Rewriter & Decision-2 Reranker
    # ------------------------------------------------------------------

    def _resolve_crosswalk_targets(
        self, query: str
    ) -> Tuple[List[Tuple[str, str]], List[str], bool]:
        """Map legacy IPC/CrPC/IEA sections to BNS/BNSS/BSA targets without cross-code pollution."""
        raw_pairs = _extract_code_sections(query)
        has_explicit_code = bool(raw_pairs)
        target_pairs: List[Tuple[str, str]] = []
        seen_targets: Set[Tuple[str, str]] = set()
        expansion_terms: List[str] = []

        for q_code, q_sec in raw_pairs:
            code_upper = q_code.upper()
            q_base = _base_section(q_sec)
            if code_upper in _LEGACY_CODES:
                cw_hits = self.lookup_crosswalk(f"{q_code} {q_sec}", code_filter=q_code, limit=4)
                mapped_any = False
                for entry in cw_hits:
                    oc, nc, os_, ns_ = _extract_crosswalk_fields(entry)
                    if oc.upper() == code_upper and (os_ == q_sec or _base_section(os_) == q_base):
                        if nc and ns_:
                            key = (nc, ns_)
                            if key not in seen_targets:
                                seen_targets.add(key)
                                target_pairs.append(key)
                            title = str(entry.get("title") or entry.get("new_title") or "").strip()
                            expansion_terms.append(f"{nc} Section {ns_} {title}".strip())
                            mapped_any = True
                # Never keep raw legacy (IPC/CrPC/IEA, sec) as a statute boost target
                # so IPC 302 never boosts BNS 302 and IPC 420 never boosts BNSS 420.
                if not mapped_any:
                    logger.debug("No crosswalk mapping found for legacy %s %s", q_code, q_sec)
            else:
                key = (q_code, q_sec)
                if key not in seen_targets:
                    seen_targets.add(key)
                    target_pairs.append(key)

        # Handle standalone well-known legacy section "65B" even when "IEA" is omitted
        if _STANDALONE_65B_RE.search(query) and ("BSA", "63") not in seen_targets:
            cw_65b = self.lookup_crosswalk("IEA 65B", code_filter="IEA", limit=2)
            for entry in cw_65b:
                oc, nc, os_, ns_ = _extract_crosswalk_fields(entry)
                if oc.upper() == "IEA" and _base_section(os_) == "65B" and nc and ns_:
                    key = (nc, ns_)
                    if key not in seen_targets:
                        seen_targets.add(key)
                        target_pairs.append(key)
                    title = str(entry.get("title") or "").strip()
                    expansion_terms.append(
                        f"{nc} Section {ns_} {title} admissibility of electronic records certificate".strip()
                    )
                    break

        return target_pairs, expansion_terms, has_explicit_code

    def _should_rewrite_with_llm(self, query: str) -> bool:
        """Trigger LLM rewriter for Indic/non-ASCII queries or queries lacking explicit new-code sections."""
        q = (query or "").strip()
        if not q:
            return False
        # (a) Non-ASCII Indic characters (Hindi / Telugu / Tamil / etc.)
        if any(ord(ch) > 127 for ch in q):
            return True
        # (b) No explicit new-code section (BNS/BNSS/BSA/COI) and length >= 12
        if len(q) >= 12:
            extracted = _extract_code_sections(q)
            has_new_code = any(code.upper() in _NEW_CODES for code, _ in extracted)
            if not has_new_code:
                return True
        return False

    def _expand_query_with_llm(
        self,
        query: str,
        api_key_override: Optional[str] = None,
    ) -> str:
        """Fast cross-lingual & Gazette legal-term rewriter via gemini-3.5-flash-lite (LRU cached)."""
        if not self._should_rewrite_with_llm(query):
            return ""

        cache_key = query.strip()
        cached = self._rewrite_cache.get(cache_key)
        if cached is not None:
            self._rewrite_cache.move_to_end(cache_key)
            return cached

        prompt = (
            "Convert this Indian legal query into ONE single concise line of English statutory search keywords "
            "for searching official Gazette of India Bare Acts (BNS 2023, BNSS 2023, BSA 2023, Constitution of India COI). "
            "Include exact new-code section/article numbers and official Gazette phrasing.\n"
            "Examples:\n"
            "- Default bail 60 days -> BNSS 187 investigation cannot be completed twenty-four hours sixty days ninety days detention bail\n"
            "- पुलिस गलत अधिकार क्षेत्र बताकर FIR दर्ज करने से मना कर रही है -> BNSS 173 Zero FIR information cognizable offence territorial jurisdiction Superintendent of Police\n"
            "- WhatsApp screenshot admissible without 65B -> BSA 63 admissibility of electronic records computer output certificate\n"
            "Output ONLY the single keyword line, no explanations, no bullets.\n"
            f"Query: {cache_key}"
        )

        try:
            client = get_genai_client(api_key_override=api_key_override, api_version="v1")
            resp = client.interactions.create(
                model=MODEL_REWRITER,
                input=prompt,
                generation_config={
                    "thinking_level": "minimal",
                    "max_output_tokens": 120,
                },
                store=False,
            )
            rewritten = _extract_interaction_text(resp)
            rewritten = re.sub(r"[\r\n]+", " ", rewritten).strip().strip('"\'`')
            if rewritten:
                self._rewrite_cache[cache_key] = rewritten
                if len(self._rewrite_cache) > _REWRITE_CACHE_MAX:
                    self._rewrite_cache.popitem(last=False)
                return rewritten
        except Exception as exc:
            logger.warning("LLM query rewrite skipped/failed (%s); using local expansion.", exc)
        return ""

    def _rerank_with_decision_2(
        self,
        query: str,
        expanded_query: str,
        candidates: List[Dict[str, Any]],
        api_key_override: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """Two-stage calibrated relevance reranker using gemini-decision-2 (v1beta Decisions API)."""
        if not candidates:
            return []

        pool = candidates[:12]
        max_rrf = max((float(c.get("rrf_score", 0.0)) for c in pool), default=1.0) or 1.0

        # Default fallback scores (used if API is offline or errors)
        for c in pool:
            norm_rrf = float(c.get("rrf_score", 0.0)) / max_rrf
            c["rerank_score"] = round(norm_rrf, 4)

        if len(pool) <= 1:
            return pool

        # Build shared prefix input + independent Noul questions in ONE batch pass
        lines = [
            f"User Legal Query: {query}",
            f"Expanded Statutory Context: {expanded_query}",
            "",
            "Candidate Indian Statutory Excerpts:",
        ]
        questions: Dict[str, Dict[str, Any]] = {}
        for i, c in enumerate(pool):
            snippet = str(c.get("text", ""))[:650].replace("\n", " ")
            act = c.get("act", "")
            sec = c.get("section", "")
            lines.append(f"[{i}] {act} Section/Article {sec}: {snippet}")
            questions[f"c_{i}"] = {
                "type": "noul",
                "instructions": (
                    f"Does Candidate [{i}] ({act} {sec}) contain substantive statutory text that "
                    f"directly answers or governs the user's legal query?"
                ),
                "criteria": {
                    "true_description": (
                        "Substantive statutory provision text directly governing the offence, "
                        "procedure, punishment, evidence rule, or constitutional right asked in the query."
                    ),
                    "false_description": (
                        "Unrelated section, wrong code/section number, or merely a Table of Contents "
                        "/ index listing without substantive operative text."
                    ),
                },
            }

        shared_input = "\n".join(lines)
        try:
            client = get_genai_client(api_key_override=api_key_override, api_version="v1beta")
            result = client.decisions.create(
                model=MODEL_DECISION,
                input=shared_input,
                questions=questions,
            )
            answers = getattr(result, "answers", None) or {}
            if answers:
                for i, c in enumerate(pool):
                    ans = answers.get(f"c_{i}")
                    prob = float(getattr(ans, "noul", 0.0)) if ans is not None else 0.0
                    prob = max(0.0, min(1.0, prob))
                    norm_rrf = float(c.get("rrf_score", 0.0)) / max_rrf
                    final_score = 0.72 * prob + 0.28 * norm_rrf
                    c["decision_prob"] = round(prob, 4)
                    c["rerank_score"] = round(final_score, 4)
                pool.sort(key=lambda item: float(item.get("rerank_score", 0.0)), reverse=True)
        except Exception as exc:
            logger.warning("Decision-2 reranker skipped/failed (%s); keeping RRF ranking.", exc)

        return pool

    def _embed_query(self, query: str, api_key_override: Optional[str] = None) -> Optional[np.ndarray]:
        try:
            client = get_genai_client(api_key_override=api_key_override, api_version="v1")
            formatted_query = f"task: question answering | query: {query}"
            resp = client.models.embed_content(
                model=MODEL_EMBED,
                contents=formatted_query,
                config=types.EmbedContentConfig(output_dimensionality=EMBEDDING_DIM),
            )
            vec = np.array(resp.embeddings[0].values, dtype=np.float32)
            norm = float(np.linalg.norm(vec))
            if norm > 0:
                vec = vec / norm
            return vec
        except Exception as exc:
            logger.warning("Query embedding skipped/failed (%s); continuing with BM25 + exact section match.", exc)
            return None

    def _retrieve_judgments(
        self,
        expanded_query: str,
        q_vec: Optional[np.ndarray],
        top_k: int = 1,
        cosine_floor: float = 0.45,
    ) -> List[Dict[str, Any]]:
        """Retrieve relevant Supreme Court judgments using the shared query vector + BM25 RRF."""
        if not self.judgments_metadata or top_k <= 0:
            return []

        n_docs = len(self.judgments_metadata)
        candidate_k = min(n_docs, max(top_k * 6, 15))
        rrf_k = 60
        rrf_scores: Dict[int, float] = {}
        dense_scores: Dict[int, float] = {}
        bm25_scores: Dict[int, float] = {}

        # A. Dense search over judgments
        if q_vec is not None:
            if self.judgments_faiss_index is not None and self.judgments_faiss_index.d == q_vec.shape[0]:
                scores, indices = self.judgments_faiss_index.search(q_vec.reshape(1, -1), candidate_k)
                rank = 1
                for score, idx in zip(scores[0], indices[0]):
                    if idx < 0 or idx >= n_docs:
                        continue
                    sim = float(score)
                    if sim >= cosine_floor:
                        dense_scores[int(idx)] = sim
                        rrf_scores[int(idx)] = rrf_scores.get(int(idx), 0.0) + 1.0 / (rrf_k + rank)
                        rank += 1
            elif self.judgments_embeddings is not None and self.judgments_embeddings.shape[1] == q_vec.shape[0]:
                sims = self.judgments_embeddings @ q_vec
                top_indices = np.argsort(sims)[::-1][:candidate_k]
                rank = 1
                for idx in top_indices:
                    sim = float(sims[idx])
                    if sim >= cosine_floor:
                        dense_scores[int(idx)] = sim
                        rrf_scores[int(idx)] = rrf_scores.get(int(idx), 0.0) + 1.0 / (rrf_k + rank)
                        rank += 1

        # B. Sparse BM25 search over judgments
        if self.judgments_bm25 is not None:
            q_tokens = _tokenize(expanded_query)
            if q_tokens:
                try:
                    raw_bm25 = self.judgments_bm25.get_scores(q_tokens)
                    top_bm25 = np.argsort(raw_bm25)[::-1][:candidate_k]
                    rank = 1
                    for idx in top_bm25:
                        sc = float(raw_bm25[idx])
                        if sc > 0:
                            bm25_scores[int(idx)] = sc
                            rrf_scores[int(idx)] = rrf_scores.get(int(idx), 0.0) + 1.0 / (rrf_k + rank)
                            rank += 1
                except Exception as exc:
                    logger.warning("Judgment BM25 scoring failed: %s", exc)

        ranked = sorted(rrf_scores.items(), key=lambda kv: kv[1], reverse=True)[:top_k]
        max_rrf = ranked[0][1] if ranked and ranked[0][1] > 0 else 1.0
        results: List[Dict[str, Any]] = []
        for pos, (idx, rrf_val) in enumerate(ranked, start=1):
            doc = dict(self.judgments_metadata[idx])
            citation = str(doc.get("citation") or doc.get("case_id") or "").strip()
            title = str(doc.get("title") or doc.get("case_id") or "Supreme Court Judgment").strip()
            text = _clean_gazette_text(str(doc.get("summary_text") or doc.get("text") or ""))
            url = str(doc.get("e_scr_url") or doc.get("url") or ESCR_BASE)
            d_score = round(dense_scores.get(idx, 0.0), 4)
            results.append(
                {
                    "tag": f"SC_{pos}",
                    "index": idx,
                    "act": "SC",
                    "section": citation,
                    "title": title,
                    "text": text,
                    "source_type": "judgment",
                    "url": url,
                    "case_id": str(doc.get("case_id") or ""),
                    "decision_date": str(doc.get("decision_date") or ""),
                    "judge": str(doc.get("judge") or ""),
                    "rrf_score": round(rrf_val, 6),
                    "rerank_score": round(rrf_val / max_rrf, 4),
                    "dense_score": d_score,
                    "cosine_score": d_score,
                    "bm25_score": round(bm25_scores.get(idx, 0.0), 4),
                    "exact_boost": 0.0,
                }
            )
        return results

    def retrieve(
        self,
        query: str,
        top_k: int = 6,
        api_key_override: Optional[str] = None,
        cosine_floor: float = COSINE_FLOOR,
        include_judgments: bool = True,
    ) -> List[Dict[str, Any]]:
        """Run RAG v2 Hybrid Retrieval: Crosswalk + LLM Rewrite + Dense + BM25 + Safe Exact Boost + RRF + Decision-2 Rerank + SC Judgments."""
        if not self.metadata:
            return []

        # 1. Crosswalk-aware query expansion & safe target resolution (0ms)
        primary_targets, cw_terms, has_explicit_code = self._resolve_crosswalk_targets(query)

        # 2. Fast cross-lingual & Gazette legal-term rewriter (gemini-3.5-flash-lite, LRU-cached)
        llm_expansion = self._expand_query_with_llm(query, api_key_override=api_key_override)

        # Combine into expanded_query for BM25 & dense embedding
        expansion_parts = [query.strip()]
        if cw_terms:
            expansion_parts.extend(cw_terms)
        if llm_expansion:
            expansion_parts.append(llm_expansion)
        expanded_query = " ".join(p for p in expansion_parts if p).strip()

        # Secondary targets inferred from LLM rewriter (only new-code sections)
        secondary_targets: List[Tuple[str, str]] = []
        if llm_expansion:
            primary_set = {(c.upper(), _base_section(s)) for c, s in primary_targets}
            for c, s in _extract_code_sections(llm_expansion):
                if c.upper() in _NEW_CODES and (c.upper(), _base_section(s)) not in primary_set:
                    secondary_targets.append((c, s))

        # Dual-corpus slot allocation
        judgment_k = 0
        if include_judgments and self.judgments_metadata and top_k >= 5:
            judgment_k = 2 if top_k >= 6 else 1
        statute_k = max(1, top_k - judgment_k)

        n_docs = len(self.metadata)
        candidate_k = min(n_docs, max(top_k * 3, 12))
        rrf_pool_k = min(n_docs, max(top_k * 4, 25))
        rrf_k = 60
        rrf_scores: Dict[int, float] = {}
        dense_scores: Dict[int, float] = {}
        bm25_scores: Dict[int, float] = {}
        exact_boosts: Dict[int, float] = {}

        # A. Dense retrieval (gemini-embedding-2)
        q_vec: Optional[np.ndarray] = None
        if self.faiss_index is not None or self.embeddings is not None:
            q_vec = self._embed_query(expanded_query, api_key_override=api_key_override)
            if q_vec is not None:
                if self.faiss_index is not None and self.faiss_index.d == q_vec.shape[0]:
                    scores, indices = self.faiss_index.search(q_vec.reshape(1, -1), rrf_pool_k)
                    rank = 1
                    for score, idx in zip(scores[0], indices[0]):
                        if idx < 0 or idx >= n_docs:
                            continue
                        sim = float(score)
                        if sim >= cosine_floor:
                            dense_scores[int(idx)] = sim
                            rrf_scores[int(idx)] = rrf_scores.get(int(idx), 0.0) + 1.0 / (rrf_k + rank)
                            rank += 1
                elif self.embeddings is not None and self.embeddings.shape[1] == q_vec.shape[0]:
                    sims = self.embeddings @ q_vec
                    top_indices = np.argsort(sims)[::-1][:rrf_pool_k]
                    rank = 1
                    for idx in top_indices:
                        sim = float(sims[idx])
                        if sim >= cosine_floor:
                            dense_scores[int(idx)] = sim
                            rrf_scores[int(idx)] = rrf_scores.get(int(idx), 0.0) + 1.0 / (rrf_k + rank)
                            rank += 1

        # B. Sparse BM25 retrieval (over expanded_query)
        if self.bm25 is not None:
            q_tokens = _tokenize(expanded_query)
            if q_tokens:
                try:
                    raw_bm25 = self.bm25.get_scores(q_tokens)
                    top_bm25 = np.argsort(raw_bm25)[::-1][:rrf_pool_k]
                    rank = 1
                    for idx in top_bm25:
                        sc = float(raw_bm25[idx])
                        if sc > 0:
                            bm25_scores[int(idx)] = sc
                            rrf_scores[int(idx)] = rrf_scores.get(int(idx), 0.0) + 1.0 / (rrf_k + rank)
                            rank += 1
                except Exception as exc:
                    logger.warning("BM25 scoring failed: %s", exc)

        # C. Crosswalk-Safe Exact Section-Number Boosting
        generic_sections = (
            [m.upper() for m in _GENERIC_SECTION_RE.findall(query)]
            if (not has_explicit_code and not primary_targets)
            else []
        )
        if primary_targets or secondary_targets or generic_sections:
            exact_hits: List[Tuple[int, float]] = []
            for idx, doc in enumerate(self.metadata):
                doc_act = _normalize_code(_doc_act(doc))
                doc_sec = _doc_section(doc).upper()
                if not doc_sec:
                    continue
                doc_tokens = _doc_section_tokens(doc_sec)
                is_toc = _is_toc_like_chunk(doc)
                boost = 0.0

                # Primary targets (from explicit new-code mentions or legacy->new crosswalk redirection)
                for q_code, q_sec in primary_targets:
                    q_base = _base_section(q_sec)
                    act_match = bool(doc_act) and (q_code.lower() == doc_act.lower())
                    sec_match = (q_sec in doc_tokens) or (q_base in doc_tokens)
                    if act_match and sec_match:
                        b = 1.1 if is_toc else (2.4 if doc_sec == q_base else 2.1)
                        boost = max(boost, b)

                # Secondary targets (inferred by LLM rewriter for Indic / layperson queries)
                if boost == 0.0 and secondary_targets:
                    for q_code, q_sec in secondary_targets:
                        q_base = _base_section(q_sec)
                        act_match = bool(doc_act) and (q_code.lower() == doc_act.lower())
                        sec_match = (q_sec in doc_tokens) or (q_base in doc_tokens)
                        if act_match and sec_match:
                            b = 0.8 if is_toc else (1.8 if doc_sec == q_base else 1.5)
                            boost = max(boost, b)

                # Generic section boost ONLY when NO explicit code was given in the query
                if boost == 0.0 and generic_sections:
                    for g_sec in generic_sections:
                        if g_sec in doc_tokens or _base_section(g_sec) in doc_tokens:
                            boost = max(boost, 0.4 if is_toc else 0.75)

                if boost > 0:
                    exact_hits.append((idx, boost))

            exact_hits.sort(key=lambda pair: pair[1], reverse=True)
            for rank, (idx, boost) in enumerate(exact_hits[:rrf_pool_k], start=1):
                exact_boosts[idx] = boost
                rrf_scores[idx] = rrf_scores.get(idx, 0.0) + (boost / (rrf_k + rank))

        # Build Stage-1 candidate list (top candidate_k)
        ranked = sorted(rrf_scores.items(), key=lambda kv: kv[1], reverse=True)[:candidate_k]
        candidates: List[Dict[str, Any]] = []
        for idx, rrf_val in ranked:
            doc = dict(self.metadata[idx])
            act = _doc_act(doc, default="Indian Statute")
            section = _doc_section(doc)
            title = str(doc.get("title", doc.get("heading", "")))
            text = _clean_gazette_text(str(doc.get("text", doc.get("content", ""))))
            source_type = str(doc.get("source_type", "statute"))
            url = str(doc.get("india_code_url") or doc.get("url") or _build_official_url(act, section, source_type))
            d_score = round(dense_scores.get(idx, 0.0), 4)
            candidates.append(
                {
                    "tag": "",
                    "index": idx,
                    "act": act,
                    "section": section,
                    "title": title,
                    "text": text,
                    "source_type": source_type,
                    "url": url,
                    "rrf_score": round(rrf_val, 6),
                    "rerank_score": 0.0,
                    "dense_score": d_score,
                    "cosine_score": d_score,
                    "bm25_score": round(bm25_scores.get(idx, 0.0), 4),
                    "exact_boost": exact_boosts.get(idx, 0.0),
                }
            )

        # Stage-2 Calibrated Reranking via gemini-decision-2
        reranked_statutes = self._rerank_with_decision_2(
            query=query,
            expanded_query=expanded_query,
            candidates=candidates,
            api_key_override=api_key_override,
        )

        # Retrieve Supreme Court Judgments (if allocated)
        sc_results: List[Dict[str, Any]] = []
        if judgment_k > 0:
            sc_results = self._retrieve_judgments(
                expanded_query=expanded_query,
                q_vec=q_vec,
                top_k=judgment_k,
                cosine_floor=min(cosine_floor, 0.45),
            )

        # If fewer judgments matched than allocated, fill remaining slots with statutes
        final_statute_k = max(statute_k, top_k - len(sc_results))
        final_statutes = reranked_statutes[:final_statute_k]
        for pos, item in enumerate(final_statutes, start=1):
            st = str(item.get("source_type", "statute")).lower()
            prefix = "SC" if st in ("sc", "judgment", "case_law") else "SOURCE"
            item["tag"] = f"{prefix}_{pos}"

        return final_statutes + sc_results

    def format_sources_for_prompt(self, chunks: List[Dict[str, Any]]) -> str:
        """Format retrieved Bare Act & Supreme Court Judgment chunks cleanly for LLM prompts."""
        if not chunks:
            return "No statutory or case-law excerpts retrieved."
        blocks: List[str] = []
        for c in chunks:
            tag = c.get("tag", "SOURCE")
            act = c.get("act", "Indian Statute")
            sec = c.get("section", "")
            title = c.get("title", "")
            text = _clean_gazette_text(str(c.get("text", "")))
            header = f"[{tag}] {act} {sec}".strip()
            if title:
                header += f" — {title}"
            blocks.append(f"{header}\n{text}")
        return "\n\n".join(blocks)

    # ------------------------------------------------------------------
    # 2. July 1, 2024 Dual-Regime Detector & Crosswalk Lookup
    # ------------------------------------------------------------------

    def lookup_crosswalk(
        self,
        query: str,
        code_filter: Optional[str] = None,
        limit: int = 15,
    ) -> List[Dict[str, Any]]:
        """Lookup IPC<->BNS, CrPC<->BNSS, IEA<->BSA mappings via bounded-proximity section extraction + keyword search."""
        if not self.crosswalk_entries:
            return []

        code_sections = _extract_code_sections(query)
        generic_sections = [m.upper() for m in _GENERIC_SECTION_RE.findall(query)]
        q_tokens = set(_tokenize(query)) - _CROSSWALK_STOPWORDS
        norm_filter = _normalize_code(code_filter).lower() if code_filter else None

        scored: List[Tuple[float, Dict[str, Any]]] = []
        for entry in self.crosswalk_entries:
            old_code, new_code, old_sec, new_sec = _extract_crosswalk_fields(entry)

            if norm_filter and norm_filter not in (old_code.lower(), new_code.lower()):
                continue

            old_base = _base_section(old_sec)
            new_base = _base_section(new_sec)

            score = 0.0
            sec_matched = False
            for q_code, q_sec in code_sections:
                q_base = _base_section(q_sec)
                old_hit = q_sec == old_sec or (q_base and q_base == old_base)
                new_hit = q_sec == new_sec or (q_base and q_base == new_base)
                if (q_code.lower() == old_code.lower() and old_hit) or (
                    q_code.lower() == new_code.lower() and new_hit
                ):
                    score += 100.0
                    sec_matched = True
                elif old_hit or new_hit:
                    score += 40.0
                    sec_matched = True

            for g_sec in generic_sections:
                g_base = _base_section(g_sec)
                if g_sec in (old_sec, new_sec) or (g_base and g_base in (old_base, new_base)):
                    score += 35.0
                    sec_matched = True

            # Also handle bare numeric query like "302" or "420"
            stripped = query.strip().upper()
            stripped_base = _base_section(stripped)
            if stripped and (stripped in (old_sec, new_sec) or (stripped_base and stripped_base in (old_base, new_base))):
                score += 90.0
                sec_matched = True

            searchable = " ".join(
                str(entry.get(k, ""))
                for k in (
                    "title", "subject", "offence", "description", "summary",
                    "old_title", "new_title", "changes", "notes",
                    "old_section", "legacy_section", "new_section",
                )
            )
            entry_tokens = set(_tokenize(searchable)) - _CROSSWALK_STOPWORDS
            overlap = q_tokens & entry_tokens
            if overlap and (sec_matched or len(overlap) >= 2):
                score += len(overlap) * 6.0

            if score > 0:
                normalized = dict(entry)
                if not normalized.get("old_code"):
                    normalized["old_code"] = old_code
                if not normalized.get("new_code"):
                    normalized["new_code"] = new_code
                if not normalized.get("old_section"):
                    normalized["old_section"] = old_sec
                if not normalized.get("new_section"):
                    normalized["new_section"] = new_sec
                normalized.setdefault("legacy_act", old_code)
                normalized.setdefault("new_act", new_code)
                normalized.setdefault("legacy_section", old_sec)
                normalized.setdefault("india_code_url", _build_official_url(new_code or old_code, new_sec or old_sec))
                scored.append((score, normalized))

        scored.sort(key=lambda pair: pair[0], reverse=True)
        return [item for _, item in scored[:limit]]

    def detect_regime(self, query: str, incident_date: Optional[str] = None) -> Dict[str, Any]:
        """Detect whether a matter falls under Pre-July 1, 2024 (IPC/CrPC/IEA) or Post-July 1, 2024 (BNS/BNSS/BSA)."""
        parsed_date = _parse_date_from_text(incident_date or "") or _parse_date_from_text(query)
        upper_q = query.upper()

        mentions_legacy = bool(re.search(r"\b(IPC|CR\.?P\.?C\.?|IEA|INDIAN PENAL CODE|EVIDENCE ACT)\b", upper_q))
        mentions_new = bool(re.search(r"\b(BNS|BNSS|BSA|BHARATIYA NYAYA|BHARATIYA NAGARIK|BHARATIYA SAKSHYA)\b", upper_q))
        crosswalk_matches = self.lookup_crosswalk(query, limit=6)

        if parsed_date is not None:
            if parsed_date < CRIMINAL_REFORM_CUTOFF:
                regime = "legacy_pre_july_2024"
                applicable_codes = ["IPC 1860", "CrPC 1973", "IEA 1872"]
                summary = (
                    f"Detected incident/FIR date {parsed_date.isoformat()} is BEFORE July 1, 2024. "
                    "Substantive criminal liability is governed by IPC 1860 (per Article 20(1) Constitution & BNS Sec. 358 savings), "
                    "while pending trials/appeals initiated before July 1, 2024 continue under CrPC 1973 (BNSS Sec. 531)."
                )
            else:
                regime = "new_post_july_2024"
                applicable_codes = ["BNS 2023", "BNSS 2023", "BSA 2023"]
                summary = (
                    f"Detected date {parsed_date.isoformat()} is ON OR AFTER July 1, 2024. "
                    "Bharatiya Nyaya Sanhita (BNS), Bharatiya Nagarik Suraksha Sanhita (BNSS), and "
                    "Bharatiya Sakshya Adhiniyam (BSA) apply."
                )
        elif mentions_legacy and not mentions_new:
            regime = "dual_regime_ambiguous"
            applicable_codes = ["BNS 2023 / IPC 1860", "BNSS 2023 / CrPC 1973", "BSA 2023 / IEA 1872"]
            summary = (
                "Query references legacy codes (IPC/CrPC/IEA) without an explicit incident date. "
                "Verify whether the offence occurred before July 1, 2024 (legacy codes apply) or on/after July 1, 2024 (BNS/BNSS/BSA apply)."
            )
        elif mentions_new and not mentions_legacy:
            regime = "new_post_july_2024"
            applicable_codes = ["BNS 2023", "BNSS 2023", "BSA 2023"]
            summary = (
                "Query references post-July 1, 2024 codes (BNS/BNSS/BSA). "
                "If the underlying offence predates July 1, 2024, cross-check legacy IPC/CrPC/IEA equivalents."
            )
        else:
            regime = "dual_regime_ambiguous"
            applicable_codes = ["BNS 2023 / IPC 1860", "BNSS 2023 / CrPC 1973", "BSA 2023 / IEA 1872"]
            summary = (
                "No incident date detected. India's criminal law transitioned from IPC/CrPC/IEA to BNS/BNSS/BSA on July 1, 2024 — "
                "confirm the date of offence and FIR registration."
            )

        return {
            "regime": regime,
            "cutoff_date": CRIMINAL_REFORM_CUTOFF.isoformat(),
            "detected_date": parsed_date.isoformat() if parsed_date else None,
            "applicable_codes": applicable_codes,
            "summary": summary,
            "crosswalk_matches": crosswalk_matches,
        }

    # ------------------------------------------------------------------
    # 3. Programmatic Citation Verifier & Calibrated Confidence Score
    # ------------------------------------------------------------------

    def verify_citations(
        self,
        generated_text: str,
        retrieved_chunks: List[Dict[str, Any]],
    ) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
        """Verify [SOURCE_N]/[SC_N] and statutory section claims against retrieved chunks."""
        chunk_by_tag = {str(c.get("tag", "")): c for c in retrieved_chunks}
        citations: List[Dict[str, Any]] = []
        unverified_flags: List[str] = []
        seen_tags = set()

        # 1. Inspect explicit [SOURCE_N] and [SC_N] tags in generated text
        for prefix, num in _SOURCE_TAG_RE.findall(generated_text or ""):
            tag = f"{prefix}_{num}"
            if tag in seen_tags:
                continue
            seen_tags.add(tag)
            chunk = chunk_by_tag.get(tag)
            if chunk:
                c_act = _doc_act(chunk, default="Indian Statute")
                c_sec = _doc_section(chunk)
                c_url = str(
                    chunk.get("india_code_url")
                    or chunk.get("url")
                    or _build_official_url(c_act, c_sec, chunk.get("source_type", "statute"))
                )
                citations.append(
                    {
                        "tag": tag,
                        "verified": True,
                        "act": c_act,
                        "section": c_sec,
                        "title": chunk.get("title", ""),
                        "excerpt": (chunk.get("text", "")[:260] + "...") if len(chunk.get("text", "")) > 260 else chunk.get("text", ""),
                        "url": c_url,
                        "score": float(
                            chunk.get("rerank_score")
                            or chunk.get("cosine_score")
                            or chunk.get("rrf_score")
                            or chunk.get("score")
                            or 0.0
                        ),
                        "source_type": chunk.get("source_type", "statute"),
                    }
                )
            else:
                unverified_flags.append(f"Hallucinated or out-of-range citation tag [{tag}]")
                citations.append(
                    {
                        "tag": tag,
                        "verified": False,
                        "act": "Unverified",
                        "section": "",
                        "title": f"Unverified reference [{tag}]",
                        "excerpt": "",
                        "url": "",
                        "score": 0.0,
                        "source_type": "unverified",
                    }
                )

        # 2. Cross-check explicit statutory section mentions against retrieved chunks & crosswalk
        retrieved_pairs = set()
        for c in retrieved_chunks:
            c_act = _normalize_code(_doc_act(c)).lower()
            c_sec = _doc_section(c).upper()
            if c_act and c_sec:
                for tok in _doc_section_tokens(c_sec):
                    retrieved_pairs.add((c_act, tok))
            for code, sec in _extract_code_sections(str(c.get("text", ""))):
                retrieved_pairs.add((code.lower(), sec))
                sec_base = _base_section(sec)
                if sec_base:
                    retrieved_pairs.add((code.lower(), sec_base))

        crosswalk_pairs = set()
        for cw in self.crosswalk_entries:
            oc_raw, nc_raw, os_, ns_ = _extract_crosswalk_fields(cw)
            oc = oc_raw.lower()
            nc = nc_raw.lower()
            if oc and os_:
                crosswalk_pairs.add((oc, os_))
                ob = _base_section(os_)
                if ob:
                    crosswalk_pairs.add((oc, ob))
            if nc and ns_:
                crosswalk_pairs.add((nc, ns_))
                nb = _base_section(ns_)
                if nb:
                    crosswalk_pairs.add((nc, nb))

        mentioned_sections = _extract_code_sections(generated_text or "")
        for code, sec in mentioned_sections:
            c_low = code.lower()
            base_sec = _base_section(sec)
            in_retrieved = any(
                bool(r_act)
                and (r_sec in (sec, base_sec) or _base_section(r_sec) == base_sec)
                and (c_low in r_act or r_act in c_low)
                for r_act, r_sec in retrieved_pairs
            )
            in_chunk_text = False
            if not in_retrieved and base_sec:
                sec_pat = re.compile(rf"(?<!\d){re.escape(base_sec)}(?!\d)", re.IGNORECASE)
                for c in retrieved_chunks:
                    c_act = _normalize_code(_doc_act(c)).lower()
                    if c_act and (c_low in c_act or c_act in c_low):
                        if sec_pat.search(str(c.get("text", ""))):
                            in_chunk_text = True
                            break
            in_crosswalk = (c_low, sec) in crosswalk_pairs or (c_low, base_sec) in crosswalk_pairs
            if not in_retrieved and not in_chunk_text and not in_crosswalk:
                unverified_flags.append(f"Unverified statutory mention: {code} Section {sec}")

        verified_count = sum(1 for c in citations if c["verified"])
        unverified_count = len(unverified_flags)

        # 3. Calibrated confidence score (0-100)
        if not retrieved_chunks:
            base_score = 35
        else:
            top_cos = max((float(c.get("cosine_score", 0.0)) for c in retrieved_chunks), default=0.0)
            if top_cos > 0:
                base_score = int(round(min(1.0, top_cos) * 75)) + 15  # 52..90 range for cosine >= 0.50
            else:
                # BM25 / exact-match only fallback
                base_score = 65

        if verified_count > 0:
            base_score += min(10, verified_count * 3)
        elif retrieved_chunks:
            base_score -= 10  # Retrieved chunks exist but model didn't cite them explicitly

        penalty = min(45, unverified_count * 15)
        final_score = max(0, min(100, base_score - penalty))

        if final_score >= 75:
            label = "High"
        elif final_score >= 45:
            label = "Medium"
        else:
            label = "Low"

        confidence = {
            "score": final_score,
            "label": label,
            "verified_count": verified_count,
            "unverified_count": unverified_count,
            "unverified_flags": unverified_flags,
        }
        return citations, confidence
