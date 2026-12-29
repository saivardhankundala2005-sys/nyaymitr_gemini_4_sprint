"""NyayaMitra AI FastAPI application entrypoint."""

from __future__ import annotations

import importlib
import logging
import uuid
from contextlib import asynccontextmanager
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from app.config import (
    CORS_ORIGINS,
    MODEL_DECISION,
    MODEL_DEEP,
    MODEL_EMBED,
    MODEL_FAST,
    MODEL_LIVE,
    MODEL_STT,
    MODEL_TTS,
    resolve_api_key,
)
from app.db.firestore_repo import WorkspaceRepository
from app.models import (
    CaseCreate,
    CaseUpdate,
    ChatRequest,
    ChatResponse,
    CrosswalkRequest,
    CrosswalkResponse,
    FeedbackCreate,
    HealthResponse,
)
from app.services.gemini_copilot import GeminiLegalCopilot, _format_sse
from app.services.guardrails import (
    evaluate_input_guardrails,
    get_guardrails_policy,
    sanitize_output_guardrails,
)
from app.services.hybrid_rag import HybridRAGEngine

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Singletons shared across core endpoints & Wave 3 routers
repo = WorkspaceRepository()
rag_engine = HybridRAGEngine()
copilot = GeminiLegalCopilot(rag_engine=rag_engine)
loaded_wave3_routers: List[str] = []


@asynccontextmanager
async def lifespan(_app: FastAPI):
    logger.info("NyayaMitra AI starting up (db=%s, rag_ready=%s)", repo.backend_type, rag_engine.status()["ready"])
    yield
    logger.info("NyayaMitra AI shutting down.")


app = FastAPI(
    title="NyayaMitra AI Backend",
    description="Indian Legal Research, Dual-Regime Crosswalk (IPC/BNS), and Citizen Justice Copilot API.",
    version="2.0.0",
    lifespan=lifespan,
)

# Expose shared dependencies on app.state for Wave 3 routers
app.state.repo = repo
app.state.rag_engine = rag_engine
app.state.copilot = copilot

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_origin_regex=r"^https://.*\.(run\.app|vercel\.app|hf\.space|onrender\.com)$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*", "X-Gemini-Api-Key", "X-User-Id"],
)


def _effective_user_id(body_user_id: Optional[str], header_user_id: Optional[str]) -> str:
    uid = (body_user_id or header_user_id or "default_user").strip()
    return uid if uid else "default_user"


def _format_guardrail_refusal(gr: Dict[str, Any]) -> str:
    lines = [
        "### Request Blocked by NyayaMitra AI Legal Guardrails",
        "",
        str(gr.get("refusal_message") or "This request cannot be fulfilled under Indian legal-safety guidelines."),
    ]
    helplines = gr.get("emergency_helplines") or []
    if helplines:
        lines.extend(["", "### Verified Indian Helplines"])
        for h in helplines:
            lines.append(f"- **{h.get('name', 'Helpline')}**: `{h.get('number', '')}`")
    return "\n".join(lines)


def _format_escalation_banner(gr: Dict[str, Any]) -> str:
    lines = ["> **Urgent Helpline Alert**"]
    for banner in gr.get("crisis_banners") or []:
        lines.append(f"> {banner}")
    for h in gr.get("emergency_helplines") or []:
        lines.append(f"> - **{h.get('name', 'Helpline')}**: `{h.get('number', '')}`")
    return "\n".join(lines) + "\n\n"


# ----------------------------------------------------------------------
# Health & Index Status
# ----------------------------------------------------------------------


@app.get("/api/health", response_model=HealthResponse, tags=["System"])
def health_check() -> Dict[str, Any]:
    return {
        "status": "ok",
        "service": "NyayaMitra AI Backend",
        "db_backend": repo.backend_type,
        "gemini_configured": bool(resolve_api_key()),
        "models": {
            "fast": MODEL_FAST,
            "deep": MODEL_DEEP,
            "decision": MODEL_DECISION,
            "embed": MODEL_EMBED,
            "live": MODEL_LIVE,
            "stt": MODEL_STT,
            "tts": MODEL_TTS,
        },
        "rag_status": rag_engine.status(),
        "routers_loaded": loaded_wave3_routers,
    }


