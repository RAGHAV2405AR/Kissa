import os
import sqlite3
import io
import wave
from contextlib import closing, contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator, Literal
from uuid import UUID, uuid4

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, StrictBool
from dotenv import load_dotenv
from .sarvam.stt import transcribe

load_dotenv(Path(__file__).parent.parent / ".env")

app = FastAPI(title="Kissa API")
database = Path(os.getenv("KISSA_DATABASE", str(Path(__file__).parent.parent / "local.sqlite3")))
cookie_name = "kissa_collection"
secure_cookie = os.getenv("KISSA_SECURE_COOKIE", "false").lower() == "true"


@contextmanager
def connection() -> Iterator[sqlite3.Connection]:
    with closing(sqlite3.connect(database)) as db, db:
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys = ON")
        db.execute("CREATE TABLE IF NOT EXISTS collections (id TEXT PRIMARY KEY)")
        db.execute("""CREATE TABLE IF NOT EXISTS stories (
            id TEXT PRIMARY KEY, collection_id TEXT NOT NULL REFERENCES collections(id),
            template_id TEXT, language TEXT NOT NULL, consent_at TEXT NOT NULL,
            created_at TEXT NOT NULL)""")
        db.execute("""CREATE TABLE IF NOT EXISTS clips (
            id TEXT PRIMARY KEY,
            story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
            position INTEGER NOT NULL, audio BLOB NOT NULL,
            duration_ms INTEGER NOT NULL, transcript_raw TEXT,
            transcript_edited TEXT, status TEXT NOT NULL DEFAULT 'pending',
            UNIQUE(story_id, position))""")
        yield db


class StoryInput(BaseModel):
    template_id: Literal["trip", "college", "laughter"] | None = None
    language: Literal["en", "hi"]
    consent: StrictBool


class TranscriptInput(BaseModel):
    transcript: str = Field(max_length=16000)


def owned_story(db: sqlite3.Connection, request: Request, story_id: str) -> sqlite3.Row:
    row = db.execute("SELECT * FROM stories WHERE id = ? AND collection_id = ?",
                     (story_id, request.cookies.get(cookie_name))).fetchone()
    if not row:
        raise HTTPException(404, "Story not found")
    return row


def check_origin(request: Request) -> None:
    origin = request.headers.get("origin")
    if origin and origin not in {f"{request.url.scheme}://{request.headers.get('host')}", os.getenv("KISSA_ALLOWED_ORIGIN", "http://127.0.0.1:5173")}:
        raise HTTPException(403, "Invalid origin")


def clip_metadata(db: sqlite3.Connection, clip_id: str) -> dict:
    row = db.execute("""SELECT id, story_id, position, duration_ms, transcript_raw,
                         transcript_edited, status FROM clips WHERE id = ?""", (clip_id,)).fetchone()
    return dict(row)


@app.exception_handler(HTTPException)
async def api_error(request: Request, exc: HTTPException) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content={"ok": False, "error": str(exc.detail)})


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


@app.get("/api/stories/{story_id}")
def get_story(story_id: UUID, request: Request) -> dict:
    with connection() as db:
        story = owned_story(db, request, story_id.hex)
        clips = db.execute("""SELECT id, position, duration_ms, transcript_raw,
                              transcript_edited, status FROM clips WHERE story_id = ?
                              ORDER BY position""", (story_id.hex,)).fetchall()
        return {"ok": True, "data": {"id": story["id"], "template_id": story["template_id"],
                                     "clips": [dict(clip) for clip in clips]}}


@app.put("/api/stories/{story_id}/clips/{clip_id}")
async def upload_clip(story_id: UUID, clip_id: UUID, position: int, request: Request) -> dict:
    check_origin(request)
    if position < 0 or position > 10000:
        raise HTTPException(400, "Invalid clip position")
    with connection() as db:
        owned_story(db, request, story_id.hex)
    audio = bytearray()
    async for chunk in request.stream():
        audio.extend(chunk)
        if len(audio) > 960044:
            raise HTTPException(413, "Clip exceeds 30 seconds")
    try:
        with wave.open(io.BytesIO(audio), "rb") as wav:
            frames = wav.getnframes()
            if (wav.getnchannels(), wav.getsampwidth(), wav.getframerate()) != (1, 2, 16000):
                raise ValueError()
            if not 0 < frames <= 480000 or len(wav.readframes(frames)) != frames * 2:
                raise ValueError()
    except (wave.Error, EOFError, ValueError):
        raise HTTPException(400, "Invalid 16 kHz mono WAV clip")
    with connection() as db:
        owned_story(db, request, story_id.hex)
        existing = db.execute("SELECT story_id, position, audio FROM clips WHERE id = ?", (str(clip_id),)).fetchone()
        if existing:
            if existing["story_id"] != story_id.hex or existing["position"] != position or existing["audio"] != bytes(audio):
                raise HTTPException(409, "Clip ID conflict")
        else:
            try:
                db.execute("INSERT INTO clips (id, story_id, position, audio, duration_ms) VALUES (?, ?, ?, ?, ?)",
                           (str(clip_id), story_id.hex, position, bytes(audio), round(frames / 16)))
            except sqlite3.IntegrityError:
                raise HTTPException(409, "Clip position conflict")
        return {"ok": True, "data": clip_metadata(db, str(clip_id))}


@app.post("/api/stories/{story_id}/clips/{clip_id}/transcribe")
def transcribe_clip(story_id: UUID, clip_id: UUID, request: Request) -> dict:
    check_origin(request)
    with connection() as db:
        owned_story(db, request, story_id.hex)
        clip = db.execute("SELECT * FROM clips WHERE id = ? AND story_id = ?", (str(clip_id), story_id.hex)).fetchone()
        if not clip:
            raise HTTPException(404, "Clip not found")
        if clip["transcript_raw"] is not None:
            return {"ok": True, "data": clip_metadata(db, str(clip_id))}
        audio = clip["audio"]
    try:
        result = transcribe(audio)
    except Exception:
        raise HTTPException(503, "Audio is saved. Transcription is unavailable; please retry.")
    with connection() as db:
        db.execute("UPDATE clips SET transcript_raw = ?, status = 'transcribed' WHERE id = ? AND transcript_raw IS NULL",
                   (result, str(clip_id)))
        return {"ok": True, "data": clip_metadata(db, str(clip_id))}


@app.patch("/api/stories/{story_id}/clips/{clip_id}")
def edit_clip(story_id: UUID, clip_id: UUID, body: TranscriptInput, request: Request) -> dict:
    check_origin(request)
    with connection() as db:
        owned_story(db, request, story_id.hex)
        updated = db.execute("UPDATE clips SET transcript_edited = ? WHERE id = ? AND story_id = ?",
                             (body.transcript, str(clip_id), story_id.hex))
        if not updated.rowcount:
            raise HTTPException(404, "Clip not found")
        return {"ok": True, "data": clip_metadata(db, str(clip_id))}


@app.get("/api/stories/{story_id}/clips/{clip_id}/audio")
def get_audio(story_id: UUID, clip_id: UUID, request: Request) -> Response:
    with connection() as db:
        owned_story(db, request, story_id.hex)
        clip = db.execute("SELECT audio FROM clips WHERE id = ? AND story_id = ?", (str(clip_id), story_id.hex)).fetchone()
        if not clip:
            raise HTTPException(404, "Clip not found")
        return Response(clip["audio"], media_type="audio/wav", headers={"Cache-Control": "private, no-store"})
