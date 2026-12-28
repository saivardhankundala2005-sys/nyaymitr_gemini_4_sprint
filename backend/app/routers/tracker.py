"""Case Tracker Router: 16-char CNR parser, User + Public Sample Dockets, Live Court News, and Order Timeline + .ics."""

from __future__ import annotations

import logging
from typing import Any, Dict, Optional

from fastapi import APIRouter, Header, HTTPException, Query, Request
from pydantic import BaseModel, Field

from app.services.tracker_service import ECOURTS_DEEP_LINK, TrackerService

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/tracker", tags=["Case Tracker"])
tracker_service = TrackerService()


class CnrParseRequest(BaseModel):
    cnr: str = Field(..., min_length=1, description="16-character eCourts CNR number (e.g. TSHY010048212025).")


class TrackedCaseCreate(BaseModel):
    cnr: str = Field(..., min_length=1, description="16-character eCourts CNR number.")
    title: Optional[str] = Field(default=None, max_length=240)
    court: Optional[str] = Field(default=None, max_length=200)
    stage: Optional[str] = Field(default="Active", max_length=200)
    next_hearing: Optional[str] = Field(default=None, description="Next hearing date (YYYY-MM-DD).")
    notes: Optional[str] = Field(default="", max_length=2000)


def _effective_user_id(header_user_id: Optional[str]) -> str:
    uid = (header_user_id or "default_user").strip()
    return uid if uid else "default_user"


@router.post("/cnr")
def parse_cnr_endpoint(payload: CnrParseRequest) -> Dict[str, Any]:
    """Validate and decode a 16-character Indian eCourts CNR and return official eCourts deep-link."""
    return tracker_service.parse_cnr(payload.cnr)


@router.get("/cases")
def list_tracked_cases_endpoint(
    request: Request,
    limit: int = Query(default=50, ge=1, le=200),
    x_user_id: Optional[str] = Header(default=None, alias="X-User-Id"),
) -> Dict[str, Any]:
    """Return user's tracked cases from WorkspaceRepository plus 4 anonymized Public Sample Dockets."""
    user_id = _effective_user_id(x_user_id)
    repo = getattr(request.app.state, "repo", None)
    user_cases = repo.list_tracked_cases(user_id=user_id, limit=limit) if repo is not None else []
    for item in user_cases:
        item.setdefault("is_sample", False)
        item.setdefault("ecourts_url", ECOURTS_DEEP_LINK)

    samples = tracker_service.get_public_sample_dockets()
    combined = user_cases + samples
    return {
        "cases": combined,
        "user_count": len(user_cases),
        "sample_count": len(samples),
        "count": len(combined),
    }


@router.post("/cases", status_code=201)
def create_tracked_case_endpoint(
    request: Request,
    payload: TrackedCaseCreate,
    x_user_id: Optional[str] = Header(default=None, alias="X-User-Id"),
) -> Dict[str, Any]:
    """Save a new tracked case to the user's WorkspaceRepository docket."""
    user_id = _effective_user_id(x_user_id)
    repo = getattr(request.app.state, "repo", None)
    if repo is None:
        raise HTTPException(status_code=503, detail="Workspace repository is unavailable.")

    parsed = tracker_service.parse_cnr(payload.cnr)
    if not parsed.get("valid"):
        raise HTTPException(status_code=400, detail=parsed.get("error", "Invalid 16-character CNR."))

    record_data = {
        "cnr": parsed["cnr"],
        "title": payload.title or f"Case {parsed['cnr']} ({parsed['state_name']})",
        "court": payload.court or f"{parsed['state_name']} District / Establishment {parsed['district_code']}-{parsed['establishment_code']}",
        "state_code": parsed["state_code"],
        "state_name": parsed["state_name"],
        "district_code": parsed["district_code"],
        "establishment_code": parsed["establishment_code"],
        "year": parsed["year"],
        "stage": payload.stage or "Active",
        "next_hearing": payload.next_hearing,
        "notes": payload.notes or "",
        "ecourts_url": parsed["ecourts_url"],
        "is_sample": False,
        "badge": "My Tracked Case",
    }
    return repo.save_tracked_case(user_id=user_id, data=record_data)


