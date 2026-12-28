"""Phase 2 Legal Toolkit Router:
- POST /api/toolkit/draft & POST /api/toolkit/draft/pdf
- POST /api/toolkit/bsa63 & POST /api/toolkit/bsa63/pdf
- POST /api/toolkit/limitation
- POST /api/toolkit/contract-scan
- POST /api/toolkit/nalsa-check
"""

from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field

from app.services.guardrails import evaluate_input_guardrails
from app.services.toolkit_service import ToolkitService

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/toolkit", tags=["Legal Toolkit"])
toolkit_service = ToolkitService()


# ----------------------------------------------------------------------
# Request Schemas
# ----------------------------------------------------------------------


class DraftParties(BaseModel):
    applicant_name: Optional[str] = ""
    respondent_name: Optional[str] = ""
    police_station_or_forum: Optional[str] = ""
    amount_or_details: Optional[str] = ""
    incident_date: Optional[str] = ""


class LegalDraftRequest(BaseModel):
    draft_type: str = Field(
        ...,
        description="One of: zero_fir, sec138_notice, rti_application, consumer_ejagriti, default_bail_bnss187",
    )
    facts: str = Field(..., min_length=1, description="Material facts of the matter.")
    parties: Optional[DraftParties] = Field(default_factory=DraftParties)
    language: Optional[str] = Field(default="en")
    persona_mode: Optional[str] = Field(default="citizen")


class LimitationRequest(BaseModel):
    track: str = Field(
        ...,
        description="One of: ni_act_138, bnss_187_default_bail, bnss_173_efir, consumer_cpa69, appeal_limitation",
    )
    trigger_date: str = Field(..., description="Trigger date in YYYY-MM-DD format.")
    secondary_date: Optional[str] = Field(default=None, description="Optional secondary date (e.g. notice receipt date).")
    offence_max_years: Optional[int] = Field(default=None, description="Max punishment years for BNSS § 187 (60 vs 90 days).")
    title: Optional[str] = Field(default=None, description="Optional custom label for the .ics calendar.")


class NalsaCheckRequest(BaseModel):
    categories: List[str] = Field(
        default_factory=list,
        description="Statutory categories: woman, child, sc_st, industrial_workman, custody, disability, disaster_trafficking",
    )
    annual_income_inr: int = Field(default=0, ge=0)
    state: str = Field(default="All India")
    dispute_type: str = Field(
        default="other",
        description="One of: criminal_compoundable, cheque_bounce, bank_utility, family, commercial, consumer, other",
    )
    claim_value_inr: int = Field(default=0, ge=0)


# ----------------------------------------------------------------------
# 1. Guided Legal Drafter
# ----------------------------------------------------------------------


@router.post("/draft")
def generate_draft_endpoint(
    payload: LegalDraftRequest,
    x_gemini_api_key: Optional[str] = Header(default=None, alias="X-Gemini-Api-Key"),
) -> Dict[str, Any]:
    gr = evaluate_input_guardrails(payload.facts)
    if not gr["allowed"]:
        raise HTTPException(status_code=400, detail=gr["refusal_message"])
    try:
        return toolkit_service.generate_legal_draft(
            draft_type=payload.draft_type,
            facts=payload.facts,
            parties=payload.parties.model_dump() if payload.parties else {},
            language=payload.language or "en",
            persona_mode=payload.persona_mode or "citizen",
            api_key_override=x_gemini_api_key,
        )
    except ValueError as val_exc:
        raise HTTPException(status_code=400, detail=str(val_exc)) from val_exc
    except Exception as exc:
        logger.exception("Legal draft generation failed")
        raise HTTPException(status_code=502, detail=f"Legal draft error: {exc}") from exc


@router.post("/draft/pdf")
def export_draft_pdf_endpoint(payload: Dict[str, Any]) -> Response:
    try:
        draft_obj = payload.get("draft") if isinstance(payload.get("draft"), dict) else payload
        language = str(payload.get("language") or draft_obj.get("language") or "en")
        pdf_bytes = toolkit_service.render_legal_draft_pdf(draft=draft_obj, language=language)
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={
                "Content-Disposition": 'attachment; filename="nyayamitra-legal-draft.pdf"',
                "Cache-Control": "no-store",
            },
        )
    except Exception as exc:
        logger.exception("Legal draft PDF export failed")
        raise HTTPException(status_code=500, detail=f"PDF export error: {exc}") from exc


# ----------------------------------------------------------------------
# 2. BSA § 63(4) Electronic Evidence Sealer
# ----------------------------------------------------------------------


