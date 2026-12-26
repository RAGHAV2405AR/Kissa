"""Select the configured Kissa image provider without automatic paid fallback."""
import os

from . import cloudflare, gemini


def configured() -> bool:
    provider = os.getenv("KISSA_IMAGE_PROVIDER", "cloudflare")
    if provider == "cloudflare":
        return cloudflare.configured()
    if provider == "gemini":
        return gemini.configured()
    return False


def generate_image(scene: str) -> tuple[bytes, str]:
    provider = os.getenv("KISSA_IMAGE_PROVIDER", "cloudflare")
    if provider == "cloudflare":
        return cloudflare.generate_image(scene)
    if provider == "gemini":
        return gemini.generate_image(scene)
    raise RuntimeError("Unknown image provider")
