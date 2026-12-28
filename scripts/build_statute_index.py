#!/usr/bin/env python3
"""
Build the hybrid semantic + BM25 statute index for NyayaMitra AI.

Reads the 4 statutory PDFs in `legal_docs/`:
  - constitution.pdf  (The Constitution of India)
  - BNS_2023.pdf      (Bharatiya Nyaya Sanhita, 2023)
  - BNSS_2023.pdf     (Bharatiya Nagarik Suraksha Sanhita, 2023)
  - BNA_2023.pdf      (Bharatiya Sakshya Adhiniyam, 2023 — verified via first page)

Performs statute-aware chunking along CHAPTER/PART/Section/Article boundaries,
embeds each chunk individually using `gemini-embedding-2` (1536-d, L2-normalized),
and saves `embeddings.npy`, optional `index.faiss`, `bm25.pkl`, and `metadata.json`
to `backend/data/statutes/`.
"""

from __future__ import annotations

import argparse
import json
import logging
import os
import pickle
import random
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any

import numpy as np
from dotenv import load_dotenv
from pypdf import PdfReader
from rank_bm25 import BM25Okapi

try:
    import faiss  # type: ignore
except ImportError:
    faiss = None

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("build_statute_index")

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DOCS_DIR = PROJECT_ROOT / "legal_docs"
DEFAULT_OUT_DIR = PROJECT_ROOT / "backend" / "data" / "statutes"

EMBED_MODEL = "gemini-embedding-2"
EMBED_DIM = 1536
TARGET_MIN_CHARS = 1200
TARGET_MAX_CHARS = 1800
ORPHAN_THRESHOLD = 200
OVERLAP_CHARS = 150

# Canonical metadata for the 4 Indian statutory PDFs
ACT_CATALOG: dict[str, dict[str, str]] = {
    "constitution.pdf": {
        "act_name": "The Constitution of India",
        "act_short": "COI",
        "unit_label": "Article",
        "india_code_url": "https://www.indiacode.nic.in/handle/123456789/16124",
    },
    "BNS_2023.pdf": {
        "act_name": "Bharatiya Nyaya Sanhita, 2023",
        "act_short": "BNS",
        "unit_label": "Section",
        "india_code_url": "https://www.indiacode.nic.in/handle/123456789/20062",
    },
    "BNSS_2023.pdf": {
        "act_name": "Bharatiya Nagarik Suraksha Sanhita, 2023",
        "act_short": "BNSS",
        "unit_label": "Section",
        "india_code_url": "https://www.indiacode.nic.in/handle/123456789/20099",
    },
    "BNA_2023.pdf": {
        "act_name": "Bharatiya Sakshya Adhiniyam, 2023",
        "act_short": "BSA",
        "unit_label": "Section",
        "india_code_url": "https://www.indiacode.nic.in/handle/123456789/20063",
    },
}

# Regexes for statute-aware splitting
CHAPTER_RE = re.compile(
    r"^\s*(CHAPTER\s+[IVXLC0-9]+[A-Z]?|PART\s+[IVXLC]+[A-Z]?)(?:\s*[—\-:\.]?\s*(.*))$",
    re.IGNORECASE,
)
EXPLICIT_SEC_RE = re.compile(
    r"^\s*(?:Section|Article)\s+(\d{1,3}[A-Z]?)\b[\.\-\s—:]*",
    re.IGNORECASE,
)
# Gazette PDFs format sections/articles at line start as e.g. "2.(1) In this...", "103. (1) Whoever...", "65. The Vice-President..."
NUMBERED_SEC_RE = re.compile(
    r"^\s*(\d{1,3}[A-Z]?)\.\s*(?:\(\d+\)|[A-Z][a-zA-Z\"'\(\-])"
)
TOKEN_RE = re.compile(r"[a-z0-9]+")


def tokenize(text: str) -> list[str]:
    """Deterministic lowercase alphanumeric tokenizer for BM25."""
    return TOKEN_RE.findall(text.lower())


