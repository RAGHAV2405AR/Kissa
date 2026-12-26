"""Generate a single coherent comic illustration with the configured Gemini API."""
import base64
import binascii
import os
import re

import httpx

from .common import comic_prompt, image_mime


def configured() -> bool:
    return bool(os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY"))


def generate_image(scene: str, reference: tuple[bytes, str] | None = None) -> tuple[bytes, str]:
    key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
    if not key:
        raise RuntimeError("Image provider is not configured")
    model = os.getenv("IMAGE_MODEL") or "gemini-3.1-flash-lite-image"
    if not re.fullmatch(r"[a-zA-Z0-9._-]+", model):
        raise ValueError("Invalid image model")
    parts = [{"text": comic_prompt(scene)}]
    if reference:
        data, mime = reference
        parts.append({"inlineData": {"mimeType": mime, "data": base64.b64encode(data).decode()}})
        parts.append({"text": "Use the consenting people in this photo as visual character references."})
    response = httpx.post(
        f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
        headers={"x-goog-api-key": key},
        json={"contents": [{"parts": parts}], "generationConfig": {
            "responseModalities": ["IMAGE"], "imageConfig": {"aspectRatio": "4:3"}}},
        timeout=120,
    )
    response.raise_for_status()
    for candidate in response.json().get("candidates", []):
        for part in candidate.get("content", {}).get("parts", []):
            image = part.get("inlineData") or part.get("inline_data")
            if not image or part.get("thought"):
                continue
            mime = image.get("mimeType") or image.get("mime_type")
            try:
                data = base64.b64decode(image.get("data", ""), validate=True)
            except (binascii.Error, TypeError, ValueError):
                continue
            if image_mime(data) == mime and mime is not None:
                return data, mime
    raise ValueError("Image provider returned no usable image")