@app.post("/api/health/reload-index", tags=["System"])
def reload_rag_index() -> Dict[str, Any]:
    """Reload statute vector/BM25 indices and crosswalk JSON without restarting the server."""
    return {"status": "reloaded", "rag_status": rag_engine.reload()}


@app.get("/api/guardrails/policy", tags=["Guardrails"])
def guardrails_policy_endpoint() -> Dict[str, Any]:
    """Return the active NyayaMitra AI Indian Legal-AI Guardrails Policy manifest."""
    return get_guardrails_policy()


# ----------------------------------------------------------------------
# Legal Copilot Chat (SSE Streaming + JSON Mode)
# ----------------------------------------------------------------------


@app.post("/api/chat", tags=["Copilot"])
def chat_endpoint(
    payload: ChatRequest,
    x_gemini_api_key: Optional[str] = Header(default=None, alias="X-Gemini-Api-Key"),
    x_user_id: Optional[str] = Header(default=None, alias="X-User-Id"),
):
    user_id = _effective_user_id(payload.user_id, x_user_id)
    conversation_id = payload.conversation_id or str(uuid.uuid4())

    # 1. Deterministic pre-generation guardrails check (runs before Gemini)
    gr = evaluate_input_guardrails(payload.message)
    if not gr["allowed"]:
        refusal_text = _format_guardrail_refusal(gr)
        if payload.stream:
            def _blocked_sse():
                yield _format_sse(
                    "meta",
                    {
                        "conversation_id": conversation_id,
                        "model": "guardrails",
                        "guardrails": gr,
                    },
                )
                yield _format_sse("token", {"text": refusal_text})
                yield _format_sse(
                    "done",
                    {
                        "conversation_id": conversation_id,
                        "interaction_id": None,
                        "model": "guardrails",
                        "clarifying_questions": [],
                        "guardrails": gr,
                    },
                )

            return StreamingResponse(
                _blocked_sse(),
                media_type="text/event-stream",
                headers={
                    "Cache-Control": "no-cache",
                    "Connection": "keep-alive",
                    "X-Accel-Buffering": "no",
                },
            )

        regime_analysis = rag_engine.detect_regime(payload.message, incident_date=payload.incident_date)
        return {
            "conversation_id": conversation_id,
            "interaction_id": None,
            "model": "guardrails",
            "answer": refusal_text,
            "thought_summary": None,
            "regime_analysis": regime_analysis,
            "citations": [],
            "confidence": {
                "score": 100,
                "label": "High",
                "verified_count": 0,
                "unverified_count": 0,
                "unverified_flags": [],
            },
            "retrieved_chunks": [],
            "clarifying_questions": [],
            "guardrails": gr,
        }

    escalation_prefix = _format_escalation_banner(gr) if gr.get("status") == "ESCALATED" else None

    # Resolve previous_interaction_id from stored conversation if caller passed conversation_id only
    prev_interaction_id = payload.previous_interaction_id
    if not prev_interaction_id and payload.conversation_id:
        existing_conv = repo.get_conversation(user_id, payload.conversation_id)
        if existing_conv:
            prev_interaction_id = existing_conv.get("last_interaction_id")

    if payload.stream:
        def _persist_turn(
            *,
            answer: str,
            interaction_id: Optional[str],
            citations: List[Dict[str, Any]],
            confidence: Dict[str, Any],
            thought_summary: Optional[str],
            regime_analysis: Dict[str, Any],
        ) -> None:
            repo.save_conversation_turn(
                user_id=user_id,
                conversation_id=conversation_id,
                user_message=payload.message,
                assistant_message=answer,
                interaction_id=interaction_id,
                case_id=payload.case_id,
                metadata={
                    "mode": payload.mode,
                    "persona_mode": payload.persona_mode or "citizen",
                    "citations": citations,
                    "confidence": confidence,
                    "thought_summary": thought_summary,
                    "regime": regime_analysis.get("regime"),
                    "guardrails": gr,
                },
            )

        event_gen = copilot.stream_response(
            message=payload.message,
            conversation_id=conversation_id,
            mode=payload.mode,
            previous_interaction_id=prev_interaction_id,
            history=payload.history,
            skip_clarification=payload.skip_clarification,
            use_web_search=payload.use_web_search,
            file_search_store_name=payload.file_search_store_name,
            case_id=payload.case_id,
            incident_date=payload.incident_date,
            language=payload.language,
            persona_mode=payload.persona_mode or "citizen",
            top_k=payload.top_k,
            api_key_override=x_gemini_api_key,
            on_complete=_persist_turn,
            prefix_text=escalation_prefix,
            guardrails=gr,
        )
        return StreamingResponse(
            event_gen,
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no",
            },
        )

    # Non-streaming JSON mode
    try:
        result = copilot.generate_response(
            message=payload.message,
            mode=payload.mode,
            previous_interaction_id=prev_interaction_id,
            history=payload.history,
            skip_clarification=payload.skip_clarification,
            use_web_search=payload.use_web_search,
            file_search_store_name=payload.file_search_store_name,
            case_id=payload.case_id,
            incident_date=payload.incident_date,
            language=payload.language,
            persona_mode=payload.persona_mode or "citizen",
            top_k=payload.top_k,
            api_key_override=x_gemini_api_key,
        )
    except ValueError as val_exc:
        raise HTTPException(status_code=400, detail=str(val_exc)) from val_exc
    except Exception as exc:
        logger.exception("Chat generation failed")
        raise HTTPException(status_code=502, detail=f"Gemini API error: {exc}") from exc

    raw_answer = f"{escalation_prefix}{result['answer']}" if escalation_prefix else result["answer"]
    sanitized = sanitize_output_guardrails(raw_answer)
    final_answer = sanitized["text"]
    gr_out = {
        **gr,
        "output_flags": sanitized["output_flags"],
        "policy_version": sanitized["policy_version"],
    }

    repo.save_conversation_turn(
        user_id=user_id,
        conversation_id=conversation_id,
        user_message=payload.message,
        assistant_message=final_answer,
        interaction_id=result.get("interaction_id"),
        case_id=payload.case_id,
        metadata={
            "mode": payload.mode,
            "persona_mode": payload.persona_mode or "citizen",
            "citations": result["citations"],
            "confidence": result["confidence"],
            "thought_summary": result.get("thought_summary"),
            "regime": result["regime_analysis"].get("regime"),
            "guardrails": gr_out,
        },
    )

    resp_obj = ChatResponse(
        conversation_id=conversation_id,
        interaction_id=result.get("interaction_id"),
        model=result["model"],
        answer=final_answer,
        thought_summary=result.get("thought_summary"),
        regime_analysis=result["regime_analysis"],
        citations=result["citations"],
        confidence=result["confidence"],
        retrieved_chunks=result["retrieved_chunks"],
        clarifying_questions=result.get("clarifying_questions", []),
    )
    return {**resp_obj.model_dump(), "guardrails": gr_out}