def clean_text(text: str) -> str:
    """Normalize whitespace and stray PDF hyphenation artifacts."""
    text = text.replace("\x00", "").replace("\r\n", "\n").replace("\r", "\n")
    # Collapse excessive blank lines while preserving paragraph breaks
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def resolve_act_metadata(pdf_path: Path, reader: PdfReader) -> dict[str, str]:
    """Resolve act metadata, verifying BNA_2023.pdf's actual title from page 1."""
    base = dict(ACT_CATALOG.get(pdf_path.name, {
        "act_name": pdf_path.stem.replace("_", " "),
        "act_short": pdf_path.stem.upper()[:8],
        "unit_label": "Section",
        "india_code_url": "https://www.indiacode.nic.in/",
    }))
    try:
        first_page = (reader.pages[0].extract_text() or "").upper()
        compact = re.sub(r"\s+", "", first_page)
        if "SAKSHYA" in compact or "ADHINIYAM" in compact and "47OF2023" in compact:
            base["act_name"] = "Bharatiya Sakshya Adhiniyam, 2023"
            base["act_short"] = "BSA"
            base["india_code_url"] = "https://www.indiacode.nic.in/handle/123456789/20063"
        elif "NYAYASANHITA" in compact or "45OF2023" in compact:
            base["act_name"] = "Bharatiya Nyaya Sanhita, 2023"
            base["act_short"] = "BNS"
            base["india_code_url"] = "https://www.indiacode.nic.in/handle/123456789/20062"
        elif "NAGARIKSURAKSHA" in compact or "46OF2023" in compact:
            base["act_name"] = "Bharatiya Nagarik Suraksha Sanhita, 2023"
            base["act_short"] = "BNSS"
            base["india_code_url"] = "https://www.indiacode.nic.in/handle/123456789/20099"
        elif "CONSTITUTIONOFINDIA" in compact:
            base["act_name"] = "The Constitution of India"
            base["act_short"] = "COI"
            base["unit_label"] = "Article"
            base["india_code_url"] = "https://www.indiacode.nic.in/handle/123456789/16124"
    except Exception as exc:
        logger.warning("Could not inspect page 1 of %s: %s", pdf_path.name, exc)
    return base


def split_oversized_text(text: str, max_chars: int = TARGET_MAX_CHARS, overlap: int = OVERLAP_CHARS) -> list[str]:
    """Split a long section cleanly along paragraph or sentence boundaries."""
    if len(text) <= max_chars:
        return [text]

    parts: list[str] = []
    start = 0
    n = len(text)
    while start < n:
        end = min(start + max_chars, n)
        if end < n:
            # Prefer paragraph break, then newline, then sentence end, then space
            window = text[start:end]
            split_pos = window.rfind("\n\n")
            if split_pos < max_chars // 2:
                split_pos = window.rfind("\n")
            if split_pos < max_chars // 2:
                split_pos = max(window.rfind(". "), window.rfind("; "))
                if split_pos != -1:
                    split_pos += 1
            if split_pos < max_chars // 3:
                split_pos = window.rfind(" ")
            if split_pos > 0:
                end = start + split_pos

        segment = text[start:end].strip()
        if segment:
            parts.append(segment)
        if end >= n:
            break
        start = max(end - overlap, start + 1)
    return parts


