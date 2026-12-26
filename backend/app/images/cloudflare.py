"""Server-side text-to-image generation with Cloudflare Workers AI."""
import base64
import binascii
import os
import re

import httpx

from .common import comic_prompt, image_mime

MODEL = "@cf/black-forest-labs/flux-1-schnell"


class ImageQuotaExceeded(RuntimeError):
    """Workers AI has exhausted its daily free allocation."""


def configured() -> bool:
    return bool(re.fullmatch(r"[0-9a-fA-F]{32}", os.getenv("CLOUDFLARE_ACCOUNT_ID", "")) and
                os.getenv("CLOUDFLARE_API_TOKEN", "").strip())


def generate_image(scene: str) -> tuple[bytes, str]:
    if not configured():
        raise RuntimeError("Workers AI is not configured")
    account_id = os.environ["CLOUDFLARE_ACCOUNT_ID"]
    token = os.environ["CLOUDFLARE_API_TOKEN"]
    response = httpx.post(
        f"https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run/{MODEL}",
        headers={"Authorization": f"Bearer {token}"},
        json={"prompt": comic_prompt(scene), "steps": 4},
        timeout=120,
    )
    if response.status_code == 429:
        body = response.json()
        if any(error.get("code") == 3036 for error in body.get("errors", [])):
            raise ImageQuotaExceeded("Workers AI daily free allocation exhausted")
    response.raise_for_status()
    body = response.json()
    if not body.get("success"):
        raise ValueError("Workers AI generation was unsuccessful")
    encoded = body.get("result", {}).get("image")
    if not isinstance(encoded, str) or len(encoded) > 20_000_000:
        raise ValueError("Workers AI returned no usable image")
    try:
        data = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError("Workers AI returned invalid image data") from exc
    mime = image_mime(data)
    if not mime:
        raise ValueError("Workers AI returned invalid image format")
    return data, mime