@router.post("/bsa63")
async def seal_bsa63_endpoint(
    file: Optional[UploadFile] = File(default=None),
    client_sha256: Optional[str] = Form(default=None),
    custodian_name: str = Form(default=""),
    device_description: str = Form(default=""),
    evidence_description: str = Form(default=""),
    source_platform: str = Form(default=""),
    language: str = Form(default="en"),
    x_gemini_api_key: Optional[str] = Header(default=None, alias="X-Gemini-Api-Key"),
) -> Dict[str, Any]:
    if evidence_description:
        gr = evaluate_input_guardrails(evidence_description)
        if not gr["allowed"]:
            raise HTTPException(status_code=400, detail=gr["refusal_message"])

    file_bytes: Optional[bytes] = None
    filename: Optional[str] = None
    mime_type: Optional[str] = None

    if file is not None:
        file_bytes = await file.read()
        filename = file.filename
        mime_type = file.content_type
        if not file_bytes:
            file_bytes = None

    try:
        return toolkit_service.seal_bsa63_evidence(
            file_bytes=file_bytes,
            filename=filename,
            mime_type=mime_type,
            client_sha256=client_sha256,
            custodian_name=custodian_name,
            device_description=device_description,
            evidence_description=evidence_description,
            source_platform=source_platform,
            language=language,
            api_key_override=x_gemini_api_key,
        )
    except ValueError as val_exc:
        raise HTTPException(status_code=400, detail=str(val_exc)) from val_exc
    except Exception as exc:
        logger.exception("BSA 63 evidence sealing failed")
        raise HTTPException(status_code=502, detail=f"BSA § 63 sealing error: {exc}") from exc


@router.post("/bsa63/pdf")
def export_bsa63_pdf_endpoint(payload: Dict[str, Any]) -> Response:
    try:
        cert_obj = payload.get("certificate") if isinstance(payload.get("certificate"), dict) else payload
        pdf_bytes = toolkit_service.render_bsa63_certificate_pdf(cert=cert_obj)
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={
                "Content-Disposition": 'attachment; filename="nyayamitra-bsa63-certificate.pdf"',
                "Cache-Control": "no-store",
            },
        )
    except Exception as exc:
        logger.exception("BSA 63 certificate PDF export failed")
        raise HTTPException(status_code=500, detail=f"BSA § 63 PDF export error: {exc}") from exc


# ----------------------------------------------------------------------
# 3. NyayaClock — Deterministic Statutory Limitation Engine
# ----------------------------------------------------------------------


@router.post("/limitation")
def calculate_limitation_endpoint(payload: LimitationRequest) -> Dict[str, Any]:
    try:
        return toolkit_service.calculate_limitation(
            track=payload.track,
            trigger_date=payload.trigger_date,
            secondary_date=payload.secondary_date,
            offence_max_years=payload.offence_max_years,
            title=payload.title,
        )
    except ValueError as val_exc:
        raise HTTPException(status_code=400, detail=str(val_exc)) from val_exc


# ----------------------------------------------------------------------
# 4. Contract, Rental Lease, Employment Bond & Digital Loan Scanner
# ----------------------------------------------------------------------


@router.post("/contract-scan")
async def scan_contract_endpoint(
    file: Optional[UploadFile] = File(default=None),
    text: Optional[str] = Form(default=None),
    doc_type: str = Form(default="general_contract"),
    language: str = Form(default="en"),
    x_gemini_api_key: Optional[str] = Header(default=None, alias="X-Gemini-Api-Key"),
) -> Dict[str, Any]:
    if text:
        gr = evaluate_input_guardrails(text)
        if not gr["allowed"]:
            raise HTTPException(status_code=400, detail=gr["refusal_message"])

    file_bytes: Optional[bytes] = None
    filename: Optional[str] = None
    mime_type: Optional[str] = None

    if file is not None:
        file_bytes = await file.read()
        filename = file.filename
        mime_type = file.content_type
        if not file_bytes:
            file_bytes = None

    try:
        return toolkit_service.scan_contract(
            file_bytes=file_bytes,
            filename=filename,
            mime_type=mime_type,
            text=text,
            doc_type=doc_type,
            language=language,
            api_key_override=x_gemini_api_key,
        )
    except ValueError as val_exc:
        raise HTTPException(status_code=400, detail=str(val_exc)) from val_exc
    except Exception as exc:
        logger.exception("Contract scan failed")
        raise HTTPException(status_code=502, detail=f"Contract scan error: {exc}") from exc


# ----------------------------------------------------------------------
# 5. NALSA § 12 Free Legal Aid & Lok Adalat / Mediation ADR Router
# ----------------------------------------------------------------------


@router.post("/nalsa-check")
def nalsa_check_endpoint(payload: NalsaCheckRequest) -> Dict[str, Any]:
    return toolkit_service.evaluate_nalsa_and_adr(
        categories=payload.categories,
        annual_income_inr=payload.annual_income_inr,
        state=payload.state,
        dispute_type=payload.dispute_type,
        claim_value_inr=payload.claim_value_inr,
    )