@router.delete("/cases/{case_id}")
def delete_tracked_case_endpoint(
    request: Request,
    case_id: str,
    x_user_id: Optional[str] = Header(default=None, alias="X-User-Id"),
) -> Dict[str, Any]:
    """Delete a user's tracked case by ID."""
    if case_id.startswith("sample-"):
        raise HTTPException(status_code=400, detail="Built-in Public Sample Dockets cannot be deleted.")

    user_id = _effective_user_id(x_user_id)
    repo = getattr(request.app.state, "repo", None)
    if repo is None:
        raise HTTPException(status_code=503, detail="Workspace repository is unavailable.")

    deleted = repo.delete_record("tracked_cases", user_id=user_id, record_id=case_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Tracked case not found.")
    return {"deleted": True, "id": case_id}


@router.get("/news")
def get_court_news_endpoint(
    topic: Optional[str] = Query(default=None, description="Optional legal topic filter (e.g. 'BNS', 'bail', 'Supreme Court')."),
    limit: int = Query(default=10, ge=1, le=30),
    x_gemini_api_key: Optional[str] = Header(default=None, alias="X-Gemini-Api-Key"),
) -> Dict[str, Any]:
    """Fetch live Indian court news (Gemini Google Search Grounding + SC Open Data metadata, 10-min TTL cache)."""
    return tracker_service.get_court_news(
        topic=topic,
        limit=limit,
        api_key_override=x_gemini_api_key,
    )


async def _handle_order_timeline(
    request: Request,
    x_gemini_api_key: Optional[str],
) -> Dict[str, Any]:
    """Shared handler supporting both multipart/form-data (PDF/image upload) and application/json (order text)."""
    content_type = (request.headers.get("content-type") or "").lower()
    pdf_bytes: Optional[bytes] = None
    filename: Optional[str] = None
    file_mime: Optional[str] = None
    text: Optional[str] = None
    language: str = "en"

    if "multipart/form-data" in content_type:
        form = await request.form()
        upload = form.get("file")
        if upload is not None and hasattr(upload, "read"):
            pdf_bytes = await upload.read()
            filename = getattr(upload, "filename", None)
            file_mime = getattr(upload, "content_type", None)
        raw_text = form.get("text")
        if isinstance(raw_text, str):
            text = raw_text
        raw_lang = form.get("language")
        if isinstance(raw_lang, str) and raw_lang.strip():
            language = raw_lang.strip()
    else:
        try:
            body = await request.json()
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Invalid request body: {exc}") from exc
        if isinstance(body, dict):
            text = str(body.get("text") or "")
            if body.get("language"):
                language = str(body.get("language"))

    if not pdf_bytes and not (text and text.strip()):
        raise HTTPException(status_code=400, detail="Provide either a court order PDF file ('file') or 'text'.")

    try:
        return tracker_service.extract_order_timeline(
            pdf_bytes=pdf_bytes,
            filename=filename,
            mime_type=file_mime,
            text=text,
            language=language,
            api_key_override=x_gemini_api_key,
        )
    except ValueError as val_exc:
        raise HTTPException(status_code=400, detail=str(val_exc)) from val_exc
    except Exception as exc:
        logger.exception("Order timeline extraction failed")
        raise HTTPException(status_code=502, detail=f"Order timeline extraction failed: {exc}") from exc


@router.post("/order-timeline")
async def extract_order_timeline_endpoint(
    request: Request,
    x_gemini_api_key: Optional[str] = Header(default=None, alias="X-Gemini-Api-Key"),
) -> Dict[str, Any]:
    """Extract structured court order timeline and generate an .ics iCalendar string."""
    return await _handle_order_timeline(request, x_gemini_api_key)


@router.post("/timeline")
async def extract_order_timeline_alias(
    request: Request,
    x_gemini_api_key: Optional[str] = Header(default=None, alias="X-Gemini-Api-Key"),
) -> Dict[str, Any]:
    """Alias for /api/tracker/order-timeline matching frontend/src/lib/api.ts."""
    return await _handle_order_timeline(request, x_gemini_api_key)
