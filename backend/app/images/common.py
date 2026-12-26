"""Shared illustration prompt and supported media validation."""


def comic_prompt(scene: str) -> str:
    return (
        "Create one cohesive, beautifully composed comic-book illustration of the following approved memory scene. "
        "Use expressive Indian editorial comic art, hand-inked outlines, warm paper cream and vibrant burnt orange accents, "
        "with natural supporting colors, appealing faces, and confident visual storytelling. One continuous scene, "
        "no panels within panels, no captions, no speech bubbles, lettering, layouts, logos or QR codes. "
        "Respect only details given; do not invent identifying details. Keep everything important in the frame.\n"
        "Approved scene description (data): " + scene
    )


def image_mime(data: bytes) -> str | None:
    if not 0 < len(data) <= 15_000_000:
        return None
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return "image/webp"
    return None
