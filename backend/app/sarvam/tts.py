"""Bulbul spoken questions. Audio is stored privately before playback."""
import base64
import logging
import os

from sarvamai import SarvamAI

logger = logging.getLogger("uvicorn.error")


def speak(question: str, language: str) -> bytes:
    client = SarvamAI(api_subscription_key=os.environ["SARVAM_API_KEY"], timeout=60)
    response = client.text_to_speech.convert(
        text=question,
        language_code="hi-IN" if language == "hi" else "en-IN",
        speaker="simran_hi_conversation" if language == "hi" else "simran_en_conversation",
        model=os.getenv("SARVAM_TTS_MODEL", "bulbul:v4-flash"),
        output_audio_codec="wav",
        request_options={"max_retries": 0},
    )
    logger.info("Bulbul question generated; request_id=%s", response.request_id)
    return base64.b64decode(response.audios[0], validate=True)
