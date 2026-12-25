"""Saaras SDK integration; provider credentials stay in the backend."""
import os
import logging
from sarvamai import SarvamAI

logger = logging.getLogger("uvicorn.error")

def transcribe(audio: bytes) -> str:
    key = os.getenv("SARVAM_API_KEY")
    if not key:
        raise RuntimeError("Transcription is not configured")
    client = SarvamAI(api_subscription_key=key, timeout=60)
    response = client.speech_to_text.transcribe(
        file=("memory.wav", audio, "audio/wav"),
        model=os.getenv("SARVAM_STT_MODEL", "saaras:v4"),
        mode="verbatim",
        language_code="unknown",
        request_options={"max_retries": 0},
    )
    logger.info("Saaras transcription succeeded; request_id=%s", response.request_id)
    return response.transcript
