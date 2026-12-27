"""A complete Part 4 journey without paid API calls or user recordings."""
import base64
import io
import os
import wave
from uuid import uuid4
from unittest.mock import Mock, patch

import unittest
import test_part3_flow
from backend.app import main
from backend.app.images import cloudflare, gemini, provider
from backend.app.sarvam import chat


class PartFourFlow(unittest.TestCase):
    setUp = test_part3_flow.PartThreeFlow.setUp
    story = test_part3_flow.PartThreeFlow.story
    record = test_part3_flow.PartThreeFlow.record
    approve = test_part3_flow.PartThreeFlow.approve

    def test_illustrate_share_revoke(self):
        base = self.story()
        recording = self.record(base, 0, ["My friends and I watched the sunset."])
        self.assertEqual(self.client.get(base + "/comic").status_code, 409)
        with patch.object(chat, "storyboard", return_value=chat.ScenePlan(
                title="The Sunset", scenes=[chat.SceneNote(excerpt_id=1, scene="Friends watching sunset")])):
            board = self.client.post(base + "/storyboard").json()["data"]
        self.approve(base, board)
        with patch.object(main.image_provider, "configured", return_value=True), patch.object(
                main.image_provider, "generate_image", return_value=(b"synthetic image", "image/png")) as generate:
            response = self.client.post(base + "/comic/generate", json={})
            self.assertEqual(response.status_code, 200, response.text)
            self.assertTrue(response.json()["data"]["art_ready"])
            self.assertEqual(self.client.post(base + "/comic/generate", json={}).status_code, 200)
            self.assertEqual(generate.call_count, 1)
            self.assertEqual(self.client.get(base + "/comic/art").content, b"synthetic image")
            self.assertEqual(self.other.get(base + "/comic/art").status_code, 404)
            for _ in range(2):
                self.assertEqual(self.client.post(base + "/comic/generate", json={"redraw": True}).status_code, 200)
            self.assertEqual(self.client.post(base + "/comic/generate", json={"redraw": True}).status_code, 429)
        self.assertEqual(self.client.post(base + "/publish", json={"consent": False}).status_code, 400)
        result = self.client.post(base + "/publish", json={"consent": True}).json()["data"]
        token = result["token"]
        self.assertEqual(self.client.post(base + "/publish", json={"consent": True}).json()["data"]["token"], token)
        # Simulate storage written before encrypted QR tokens; migrate the existing URL.
        with main.connection() as db:
            db.execute("UPDATE comic_shares SET token=?,token_hash=NULL WHERE story_id=?", (token, base.rsplit("/", 1)[1]))
        self.assertEqual(self.other.get("/api/listen/" + token).status_code, 200)
        self.assertEqual(self.client.get(base + "/comic").json()["data"]["token"], token)
        with main.connection() as db:
            share = db.execute("SELECT token,token_hash FROM comic_shares WHERE story_id=?", (base.rsplit("/", 1)[1],)).fetchone()
            self.assertNotEqual(share["token"], token)
            self.assertEqual(share["token_hash"], main.token_hash(token))
        listen = "/api/listen/" + token
        self.assertEqual(self.other.get(listen).json()["data"]["title"], "The Sunset")
        audio = self.other.get(listen + "/recordings/" + recording + "/audio")
        with wave.open(io.BytesIO(audio.content), "rb") as wav:
            self.assertEqual(wav.getnframes(), 16000)
        self.assertEqual(self.other.delete(base + "/publish").status_code, 404)
        self.assertEqual(self.client.delete(base + "/publish").status_code, 200)
        self.assertEqual(self.other.get(listen).status_code, 404)
        token = self.client.post(base + "/publish", json={"consent": True}).json()["data"]["token"]
        self.client.patch(base + "/recordings/" + recording, json={"transcript": "A different memory."})
        self.assertEqual(self.other.get("/api/listen/" + token).status_code, 404)
        self.assertEqual(self.client.get(base + "/comic/art").status_code, 409)

    def test_release_recovery_and_privacy(self):
        self.assertEqual(self.client.post("/api/stories", json={"language": "en", "consent": False}).status_code, 400)
        self.assertEqual(self.client.post("/api/stories", json={"language": "en", "consent": True},
                                         headers={"Origin": "https://untrusted.example"}).status_code, 403)
        base = self.story("en")
        path = base + "/clips/" + str(uuid4())
        recording = str(uuid4())
        params = {"position": 0, "recording_id": recording}
        self.assertEqual(self.client.put(path, params=params, content=b"bad").status_code, 400)
        wav = test_part3_flow.silence()
        self.assertEqual(self.client.put(path, params=params, content=wav).status_code, 200)
        self.assertEqual(self.client.put(path, params=params, content=wav).status_code, 200)
        with patch.object(main, "transcribe", side_effect=RuntimeError):
            self.assertEqual(self.client.post(path + "/transcribe").status_code, 503)
        with patch.object(main, "transcribe", return_value="We watched the sunset together.") as provider:
            self.assertEqual(self.client.post(path + "/transcribe").status_code, 200)
            self.assertEqual(self.client.post(path + "/transcribe").status_code, 200)
            self.assertEqual(provider.call_count, 1)
        restored = self.client.get(base)
        self.assertEqual(restored.headers["cache-control"], "private, no-store")
        self.assertEqual(len(restored.json()["data"]["recordings"]), 1)
        with patch.object(chat, "storyboard", return_value=chat.ScenePlan(
                title="The Sunset", scenes=[chat.SceneNote(excerpt_id=1, scene="Friends watching sunset")])):
            board = self.client.post(base + "/storyboard").json()["data"]
        self.assertEqual(board["panels"][0]["caption"], "We watched the sunset together.")
        self.approve(base, board)
        with patch.object(main.image_provider, "configured", return_value=False):
            self.assertEqual(self.client.post(base + "/comic/generate", json={}).status_code, 503)
            self.assertEqual(self.client.get(base + "/comic").json()["data"]["attempts_remaining"], 3)
        with patch.object(main.image_provider, "configured", return_value=True), patch.object(
                main.image_provider, "generate_image", side_effect=RuntimeError):
            self.assertEqual(self.client.post(base + "/comic/generate", json={}).status_code, 502)
            self.assertFalse(self.client.get(base + "/comic").json()["data"]["art_ready"])
            self.assertEqual(self.client.get(base + "/comic").json()["data"]["attempts_remaining"], 2)
        with patch.object(main.image_provider, "configured", return_value=True), patch.object(
                main.image_provider, "generate_image", side_effect=cloudflare.ImageQuotaExceeded):
            response = self.client.post(base + "/comic/generate", json={})
            self.assertEqual(response.status_code, 429)
            self.assertEqual(self.client.get(base + "/comic").json()["data"]["attempts_remaining"], 2)
        token = self.client.post(base + "/publish", json={"consent": True}).json()["data"]["token"]
        self.assertEqual(self.other.get("/api/listen/" + token).status_code, 200)
        edit_path = base + "/recordings/" + recording
        self.client.patch(edit_path, json={"transcript": "We walked home."})
        self.client.patch(edit_path, json={"transcript": "We watched the sunset together."})
        self.assertEqual(self.other.get("/api/listen/" + token).status_code, 404)
        self.assertEqual(self.client.get(base + "/comic").status_code, 409)
        # A fresh approval and publication never resurrect the revoked token.
        self.approve(base, board)
        token2 = self.client.post(base + "/publish", json={"consent": True}).json()["data"]["token"]
        self.assertNotEqual(token, token2)
        # Uploading a new audio chunk revokes the share even if an edit retains old text.
        extra = base + "/clips/" + str(uuid4())
        self.assertEqual(self.client.put(extra, params={"position": 1, "recording_id": recording},
                                         content=wav).status_code, 200)
        self.assertEqual(self.other.get("/api/listen/" + token2).status_code, 404)
        self.assertEqual(self.other.delete(base).status_code, 404)
        self.assertEqual(self.client.delete(base).status_code, 200)
        self.assertEqual(self.client.get(base).status_code, 404)
        self.assertEqual(self.client.get("/api/stories").json()["data"], [])
        with main.connection() as db:
            for table in ("clips", "recording_edits", "storyboards", "comic_art", "comic_shares"):
                self.assertEqual(db.execute("SELECT COUNT(*) FROM " + table).fetchone()[0], 0)


