"""Saaras REST integration; provider credentials stay in the backend."""
import os
import httpx
from pydantic import BaseModel


class Transcription(BaseModel):
    transcript: str


def transcribe(audio: bytes) -> str:
    key = os.getenv("SARVAM_API_KEY")
    if not key:
        raise RuntimeError("Transcription is not configured")
    response = httpx.post(
        "https://api.sarvam.ai/speech-to-text",
        headers={"api-subscription-key": key},
        files={"file": ("memory.wav", audio, "audio/wav")},
        data={"model": os.getenv("SARVAM_STT_MODEL", "saaras:v4"),
              "mode": "verbatim", "language_code": "unknown"},
        timeout=60,
    )
    response.raise_for_status()
    return Transcription.model_validate(response.json()).transcript
