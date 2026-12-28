"""Outcome & Timeline Analytics Router: Empirical SC disposal distributions, duration quartiles, and e-SCR precedents."""

from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Header, HTTPException, Query
from pydantic import BaseModel, Field

from app.services.outcome_engine import OutcomeEngine

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/outcome", tags=["Outcome Analytics"])
outcome_engine = OutcomeEngine()


class OutcomeEstimateRequest(BaseModel):
    case_type: str = Field(..., min_length=1, description="Case category (e.g. 'Criminal', 'Civil', 'Writ Petition', 'Bail').")
    court_level: Optional[str] = Field(default=None, description="Court level (e.g. 'District Court', 'High Court', 'Supreme Court').")
    state: Optional[str] = Field(default=None, description="Indian State or UT.")
    sections: Optional[List[str]] = Field(default=None, description="Invoked statutory sections (e.g. ['BNS 318(4)', 'IPC 420']).")
    facts: str = Field(..., min_length=1, description="Brief case facts or legal issue.")
    stage: Optional[str] = Field(default=None, description="Current procedural stage.")
    language: Optional[str] = Field(default="en", description="Preferred narrative language code.")
    model: Optional[str] = Field(default=None, description="Optional model hint.")


class OutcomeCompareRequest(BaseModel):
    case_ids: List[str] = Field(default_factory=list, description="2 to 3 Supreme Court case_ids to compare side by side.")
    focus_question: Optional[str] = Field(default=None, description="Optional legal issue or question guiding the comparison.")
    language: Optional[str] = Field(default="en", description="Preferred output language code.")


@router.get("/status")
def outcome_index_status() -> Dict[str, Any]:
    """Check status of loaded Supreme Court judgment vector/BM25 indices and DuckDB parquet."""
    return outcome_engine.status()


@router.get("/search")
def search_precedents_endpoint(
    q: str = Query(default="", description="Search query over indexed Supreme Court judgments."),
    limit: int = Query(default=8, ge=1, le=25),
    x_gemini_api_key: Optional[str] = Header(default=None, alias="X-Gemini-Api-Key"),
) -> Dict[str, Any]:
    """Search indexed Supreme Court judgments for side-by-side comparison selection."""
    try:
        results = outcome_engine.search_cases(
            query=q,
            limit=limit,
            api_key_override=x_gemini_api_key,
        )
        return {"results": results, "count": len(results)}
    except Exception as exc:
        logger.exception("Precedent search failed")
        raise HTTPException(status_code=502, detail=f"Precedent search error: {exc}") from exc


@router.post("/compare")
def compare_precedents_endpoint(
    payload: OutcomeCompareRequest,
    x_gemini_api_key: Optional[str] = Header(default=None, alias="X-Gemini-Api-Key"),
) -> Dict[str, Any]:
    """Generate a side-by-side Supreme Court precedent comparison matrix (2–3 judgments)."""
    try:
        return outcome_engine.compare_precedents(
            case_ids=payload.case_ids,
            focus_question=payload.focus_question,
            language=payload.language or "en",
            api_key_override=x_gemini_api_key,
        )
    except ValueError as val_exc:
        raise HTTPException(status_code=400, detail=str(val_exc)) from val_exc
    except Exception as exc:
        logger.exception("Precedent comparison failed")
        raise HTTPException(status_code=502, detail=f"Precedent comparison error: {exc}") from exc


@router.post("/estimate")
def estimate_outcome_endpoint(
    payload: OutcomeEstimateRequest,
    x_gemini_api_key: Optional[str] = Header(default=None, alias="X-Gemini-Api-Key"),
) -> Dict[str, Any]:
    """Return empirical duration quartiles, historical SC disposal distribution, e-SCR precedents, and grounded narrative."""
    try:
        return outcome_engine.estimate(
            case_type=payload.case_type,
            facts=payload.facts,
            court_level=payload.court_level,
            state=payload.state,
            sections=payload.sections,
            stage=payload.stage,
            language=payload.language or "en",
            api_key_override=x_gemini_api_key,
        )
    except ValueError as val_exc:
        raise HTTPException(status_code=400, detail=str(val_exc)) from val_exc
    except Exception as exc:
        logger.exception("Outcome analytics estimation failed")
        raise HTTPException(status_code=502, detail=f"Outcome analytics error: {exc}") from exc
