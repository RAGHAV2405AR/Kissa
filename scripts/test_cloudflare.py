"""Exercise Kissa with a synthetic memory and clean it up.

Pass --live to test the actual Sarvam and Workers AI providers. This uses
one short audio clip, one personalized question and voice, one storyboard,
the storyboard illustrations and one Hindi translation. For offline testing,
use a local Worker without provider credentials. Protected deployments also
require a fresh KISSA_TURNSTILE_TOKEN from the normal story creation challenge.
"""
import argparse
import io
import os
import uuid
import wave
from pathlib import Path
from urllib.parse import urlparse

import httpx


def silent_wav() -> bytes:
    output = io.BytesIO()
    with wave.open(output, "wb") as audio:
        audio.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
        audio.writeframes(bytes(32000))
    return output.getvalue()


def smoke_wav(path: Path | None) -> bytes:
    if path is None:
        return silent_wav()
    with wave.open(str(path), "rb") as source:
        if (source.getnchannels(), source.getsampwidth(), source.getframerate()) != (1, 2, 16000):
            raise ValueError("Use 16 kHz mono PCM16 test speech.")
        frames = source.readframes(source.getnframes())
    output = io.BytesIO()
    with wave.open(output, "wb") as audio:
        audio.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
        audio.writeframes(frames)
    return output.getvalue()


def run(url: str, live: bool, source: Path | None) -> None:
    if not live and urlparse(url).hostname not in {"127.0.0.1", "localhost", "::1"}:
        raise ValueError("Use a local Worker without provider credentials for an offline smoke test.")
    if live and source is None:
        raise ValueError("Live verification needs a synthetic WAV speech file (--audio).")
    with httpx.Client(base_url=url, timeout=90) as owner, httpx.Client(base_url=url, timeout=90) as reader:
        def call(method, path, **kwargs):
            if method not in ("GET", "HEAD"):
                session = owner.get("/api/session")
                session.raise_for_status()
                headers = kwargs.pop("headers", {})
                headers.update({"Origin": str(owner.base_url).rstrip("/"), "X-Kissa-CSRF": session.json()["data"]["csrf"]})
                kwargs["headers"] = headers
            response = owner.request(method, path, **kwargs)
            if not response.is_success:
                raise RuntimeError(f"{method} {path.split('/')[-1]} returned {response.status_code}: {response.json().get('error','request failed')}")
            result = response.json()
            assert result["ok"]
            return result["data"]

        assert owner.get("/").status_code == 200
        assert call("GET", "/api/health")["status"] == "ready"
        config = call("GET", "/api/config")
        story_input = {"language": "en", "consent": True, "template_id": "trip"}
        if config["turnstile_required"]:
            token = os.getenv("KISSA_TURNSTILE_TOKEN")
            if not token:
                raise ValueError("This deployment requires a fresh KISSA_TURNSTILE_TOKEN from its story creation challenge.")
            story_input["turnstile_token"] = token
        audio = smoke_wav(source)
        story = call("POST", "/api/stories", json=story_input)
        base = "/api/stories/" + story["id"]
        clip = str(uuid.uuid4())
        recording = str(uuid.uuid4())
        upload = base + "/clips/" + clip
        params = {"position": 0, "recording_id": recording}
        try:
            call("PUT", upload, params=params, content=audio)
            call("PUT", upload, params=params, content=audio)
            if live:
                call("POST", upload + "/transcribe")
            call("PATCH", base + "/recordings/" + recording, json={"transcript": "We watched the sunset with our friends."})
            assert len(call("GET", base)["recordings"]) == 1
            assert reader.get(base).status_code == 404
            question = call("POST", base + "/followup")
            if live:
                assert question["generation_mode"] == "sarvam", "Live 105B follow-up fell back"
                call("POST", base + "/followups/" + question["id"] + "/voice")
                assert owner.get(base + "/followups/" + question["id"] + "/voice").content.startswith(b"RIFF")
            call("PATCH", base + "/followups/" + question["id"], json={"action": "skip"})
            board = call("POST", base + "/storyboard")
            if live:
                assert board["generation_mode"] == "sarvam", "Live 105B storyboard fell back"
            board = call("POST", base + "/approve", json={k: board[k] for k in ("title", "panels", "revision")})
            assert 1 <= len(board["panels"]) <= (20 if board.get("format") == "a5-v3" else 8)
            if live:
                if board.get("format") in {"a5-v2", "a5-v3"}:
                    for index in range(len(board["panels"])):
                        comic = call("POST", base + "/comic/generate", json={"panel": index, "consent_public": True})
                else:
                    comic = call("POST", base + "/comic/generate", json={})
                assert comic["art_ready"]
                assert owner.get(base + "/comic/art").headers["content-type"].startswith("image/")
                translated = call("POST", base + "/comic/translate", json={"language": "hi-IN"})
                assert translated["translations"][0]["language"] == "hi-IN"
                assert translated["panels"] == board["panels"]
            share = call("POST", base + "/publish", json={"consent": True})
            assert share["listen_url"].startswith(url)
            listen = "/api/listen/" + share["token"]
            assert reader.get(listen).is_success
            playback = listen + "/recordings/" + recording + "/audio"
            assert reader.get(playback).content == audio
            partial = reader.get(playback, headers={"Range": "bytes=0-1023"})
            assert partial.status_code == 206
            assert partial.headers["content-range"] == f"bytes 0-1023/{len(audio)}"
            assert partial.content == audio[:1024]
            assert int(reader.head(playback).headers["content-length"]) == len(audio)
            call("PATCH", base + "/recordings/" + recording, json={"transcript": "Our friends watched the sunset with us."})
            assert reader.get(listen).is_success
            assert reader.get(playback).content == audio
            reader_session = reader.get("/api/session").json()["data"]
            assert reader.delete(base, headers={"Origin": str(reader.base_url).rstrip("/"), "X-Kissa-CSRF": reader_session["csrf"]}).status_code == 404
            call("DELETE", base + "/publish")
            assert reader.get(listen).status_code == 404
            print("Cloudflare Kissa flow verified" + (" with live providers." if live else " with synthetic local data."))
        finally:
            call("DELETE", base)
            assert owner.get(base).status_code == 404


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url")
    parser.add_argument("--live", action="store_true")
    parser.add_argument("--audio", type=Path, help="Synthetic WAV speech for the live STT check")
    args = parser.parse_args()
    run(args.url.rstrip("/"), args.live, args.audio)
