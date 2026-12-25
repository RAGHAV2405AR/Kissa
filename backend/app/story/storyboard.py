"""Ground story captions in the exact saved transcript text."""
import hashlib
import json
import re

from ..sarvam.chat import ProposedPanel, ScenePlan, StoryboardProposal, language_hint


def revision(clips: list[dict]) -> str:
    return hashlib.sha256(json.dumps(clips, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def exact_excerpts(clips: list[dict]) -> list[dict]:
    """Pick ordered, non-overlapping source spans; never ask an LLM to copy text."""
    spans = []
    for clip in clips:
        text = clip["text"]
        for sentence in re.finditer(r"[^.!?।！？\n]+[.!?।！？]*|[.!?।！？]+", text):
            words = list(re.finditer(r"\S+", sentence.group()))
            for index in range(0, len(words), 24):
                batch = words[index:index + 24]
                start = sentence.start() + batch[0].start()
                end = sentence.start() + batch[-1].end()
                while end - start > 500:
                    cut = text.rfind(" ", start + 1, start + 501)
                    if cut <= start:
                        cut = start + 500
                    spans.append((clip, start, cut))
                    start = cut
                    while start < end and text[start].isspace():
                        start += 1
                if start < end:
                    spans.append((clip, start, end))
    while len(spans) < 4:
        candidates = [(index, list(re.finditer(r"\S+", clip["text"][start:end])))
                      for index, (clip, start, end) in enumerate(spans)]
        if not candidates:
            break
        index, words = max(candidates, key=lambda item: len(item[1]))
        if len(words) < 2:
            break
        clip, start, end = spans.pop(index)
        middle = len(words) // 2
        spans[index:index] = [(clip, start, start + words[middle - 1].end()),
                              (clip, start + words[middle].start(), end)]
    if len(spans) > 6:
        spans = [spans[round(index * (len(spans) - 1) / 5)] for index in range(6)]
    return [{"excerpt_id": index + 1, "clip_id": clip["id"],
             "caption": clip["text"][start:end], "source_start": start, "source_end": end}
            for index, (clip, start, end) in enumerate(spans) if clip["text"][start:end].strip()]


def assemble_storyboard(plan: ScenePlan, excerpts: list[dict]) -> StoryboardProposal:
    scenes = {note.excerpt_id: note.scene for note in plan.scenes}
    panels = []
    for excerpt in excerpts:
        caption = excerpt["caption"]
        scene = scenes.get(excerpt["excerpt_id"], "Illustrate the teller's described moment, using neutral details: " + caption)
        panels.append(ProposedPanel(clip_id=excerpt["clip_id"], caption=caption,
                                    source_start=excerpt["source_start"], source_end=excerpt["source_end"],
                                    scene=scene))
    return StoryboardProposal(title=plan.title, panels=panels, next_question=plan.next_question)


def fallback_storyboard(excerpts: list[dict], clips: list[dict]) -> StoryboardProposal:
    """Keep an editable, grounded storyboard available if the provider fails."""
    hint = language_hint({"clips": clips})
    if hint is None:
        combined = " ".join(clip["text"] for clip in clips)
        hint = "hinglish" if re.search(r"[\u0900-\u097f]", combined) and re.search(r"[A-Za-z]", combined) else "hi"
    questions = {
        "en": "What other moment from this memory would you like to share?",
        "hi": "इस याद का कौन सा और पल आप साझा करना चाहेंगे?",
        "hinglish": "इस memory का कौन सा और moment आप share करना चाहेंगे?",
    }
    title = {"en": "A memory to keep", "hi": "एक यादगार पल", "hinglish": "एक यादगार memory"}[hint]
    panels = [ProposedPanel(clip_id=item["clip_id"], caption=item["caption"],
                            source_start=item["source_start"], source_end=item["source_end"],
                            scene="Illustrate the moment described: " + item["caption"])
              for item in excerpts]
    return StoryboardProposal(title=title, panels=panels, next_question=questions[hint])


def validate_panels(proposal: StoryboardProposal, clips: list[dict]) -> list[dict]:
    sources = {clip["id"]: clip["text"] for clip in clips}
    panels = []
    seen = set()
    for panel in proposal.panels:
        source = sources.get(panel.clip_id, "")
        start = panel.source_start if panel.source_start is not None else source.find(panel.caption)
        end = start + len(panel.caption)
        if (not panel.caption.strip() or start < 0 or source[start:end] != panel.caption
                or (panel.source_end is not None and panel.source_end != end)
                or (panel.source_start is None and source.find(panel.caption, start + 1) >= 0)):
            raise ValueError("Panel caption must be an unambiguous exact transcript excerpt")
        reference = (panel.clip_id, start, len(panel.caption))
        if reference in seen:
            raise ValueError("Duplicate caption")
        seen.add(reference)
        panels.append({**panel.model_dump(), "source_start": start, "source_end": end})
    return panels
