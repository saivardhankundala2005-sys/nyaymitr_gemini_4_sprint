"""FIR OCR, Calibrated Triage & Bilingual Action Plan PDF Router."""

from __future__ import annotations

import logging
from typing import Any, Dict, Optional

from fastapi import APIRouter, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field

from app.services.fir_analyzer import FirAnalyzerService
from app.services.pdf_service import BilingualPdfService

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/fir", tags=["fir"])

_pdf_service = BilingualPdfService()


def _effective_user_id(header_user_id: Optional[str]) -> str:
    uid = (header_user_id or "default_user").strip()
    return uid if uid else "default_user"


class FirPdfRequest(BaseModel):
    """Accepts either frontend's {analysis, language, title}, a {report_id}, or top-level report fields."""

    model_config = ConfigDict(extra="allow")

    analysis: Optional[Dict[str, Any]] = None
    report_id: Optional[str] = None
    language: Optional[str] = Field(default=None, description="en, hi, te, or ta")
    title: Optional[str] = None


@router.post("/analyze")
async def analyze_fir_document(
    request: Request,
    file: Optional[UploadFile] = File(default=None),
    text: Optional[str] = Form(default=None),
    language: str = Form(default="en"),
    redact_pii: bool = Form(default=True),
    case_id: Optional[str] = Form(default=None),
    model: Optional[str] = Form(default=None),
    x_gemini_api_key: Optional[str] = Header(default=None, alias="X-Gemini-Api-Key"),
    x_user_id: Optional[str] = Header(default=None, alias="X-User-Id"),
) -> Dict[str, Any]:
    """Analyze an uploaded FIR / legal notice (PNG/JPG/WEBP/PDF) or pasted text with Gemini Helium & Decision 2."""
    del model  # FIR OCR always uses gemini-helium + gemini-decision-2 per architecture
    user_id = _effective_user_id(x_user_id)

    file_bytes: Optional[bytes] = None
    filename: Optional[str] = None
    mime_type: Optional[str] = None

    if file is not None:
        file_bytes = await file.read()
        filename = file.filename
        mime_type = file.content_type
        if not file_bytes and not (text and text.strip()):
            raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    if not file_bytes and not (text and text.strip()):
        raise HTTPException(
            status_code=400,
            detail="Please upload a PDF/image file ('file') or provide pasted text ('text').",
        )

    service = FirAnalyzerService(
        rag_engine=request.app.state.rag_engine,
        repo=request.app.state.repo,
    )
    try:
        return service.analyze(
            file_bytes=file_bytes,
            filename=filename,
            mime_type=mime_type,
            text=text,
            language=language,
            redact_pii=redact_pii,
            case_id=case_id,
            user_id=user_id,
            api_key_override=x_gemini_api_key,
        )
    except ValueError as val_exc:
        raise HTTPException(status_code=400, detail=str(val_exc)) from val_exc
    except Exception as exc:
        logger.exception("FIR analysis failed")
        raise HTTPException(status_code=502, detail=f"FIR analysis error: {exc}") from exc


@router.post("/pdf")
def generate_fir_pdf(
    request: Request,
    payload: FirPdfRequest,
    x_user_id: Optional[str] = Header(default=None, alias="X-User-Id"),
) -> Response:
    """Generate a downloadable Bilingual Action Plan PDF (English + en/hi/te/ta)."""
    user_id = _effective_user_id(x_user_id)
    analysis: Optional[Dict[str, Any]] = payload.analysis

    if analysis is None and payload.report_id:
        analysis = request.app.state.repo.get_record("fir_reports", user_id, payload.report_id)
        if not analysis:
            raw_extra = payload.model_extra or {}
            if any(
                k in raw_extra
                for k in ("fir_number", "plain_language_summary", "english_summary", "sections_cited")
            ):
                analysis = dict(raw_extra)
            else:
                raise HTTPException(status_code=404, detail="FIR report not found.")

    if analysis is None:
        # Allow callers to POST the analysis report fields directly at top-level
        raw_extra = payload.model_extra or {}
        if raw_extra:
            analysis = dict(raw_extra)
        else:
            raise HTTPException(status_code=400, detail="Provide 'analysis' payload or 'report_id'.")

    try:
        pdf_bytes = _pdf_service.generate_action_plan_pdf(
            analysis=analysis,
            language=payload.language or analysis.get("language") or "en",
            title=payload.title,
        )
    except Exception as exc:
        logger.exception("Bilingual PDF generation failed")
        raise HTTPException(status_code=500, detail=f"PDF generation failed: {exc}") from exc

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": 'attachment; filename="nyayamitra-action-plan.pdf"',
            "Cache-Control": "no-store",
        },
    )


@router.get("/reports")
def list_fir_reports(
    request: Request,
    case_id: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    x_user_id: Optional[str] = Header(default=None, alias="X-User-Id"),
) -> Dict[str, Any]:
    """List the user's saved FIR analysis reports."""
    user_id = _effective_user_id(x_user_id)
    items = request.app.state.repo.list_fir_reports(user_id=user_id, case_id=case_id, limit=limit)
    return {"reports": items, "count": len(items)}
