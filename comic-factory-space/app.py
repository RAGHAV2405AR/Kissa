"""AI Comic Factory SDXL renderer for an owner-controlled Hugging Face ZeroGPU Space.

Original renderer settings: https://github.com/jbilcke-hf/ai-comic-factory
Apache-2.0. Kissa adds approved-reference handling and response validation.
"""
import base64
import io
import os
from hmac import compare_digest

import gradio as gr
import spaces
import torch
from diffusers import StableDiffusionXLPipeline
from PIL import Image, ImageOps
from transformers import CLIPVisionModelWithProjection

MODEL = "stabilityai/stable-diffusion-xl-base-1.0"
ALLOWED_SIZES = {(448, 448), (1024, 1024), (1024, 768), (768, 1024)}
Image.MAX_IMAGE_PIXELS = 2_000_000
SERVICE_KEY = os.environ.get("KISSA_RENDER_KEY", "")
if not SERVICE_KEY:
    raise RuntimeError("Configure KISSA_RENDER_KEY in Space secrets.")

encoder = CLIPVisionModelWithProjection.from_pretrained(
    "h94/IP-Adapter", subfolder="models/image_encoder", torch_dtype=torch.float16
)
pipe = StableDiffusionXLPipeline.from_pretrained(
    MODEL, image_encoder=encoder, torch_dtype=torch.float16,
    variant="fp16", use_safetensors=True, add_watermarker=False,
)
pipe.load_ip_adapter(
    "h94/IP-Adapter", subfolder="sdxl_models",
    weight_name="ip-adapter-plus_sdxl_vit-h.safetensors",
    image_encoder_folder=None,
)
pipe.to("cuda")


def reference_sheet(encoded_images):
    if not isinstance(encoded_images, list) or len(encoded_images) > 4:
        raise gr.Error("Provide up to four consented references.")
    if not encoded_images:
        return Image.new("RGB", (512, 512), "white"), 0.0
    images = []
    for encoded in encoded_images:
        if not isinstance(encoded, str) or len(encoded) > 600_000:
            raise gr.Error("Invalid reference size.")
        try:
            image = Image.open(io.BytesIO(base64.b64decode(encoded, validate=True)))
            if image.width > 1024 or image.height > 1024:
                raise ValueError("Reference too large")
            images.append(image.convert("RGB"))
        except (ValueError, OSError) as error:
            raise gr.Error("Invalid reference image.") from error
    if len(images) == 1:
        return ImageOps.contain(images[0], (512, 512)), 0.55
    contact = Image.new("RGB", (512, 512), "white")
    for index, image in enumerate(images):
        tile = ImageOps.contain(image, (250, 250))
        contact.paste(tile, ((index % 2) * 256 + (256 - tile.width) // 2,
                            (index // 2) * 256 + (256 - tile.height) // 2))
    return contact, 0.55


@spaces.GPU(duration=60)
def generate(prompt, width, height, references, seed):
    image, scale = reference_sheet(references)
    pipe.set_ip_adapter_scale(scale)
    result = pipe(
        prompt=prompt,
        negative_prompt="speech bubble, caption, subtitle, text, watermarks, distorted hands, orange color cast",
        width=width, height=height, ip_adapter_image=image,
        num_inference_steps=30, guidance_scale=9,
        generator=torch.Generator(device="cuda").manual_seed(seed),
    ).images[0]
    output = io.BytesIO()
    result.save(output, format="JPEG", quality=95)
    return {
        "model": MODEL, "width": result.width, "height": result.height,
        "image": base64.b64encode(output.getvalue()).decode("ascii"),
    }


def render(prompt, width, height, references, seed, service_key):
    # Validate before requesting a ZeroGPU allocation.
    if not compare_digest(str(service_key), SERVICE_KEY):
        raise gr.Error("Unauthorized renderer.")
    if not isinstance(prompt, str) or not prompt.strip() or len(prompt) > 4000:
        raise gr.Error("Invalid panel prompt.")
    width, height, seed = int(width), int(height), int(seed)
    if (width, height) not in ALLOWED_SIZES or not 0 <= seed < 2**32:
        raise gr.Error("Invalid panel dimensions or seed.")
    if not isinstance(references, list) or len(references) > 4:
        raise gr.Error("Invalid references.")
    if any(not isinstance(ref, str) or len(ref) > 600_000 for ref in references):
        raise gr.Error("Invalid reference data.")
    return generate(prompt, width, height, references, seed)


with gr.Blocks(title="Kissa Comic Factory SDXL Renderer") as demo:
    gr.Markdown("Private rendering service for Kissa.")
    with gr.Group(visible=False):
        prompt = gr.Textbox()
        width = gr.Number()
        height = gr.Number()
        references = gr.JSON()
        seed = gr.Number()
        service_key = gr.Textbox(type="password")
        result = gr.JSON()
        button = gr.Button("Render")
    button.click(render, [prompt, width, height, references, seed, service_key], result,
                 api_name="render", concurrency_limit=1)

demo.queue(max_size=8).launch()
