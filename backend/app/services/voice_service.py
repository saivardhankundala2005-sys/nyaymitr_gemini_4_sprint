"""Voice Service: Gemini Live 1 ephemeral tokens, Gemini Transcribe 1 (with Indian legal vocabulary + Helium fallback), and Gemini 3.8 Flash-Lite TTS."""

from __future__ import annotations

import base64
import logging
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from app.config import (
    MODEL_FAST,
    MODEL_LIVE,
    MODEL_STT,
    MODEL_TTS,
    get_genai_client,
)

logger = logging.getLogger(__name__)

# Map short language codes from frontend i18n to BCP-47 tags
LANGUAGE_BCP47_MAP: Dict[str, str] = {
    "en": "en-IN",
    "hi": "hi-IN",
    "te": "te-IN",
    "ta": "ta-IN",
    "bn": "bn-IN",
    "mr": "mr-IN",
    "kn": "kn-IN",
    "ml": "ml-IN",
    "gu": "gu-IN",
    "pa": "pa-IN",
    "or": "or-IN",
    "ur": "ur-IN",
}

# 60+ Indian legal domain terms for Gemini Transcribe 1 custom_vocabulary
INDIAN_LEGAL_VOCABULARY: List[str] = [
    "BNS",
    "BNSS",
    "BSA",
    "IPC",
    "CrPC",
    "IEA",
    "Bharatiya Nyaya Sanhita",
    "Bharatiya Nagarik Suraksha Sanhita",
    "Bharatiya Sakshya Adhiniyam",
    "FIR",
    "Zero-FIR",
    "e-FIR",
    "Vakalatnama",
    "Roznamcha",
    "Fard",
    "Bayan",
    "Lok Adalat",
    "Tehsildar",
    "Patwari",
    "Sub-Registrar",
    "Anticipatory Bail",
    "Regular Bail",
    "Default Bail",
    "Interim Bail",
    "Cognizable",
    "Non-Cognizable",
    "Bailable",
    "Non-Bailable",
    "Quashing",
    "Charge Sheet",
    "Challan",
    "Closure Report",
    "Final Report",
    "NALSA",
    "SLSA",
    "DLSA",
    "eCourts",
    "e-SCR",
    "CNR",
    "Panchnama",
    "Mahazar",
    "Inquest",
    "JMFC",
    "Chief Judicial Magistrate",
    "Sessions Court",
    "High Court",
    "Supreme Court",
    "Special Leave Petition",
    "SLP",
    "Writ Petition",
    "Habeas Corpus",
    "Mandamus",
    "Certiorari",
    "POCSO",
    "NDPS",
    "NI Act",
    "Section 138",
    "Section 498A",
    "Section 482",
    "Section 528",
    "Section 420",
    "Section 318",
    "Section 302",
    "Section 103",
    "MACT",
    "RERA",
    "NCLT",
    "SHO",
    "Investigating Officer",
    "Judicial Custody",
    "Police Custody",
    "Surety",
    "Complainant",
    "Informant",
    "Accused",
    "Affidavit",
    "Caveat",
    "Injunction",
    "Stay Order",
]

LIVE_LEGAL_SYSTEM_INSTRUCTION = (
    "You are NyayaMitra AI, an empathetic, calm, and authoritative Indian Legal Rights & Citizen Justice voice assistant. "
    "Speak clearly in simple everyday language (in the user's preferred Indian language or English). "
    "Remember India's July 1, 2024 criminal law transition: offences before July 1, 2024 follow IPC/CrPC/IEA, "
    "while offences on or after July 1, 2024 follow BNS/BNSS/BSA. "
    "Give practical, step-by-step procedural guidance (e.g., Zero-FIR, free legal aid via NALSA helpline 15100, "
    "right to a lawyer, bail basics) in concise spoken sentences. "
    "Always remind callers gently when appropriate that this is legal information, not formal legal representation."
)

# Default inline audio size limit (15 MB) before switching to Files API upload
_INLINE_AUDIO_MAX_BYTES = 15 * 1024 * 1024


def normalize_bcp47(language: Optional[str]) -> str:
    """Convert short i18n language code (e.g. 'hi', 'te') into a BCP-47 tag."""
    if not language or not language.strip():
        return "en-IN"
    cleaned = language.strip()
    if "-" in cleaned:
        parts = cleaned.split("-", 1)
        return f"{parts[0].lower()}-{parts[1].upper()}"
    return LANGUAGE_BCP47_MAP.get(cleaned.lower(), "en-IN")