def extract_statute_chunks(pdf_path: Path) -> list[dict[str, Any]]:
    """Extract statute-aware chunks from a single PDF."""
    logger.info("Reading %s ...", pdf_path.name)
    reader = PdfReader(str(pdf_path))
    meta = resolve_act_metadata(pdf_path, reader)
    num_pages = len(reader.pages)
    logger.info("  -> %s (%s), %d pages", meta["act_name"], meta["act_short"], num_pages)

    # Step 1: Parse lines across all pages into logical statutory blocks
    raw_blocks: list[dict[str, Any]] = []
    current_chapter = "Preliminary"
    current_section = "Preamble"
    buf_lines: list[str] = []
    buf_page_start = 1
    buf_page_end = 1

    def flush_block() -> None:
        nonlocal buf_lines
        text = clean_text("\n".join(buf_lines))
        if text:
            raw_blocks.append(
                {
                    "chapter": current_chapter,
                    "section_number": current_section,
                    "page_start": buf_page_start,
                    "page_end": buf_page_end,
                    "text": text,
                }
            )
        buf_lines = []

    for page_idx, page in enumerate(reader.pages, start=1):
        try:
            page_text = page.extract_text() or ""
        except Exception as exc:
            logger.warning("Failed to extract page %d of %s: %s", page_idx, pdf_path.name, exc)
            continue

        for raw_line in page_text.splitlines():
            line = raw_line.strip()
            if not line:
                if buf_lines:
                    buf_lines.append("")
                continue

            # Skip standalone page numbers / Gazette running headers
            if re.fullmatch(r"\d{1,4}", line):
                continue

            chap_match = CHAPTER_RE.match(line)
            if chap_match and len(line) < 120:
                flush_block()
                chap_head = chap_match.group(1).upper()
                chap_rest = (chap_match.group(2) or "").strip()
                current_chapter = f"{chap_head} — {chap_rest}" if chap_rest else chap_head
                buf_page_start = page_idx
                buf_page_end = page_idx
                buf_lines.append(line)
                continue

            sec_match = EXPLICIT_SEC_RE.match(line) or NUMBERED_SEC_RE.match(line)
            if sec_match:
                candidate_num = sec_match.group(1)
                # Guard against false positives like years ("2023.") or tiny TOC lines
                num_val = int(re.match(r"\d+", candidate_num).group(0))
                if 1 <= num_val <= 600:
                    flush_block()
                    current_section = candidate_num
                    buf_page_start = page_idx
                    buf_page_end = page_idx
                    buf_lines.append(line)
                    continue

            if not buf_lines:
                buf_page_start = page_idx
            buf_page_end = page_idx
            buf_lines.append(line)

    flush_block()

    # Step 2: Merge short orphan headings (< ORPHAN_THRESHOLD chars) into the next block,
    # and pack adjacent small sections up toward TARGET_MIN_CHARS..TARGET_MAX_CHARS
    merged_blocks: list[dict[str, Any]] = []
    carry_orphan: dict[str, Any] | None = None

    for blk in raw_blocks:
        if carry_orphan is not None:
            blk = {
                "chapter": blk["chapter"] or carry_orphan["chapter"],
                "section_number": blk["section_number"] if blk["section_number"] != "Preamble" else carry_orphan["section_number"],
                "page_start": carry_orphan["page_start"],
                "page_end": blk["page_end"],
                "text": f"{carry_orphan['text']}\n\n{blk['text']}",
            }
            carry_orphan = None

        if len(blk["text"]) < ORPHAN_THRESHOLD:
            carry_orphan = blk
            continue

        # Merge consecutive short blocks in the same chapter if combined <= TARGET_MAX_CHARS
        if (
            merged_blocks
            and merged_blocks[-1]["chapter"] == blk["chapter"]
            and len(merged_blocks[-1]["text"]) < TARGET_MIN_CHARS
            and len(merged_blocks[-1]["text"]) + len(blk["text"]) + 2 <= TARGET_MAX_CHARS
        ):
            prev = merged_blocks[-1]
            prev["text"] = f"{prev['text']}\n\n{blk['text']}"
            prev["page_end"] = blk["page_end"]
            if blk["section_number"] not in prev["section_number"].split(", "):
                prev["section_number"] = f"{prev['section_number']}, {blk['section_number']}"
        else:
            merged_blocks.append(blk)

    if carry_orphan is not None:
        if merged_blocks:
            merged_blocks[-1]["text"] += f"\n\n{carry_orphan['text']}"
            merged_blocks[-1]["page_end"] = carry_orphan["page_end"]
        else:
            merged_blocks.append(carry_orphan)

    # Step 3: Split oversized blocks > TARGET_MAX_CHARS and assign deterministic IDs
    final_chunks: list[dict[str, Any]] = []
    chunk_counter = 0
    for blk in merged_blocks:
        sub_texts = split_oversized_text(blk["text"], TARGET_MAX_CHARS, OVERLAP_CHARS)
        primary_sec = blk["section_number"].split(",")[0].strip().replace(" ", "_")
        for sub_idx, sub_text in enumerate(sub_texts):
            if len(sub_text) < 40 and final_chunks:
                final_chunks[-1]["text"] += f"\n{sub_text}"
                final_chunks[-1]["page_end"] = blk["page_end"]
                continue
            chunk_id = f"{meta['act_short']}_{primary_sec}_{chunk_counter}"
            chunk_counter += 1
            final_chunks.append(
                {
                    "id": chunk_id,
                    "act_name": meta["act_name"],
                    "act_short": meta["act_short"],
                    "section_number": blk["section_number"],
                    "chapter": blk["chapter"],
                    "page_start": blk["page_start"],
                    "page_end": blk["page_end"],
                    "india_code_url": meta["india_code_url"],
                    "text": sub_text,
                }
            )

    logger.info("  -> Extracted %d chunks from %s", len(final_chunks), pdf_path.name)
    return final_chunks