# ----------------------------------------------------------------------
# Dual-Regime Crosswalk (IPC<->BNS, CrPC<->BNSS, IEA<->BSA)
# ----------------------------------------------------------------------


@app.get("/api/crosswalk", response_model=CrosswalkResponse, tags=["Crosswalk"])
def crosswalk_get(
    q: str = Query(..., min_length=1, description="Query string (e.g. 'IPC 302', 'BNS 103', 'cheating')."),
    code: Optional[str] = Query(default=None, description="Optional code filter: IPC, BNS, CrPC, BNSS, IEA, BSA."),
    incident_date: Optional[str] = Query(default=None, description="Optional incident date (YYYY-MM-DD)."),
    limit: int = Query(default=15, ge=1, le=50),
) -> Dict[str, Any]:
    regime = rag_engine.detect_regime(q, incident_date=incident_date)
    matches = rag_engine.lookup_crosswalk(q, code_filter=code, limit=limit)
    return {
        "query": q,
        "regime_analysis": regime,
        "total_matches": len(matches),
        "matches": matches,
    }


@app.post("/api/crosswalk", response_model=CrosswalkResponse, tags=["Crosswalk"])
def crosswalk_post(payload: CrosswalkRequest) -> Dict[str, Any]:
    regime = rag_engine.detect_regime(payload.query, incident_date=payload.incident_date)
    matches = rag_engine.lookup_crosswalk(payload.query, code_filter=payload.code, limit=payload.limit)
    return {
        "query": payload.query,
        "regime_analysis": regime,
        "total_matches": len(matches),
        "matches": matches,
    }