def _normalize_audio_mime(mime_type: Optional[str], filename: Optional[str]) -> str:
    """Ensure a valid audio MIME type accepted by Gemini Transcribe 1 and Gemini Helium."""
    if mime_type and mime_type.startswith("audio/"):
        base = mime_type.split(";", 1)[0].strip().lower()
        if base in ("audio/webm", "audio/wav", "audio/x-wav", "audio/mp3", "audio/mpeg", "audio/ogg", "audio/flac", "audio/mp4", "audio/m4a", "audio/aac"):
            return "audio/wav" if base == "audio/x-wav" else ("audio/mp3" if base == "audio/mpeg" else base)
    ext = Path(filename or "").suffix.lower()
    ext_map = {
        ".wav": "audio/wav",
        ".mp3": "audio/mp3",
        ".webm": "audio/webm",
        ".ogg": "audio/ogg",
        ".flac": "audio/flac",
        ".m4a": "audio/mp4",
        ".mp4": "audio/mp4",
        ".aac": "audio/aac",
    }
    return ext_map.get(ext, "audio/webm")


class VoiceService:
    """Handles Live Voice ephemeral token minting, Indian-legal STT, and regional TTS."""

    def create_live_token(
        self,
        *,
        language: Optional[str] = None,
        voice: str = "Fola",
        api_key_override: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Create a gemini-live-1 Live Interaction and mint an interaction-scoped ephemeral token."""
        bcp47 = normalize_bcp47(language)
        voice_name = (voice or "Fola").strip() or "Fola"
        client = get_genai_client(api_key_override=api_key_override, api_version="v1beta")

        try:
            interaction = client.interactions.create(
                model=MODEL_LIVE,
                store=False,
                system_instruction=LIVE_LEGAL_SYSTEM_INSTRUCTION,
                generation_config={
                    "thinking_level": "low",
                    # speech_config MUST be an array on Live Interactions API
                    "speech_config": [{"voice": voice_name, "language": bcp47}],
                },
                api_version="v1beta",
            )
            token_resp = client.interactions.auth_tokens.create(
                interaction.id,
                api_version="v1beta",
            )
            auth_token = (
                getattr(token_resp, "auth_token", None)
                or getattr(token_resp, "token", None)
                or ""
            )
            expires_at = getattr(token_resp, "expire_time", None)
            if expires_at is not None and not isinstance(expires_at, str):
                expires_at = str(expires_at)

            return {
                "token": auth_token,
                "auth_token": auth_token,
                "interaction_id": getattr(interaction, "id", None),
                "model": MODEL_LIVE,
                "voice": voice_name,
                "language": bcp47,
                "expires_at": expires_at,
                "api_version": "v1beta",
                "live_available": True,
                "fallback_mode": None,
            }
        except Exception as exc:
            logger.warning("Gemini Live token creation failed (%s); returning structured fallback info.", exc)
            return {
                "token": "",
                "auth_token": "",
                "interaction_id": None,
                "model": MODEL_LIVE,
                "voice": voice_name,
                "language": bcp47,
                "expires_at": None,
                "api_version": "v1beta",
                "live_available": False,
                "fallback_mode": "stt_tts",
                "fallback_endpoints": {
                    "transcribe": "/api/voice/transcribe",
                    "chat": "/api/chat",
                    "speak": "/api/voice/speak",
                },
                "error": f"Live API unavailable for this key/session: {exc}",
            }

    def transcribe_audio(
        self,
        *,
        audio_bytes: bytes,
        filename: Optional[str] = None,
        mime_type: Optional[str] = None,
        language: Optional[str] = None,
        api_key_override: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Transcribe audio via gemini-transcribe-1 (v1beta) with custom Indian legal vocabulary, falling back to gemini-helium."""
        if not audio_bytes:
            raise ValueError("Uploaded audio file is empty.")

        resolved_mime = _normalize_audio_mime(mime_type, filename)
        bcp47 = normalize_bcp47(language) if language else None

        # Primary: gemini-transcribe-1 (v1beta)
        try:
            text = self._transcribe_with_dedicated_stt(
                audio_bytes=audio_bytes,
                filename=filename,
                mime_type=resolved_mime,
                bcp47=bcp47,
                api_key_override=api_key_override,
            )
            return {
                "text": text,
                "language": bcp47 or "auto",
                "model": MODEL_STT,
                "fallback_used": False,
                "vocabulary_terms": len(INDIAN_LEGAL_VOCABULARY),
            }
        except Exception as stt_exc:
            logger.warning(
                "gemini-transcribe-1 failed (%s); falling back to %s multimodal audio transcription.",
                stt_exc,
                MODEL_FAST,
            )

        # Fallback: gemini-helium multimodal audio understanding
        text = self._transcribe_with_helium_fallback(
            audio_bytes=audio_bytes,
            mime_type=resolved_mime,
            bcp47=bcp47,
            api_key_override=api_key_override,
        )
        return {
            "text": text,
            "language": bcp47 or "auto",
            "model": MODEL_FAST,
            "fallback_used": True,
            "vocabulary_terms": len(INDIAN_LEGAL_VOCABULARY),
        }

    def _transcribe_with_dedicated_stt(
        self,
        *,
        audio_bytes: bytes,
        filename: Optional[str],
        mime_type: str,
        bcp47: Optional[str],
        api_key_override: Optional[str],
    ) -> str:
        client = get_genai_client(api_key_override=api_key_override, api_version="v1beta")

        transcription_cfg: Dict[str, Any] = {
            "mode": {"type": "verbatim"},
            "custom_vocabulary": INDIAN_LEGAL_VOCABULARY,
        }
        if bcp47:
            transcription_cfg["language_codes"] = [bcp47]

        if len(audio_bytes) <= _INLINE_AUDIO_MAX_BYTES:
            audio_b64 = base64.b64encode(audio_bytes).decode("ascii")
            input_payload = [{"type": "audio", "data": audio_b64, "mime_type": mime_type}]
        else:
            suffix = Path(filename or "recording.webm").suffix or ".webm"
            with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
                tmp.write(audio_bytes)
                tmp_path = Path(tmp.name)
            try:
                uploaded = client.files.upload(file=str(tmp_path), config={"mime_type": mime_type})
                input_payload = [{"type": "audio", "uri": uploaded.uri, "mime_type": uploaded.mime_type or mime_type}]
            finally:
                tmp_path.unlink(missing_ok=True)

        interaction = client.interactions.create(
            model=MODEL_STT,
            input=input_payload,
            generation_config={"transcription_config": transcription_cfg},
        )
        return (getattr(interaction, "output_text", None) or "").strip()

    def _transcribe_with_helium_fallback(
        self,
        *,
        audio_bytes: bytes,
        mime_type: str,
        bcp47: Optional[str],
        api_key_override: Optional[str],
    ) -> str:
        client = get_genai_client(api_key_override=api_key_override, api_version="v1")
        audio_b64 = base64.b64encode(audio_bytes).decode("ascii")
        lang_hint = f" Expected language: {bcp47}." if bcp47 else ""
        vocab_hint = ", ".join(INDIAN_LEGAL_VOCABULARY[:35])
        prompt = (
            "Transcribe this spoken audio accurately and verbatim. "
            "Return ONLY the transcript text with no extra commentary."
            f"{lang_hint} Pay attention to Indian legal terms such as: {vocab_hint}."
        )
        interaction = client.interactions.create(
            model=MODEL_FAST,
            input=[
                {"type": "audio", "data": audio_b64, "mime_type": mime_type},
                {"type": "text", "text": prompt},
            ],
            generation_config={"thinking_level": "minimal"},
        )
        return (getattr(interaction, "output_text", None) or "").strip()

    def synthesize_speech(
        self,
        *,
        text: str,
        language: Optional[str] = None,
        voice: Optional[str] = None,
        api_key_override: Optional[str] = None,
    ) -> Tuple[bytes, str]:
        """Synthesize regional speech via gemini-3.8-flash-lite-tts returning (wav_bytes, mime_type)."""
        cleaned = (text or "").strip()
        if not cleaned:
            raise ValueError("Text to synthesize cannot be empty.")

        # Keep TTS payload concise for fast voice playback
        if len(cleaned) > 4000:
            cleaned = cleaned[:4000]

        voice_name = (voice or "Kore").strip() or "Kore"
        bcp47 = normalize_bcp47(language)
        client = get_genai_client(api_key_override=api_key_override, api_version="v1beta")

        interaction = client.interactions.create(
            model=MODEL_TTS,
            input=[
                {
                    "type": "user_input",
                    "content": [
                        {
                            "type": "text",
                            "text": cleaned,
                            "annotations": [
                                {
                                    "type": "speech_metadata",
                                    "style": f"clear, calm, empathetic Indian legal assistant speaking in {bcp47}",
                                }
                            ],
                        }
                    ],
                }
            ],
            response_format={"type": "audio", "mime_type": "audio/wav"},
            generation_config={
                "speech_config": [{"voice": voice_name}],
            },
            stream=False,
        )

        output_audio = getattr(interaction, "output_audio", None)
        if output_audio is not None and getattr(output_audio, "data", None):
            raw_data = output_audio.data
            audio_bytes = base64.b64decode(raw_data) if isinstance(raw_data, str) else bytes(raw_data)
            out_mime = getattr(output_audio, "mime_type", None) or "audio/wav"
            return audio_bytes, out_mime

        # Fallback: inspect model_output steps for audio content
        for step in getattr(interaction, "steps", None) or []:
            if getattr(step, "type", "") != "model_output":
                continue
            for item in getattr(step, "content", None) or []:
                if getattr(item, "type", "") == "audio" and getattr(item, "data", None):
                    raw_data = item.data
                    audio_bytes = base64.b64decode(raw_data) if isinstance(raw_data, str) else bytes(raw_data)
                    out_mime = getattr(item, "mime_type", None) or "audio/wav"
                    return audio_bytes, out_mime

        raise RuntimeError("TTS model returned no audio output.")