def embed_single_chunk(client: Any, chunk: dict[str, Any], max_retries: int = 6) -> tuple[str, np.ndarray]:
    """
    Embed ONE chunk per API call using gemini-embedding-2 (1536-d).
    NEVER pass a list to gemini-embedding-2 because it aggregates lists into a single vector.
    """
    title = f"{chunk['act_name']} ({chunk['act_short']}) | Section/Article {chunk['section_number']} | {chunk['chapter']}"
    content = f"title: {title} | text: {chunk['text']}"

    for attempt in range(max_retries):
        try:
            resp = client.models.embed_content(
                model=EMBED_MODEL,
                contents=content,
                config={"output_dimensionality": EMBED_DIM},
            )
            vec = np.asarray(resp.embeddings[0].values, dtype=np.float32)
            norm = float(np.linalg.norm(vec))
            if norm > 0.0:
                vec = vec / norm
            return chunk["id"], vec
        except Exception as exc:
            if attempt == max_retries - 1:
                raise RuntimeError(f"Failed embedding chunk {chunk['id']} after {max_retries} attempts: {exc}") from exc
            sleep_s = min(60.0, (2.0 ** attempt) + random.uniform(0.2, 1.0))
            logger.warning("Retry %d/%d for %s after error: %s (sleeping %.1fs)", attempt + 1, max_retries, chunk["id"], exc, sleep_s)
            time.sleep(sleep_s)

    raise RuntimeError(f"Unreachable retry loop exit for {chunk['id']}")


def embed_chunks_with_checkpoint(
    chunks: list[dict[str, Any]],
    out_dir: Path,
    max_workers: int = 8,
    checkpoint_every: int = 100,
) -> np.ndarray:
    """Embed all chunks concurrently (1 chunk per call) with checkpointing."""
    from google import genai  # local import so --skip-embed works without API key

    api_key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
    if not api_key:
        raise EnvironmentError(
            "GEMINI_API_KEY (or GOOGLE_API_KEY) is not set. Set it in .env or environment, or pass --skip-embed."
        )

    client = genai.Client(api_key=api_key)
    ckpt_path = out_dir / ".embed_checkpoint.npz"
    cached: dict[str, np.ndarray] = {}

    if ckpt_path.exists():
        try:
            data = np.load(ckpt_path, allow_pickle=False)
            ids = data["ids"].tolist()
            vecs = data["vecs"]
            for cid, vec in zip(ids, vecs):
                cached[str(cid)] = vec.astype(np.float32)
            logger.info("Loaded %d cached embeddings from %s", len(cached), ckpt_path.name)
        except Exception as exc:
            logger.warning("Ignoring corrupt checkpoint %s: %s", ckpt_path, exc)

    pending = [c for c in chunks if c["id"] not in cached]
    logger.info("Embedding %d pending chunks (%d already cached) with %d workers ...", len(pending), len(chunks) - len(pending), max_workers)

    def save_checkpoint() -> None:
        if not cached:
            return
        ids_arr = np.array(list(cached.keys()), dtype=str)
        vecs_arr = np.vstack([cached[k] for k in cached.keys()]).astype(np.float32)
        np.savez(ckpt_path, ids=ids_arr, vecs=vecs_arr)

    completed = 0
    if pending:
        with ThreadPoolExecutor(max_workers=max_workers) as executor:
            futures = {executor.submit(embed_single_chunk, client, ch): ch["id"] for ch in pending}
            for fut in as_completed(futures):
                cid, vec = fut.result()
                cached[cid] = vec
                completed += 1
                if completed % checkpoint_every == 0 or completed == len(pending):
                    save_checkpoint()
                    logger.info("  Embedded %d / %d pending chunks (checkpoint saved)", completed, len(pending))

    # Assemble final L2-normalized float32 matrix in exact metadata order
    matrix = np.vstack([cached[c["id"]] for c in chunks]).astype(np.float32)
    norms = np.linalg.norm(matrix, axis=1, keepdims=True)
    matrix = matrix / np.maximum(norms, 1e-12)

    # Clean up checkpoint after successful full build
    if ckpt_path.exists():
        try:
            ckpt_path.unlink()
        except OSError:
            pass
    return matrix


