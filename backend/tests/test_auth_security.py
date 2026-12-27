import os
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from backend.app import main


class AccountFreeSecurity(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        db = patch.object(main, "database", Path(self.tmp.name) / "test.sqlite3")
        db.start()
        self.addCleanup(db.stop)
        env = patch.dict(os.environ, {"AUTH_SHARE_SECRET": "test-local-key-at-least-32-characters"})
        env.start()
        self.addCleanup(env.stop)

    def client(self, old=None):
        client = TestClient(main.app)
        self.addCleanup(client.close)
        if old:
            client.cookies.set("kissa_collection", old)
        response = client.get("/api/session")
        self.assertEqual(response.status_code, 200)
        client.headers.update({"Origin": "http://testserver", "X-Kissa-CSRF": response.json()["data"]["csrf"]})
        return client

    def test_legacy_collection_migration_and_recovery(self):
        old = "a" * 64
        sid = "1" * 32
        with main.connection() as db:
            db.execute("INSERT INTO collections VALUES (?)", (old,))
            db.execute("INSERT INTO stories VALUES (?,?,?,?,?,?)", (sid, old, None, "en", "2026-01-01", "2026-01-01"))
        owner = self.client(old)
        path = "/api/stories/" + sid
        self.assertEqual(owner.get(path).status_code, 200)
        self.assertEqual(owner.get("/api/stories").json()["data"][0]["id"], sid)
        with main.connection() as db:
            self.assertIsNone(db.execute("SELECT id FROM collections WHERE id=?", (old,)).fetchone())
            self.assertEqual(db.execute("SELECT COUNT(*) FROM auth_sessions WHERE token_hash=?", (main.token_hash(old),)).fetchone()[0], 0)
            self.assertEqual(db.execute("SELECT COUNT(*) FROM auth_sessions WHERE token_hash=?", (main.token_hash(owner.cookies.get("kissa_session")),)).fetchone()[0], 1)
        other = self.client()
        self.assertEqual(other.get(path).status_code, 404)
        self.assertEqual(owner.delete(path, headers={"Origin": "https://untrusted.example"}).status_code, 403)
        self.assertEqual(owner.delete(path, headers={"X-Kissa-CSRF": "0" * 64}).status_code, 403)
        code = owner.post("/api/session/recovery").json()["data"]["recovery_code"]
        restored = other.post("/api/session/recover", json={"code": code})
        self.assertEqual(restored.status_code, 200)
        other.headers["X-Kissa-CSRF"] = restored.json()["data"]["csrf"]
        self.assertEqual(owner.get(path).status_code, 404)
        self.assertEqual(other.get(path).status_code, 200)
        self.assertEqual(self.client().post("/api/session/recover", json={"code": code}).status_code, 404)
        previous_token = other.cookies.get("kissa_session")
        revoked = other.post("/api/session/revoke")
        self.assertEqual(revoked.status_code, 200)
        self.assertNotEqual(other.cookies.get("kissa_session"), previous_token)
        self.assertEqual(other.get(path).status_code, 200)
        stale = TestClient(main.app)
        self.addCleanup(stale.close)
        stale.cookies.set("kissa_session", previous_token)
        self.assertEqual(stale.get(path).status_code, 404)

    def test_unknown_session_and_expiry(self):
        client = self.client("f" * 64)
        token = client.cookies.get("kissa_session")
        self.assertNotEqual(token, "f" * 64)
        with main.connection() as db:
            db.execute("UPDATE auth_sessions SET expires=? WHERE token_hash=?", (time.time() - 1, main.token_hash(token)))
        self.assertEqual(client.post("/api/stories", json={"consent": True, "language": "en"}).status_code, 403)
        no_origin = self.client()
        del no_origin.headers["Origin"]
        self.assertEqual(no_origin.post("/api/stories", json={"consent": True, "language": "en"}).status_code, 403)

    def test_share_encryption_is_authenticated_and_story_bound(self):
        token = "example-secret-qr-token"
        encrypted = main.encrypt_share(token, "story-a")
        self.assertNotIn(token, encrypted)
        self.assertEqual(main.decrypt_share(encrypted, "story-a"), token)
        with self.assertRaises(Exception):
            main.decrypt_share(encrypted, "story-b")


if __name__ == "__main__":
    unittest.main()
