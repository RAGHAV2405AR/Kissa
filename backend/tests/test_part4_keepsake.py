"""A complete Part 4 journey without paid API calls or user recordings."""
import io
import wave
from unittest.mock import patch

import unittest
import test_part3_flow
from backend.app import main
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
        with patch.object(main.gemini, "configured", return_value=True), patch.object(
                main.gemini, "generate_image", return_value=(b"synthetic image", "image/png")) as generate:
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
