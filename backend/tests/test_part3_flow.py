"""Part 3 regression checks using synthetic audio and mocked providers."""
import io
import tempfile
import unittest
import wave
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient

from backend.app import main
from backend.app.sarvam import chat


def silence(seconds: int = 1) -> bytes:
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as output:
        output.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
        output.writeframes(bytes(32000 * seconds))
    return buffer.getvalue()


class PartThreeFlow(unittest.TestCase):
    def setUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        self.original_database = main.database
        main.database = Path(self.directory.name) / "test.sqlite3"
        self.client = TestClient(main.app)
        self.other = TestClient(main.app)
        secret = patch.dict("os.environ", {"AUTH_SHARE_SECRET": "test-only-share-encryption-key-with-32-bytes"})
        secret.start()
        self.addCleanup(secret.stop)
        for client in (self.client, self.other):
            session = client.get("/api/session").json()["data"]
            client.headers.update({"Origin": "http://testserver", "X-Kissa-CSRF": session["csrf"]})
        self.addCleanup(self.directory.cleanup)
        self.addCleanup(setattr, main, "database", self.original_database)
        self.addCleanup(self.client.close)
        self.addCleanup(self.other.close)

    def story(self, language: str = "en") -> str:
        response = self.client.post("/api/stories", json={"language": language, "consent": True})
        self.assertEqual(response.status_code, 201)
        return "/api/stories/" + response.json()["data"]["id"]

    def record(self, base: str, start: int, texts: list[str]) -> str:
        recording = str(uuid4())
        for offset, text in enumerate(texts):
            path = base + "/clips/" + str(uuid4())
            upload = self.client.put(path, params={"position": start + offset, "recording_id": recording},
                                     content=silence())
            self.assertEqual(upload.status_code, 200)
            with patch.object(main, "transcribe", return_value=text):
                self.assertEqual(self.client.post(path + "/transcribe").status_code, 200)
        return recording

    def approve(self, base: str, board: dict) -> dict:
        payload = {key: board[key] for key in ("title", "revision", "panels")}
        response = self.client.post(base + "/approve", json=payload)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()["data"]

    def test_record_question_answer_comic_and_library(self) -> None:
        base = self.story("en")
        recording = self.record(base, 0, [
            "हम friends के साथ Goa गए।",
            "Train miss हो गई और हमने cafe में chill किया।",
        ])
        restored = self.client.get(base).json()["data"]
        self.assertEqual(len(restored["recordings"]), 1)
        self.assertEqual(len(restored["recordings"][0]["clip_ids"]), 2)
        combined = self.client.get(base + "/recordings/" + recording + "/audio")
        with wave.open(io.BytesIO(combined.content), "rb") as audio:
            self.assertEqual(audio.getnframes(), 32000)
        self.assertEqual(self.other.get(base + "/recordings/" + recording + "/audio").status_code, 404)

        with patch.object(chat, "followup", return_value=chat.Question(
                question="Cafe में आपका favourite moment क्या था?", language="hinglish")) as provider:
            question = self.client.post(base + "/followup").json()["data"]
            self.assertEqual(question["language"], "hinglish")
            self.assertEqual(question["start_position"], 2)
            self.assertEqual(self.client.post(base + "/followup").json()["data"]["id"], question["id"])
            self.assertEqual(provider.call_count, 1)
        qpath = base + "/followups/" + question["id"]
        with patch.object(main.tts, "speak", return_value=silence()) as speaker:
            self.assertEqual(self.client.post(qpath + "/voice").status_code, 200)
            self.assertEqual(self.client.post(qpath + "/voice").status_code, 200)
            self.assertEqual(speaker.call_count, 1)
            self.assertEqual(speaker.call_args.args[1], "hinglish")
        self.assertEqual(self.other.get(qpath + "/voice").status_code, 404)
        self.assertEqual(self.client.patch(qpath, json={"action": "answer"}).status_code, 409)
        self.assertEqual(self.client.post(base + "/storyboard").status_code, 409)

        answer = self.record(base, 2, ["हमने coffee पी और खूब बातें कीं।"])
        self.assertEqual(self.client.patch(qpath, json={"action": "answer"}).status_code, 200)
        edited = "हमने coffee पी और पुरानी यादों पर बात की।"
        self.assertEqual(self.client.patch(base + "/recordings/" + answer,
                                          json={"transcript": edited}).status_code, 200)
        with patch.object(chat, "followup", return_value=chat.Question(
                question="फिर क्या हुआ?", language="hi")):
            for _ in range(2):
                item = self.client.post(base + "/followup").json()["data"]
                self.assertEqual(self.client.patch(base + "/followups/" + item["id"],
                                                  json={"action": "skip"}).status_code, 200)
        self.assertEqual(self.client.post(base + "/followup").status_code, 409)

        with patch.object(chat, "storyboard", return_value=chat.ScenePlan(
                title="Friends, Coffee and Goa", scenes=[chat.SceneNote(excerpt_id=1, scene="Friends on a trip")])) as provider:
            board = self.client.post(base + "/storyboard").json()["data"]
            self.assertEqual(len(board["panels"]), 1)
            self.assertEqual(self.client.post(base + "/storyboard").status_code, 200)
            self.assertEqual(provider.call_count, 1)
        self.assertNotIn("next_question", board)
        invalid = {key: board[key] for key in ("title", "revision", "panels")}
        invalid["panels"] = [{**board["panels"][0], "caption": "Invented caption"}]
        self.assertEqual(self.client.post(base + "/approve", json=invalid).status_code, 400)
        double = {key: board[key] for key in ("title", "revision", "panels")}
        double["panels"] = board["panels"] * 2
        self.assertEqual(self.client.post(base + "/approve", json=double).status_code, 422)
        self.assertTrue(self.approve(base, board)["approved"])

        self.story()
        items = self.client.get("/api/stories").json()["data"]
        self.assertEqual(sum(item["comic_ready"] for item in items), 1)
        self.assertEqual(next(item["title"] for item in items if item["comic_ready"]), "Friends, Coffee and Goa")
        self.assertEqual(self.other.get("/api/stories").json()["data"], [])
        self.assertEqual(self.other.get(base + "/storyboard").status_code, 404)
        self.client.patch(base + "/recordings/" + answer, json={"transcript": "Updated answer."})
        self.assertIsNone(self.client.get(base + "/storyboard").json()["data"])
        self.assertEqual(sum(item["comic_ready"] for item in self.client.get("/api/stories").json()["data"]), 0)

    def test_provider_failures_keep_story_usable(self) -> None:
        base = self.story("hi")
        self.record(base, 0, ["A small memory."])
        with patch.object(chat, "followup", side_effect=ValueError("synthetic malformed output")):
            question = self.client.post(base + "/followup").json()["data"]
        self.assertEqual(question["generation_mode"], "fallback")
        self.assertEqual(question["language"], "en")
        self.assertEqual(self.client.patch(base + "/followups/" + question["id"],
                                          json={"action": "skip"}).status_code, 200)
        with patch.object(chat, "storyboard", side_effect=ValueError("synthetic malformed output")):
            board = self.client.post(base + "/storyboard").json()["data"]
        self.assertEqual(board["generation_mode"], "fallback")
        self.assertEqual(len(board["panels"]), 1)
        self.assertTrue(self.approve(base, board)["approved"])


if __name__ == "__main__":
    unittest.main()
