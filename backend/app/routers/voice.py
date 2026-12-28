"""Voice Router: Gemini Live 1 ephemeral token, Indian-legal STT (Gemini Transcribe 1 + Helium fallback), and Gemini 3.8 TTS."""

from __future__ import annotations

import logging
from typing import Any, Dict, Optional

from fastapi import APIRouter, Body, File, Form, Header, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field

from app.services.voice_service import VoiceService

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/voice", tags=["Voice"])
voice_service = VoiceService()


class LiveTokenRequest(BaseModel):
    language: Optional[str] = Field(default="en", description="Preferred language code (e.g. 'en', 'hi', 'te', 'ta', 'hi-IN').")
    model: Optional[str] = Field(default=None, description="Optional model hint (defaults to gemini-live-1).")
    voice: Optional[str] = Field(default="Fola", description="Prebuilt voice name (default 'Fola').")


class SpeakRequest(BaseModel):
    text: str = Field(..., min_length=1, description="Text to synthesize into regional speech.")
    language: Optional[str] = Field(default="en", description="Preferred language code (e.g. 'en', 'hi', 'te').")
    voice: Optional[str] = Field(default="Kore", description="Prebuilt voice name (e.g. 'Kore', 'Fola').")


@router.post("/live-token")
def create_live_voice_token(
    payload: Optional[LiveTokenRequest] = Body(default=None),
    x_gemini_api_key: Optional[str] = Header(default=None, alias="X-Gemini-Api-Key"),
) -> Dict[str, Any]:
    """Mint an interaction-scoped ephemeral token for Gemini Live 1 (v1beta WebRTC)."""
    req = payload or LiveTokenRequest()
    try:
        return voice_service.create_live_token(
            language=req.language,
            voice=req.voice or "Fola",
            api_key_override=x_gemini_api_key,
        )
    except ValueError as val_exc:
        raise HTTPException(status_code=400, detail=str(val_exc)) from val_exc
    except Exception as exc:
        logger.exception("Live voice token endpoint failed")
        raise HTTPException(status_code=502, detail=f"Voice Live API error: {exc}") from exc


@router.post("/transcribe")
async def transcribe_audio_endpoint(
    file: UploadFile = File(..., description="Audio recording (webm, wav, mp3, ogg, m4a, flac)."),
    language: Optional[str] = Form(default=None, description="Optional language hint (e.g. 'hi', 'te', 'en')."),
    x_gemini_api_key: Optional[str] = Header(default=None, alias="X-Gemini-Api-Key"),
) -> Dict[str, Any]:
    """Transcribe spoken audio using gemini-transcribe-1 with 60+ Indian legal terms and gemini-helium fallback."""
    audio_bytes = await file.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Uploaded audio file is empty.")

    try:
        return voice_service.transcribe_audio(
            audio_bytes=audio_bytes,
            filename=file.filename,
            mime_type=file.content_type,
            language=language,
            api_key_override=x_gemini_api_key,
        )
    except ValueError as val_exc:
        raise HTTPException(status_code=400, detail=str(val_exc)) from val_exc
    except Exception as exc:
        logger.exception("Audio transcription failed")
        raise HTTPException(status_code=502, detail=f"Audio transcription failed: {exc}") from exc


@router.post("/speak")
def speak_text_endpoint(
    payload: SpeakRequest,
    x_gemini_api_key: Optional[str] = Header(default=None, alias="X-Gemini-Api-Key"),
) -> Response:
    """Synthesize regional speech via gemini-3.8-flash-lite-tts returning audio/wav bytes."""
    try:
        audio_bytes, mime_type = voice_service.synthesize_speech(
            text=payload.text,
            language=payload.language,
            voice=payload.voice,
            api_key_override=x_gemini_api_key,
        )
        return Response(
            content=audio_bytes,
            media_type=mime_type or "audio/wav",
            headers={"Content-Disposition": 'inline; filename="nyayamitra_speech.wav"'},
        )
    except ValueError as val_exc:
        raise HTTPException(status_code=400, detail=str(val_exc)) from val_exc
    except Exception as exc:
        logger.exception("TTS synthesis failed")
        raise HTTPException(status_code=502, detail=f"TTS synthesis failed: {exc}") from exc
