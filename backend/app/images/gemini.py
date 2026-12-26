"""Generate a single coherent comic illustration with the configured Gemini API."""
import base64
import binascii
import os
import re

import httpx


def configured() -> bool:
    return bool(os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY"))


def generate_image(scene: str, reference: tuple[bytes, str] | None = None) -> tuple[bytes, str]:
    key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
    if not key:
        raise RuntimeError("Image provider is not configured")
    model = os.getenv("IMAGE_MODEL") or "gemini-3.1-flash-lite-image"
    if not re.fullmatch(r"[a-zA-Z0-9._-]+", model):
        raise ValueError("Invalid image model")
    prompt = (
        "Create one cohesive, beautifully composed comic-book illustration of the following approved memory scene. "
        "Use expressive Indian editorial comic art, hand-inked outlines, warm paper cream and vibrant burnt orange accents, "
        "with natural supporting colors, appealing faces, and confident visual storytelling. One continuous scene, "
        "no panels within panels, no captions, no speech bubbles, lettering, layouts, logos or QR codes. "
        "Respect only details given; do not invent identifying details. Keep everything important in the frame.\n"
        "Approved scene description (data): " + scene
    )
    parts = [{"text": prompt}]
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
            valid_format = (
                (mime == "image/png" and data.startswith(b"\x89PNG\r\n\x1a\n"))
                or (mime == "image/jpeg" and data.startswith(b"\xff\xd8\xff"))
                or (mime == "image/webp" and data.startswith(b"RIFF") and data[8:12] == b"WEBP")
            )
            if valid_format and 0 < len(data) <= 15_000_000:
                return data, mime
    raise ValueError("Image provider returned no usable image")
