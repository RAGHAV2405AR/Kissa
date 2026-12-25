"""Bulbul spoken questions. Audio is stored privately before playback."""
import base64
import logging
import os

from sarvamai import SarvamAI

logger = logging.getLogger("uvicorn.error")


def speak(question: str, language: str) -> bytes:
    client = SarvamAI(api_subscription_key=os.environ["SARVAM_API_KEY"], timeout=60)
    language_code, speaker = {
        "en": ("en-IN", "simran_en_conversation"),
        "hi": ("hi-IN", "simran_hi_conversation"),
        "hinglish": ("hi-IN", "simran_enhi_companion"),
    }[language]
    response = client.text_to_speech.convert(
        text=question,
        language_code=language_code,
        speaker=speaker,
        model=os.getenv("SARVAM_TTS_MODEL", "bulbul:v4-flash"),
        output_audio_codec="wav",
        request_options={"max_retries": 0},
    )
    logger.info("Bulbul question generated; request_id=%s", response.request_id)
    return base64.b64decode(response.audios[0], validate=True)
