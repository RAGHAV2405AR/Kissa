"""Regression: translate approved text while preserving the original audio."""
from unittest.mock import Mock, patch
import os
import unittest

import test_part3_flow
from backend.app import main
from backend.app.sarvam import chat, translation


class ComicTranslationFlow(unittest.TestCase):
    setUp = test_part3_flow.PartThreeFlow.setUp
    story = test_part3_flow.PartThreeFlow.story
    record = test_part3_flow.PartThreeFlow.record
    approve = test_part3_flow.PartThreeFlow.approve

    def test_translation_cache_public_reader_and_original_voice(self):
        base = self.story()
        recording = self.record(base, 0, ["We watched the sunset together."])
        endpoint = base + "/comic/translate"
        self.assertEqual(self.client.post(endpoint, json={"language": "hi-IN"}).status_code, 409)
        with patch.object(chat, "storyboard", return_value=chat.ScenePlan(
                title="The sunset", scenes=[chat.SceneNote(excerpt_id=1, scene="Friends watching sunset")])):
            board = self.client.post(base + "/storyboard").json()["data"]
        self.approve(base, board)
        self.assertEqual(self.other.post(endpoint, json={"language": "hi-IN"}).status_code, 404)
        self.assertEqual(self.client.post(endpoint, json={"language": "xx-IN"}).status_code, 400)
        with patch.object(translation, "configured", return_value=True), patch.object(
                translation, "translate_text", side_effect=["सूर्यास्त", "हमने साथ में सूर्यास्त देखा।"]) as provider:
            first = self.client.post(endpoint, json={"language": "hi-IN"})
            self.assertEqual(first.status_code, 200, first.text)
            comic = first.json()["data"]
            self.assertEqual(comic["title"], board["title"])
            self.assertEqual(comic["panels"], board["panels"])
            self.assertEqual(comic["translations"][0]["title"], "सूर्यास्त")
            self.assertEqual(self.client.post(endpoint, json={"language": "hi-IN"}).status_code, 200)
            self.assertEqual(provider.call_count, 2)
        share = self.client.post(base + "/publish", json={"consent": True}).json()["data"]
        listener = "/api/listen/" + share["token"]
        public = self.other.get(listener).json()["data"]
        self.assertEqual(public["caption"], board["panels"][0]["caption"])
        self.assertEqual(public["translations"][0]["caption"], "हमने साथ में सूर्यास्त देखा।")
        original = self.client.get(base + "/recordings/" + recording + "/audio").content
        self.assertEqual(self.other.get(listener + "/recordings/" + recording + "/audio").content, original)
        # Partial failure stores the successful field privately, then retries only the missing one.
        with patch.object(translation, "configured", return_value=True), patch.object(
                translation, "translate_text", side_effect=["Test title", RuntimeError("provider unavailable")]):
            self.assertEqual(self.client.post(endpoint, json={"language": "brx-IN"}).status_code, 502)
        self.assertEqual(len(self.other.get(listener).json()["data"]["translations"]), 1)
        with patch.object(translation, "configured", return_value=True), patch.object(
                translation, "translate_text", return_value="Test caption") as provider:
            response = self.client.post(endpoint, json={"language": "brx-IN"})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(provider.call_count, 1)
            self.assertEqual(len(response.json()["data"]["translations"]), 2)
        self.client.patch(base + "/recordings/" + recording, json={"transcript": "A different memory."})
        self.assertEqual(self.other.get(listener).status_code, 404)
        with main.connection() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM comic_translations").fetchone()[0], 0)


class TranslationAdapterTest(unittest.TestCase):
    def test_sdk_model_selection(self):
        client = Mock()
        client.text.translate.return_value.translated_text = "Translated"
        client.text.identify_language.return_value.language_code = "hi-IN"
        with patch.dict(os.environ, {"SARVAM_API_KEY": "test"}), patch.object(translation, "SarvamAI", return_value=client):
            self.assertEqual(translation.translate_text("The sunset", "hi-IN"), "Translated")
            self.assertEqual(client.text.translate.call_args.kwargs["model"], "sarvam-translate:v1")
            self.assertEqual(client.text.translate.call_args.kwargs["source_language_code"], "en-IN")
            self.assertEqual(translation.translate_text("हम friends के साथ गए", "ta-IN"), "Translated")
            self.assertEqual(client.text.translate.call_args.kwargs["model"], "mayura:v1")
            self.assertEqual(client.text.translate.call_args.kwargs["source_language_code"], "auto")
            self.assertEqual(translation.translate_text("हम साथ गए", "brx-IN"), "Translated")
            self.assertEqual(client.text.translate.call_args.kwargs["model"], "sarvam-translate:v1")
            self.assertEqual(client.text.translate.call_args.kwargs["source_language_code"], "hi-IN")
            self.assertEqual(client.text.identify_language.call_count, 1)
