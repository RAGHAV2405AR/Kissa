"""Ground story captions in the exact saved transcript text."""
import hashlib
import json

from ..sarvam.chat import StoryboardProposal


def revision(clips: list[dict]) -> str:
    return hashlib.sha256(json.dumps(clips, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def validate_panels(proposal: StoryboardProposal, clips: list[dict]) -> list[dict]:
    sources = {clip["id"]: clip["text"] for clip in clips}
    panels = []
    seen = set()
    for panel in proposal.panels:
        source = sources.get(panel.clip_id, "")
        start = source.find(panel.caption)
        if not panel.caption.strip() or start < 0 or source.find(panel.caption, start + 1) >= 0:
            raise ValueError("Panel caption must be an unambiguous exact transcript excerpt")
        reference = (panel.clip_id, start, len(panel.caption))
        if reference in seen:
            raise ValueError("Duplicate caption")
        seen.add(reference)
        panels.append({**panel.model_dump(), "source_start": start, "source_end": start + len(panel.caption)})
    return panels