class ImageAdapterTest(unittest.TestCase):
    def test_image_response_and_invalid_payload(self):
        image = b"\x89PNG\r\n\x1a\n" + b"fixture"
        response = Mock()
        response.json.return_value = {"candidates": [{"content": {"parts": [
            {"inlineData": {"mimeType": "image/png", "data": "invalid!!!"}},
            {"inlineData": {"mimeType": "image/png", "data": base64.b64encode(image).decode()}},
        ]}}]}
        with patch.dict(os.environ, {"GEMINI_API_KEY": "test", "IMAGE_MODEL": "test-image"}), patch.object(
                gemini.httpx, "post", return_value=response) as call:
            self.assertEqual(gemini.generate_image("Friends at sunset"), (image, "image/png"))
            self.assertIn("/models/test-image:generateContent", call.call_args.args[0])
            self.assertEqual(call.call_args.kwargs["json"]["generationConfig"]["responseModalities"], ["IMAGE"])
            response.json.return_value = {"candidates": [{"content": {"parts": [
                {"inlineData": {"mimeType": "image/png", "data": base64.b64encode(b"invalid").decode()}},
            ]}}]}
            with self.assertRaises(ValueError):
                gemini.generate_image("Friends at sunset")


    def test_cloudflare_route_and_quota(self):
        image = b"\xff\xd8\xff" + b"test image"
        success = Mock(status_code=200)
        success.json.return_value = {"success": True, "result": {"image": base64.b64encode(image).decode()}}
        limited = Mock(status_code=429)
        limited.json.return_value = {"success": False, "errors": [{"code": 3036}]}
        settings = {"KISSA_IMAGE_PROVIDER": "cloudflare", "CLOUDFLARE_ACCOUNT_ID": "0" * 32,
                    "CLOUDFLARE_API_TOKEN": "test"}
        with patch.dict(os.environ, settings), patch.object(cloudflare.httpx, "post", return_value=success) as call:
            self.assertTrue(provider.configured())
            self.assertEqual(provider.generate_image("Friends at sunset"), (image, "image/jpeg"))
            self.assertIn(cloudflare.MODEL, call.call_args.args[0])
            self.assertIn("Friends at sunset", call.call_args.kwargs["json"]["prompt"])
            self.assertEqual(call.call_args.kwargs["json"]["steps"], 4)
            call.return_value = limited
            with self.assertRaises(cloudflare.ImageQuotaExceeded):
                provider.generate_image("Friends at sunset")
            success.json.return_value = {"success": True, "result": {"image": "bad!"}}
            call.return_value = success
            with self.assertRaises(ValueError):
                provider.generate_image("Friends at sunset")
        with patch.dict(os.environ, {"KISSA_IMAGE_PROVIDER": "cloudflare",
                                     "CLOUDFLARE_ACCOUNT_ID": "", "CLOUDFLARE_API_TOKEN": "",
                                     "GEMINI_API_KEY": "test"}):
            self.assertFalse(provider.configured())
            with self.assertRaises(RuntimeError):
                provider.generate_image("Friends at sunset")
