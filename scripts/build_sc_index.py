#!/usr/bin/env python3
"""
Build the Supreme Court of India open-data analytics & semantic judgment index
for NyayaMitra AI using AWS Open Data (`s3://indian-supreme-court-judgments`).

Outputs in `backend/data/judgments/`:
  a) `sc_stats_1950_2025.parquet` — aggregated disposal duration (days/years),
     disposal_nature counts, case categories, year, court, and bench size for
     empirical duration & relief analytics.
  b) `embeddings.npy` (float32, L2-normalized), optional `index.faiss`,
     `bm25.pkl`, and `metadata.json` for recent (2020-2025) Supreme Court
     judgments embedded via `gemini-embedding-2` (1536-d, one chunk per call).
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
import urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any

import duckdb
import numpy as np
from dotenv import load_dotenv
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
logger = logging.getLogger("build_sc_index")

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT_DIR = PROJECT_ROOT / "backend" / "data" / "judgments"

S3_METADATA_GLOB = "s3://indian-supreme-court-judgments/metadata/parquet/year=*/metadata.parquet"
S3_REGION = "ap-south-1"

EMBED_MODEL = "gemini-embedding-2"
EMBED_DIM = 1536
TOKEN_RE = re.compile(r"[a-z0-9]+")


def tokenize(text: str) -> list[str]:
    """Deterministic lowercase alphanumeric tokenizer for BM25."""
    return TOKEN_RE.findall(text.lower())


def init_duckdb_s3() -> duckdb.DuckDBPyConnection:
    """Initialize DuckDB with httpfs configured for anonymous unsigned S3 access in ap-south-1."""
    con = duckdb.connect(database=":memory:")
    con.execute("INSTALL httpfs;")
    con.execute("LOAD httpfs;")
    con.execute(f"SET s3_region='{S3_REGION}';")
    # Force unsigned anonymous requests so local AWS env vars never break public bucket access
    con.execute("SET s3_access_key_id='';")
    con.execute("SET s3_secret_access_key='';")
    con.execute("SET s3_session_token='';")
    return con


def discover_schema(con: duckdb.DuckDBPyConnection) -> set[str]:
    """Inspect available columns in the remote Supreme Court parquet dataset."""
    sample_uri = "s3://indian-supreme-court-judgments/metadata/parquet/year=2024/metadata.parquet"
    try:
        rows = con.execute(f"DESCRIBE SELECT * FROM read_parquet('{sample_uri}') LIMIT 1").fetchall()
    except Exception:
        rows = con.execute(f"DESCRIBE SELECT * FROM read_parquet('{S3_METADATA_GLOB}', hive_partitioning=true) LIMIT 1").fetchall()
    cols = {str(r[0]).lower() for r in rows}
    logger.info("Discovered remote parquet columns: %s", sorted(cols))
    return cols


def col_expr(cols: set[str], candidates: list[str], default_sql: str = "NULL") -> str:
    """Return the first matching column name from candidates, else default_sql."""
    for name in candidates:
        if name.lower() in cols:
            return f'"{name}"'
    return default_sql


def build_stats_parquet(con: duckdb.DuckDBPyConnection, cols: set[str], out_path: Path) -> int:
    """
    Aggregate 1950-2025 Supreme Court disposal statistics into a compact parquet file:
      year, court, case_category, disposal_nature, bench,
      case_count, avg_duration_days, median_duration_days, avg_duration_years
    """
    logger.info("Building empirical SC statistics parquet (1950-2025) from AWS Open Data ...")

    decision_col = col_expr(cols, ["decision_date", "date_of_decision", "judgment_date"])
    filing_col = col_expr(cols, ["filing_date", "registration_date", "date_of_filing"])
    disposal_col = col_expr(cols, ["disposal_nature", "disposal", "nature_of_disposal"], "'Unknown'")
    court_col = col_expr(cols, ["court", "court_name"], "'Supreme Court of India'")
    judge_col = col_expr(cols, ["judge", "judges", "coram", "author_judge"], "'Unknown'")
    case_id_col = col_expr(cols, ["case_id", "cnr", "diary_no", "title"], "''")
    title_col = col_expr(cols, ["title", "case_title", "description"], "''")

    # Derive filing year fallback from case_id/title (e.g. 'Criminal Appeal No. 123 of 2018')
    # when explicit filing_date column is absent
    if filing_col != "NULL":
        duration_days_sql = f"""
            CASE
                WHEN TRY_CAST({decision_col} AS DATE) IS NOT NULL
                 AND TRY_CAST({filing_col} AS DATE) IS NOT NULL
                 AND DATEDIFF('day', TRY_CAST({filing_col} AS DATE), TRY_CAST({decision_col} AS DATE)) BETWEEN 0 AND 18250
                THEN DATEDIFF('day', TRY_CAST({filing_col} AS DATE), TRY_CAST({decision_col} AS DATE))
                ELSE NULL
            END
        """
    else:
        duration_days_sql = f"""
            CASE
                WHEN TRY_CAST({decision_col} AS DATE) IS NOT NULL
                 AND TRY_CAST(regexp_extract(COALESCE(CAST({case_id_col} AS VARCHAR), '') || ' ' || COALESCE(CAST({title_col} AS VARCHAR), ''), '(19[5-9][0-9]|20[0-2][0-9])', 1) AS INTEGER) IS NOT NULL
                 AND (EXTRACT(YEAR FROM TRY_CAST({decision_col} AS DATE)) - TRY_CAST(regexp_extract(COALESCE(CAST({case_id_col} AS VARCHAR), '') || ' ' || COALESCE(CAST({title_col} AS VARCHAR), ''), '(19[5-9][0-9]|20[0-2][0-9])', 1) AS INTEGER)) BETWEEN 0 AND 50
                THEN (EXTRACT(YEAR FROM TRY_CAST({decision_col} AS DATE)) - TRY_CAST(regexp_extract(COALESCE(CAST({case_id_col} AS VARCHAR), '') || ' ' || COALESCE(CAST({title_col} AS VARCHAR), ''), '(19[5-9][0-9]|20[0-2][0-9])', 1) AS INTEGER)) * 365.25
                ELSE NULL
            END
        """

    case_category_sql = f"""
        CASE
            WHEN LOWER(COALESCE(CAST({case_id_col} AS VARCHAR), '') || ' ' || COALESCE(CAST({title_col} AS VARCHAR), '')) LIKE '%criminal%' THEN 'Criminal'
            WHEN LOWER(COALESCE(CAST({case_id_col} AS VARCHAR), '') || ' ' || COALESCE(CAST({title_col} AS VARCHAR), '')) LIKE '%writ%' THEN 'Constitutional / Writ'
            WHEN LOWER(COALESCE(CAST({case_id_col} AS VARCHAR), '') || ' ' || COALESCE(CAST({title_col} AS VARCHAR), '')) LIKE '%slp%'
              OR LOWER(COALESCE(CAST({case_id_col} AS VARCHAR), '') || ' ' || COALESCE(CAST({title_col} AS VARCHAR), '')) LIKE '%special leave%' THEN 'Special Leave Petition'
            WHEN LOWER(COALESCE(CAST({case_id_col} AS VARCHAR), '') || ' ' || COALESCE(CAST({title_col} AS VARCHAR), '')) LIKE '%civil%' THEN 'Civil'
            WHEN LOWER(COALESCE(CAST({case_id_col} AS VARCHAR), '') || ' ' || COALESCE(CAST({title_col} AS VARCHAR), '')) LIKE '%review%' THEN 'Review / Curative'
            WHEN LOWER(COALESCE(CAST({case_id_col} AS VARCHAR), '') || ' ' || COALESCE(CAST({title_col} AS VARCHAR), '')) LIKE '%transfer%' THEN 'Transfer Petition'
            ELSE 'Other / Miscellaneous'
        END
    """

    bench_sql = f"""
        CASE
            WHEN {judge_col} IS NULL OR TRIM(CAST({judge_col} AS VARCHAR)) = '' THEN 'Unknown'
            WHEN (LENGTH(CAST({judge_col} AS VARCHAR)) - LENGTH(REPLACE(CAST({judge_col} AS VARCHAR), ',', ''))) >= 4 THEN 'Constitution Bench (5+ Judges)'
            WHEN (LENGTH(CAST({judge_col} AS VARCHAR)) - LENGTH(REPLACE(CAST({judge_col} AS VARCHAR), ',', ''))) = 2 THEN 'Three-Judge Bench'
            WHEN (LENGTH(CAST({judge_col} AS VARCHAR)) - LENGTH(REPLACE(CAST({judge_col} AS VARCHAR), ',', ''))) = 1 THEN 'Division Bench (2 Judges)'
            ELSE 'Single / Unspecified Bench'
        END
    """

    year_sql = "TRY_CAST(year AS INTEGER)" if "year" in cols else f"EXTRACT(YEAR FROM TRY_CAST({decision_col} AS DATE))"

    query = f"""
        COPY (
            WITH base AS (
                SELECT
                    {year_sql} AS year,
                    COALESCE(NULLIF(TRIM(CAST({court_col} AS VARCHAR)), ''), 'Supreme Court of India') AS court,
                    {case_category_sql} AS case_category,
                    COALESCE(NULLIF(TRIM(CAST({disposal_col} AS VARCHAR)), ''), 'Unknown') AS disposal_nature,
                    {bench_sql} AS bench,
                    {duration_days_sql} AS duration_days
                FROM read_parquet('{S3_METADATA_GLOB}', hive_partitioning=true, union_by_name=true)
                WHERE {year_sql} BETWEEN 1950 AND 2025
            )
            SELECT
                year,
                court,
                case_category,
                disposal_nature,
                bench,
                COUNT(*)::BIGINT AS case_count,
                ROUND(AVG(duration_days), 1) AS avg_duration_days,
                ROUND(MEDIAN(duration_days), 1) AS median_duration_days,
                ROUND(AVG(duration_days) / 365.25, 2) AS avg_duration_years
            FROM base
            GROUP BY year, court, case_category, disposal_nature, bench
            ORDER BY year DESC, case_count DESC
        ) TO '{out_path.as_posix()}' (FORMAT PARQUET, COMPRESSION ZSTD);
    """

    out_path.parent.mkdir(parents=True, exist_ok=True)
    con.execute(query)
    row_count = con.execute(f"SELECT COUNT(*) FROM read_parquet('{out_path.as_posix()}')").fetchone()[0]
    logger.info("Saved %d aggregated rows -> %s", row_count, out_path)
    return int(row_count)


def build_escr_url(row: dict[str, Any]) -> str:
    """Construct an official e-SCR / Supreme Court reference URL for a judgment."""
    nc = str(row.get("nc_display") or "").strip()
    citation = str(row.get("citation") or "").strip()
    title = str(row.get("title") or "").strip()
    query = nc or citation or title
    if query:
        return f"https://digiscr.sci.gov.in/?q={urllib.parse.quote_plus(query)}"
    return "https://digiscr.sci.gov.in/"


def fetch_recent_judgments(
    con: duckdb.DuckDBPyConnection,
    cols: set[str],
    max_judgments: int = 500,
) -> list[dict[str, Any]]:
    """Select recent (2020-2025) Supreme Court judgments with rich metadata."""
    logger.info("Fetching up to %d recent (2020-2025) Supreme Court judgments ...", max_judgments)

    recent_globs = [
        f"s3://indian-supreme-court-judgments/metadata/parquet/year={yr}/metadata.parquet"
        for yr in range(2025, 2019, -1)
    ]

    case_id_col = col_expr(cols, ["case_id", "cnr", "path"], "''")
    title_col = col_expr(cols, ["title", "case_title"], "''")
    citation_col = col_expr(cols, ["citation", "nc_display"], "''")
    nc_col = col_expr(cols, ["nc_display"], "''")
    decision_col = col_expr(cols, ["decision_date", "date_of_decision"], "''")
    disposal_col = col_expr(cols, ["disposal_nature", "disposal"], "'Unknown'")
    judge_col = col_expr(cols, ["judge", "author_judge", "judges"], "'Unknown'")
    desc_col = col_expr(cols, ["description", "headnote", "summary"], "''")
    pet_col = col_expr(cols, ["petitioner"], "''")
    resp_col = col_expr(cols, ["respondent"], "''")

    collected: list[dict[str, Any]] = []
    seen_ids: set[str] = set()

    for uri in recent_globs:
        remaining = max_judgments - len(collected)
        if remaining <= 0:
            break
        # Balance across 2020-2025 so we get broad recent coverage
        per_year_cap = min(remaining, max(100, (max_judgments // 5) + 25))
        sql = f"""
            SELECT
                CAST({case_id_col} AS VARCHAR) AS case_id,
                CAST({title_col} AS VARCHAR) AS title,
                CAST({citation_col} AS VARCHAR) AS citation,
                CAST({nc_col} AS VARCHAR) AS nc_display,
                CAST({decision_col} AS VARCHAR) AS decision_date,
                CAST({disposal_col} AS VARCHAR) AS disposal_nature,
                CAST({judge_col} AS VARCHAR) AS judge,
                CAST({desc_col} AS VARCHAR) AS description,
                CAST({pet_col} AS VARCHAR) AS petitioner,
                CAST({resp_col} AS VARCHAR) AS respondent
            FROM read_parquet('{uri}')
            WHERE {title_col} IS NOT NULL
              AND LENGTH(TRIM(CAST({title_col} AS VARCHAR))) > 5
            ORDER BY
                CASE WHEN {desc_col} IS NOT NULL AND LENGTH(CAST({desc_col} AS VARCHAR)) > 40 THEN 0 ELSE 1 END,
                TRY_CAST({decision_col} AS DATE) DESC NULLS LAST
            LIMIT {per_year_cap}
        """
        try:
            rows = con.execute(sql).fetchall()
            col_names = [d[0] for d in con.description]
        except Exception as exc:
            logger.warning("Skipping %s (unavailable or empty): %s", uri, exc)
            continue

        for raw in rows:
            rec = dict(zip(col_names, raw))
            cid = str(rec.get("case_id") or "").strip() or f"SC_{len(collected)+1}"
            if cid in seen_ids:
                continue
            seen_ids.add(cid)

            title = re.sub(r"\s+", " ", str(rec.get("title") or "")).strip()
            citation = re.sub(r"\s+", " ", str(rec.get("citation") or rec.get("nc_display") or "")).strip()
            decision_date = str(rec.get("decision_date") or "").strip()[:10]
            disposal_nature = re.sub(r"\s+", " ", str(rec.get("disposal_nature") or "Unknown")).strip()
            judge = re.sub(r"\s+", " ", str(rec.get("judge") or "Unknown")).strip()
            description = re.sub(r"\s+", " ", str(rec.get("description") or "")).strip()
            petitioner = re.sub(r"\s+", " ", str(rec.get("petitioner") or "")).strip()
            respondent = re.sub(r"\s+", " ", str(rec.get("respondent") or "")).strip()

            summary_parts = [f"Case: {title}."]
            if citation:
                summary_parts.append(f"Citation: {citation}.")
            if decision_date:
                summary_parts.append(f"Decided on: {decision_date}.")
            if disposal_nature and disposal_nature != "Unknown":
                summary_parts.append(f"Disposal: {disposal_nature}.")
            if judge and judge != "Unknown":
                summary_parts.append(f"Bench/Judge: {judge}.")
            if petitioner or respondent:
                summary_parts.append(f"Parties: {petitioner} vs {respondent}.")
            if description:
                summary_parts.append(f"Summary: {description[:1400]}")

            summary_text = " ".join(summary_parts).strip()

            collected.append(
                {
                    "case_id": cid,
                    "title": title,
                    "citation": citation,
                    "decision_date": decision_date,
                    "disposal_nature": disposal_nature,
                    "judge": judge,
                    "e_scr_url": build_escr_url(rec),
                    "summary_text": summary_text,
                }
            )
            if len(collected) >= max_judgments:
                break

    logger.info("Collected %d Supreme Court judgments for indexing.", len(collected))
    return collected


def embed_single_judgment(client: Any, item: dict[str, Any], max_retries: int = 6) -> tuple[str, np.ndarray]:
    """
    Embed ONE judgment per API call using gemini-embedding-2 (1536-d).
    NEVER pass a list to gemini-embedding-2.
    """
    title = f"{item['title']} | {item['citation']} ({item['decision_date']})"
    content = f"title: {title} | text: {item['summary_text']}"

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
            return item["case_id"], vec
        except Exception as exc:
            if attempt == max_retries - 1:
                raise RuntimeError(f"Failed embedding {item['case_id']} after {max_retries} attempts: {exc}") from exc
            sleep_s = min(60.0, (2.0 ** attempt) + random.uniform(0.2, 1.0))
            logger.warning("Retry %d/%d for %s after error: %s (sleeping %.1fs)", attempt + 1, max_retries, item["case_id"], exc, sleep_s)
            time.sleep(sleep_s)

    raise RuntimeError(f"Unreachable retry exit for {item['case_id']}")


def embed_judgments_with_checkpoint(
    judgments: list[dict[str, Any]],
    out_dir: Path,
    max_workers: int = 8,
    checkpoint_every: int = 50,
) -> np.ndarray:
    """Embed judgments one-by-one concurrently with checkpointing."""
    from google import genai

    api_key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
    if not api_key:
        raise EnvironmentError(
            "GEMINI_API_KEY (or GOOGLE_API_KEY) is not set. Set it in .env or environment, or pass --skip-embed."
        )

    client = genai.Client(api_key=api_key)
    ckpt_path = out_dir / ".sc_embed_checkpoint.npz"
    cached: dict[str, np.ndarray] = {}

    if ckpt_path.exists():
        try:
            data = np.load(ckpt_path, allow_pickle=False)
            for cid, vec in zip(data["ids"].tolist(), data["vecs"]):
                cached[str(cid)] = vec.astype(np.float32)
            logger.info("Loaded %d cached judgment embeddings from checkpoint.", len(cached))
        except Exception as exc:
            logger.warning("Ignoring corrupt checkpoint %s: %s", ckpt_path, exc)

    pending = [j for j in judgments if j["case_id"] not in cached]
    logger.info("Embedding %d pending judgments (%d cached) with %d workers ...", len(pending), len(judgments) - len(pending), max_workers)

    def save_checkpoint() -> None:
        if not cached:
            return
        np.savez(
            ckpt_path,
            ids=np.array(list(cached.keys()), dtype=str),
            vecs=np.vstack([cached[k] for k in cached.keys()]).astype(np.float32),
        )

    completed = 0
    if pending:
        with ThreadPoolExecutor(max_workers=max_workers) as executor:
            futures = {executor.submit(embed_single_judgment, client, j): j["case_id"] for j in pending}
            for fut in as_completed(futures):
                cid, vec = fut.result()
                cached[cid] = vec
                completed += 1
                if completed % checkpoint_every == 0 or completed == len(pending):
                    save_checkpoint()
                    logger.info("  Embedded %d / %d judgments (checkpoint saved)", completed, len(pending))

    matrix = np.vstack([cached[j["case_id"]] for j in judgments]).astype(np.float32)
    norms = np.linalg.norm(matrix, axis=1, keepdims=True)
    matrix = matrix / np.maximum(norms, 1e-12)

    if ckpt_path.exists():
        try:
            ckpt_path.unlink()
        except OSError:
            pass
    return matrix


def save_judgment_index(judgments: list[dict[str, Any]], embeddings: np.ndarray | None, out_dir: Path) -> None:
    """Save metadata.json, bm25.pkl, embeddings.npy, and optional index.faiss."""
    out_dir.mkdir(parents=True, exist_ok=True)

    meta_path = out_dir / "metadata.json"
    with meta_path.open("w", encoding="utf-8") as f:
        json.dump(judgments, f, ensure_ascii=False, indent=2)
    logger.info("Saved %d judgment records -> %s", len(judgments), meta_path)

    corpus_tokens = [
        tokenize(f"{j['title']} {j['citation']} {j['disposal_nature']} {j['judge']} {j['summary_text']}")
        for j in judgments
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
            logger.warning("faiss is not installed; skipping index.faiss.")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Build NyayaMitra AI Supreme Court open-data stats & judgment RAG index.")
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR, help="Output directory (default: backend/data/judgments).")
    parser.add_argument("--max-judgments", type=int, default=500, help="Max recent (2020-2025) judgments to index (default: 500).")
    parser.add_argument("--skip-embed", action="store_true", help="Skip Gemini embeddings (still builds parquet stats, metadata.json, bm25.pkl).")
    parser.add_argument("--skip-stats", action="store_true", help="Skip rebuilding sc_stats_1950_2025.parquet.")
    parser.add_argument("--workers", type=int, default=8, help="ThreadPoolExecutor worker count (default: 8).")
    return parser.parse_args()


def main() -> int:
    load_dotenv(PROJECT_ROOT / ".env")
    load_dotenv(PROJECT_ROOT / "backend" / ".env")
    args = parse_args()
    args.out_dir.mkdir(parents=True, exist_ok=True)

    try:
        con = init_duckdb_s3()
        cols = discover_schema(con)
    except Exception as exc:
        logger.error("Failed to connect to AWS Open Data S3 via DuckDB httpfs: %s", exc)
        return 1

    if not args.skip_stats:
        try:
            stats_path = args.out_dir / "sc_stats_1950_2025.parquet"
            build_stats_parquet(con, cols, stats_path)
        except Exception as exc:
            logger.error("Failed building sc_stats_1950_2025.parquet: %s", exc)
            return 1

    try:
        judgments = fetch_recent_judgments(con, cols, max_judgments=args.max_judgments)
    except Exception as exc:
        logger.error("Failed fetching recent judgments: %s", exc)
        return 1
    finally:
        con.close()

    if not judgments:
        logger.error("No judgments fetched from AWS Open Data.")
        return 1

    embeddings: np.ndarray | None = None
    if args.skip_embed:
        logger.info("--skip-embed set: skipping Gemini embedding step.")
    else:
        embeddings = embed_judgments_with_checkpoint(judgments, args.out_dir, max_workers=args.workers)

    save_judgment_index(judgments, embeddings, args.out_dir)
    logger.info("Supreme Court index build complete.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
