"""Pydantic schemas for NyayaMitra AI FastAPI endpoints."""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, description="User legal query or follow-up message.")
    user_id: Optional[str] = Field(default=None, description="Optional user identifier (falls back to X-User-Id header).")
    case_id: Optional[str] = Field(default=None, description="Optional workspace case ID.")
    conversation_id: Optional[str] = Field(default=None, description="Optional conversation thread ID.")
    previous_interaction_id: Optional[str] = Field(
        default=None,
        description="Previous Gemini Interactions API ID for server-side multi-turn state.",
    )
    history: Optional[List[Dict[str, str]]] = Field(
        default=None,
        description="Recent prior turns [{role, content}] for reliable multi-turn memory across serverless restarts.",
    )
    skip_clarification: bool = Field(
        default=False,
        description="When true, skip clarifying questions and provide full exhaustive legal guidance immediately.",
    )
    mode: Literal["fast", "deep"] = Field(
        default="fast",
        description="fast -> gemini-helium (medium thinking); deep -> gemini-4-neon (high thinking).",
    )
    use_web_search: bool = Field(
        default=False,
        description="Attach native Google Search tool for live legal updates.",
    )
    file_search_store_name: Optional[str] = Field(
        default=None,
        description="Optional Gemini Managed File Search store resource name for case dossier Q&A.",
    )
    incident_date: Optional[str] = Field(
        default=None,
        description="Optional date of incident/offence (YYYY-MM-DD) for July 1, 2024 regime detection.",
    )
    language: str = Field(default="en", description="Preferred response language code.")
    persona_mode: Optional[str] = Field(
        default="citizen",
        description="Response persona: 'citizen' (Citizen Plain Mode) or 'advocate' (Advocate Pro iDRAF Mode).",
    )
    top_k: int = Field(default=6, ge=1, le=20, description="Number of statutory chunks to retrieve.")
    stream: bool = Field(default=True, description="Return SSE stream when true, JSON payload when false.")


class CitationItem(BaseModel):
    tag: str
    verified: bool
    act: str = ""
    section: str = ""
    title: str = ""
    excerpt: str = ""
    url: str = ""
    score: float = 0.0
    source_type: str = "statute"


class ConfidenceSummary(BaseModel):
    score: int = Field(..., ge=0, le=100)
    label: Literal["High", "Medium", "Low"]
    verified_count: int = 0
    unverified_count: int = 0
    unverified_flags: List[str] = Field(default_factory=list)


class RegimeAnalysis(BaseModel):
    regime: Literal["legacy_pre_july_2024", "new_post_july_2024", "dual_regime_ambiguous"]
    cutoff_date: str = "2024-07-01"
    detected_date: Optional[str] = None
    applicable_codes: List[str] = Field(default_factory=list)
    summary: str
    crosswalk_matches: List[Dict[str, Any]] = Field(default_factory=list)


class ChatResponse(BaseModel):
    conversation_id: str
    interaction_id: Optional[str] = None
    model: str
    answer: str
    thought_summary: Optional[str] = None
    regime_analysis: RegimeAnalysis
    citations: List[CitationItem] = Field(default_factory=list)
    confidence: ConfidenceSummary
    retrieved_chunks: List[Dict[str, Any]] = Field(default_factory=list)
    clarifying_questions: List[Dict[str, Any]] = Field(default_factory=list)


class CrosswalkRequest(BaseModel):
    query: str = Field(..., min_length=1, description="Section query or legal scenario (e.g. 'IPC 302', 'cheating', 'BNSS 482').")
    code: Optional[str] = Field(default=None, description="Optional code filter: IPC, BNS, CrPC, BNSS, IEA, BSA.")
    incident_date: Optional[str] = Field(default=None, description="Optional incident date for July 1, 2024 dual-regime check.")
    limit: int = Field(default=15, ge=1, le=50)


class CrosswalkResponse(BaseModel):
    query: str
    regime_analysis: RegimeAnalysis
    total_matches: int
    matches: List[Dict[str, Any]] = Field(default_factory=list)


class CaseCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    case_number: Optional[str] = None
    court: Optional[str] = None
    category: str = "Criminal (BNS / BNSS)"
    incident_date: Optional[str] = None
    status: str = "Active"
    summary: str = ""
    parties: Dict[str, Any] = Field(default_factory=dict)
    statutes: List[str] = Field(default_factory=list)
    file_search_store_name: Optional[str] = None
    metadata: Dict[str, Any] = Field(default_factory=dict)


class CaseUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    case_number: Optional[str] = None
    court: Optional[str] = None
    category: Optional[str] = None
    incident_date: Optional[str] = None
    status: Optional[str] = None
    summary: Optional[str] = None
    parties: Optional[Dict[str, Any]] = None
    statutes: Optional[List[str]] = None
    file_search_store_name: Optional[str] = None
    metadata: Optional[Dict[str, Any]] = None


class FeedbackCreate(BaseModel):
    conversation_id: Optional[str] = None
    interaction_id: Optional[str] = None
    rating: Literal["up", "down"] = "up"
    comment: str = ""
    metadata: Dict[str, Any] = Field(default_factory=dict)


class HealthResponse(BaseModel):
    status: str
    service: str = "NyayaMitra AI Backend"
    db_backend: str
    gemini_configured: bool
    models: Dict[str, str]
    rag_status: Dict[str, Any]
    routers_loaded: List[str] = Field(default_factory=list)
