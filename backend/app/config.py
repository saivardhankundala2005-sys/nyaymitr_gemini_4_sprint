"""Application configuration and Gemini SDK client factory."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from google import genai

# Directory layout
APP_DIR = Path(__file__).resolve().parent
BACKEND_DIR = APP_DIR.parent
WORKSPACE_ROOT = BACKEND_DIR.parent

# Load .env from workspace root first, then backend/.env (without overriding real env vars)
_ROOT_ENV = WORKSPACE_ROOT / ".env"
_BACKEND_ENV = BACKEND_DIR / ".env"
if _ROOT_ENV.exists():
    load_dotenv(_ROOT_ENV, override=False)
if _BACKEND_ENV.exists():
    load_dotenv(_BACKEND_ENV, override=False)

# Data paths
DATA_DIR = BACKEND_DIR / "data"
STATUTES_DIR = DATA_DIR / "statutes"
CROSSWALK_PATH = DATA_DIR / "crosswalk_data.json"
SQLITE_DB_PATH = DATA_DIR / "local_nyayamitra.db"

# Environment & cloud configuration
GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "").strip()
GOOGLE_CLOUD_PROJECT: str = os.getenv("GOOGLE_CLOUD_PROJECT", "gemini-sprints26hyd-1280").strip()
GOOGLE_APPLICATION_CREDENTIALS: str = os.getenv("GOOGLE_APPLICATION_CREDENTIALS", "").strip()

# Current Gemini model constants (no deprecated models)
MODEL_FAST = "gemini-helium"
MODEL_DEEP = "gemini-4-neon"
MODEL_DECISION = "gemini-decision-2"
MODEL_EMBED = "gemini-embedding-2"
MODEL_LIVE = "gemini-live-1"
MODEL_STT = "gemini-transcribe-1"
MODEL_TTS = "gemini-3.8-flash-lite-tts"

EMBEDDING_DIM = 1536
COSINE_FLOOR = 0.50

CORS_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]


def resolve_api_key(api_key_override: Optional[str] = None) -> str:
    """Return the BYOK header key if supplied, otherwise the server-side GEMINI_API_KEY."""
    if api_key_override and api_key_override.strip():
        return api_key_override.strip()
    return os.getenv("GEMINI_API_KEY", GEMINI_API_KEY).strip()


def get_genai_client(
    api_key_override: Optional[str] = None,
    api_version: str = "v1",
) -> genai.Client:
    """Instantiate a google-genai Client supporting optional BYOK X-Gemini-Api-Key."""
    api_key = resolve_api_key(api_key_override)
    if not api_key:
        raise ValueError(
            "Gemini API key is not configured. Set GEMINI_API_KEY in .env or pass X-Gemini-Api-Key header."
        )
    return genai.Client(
        api_key=api_key,
        http_options={"api_version": api_version},
    )
