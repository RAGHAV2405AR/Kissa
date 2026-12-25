import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator, Literal
from uuid import uuid4

from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, StrictBool

app = FastAPI(title="Kissa API")
database = Path(os.getenv("KISSA_DATABASE", str(Path(__file__).parent.parent / "local.sqlite3")))
cookie_name = "kissa_collection"
secure_cookie = os.getenv("KISSA_SECURE_COOKIE", "false").lower() == "true"


@contextmanager
def connection() -> Iterator[sqlite3.Connection]:
    with sqlite3.connect(database) as db:
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys = ON")
        db.execute("CREATE TABLE IF NOT EXISTS collections (id TEXT PRIMARY KEY)")
        db.execute("""CREATE TABLE IF NOT EXISTS stories (
            id TEXT PRIMARY KEY, collection_id TEXT NOT NULL REFERENCES collections(id),
            template_id TEXT, language TEXT NOT NULL, consent_at TEXT NOT NULL,
            created_at TEXT NOT NULL)""")
        yield db


class StoryInput(BaseModel):
    template_id: Literal["trip", "college", "laughter"] | None = None
    language: Literal["en", "hi"]
    consent: StrictBool


def collection(request: Request, response: Response, db: sqlite3.Connection) -> str:
    token = request.cookies.get(cookie_name)
    if token and db.execute("SELECT id FROM collections WHERE id = ?", (token,)).fetchone():
        return token
    token = uuid4().hex + uuid4().hex
    db.execute("INSERT INTO collections VALUES (?)", (token,))
    response.set_cookie(cookie_name, token, httponly=True, secure=secure_cookie,
                        samesite="lax", max_age=60 * 60 * 24 * 365)
    return token


@app.get("/api/health")
def health() -> dict:
    return {"ok": True, "data": {"status": "ready"}}


@app.get("/api/stories")
def list_stories(request: Request, response: Response) -> dict:
    with connection() as db:
        owner = collection(request, response, db)
        rows = db.execute("SELECT id, template_id, language, created_at FROM stories WHERE collection_id = ? ORDER BY created_at DESC", (owner,))
        return {"ok": True, "data": [dict(row) for row in rows]}


@app.post("/api/stories", status_code=201)
def create_story(body: StoryInput, request: Request, response: Response):
    origin = request.headers.get("origin")
    if origin and origin not in {f"{request.url.scheme}://{request.headers.get('host')}", os.getenv("KISSA_ALLOWED_ORIGIN", "http://127.0.0.1:5173")}:
        return JSONResponse(status_code=403, content={"ok": False, "error": "Invalid origin"})
    if not body.consent:
        return JSONResponse(status_code=400, content={"ok": False, "error": "Consent is required"})
    with connection() as db:
        owner = collection(request, response, db)
        story_id = uuid4().hex
        now = datetime.now(timezone.utc).isoformat()
        db.execute("INSERT INTO stories VALUES (?, ?, ?, ?, ?, ?)",
                   (story_id, owner, body.template_id, body.language, now, now))
        return {"ok": True, "data": {"id": story_id, "created_at": now}}