def save_artifacts(chunks: list[dict[str, Any]], embeddings: np.ndarray | None, out_dir: Path) -> None:
    """Save metadata.json, bm25.pkl, and (if embedded) embeddings.npy + index.faiss."""
    out_dir.mkdir(parents=True, exist_ok=True)

    meta_path = out_dir / "metadata.json"
    with meta_path.open("w", encoding="utf-8") as f:
        json.dump(chunks, f, ensure_ascii=False, indent=2)
    logger.info("Saved %d chunk records -> %s", len(chunks), meta_path)

    corpus_tokens = [
        tokenize(f"{c['act_name']} {c['act_short']} Section {c['section_number']} {c['chapter']} {c['text']}")
        for c in chunks
    ]
    bm25 = BM25Okapi(corpus_tokens)
    bm25_path = out_dir / "bm25.pkl"
    with bm25_path.open("wb") as f:
        pickle.dump(bm25, f)
    logger.info("Saved BM25 index -> %s", bm25_path)

    if embeddings is not None:
        emb_path = out_dir / "embeddings.npy"
        np.save(emb_path, embeddings.astype(np.float32))
        logger.info("Saved embeddings %s -> %s", embeddings.shape, emb_path)

        if faiss is not None:
            index = faiss.IndexFlatIP(embeddings.shape[1])
            index.add(np.ascontiguousarray(embeddings, dtype=np.float32))
            faiss_path = out_dir / "index.faiss"
            faiss.write_index(index, str(faiss_path))
            logger.info("Saved FAISS IndexFlatIP (%d vectors) -> %s", index.ntotal, faiss_path)
        else:
            logger.warning("faiss is not installed; skipping index.faiss (numpy dot-product fallback ready).")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Build NyayaMitra AI statutory RAG index from legal_docs PDFs.")
    parser.add_argument("--docs-dir", type=Path, default=DEFAULT_DOCS_DIR, help="Directory containing statutory PDFs.")
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR, help="Output directory for index artifacts.")
    parser.add_argument("--limit", type=int, default=None, help="Limit total number of chunks (for fast dev testing).")
    parser.add_argument("--skip-embed", action="store_true", help="Dry-run chunking + BM25 without calling Gemini API.")
    parser.add_argument("--workers", type=int, default=8, help="ThreadPoolExecutor worker count (default: 8).")
    return parser.parse_args()


def main() -> int:
    load_dotenv(PROJECT_ROOT / ".env")
    load_dotenv(PROJECT_ROOT / "backend" / ".env")
    args = parse_args()

    if not args.docs_dir.exists():
        logger.error("Documents directory not found: %s", args.docs_dir)
        return 1

    pdf_files = [
        args.docs_dir / name
        for name in ["constitution.pdf", "BNS_2023.pdf", "BNSS_2023.pdf", "BNA_2023.pdf"]
        if (args.docs_dir / name).exists()
    ]
    if not pdf_files:
        pdf_files = sorted(args.docs_dir.glob("*.pdf"))
    if not pdf_files:
        logger.error("No PDF files found in %s", args.docs_dir)
        return 1

    all_chunks: list[dict[str, Any]] = []
    for pdf_path in pdf_files:
        all_chunks.extend(extract_statute_chunks(pdf_path))

    if args.limit is not None and args.limit > 0:
        logger.info("Applying --limit %d (from %d total chunks)", args.limit, len(all_chunks))
        all_chunks = all_chunks[: args.limit]

    lengths = [len(c["text"]) for c in all_chunks]
    if lengths:
        logger.info(
            "Chunk stats: count=%d | min=%d | median=%d | mean=%d | max=%d chars",
            len(lengths),
            min(lengths),
            int(np.median(lengths)),
            int(np.mean(lengths)),
            max(lengths),
        )

    embeddings: np.ndarray | None = None
    if args.skip_embed:
        logger.info("--skip-embed set: skipping Gemini embedding step.")
    else:
        args.out_dir.mkdir(parents=True, exist_ok=True)
        embeddings = embed_chunks_with_checkpoint(all_chunks, args.out_dir, max_workers=args.workers)

    save_artifacts(all_chunks, embeddings, args.out_dir)
    logger.info("Statute index build complete.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