# ----------------------------------------------------------------------
# Case Workspace CRUD (user-isolated)
# ----------------------------------------------------------------------


@app.get("/api/cases", tags=["Cases"])
def list_cases(
    limit: int = Query(default=100, ge=1, le=500),
    x_user_id: Optional[str] = Header(default=None, alias="X-User-Id"),
) -> Dict[str, Any]:
    user_id = _effective_user_id(None, x_user_id)
    items = repo.list_cases(user_id=user_id, limit=limit)
    return {"cases": items, "count": len(items)}


@app.post("/api/cases", status_code=201, tags=["Cases"])
def create_case(
    payload: CaseCreate,
    x_user_id: Optional[str] = Header(default=None, alias="X-User-Id"),
) -> Dict[str, Any]:
    user_id = _effective_user_id(None, x_user_id)
    record = repo.create_case(user_id=user_id, data=payload.model_dump())
    return record


@app.get("/api/cases/{case_id}", tags=["Cases"])
def get_case(
    case_id: str,
    x_user_id: Optional[str] = Header(default=None, alias="X-User-Id"),
) -> Dict[str, Any]:
    user_id = _effective_user_id(None, x_user_id)
    record = repo.get_case(user_id=user_id, case_id=case_id)
    if not record:
        raise HTTPException(status_code=404, detail="Case not found.")
    return record


@app.put("/api/cases/{case_id}", tags=["Cases"])
def update_case(
    case_id: str,
    payload: CaseUpdate,
    x_user_id: Optional[str] = Header(default=None, alias="X-User-Id"),
) -> Dict[str, Any]:
    user_id = _effective_user_id(None, x_user_id)
    record = repo.update_case(
        user_id=user_id,
        case_id=case_id,
        updates=payload.model_dump(exclude_unset=True),
    )
    if not record:
        raise HTTPException(status_code=404, detail="Case not found.")
    return record


@app.delete("/api/cases/{case_id}", tags=["Cases"])
def delete_case(
    case_id: str,
    x_user_id: Optional[str] = Header(default=None, alias="X-User-Id"),
) -> Dict[str, Any]:
    user_id = _effective_user_id(None, x_user_id)
    deleted = repo.delete_case(user_id=user_id, case_id=case_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Case not found.")
    return {"deleted": True, "id": case_id}


# ----------------------------------------------------------------------
# Conversations & Feedback
# ----------------------------------------------------------------------


@app.get("/api/conversations", tags=["Copilot"])
def list_conversations(
    case_id: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    x_user_id: Optional[str] = Header(default=None, alias="X-User-Id"),
) -> Dict[str, Any]:
    user_id = _effective_user_id(None, x_user_id)
    items = repo.list_conversations(user_id=user_id, case_id=case_id, limit=limit)
    return {"conversations": items, "count": len(items)}


@app.post("/api/feedback", status_code=201, tags=["System"])
def submit_feedback(
    payload: FeedbackCreate,
    x_user_id: Optional[str] = Header(default=None, alias="X-User-Id"),
) -> Dict[str, Any]:
    user_id = _effective_user_id(None, x_user_id)
    return repo.save_feedback(user_id=user_id, data=payload.model_dump())


# ----------------------------------------------------------------------
# Wave 3 Router Hooks (fir, voice, outcome, tracker)
# ----------------------------------------------------------------------


def _register_optional_routers() -> None:
    """Dynamically mount Wave 3 & Phase 2 feature routers when present under app/routers/."""
    for module_name in ("fir", "voice", "outcome", "tracker", "toolkit"):
        full_path = f"app.routers.{module_name}"
        try:
            mod = importlib.import_module(full_path)
            router = getattr(mod, "router", None)
            if router is not None:
                app.include_router(router)
                loaded_wave3_routers.append(module_name)
                logger.info("Mounted Wave 3 router: %s", full_path)
        except ModuleNotFoundError:
            # Expected until Wave 3 workers create these modules
            continue
        except Exception as exc:
            logger.warning("Failed to mount optional router %s: %s", full_path, exc)


_register_optional_routers()
