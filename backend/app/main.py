import os
import sqlite3
import io
import wave
import json
import logging
import hashlib
import re
import base64
from hmac import compare_digest
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
import secrets
import time
from contextlib import closing, contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator, Literal
from uuid import UUID, uuid4

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel, Field, StrictBool
from dotenv import load_dotenv
from .sarvam.stt import transcribe
from .sarvam import chat, tts, translation
from .images import provider as image_provider
from .images.cloudflare import ImageQuotaExceeded
from .story.storyboard import assemble_storyboard, exact_excerpts, fallback_storyboard, revision, validate_panels

load_dotenv(Path(__file__).parent.parent / ".env")

app = FastAPI(title="Kissa API")
database = Path(os.getenv("KISSA_DATABASE", str(Path(__file__).parent.parent / "local.sqlite3")))
legacy_cookie_name = "kissa_collection"
SESSION_TTL = 365 * 86400
TOKEN_PATTERN = re.compile(r"[a-f0-9]{64}")
secure_cookie = os.getenv("KISSA_SECURE_COOKIE", "false").lower() == "true"
logger = logging.getLogger("uvicorn.error")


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
        db.execute("""CREATE TABLE IF NOT EXISTS followups (
            id TEXT PRIMARY KEY, story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
            position INTEGER NOT NULL, question TEXT NOT NULL, language TEXT NOT NULL,
            start_position INTEGER NOT NULL, status TEXT NOT NULL,
            audio BLOB, UNIQUE(story_id, position))""")
        db.execute("""CREATE TABLE IF NOT EXISTS storyboards (
            story_id TEXT PRIMARY KEY REFERENCES stories(id) ON DELETE CASCADE,
            revision TEXT NOT NULL, proposal TEXT NOT NULL,
            approved INTEGER NOT NULL DEFAULT 0)""")
        if "recording_id" not in {row["name"] for row in db.execute("PRAGMA table_info(clips)")}:
            try:
                db.execute("ALTER TABLE clips ADD COLUMN recording_id TEXT")
            except sqlite3.OperationalError as exc:
                if "duplicate column" not in str(exc):
                    raise
        db.execute("""CREATE TABLE IF NOT EXISTS recording_edits (
            story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
            recording_id TEXT NOT NULL, transcript TEXT NOT NULL,
            PRIMARY KEY(story_id, recording_id))""")
        if "generation_mode" not in {row["name"] for row in db.execute("PRAGMA table_info(followups)")}:
            try:
                db.execute("ALTER TABLE followups ADD COLUMN generation_mode TEXT NOT NULL DEFAULT 'sarvam'")
            except sqlite3.OperationalError as exc:
                if "duplicate column" not in str(exc):
                    raise
        db.execute("""CREATE TABLE IF NOT EXISTS comic_art (
            story_id TEXT PRIMARY KEY REFERENCES stories(id) ON DELETE CASCADE,
            board_key TEXT NOT NULL, image BLOB, mime TEXT, attempts INTEGER NOT NULL,
            started REAL)""")
        db.execute("""CREATE TABLE IF NOT EXISTS comic_shares (
            story_id TEXT PRIMARY KEY REFERENCES stories(id) ON DELETE CASCADE,
            board_key TEXT NOT NULL, token TEXT NOT NULL UNIQUE)""")
        db.execute("""CREATE TABLE IF NOT EXISTS comic_translations (
            story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
            board_key TEXT NOT NULL, language TEXT NOT NULL,
            title TEXT, caption TEXT, started REAL,
            PRIMARY KEY(story_id, board_key, language))""")
        db.execute("""CREATE TABLE IF NOT EXISTS auth_collections (
            owner TEXT PRIMARY KEY REFERENCES collections(id), generation INTEGER NOT NULL DEFAULT 0,
            recovery_hash TEXT UNIQUE)""")
        db.execute("CREATE TABLE IF NOT EXISTS migrated_sessions (token_hash TEXT PRIMARY KEY, seed TEXT)")
        if "seed" not in {row["name"] for row in db.execute("PRAGMA table_info(migrated_sessions)")}:
            db.execute("ALTER TABLE migrated_sessions ADD COLUMN seed TEXT")
        db.execute("""CREATE TABLE IF NOT EXISTS auth_sessions (
            token_hash TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES collections(id),
            generation INTEGER NOT NULL, created REAL NOT NULL, expires REAL NOT NULL, last_seen REAL NOT NULL DEFAULT 0, migration_hash TEXT)""")
        if "last_seen" not in {row["name"] for row in db.execute("PRAGMA table_info(auth_sessions)")}:
            db.execute("ALTER TABLE auth_sessions ADD COLUMN last_seen REAL NOT NULL DEFAULT 0")
        if "migration_hash" not in {row["name"] for row in db.execute("PRAGMA table_info(auth_sessions)")}:
            db.execute("ALTER TABLE auth_sessions ADD COLUMN migration_hash TEXT")
        db.execute("""CREATE TABLE IF NOT EXISTS auth_rate (
            key TEXT PRIMARY KEY, window INTEGER NOT NULL, count INTEGER NOT NULL)""")
        if "token_hash" not in {row["name"] for row in db.execute("PRAGMA table_info(comic_shares)")}:
            try:
                db.execute("ALTER TABLE comic_shares ADD COLUMN token_hash TEXT")
            except sqlite3.OperationalError as exc:
                if "duplicate column" not in str(exc):
                    raise
        db.execute("CREATE UNIQUE INDEX IF NOT EXISTS comic_shares_hash ON comic_shares(token_hash)")
        yield db


class StoryInput(BaseModel):
    template_id: Literal["trip", "college", "laughter"] | None = None
    language: Literal["en", "hi"]
    consent: StrictBool


class TranscriptInput(BaseModel):
    transcript: str = Field(max_length=16000)


class RecordingTranscriptInput(BaseModel):
    transcript: str = Field(max_length=200000)


def owned_story(db: sqlite3.Connection, request: Request, story_id: str) -> sqlite3.Row:
    token = getattr(request.state, "token", None)
    row = db.execute("""SELECT stories.* FROM stories JOIN auth_sessions s ON s.owner=stories.collection_id
                     JOIN auth_collections c ON c.owner=s.owner WHERE stories.id=? AND s.token_hash=?
                     AND s.expires>? AND s.generation=c.generation""",
                     (story_id, token_hash(token) if token else None, time.time())).fetchone()
    if not row:
        raise HTTPException(404, "Story not found")
    return row


def check_origin(request: Request) -> None:
    origin = request.headers.get("origin")
    allowed = {f"{request.url.scheme}://{request.headers.get('host')}", os.getenv("KISSA_ALLOWED_ORIGIN", "http://127.0.0.1:5173")}
    if not origin or origin not in allowed or request.headers.get("sec-fetch-site") in {"cross-site", "same-site"}:
        raise HTTPException(403, "Invalid origin")


def share_cipher():
    secret = os.getenv("AUTH_SHARE_SECRET", "")
    if len(secret) < 32:
        raise HTTPException(503, "Sharing security is not configured")
    return AESGCM(hashlib.sha256(secret.encode()).digest())


def encrypt_share(token, story_id):
    nonce = secrets.token_bytes(12)
    encrypted = share_cipher().encrypt(nonce, token.encode(), story_id.encode())
    return base64.urlsafe_b64encode(nonce + encrypted).decode()


def decrypt_share(value, story_id):
    payload = base64.urlsafe_b64decode(value)
    return share_cipher().decrypt(payload[:12], payload[12:], story_id.encode()).decode()


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def csrf_for(token: str) -> str:
    return token_hash("kissa-csrf:" + token)


def cookie_name(request: Request) -> str:
    return "__Host-kissa_session" if secure_cookie or request.url.scheme == "https" else "kissa_session"


def read_cookie(request: Request, name: str):
    values = [value.partition("=")[2] for value in request.headers.get("cookie", "").split(";") if value.strip().startswith(name + "=")]
    if len(values) > 1:
        raise HTTPException(403, "Ambiguous session cookie")
    return values[0] if values and TOKEN_PATTERN.fullmatch(values[0]) else None


def issue_session(db, owner=None, generation=0):
    if owner is None:
        owner = uuid4().hex
        db.execute("INSERT INTO collections VALUES (?)", (owner,))
        db.execute("INSERT INTO auth_collections VALUES (?,0,NULL)", (owner,))
    token = secrets.token_hex(32)
    now = time.time()
    db.execute("INSERT INTO auth_sessions (token_hash,owner,generation,created,expires,last_seen) VALUES (?,?,?,?,?,?)", (token_hash(token), owner, generation, now, now + SESSION_TTL, now))
    return token, owner


def resolve_session(db, request, allow_legacy=False):
    current = read_cookie(request, cookie_name(request))
    legacy = None if current or not allow_legacy else read_cookie(request, legacy_cookie_name)
    token = current or legacy
    if token is None:
        return None, None
    hashed = token_hash(token)
    row = db.execute("SELECT s.owner,s.migration_hash FROM auth_sessions s JOIN auth_collections c ON c.owner=s.owner WHERE token_hash=? AND s.expires>? AND s.generation=c.generation", (hashed, time.time())).fetchone()
    if row:
        if row["migration_hash"]:
            db.execute("UPDATE migrated_sessions SET seed=NULL WHERE token_hash=?", (row["migration_hash"],))
            db.execute("UPDATE auth_sessions SET migration_hash=NULL WHERE token_hash=?", (hashed,))
        db.execute("UPDATE auth_sessions SET last_seen=? WHERE token_hash=? AND last_seen<?", (time.time(), hashed, time.time()-86400))
        return token, row["owner"]
    if legacy:
        pending = db.execute("SELECT seed FROM migrated_sessions WHERE token_hash=?", (hashed,)).fetchone()
        if pending:
            if pending["seed"]:
                replacement = token_hash("kissa-migration:" + legacy + ":" + pending["seed"])
                record = db.execute("""SELECT s.owner FROM auth_sessions s JOIN auth_collections c ON c.owner=s.owner
                    WHERE token_hash=? AND s.expires>? AND s.generation=c.generation""", (token_hash(replacement), time.time())).fetchone()
                if record:
                    return replacement, record["owner"]
            raise HTTPException(409, "Security session changed. Please retry.")
    if legacy and db.execute("SELECT id FROM collections WHERE id=?", (legacy,)).fetchone():
        owner = uuid4().hex
        db.execute("INSERT INTO collections VALUES (?)", (owner,))
        db.execute("UPDATE stories SET collection_id=? WHERE collection_id=?", (owner, legacy))
        db.execute("DELETE FROM collections WHERE id=?", (legacy,))
        db.execute("INSERT INTO auth_collections VALUES (?,0,NULL)", (owner,))
        seed = secrets.token_hex(32)
        replacement = token_hash("kissa-migration:" + legacy + ":" + seed)
        db.execute("INSERT INTO migrated_sessions VALUES (?,?)", (hashed, seed))
        now = time.time()
        db.execute("INSERT INTO auth_sessions (token_hash,owner,generation,created,expires,last_seen,migration_hash) VALUES (?,?,?,?,?,?,?)",
                   (token_hash(replacement), owner, 0, now, now + SESSION_TTL, now, hashed))
        return replacement, owner
    return None, None


def enforce_rate(db, request, kind, limit, owner=None):
    # The local reference server also limits repeated session and recovery requests.
    scope = owner or (request.client.host if request.client else "local")
    window = int(time.time() // 3600)
    key = token_hash(f"{kind}:{scope}:{window}")
    row = db.execute("SELECT count FROM auth_rate WHERE key=?", (key,)).fetchone()
    if row and row[0] >= limit:
        raise HTTPException(429, "Request rate limit reached. Please retry later.")
    db.execute("DELETE FROM auth_rate WHERE window<?", (window,))
    db.execute("INSERT INTO auth_rate VALUES (?,?,1) ON CONFLICT(key) DO UPDATE SET count=count+1", (key, window))


def set_session_cookie(response, request, token):
    secure = secure_cookie or request.url.scheme == "https"
    response.set_cookie(cookie_name(request), token, httponly=True, secure=secure, samesite="lax", max_age=SESSION_TTL)
    response.delete_cookie(legacy_cookie_name, httponly=True, secure=secure, samesite="lax")


def invalidate_publication(db: sqlite3.Connection, story_id: str) -> None:
    db.execute("DELETE FROM comic_shares WHERE story_id = ?", (story_id,))
    db.execute("DELETE FROM comic_translations WHERE story_id = ?", (story_id,))
    db.execute("UPDATE storyboards SET approved = 0 WHERE story_id = ?", (story_id,))


def clip_metadata(db: sqlite3.Connection, clip_id: str) -> dict:
    row = db.execute("""SELECT id, story_id, position, duration_ms, transcript_raw, recording_id,
                         transcript_edited, status FROM clips WHERE id = ?""", (clip_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Clip not found")
    return dict(row)


def recording_groups(db: sqlite3.Connection, story_id: str) -> list[dict]:
    rows = db.execute("""SELECT id, position, recording_id, duration_ms, transcript_raw,
                         transcript_edited FROM clips WHERE story_id = ? ORDER BY position""",
                      (story_id,)).fetchall()
    boundaries = [row["start_position"] for row in db.execute(
        "SELECT start_position FROM followups WHERE story_id = ? ORDER BY position", (story_id,))]
    groups: dict[str, list[sqlite3.Row]] = {}
    legacy_ids: dict[int, str] = {}
    for row in rows:
        boundary = sum(start <= row["position"] for start in boundaries)
        recording_id = row["recording_id"] or legacy_ids.setdefault(boundary, row["id"])
        groups.setdefault(recording_id, []).append(row)
    edits = {row["recording_id"]: row["transcript"] for row in db.execute(
        "SELECT recording_id, transcript FROM recording_edits WHERE story_id = ?", (story_id,))}
    result = []
    for recording_id, parts in groups.items():
        complete = all(part["transcript_raw"] is not None for part in parts)
        raw = "\n".join(part["transcript_raw"] or "" for part in parts)
        inherited = "\n".join(part["transcript_edited"] if part["transcript_edited"] is not None
                              else part["transcript_raw"] or "" for part in parts)
        edited = edits.get(recording_id)
        if edited is None and any(part["transcript_edited"] is not None for part in parts):
            edited = inherited
        result.append({"id": recording_id, "position": parts[0]["position"],
                       "duration_ms": sum(part["duration_ms"] for part in parts),
                       "transcript_raw": raw if complete else None,
                       "transcript_edited": edited, "partial_transcript": inherited,
                       "clip_ids": [part["id"] for part in parts],
                       "pending_clips": [part["id"] for part in parts if part["transcript_raw"] is None]})
    return result


@app.middleware("http")
async def protect_api_responses(request: Request, call_next):
    path = request.url.path
    mutation = request.method not in {"GET", "HEAD"}
    session_path = path == "/api/session" or path.startswith("/api/session/")
    private = session_path or path == "/api/stories" or path.startswith("/api/stories/")
    try:
        if private:
            if mutation:
                check_origin(request)
            with connection() as db:
                db.execute("BEGIN IMMEDIATE")
                token, owner = resolve_session(db, request, request.method == "GET" and path in {"/api/session", "/api/stories"})
                if not token and not mutation and path in {"/api/session", "/api/stories"}:
                    enforce_rate(db, request, "session", 30)
                    token, owner = issue_session(db)
                if mutation and path == "/api/session/recover" and token:
                    enforce_rate(db, request, "recover", 20)
                    enforce_rate(db, request, "recover-collection", 10, owner)
            if mutation and (not token or not TOKEN_PATTERN.fullmatch(request.headers.get("x-kissa-csrf", "")) or not compare_digest(request.headers.get("x-kissa-csrf", ""), csrf_for(token))):
                raise HTTPException(403, "Security session or CSRF token invalid")
            request.state.token, request.state.owner = token, owner
        response = await call_next(request)
        if private and token and (path == "/api/session" or not read_cookie(request, cookie_name(request))) and not getattr(request.state, "rotated", False):
            set_session_cookie(response, request, token)
    except HTTPException as exc:
        response = JSONResponse({"ok": False, "error": str(exc.detail)}, status_code=exc.status_code)
    if path.startswith("/api/"):
        response.headers["Cache-Control"] = "private, no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
    return response


@app.get("/api/session")
def get_session(request: Request):
    with connection() as db:
        row = db.execute("SELECT recovery_hash FROM auth_collections WHERE owner=?", (request.state.owner,)).fetchone()
    return {"ok": True, "data": {"csrf": csrf_for(request.state.token), "has_recovery": bool(row and row[0])}}


@app.post("/api/session/{action}")
def manage_session(action: str, request: Request, response: Response, body: dict | None = None):
    owner = request.state.owner
    with connection() as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT * FROM auth_collections WHERE owner=?", (owner,)).fetchone()
        active = db.execute("SELECT 1 FROM auth_sessions WHERE token_hash=? AND generation=? AND expires>?", (token_hash(request.state.token), row["generation"], time.time())).fetchone()
        if not active:
            raise HTTPException(403, "Security session expired")
        if action == "recovery":
            code = secrets.token_hex(32)
            db.execute("UPDATE auth_collections SET recovery_hash=? WHERE owner=?", (token_hash(code), owner))
            return {"ok": True, "data": {"recovery_code": code}}
        if action == "recover":
            code = (body or {}).get("code")
            if not isinstance(code, str) or not TOKEN_PATTERN.fullmatch(code):
                raise HTTPException(404, "Recovery code unavailable")
            row = db.execute("SELECT * FROM auth_collections WHERE recovery_hash=?", (token_hash(code),)).fetchone()
            if not row:
                raise HTTPException(404, "Recovery code unavailable")
            owner = row["owner"]
        elif action != "revoke":
            raise HTTPException(404, "Not found")
        generation = row["generation"] + 1
        data = {}
        recovery = row["recovery_hash"]
        if action == "recover":
            code = secrets.token_hex(32)
            recovery = token_hash(code)
            data["recovery_code"] = code
        db.execute("UPDATE auth_collections SET generation=?,recovery_hash=? WHERE owner=?", (generation, recovery, owner))
        db.execute("DELETE FROM auth_sessions WHERE owner=? OR token_hash=?", (owner, token_hash(request.state.token)))
        token, _ = issue_session(db, owner, generation)
    request.state.rotated = True
    set_session_cookie(response, request, token)
    return {"ok": True, "data": {**data, "csrf": csrf_for(token)}}


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    return JSONResponse(status_code=422, content={"ok": False, "error": "Invalid request. Check the supplied fields."})


@app.exception_handler(HTTPException)
async def api_error(request: Request, exc: HTTPException) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content={"ok": False, "error": str(exc.detail)})


def collection(request: Request, response: Response, db: sqlite3.Connection) -> str:
    owner = getattr(request.state, "owner", None)
    token = getattr(request.state, "token", None)
    active = token and db.execute("""SELECT 1 FROM auth_sessions s JOIN auth_collections c ON c.owner=s.owner
        WHERE s.token_hash=? AND s.owner=? AND s.expires>? AND s.generation=c.generation""", (token_hash(token), owner, time.time())).fetchone()
    if not active:
        raise HTTPException(403, "Security session required")
    return owner


@app.get("/api/config")
def config():
    return {"ok": True, "data": {"turnstile_required": False, "turnstile_site_key": None}}


@app.get("/api/health")
def health() -> dict:
    return {"ok": True, "data": {"status": "ready"}}


@app.get("/api/stories")
def list_stories(request: Request, response: Response) -> dict:
    with connection() as db:
        owner = collection(request, response, db)
        rows = db.execute("SELECT id, template_id, language, created_at FROM stories WHERE collection_id = ? ORDER BY created_at DESC", (owner,))
        memories = []
        for row in rows.fetchall():
            story = dict(row)
            try:
                board = current_storyboard(db, story["id"], transcript_context(db, story["id"]))
            except HTTPException:
                board = None
            story["title"] = board["title"] if board else None
            story["comic_ready"] = bool(board and board["approved"])
            story["art_ready"] = False
            if story["comic_ready"]:
                key = hashlib.sha256(json.dumps(board, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
                story["art_ready"] = bool(db.execute(
                    "SELECT 1 FROM comic_art WHERE story_id=? AND board_key=? AND image IS NOT NULL",
                    (story["id"], key)).fetchone())
            memories.append(story)
        return {"ok": True, "data": memories}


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
        clips = db.execute("""SELECT id, position, duration_ms, transcript_raw, recording_id,
                              transcript_edited, status FROM clips WHERE story_id = ?
                              ORDER BY position""", (story_id.hex,)).fetchall()
        return {"ok": True, "data": {"id": story["id"], "template_id": story["template_id"],
                                     "clips": [dict(clip) for clip in clips],
                                     "recordings": recording_groups(db, story_id.hex)}}


@app.delete("/api/stories/{story_id}")
def delete_story(story_id: UUID, request: Request) -> dict:
    check_origin(request)
    with connection() as db:
        owned_story(db, request, story_id.hex)
        db.execute("DELETE FROM stories WHERE id=?", (story_id.hex,))
        return {"ok": True, "data": None}


@app.put("/api/stories/{story_id}/clips/{clip_id}")
async def upload_clip(story_id: UUID, clip_id: UUID, position: int, request: Request,
                      recording_id: UUID | None = None) -> dict:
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
        db.execute("BEGIN IMMEDIATE")
        owned_story(db, request, story_id.hex)
        existing = db.execute("SELECT story_id, position, audio, recording_id FROM clips WHERE id = ?", (str(clip_id),)).fetchone()
        if existing:
            if (existing["story_id"] != story_id.hex or existing["position"] != position
                    or existing["audio"] != bytes(audio)
                    or (recording_id is not None and existing["recording_id"] != str(recording_id))):
                raise HTTPException(409, "Clip ID conflict")
        else:
            try:
                db.execute("INSERT INTO clips (id, story_id, position, audio, duration_ms, recording_id) VALUES (?, ?, ?, ?, ?, ?)",
                           (str(clip_id), story_id.hex, position, bytes(audio), round(frames / 16),
                            str(recording_id) if recording_id is not None else None))
            except sqlite3.IntegrityError:
                raise HTTPException(409, "Clip position conflict")
            invalidate_publication(db, story_id.hex)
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
        owned_story(db, request, story_id.hex)
        db.execute("UPDATE clips SET transcript_raw = ?, status = 'transcribed' WHERE id = ? AND story_id = ? AND transcript_raw IS NULL",
                   (result, str(clip_id), story_id.hex))
        return {"ok": True, "data": clip_metadata(db, str(clip_id))}


@app.patch("/api/stories/{story_id}/clips/{clip_id}")
def edit_clip(story_id: UUID, clip_id: UUID, body: TranscriptInput, request: Request) -> dict:
    check_origin(request)
    with connection() as db:
        db.execute("BEGIN IMMEDIATE")
        owned_story(db, request, story_id.hex)
        before = db.execute("SELECT transcript_edited, transcript_raw FROM clips WHERE id=? AND story_id=?",
                            (str(clip_id), story_id.hex)).fetchone()
        updated = db.execute("UPDATE clips SET transcript_edited = ? WHERE id = ? AND story_id = ?",
                             (body.transcript, str(clip_id), story_id.hex))
        if not updated.rowcount:
            raise HTTPException(404, "Clip not found")
        if body.transcript != (before["transcript_edited"] if before["transcript_edited"] is not None else before["transcript_raw"]):
            invalidate_publication(db, story_id.hex)
        return {"ok": True, "data": clip_metadata(db, str(clip_id))}


@app.get("/api/stories/{story_id}/clips/{clip_id}/audio")
def get_audio(story_id: UUID, clip_id: UUID, request: Request) -> Response:
    with connection() as db:
        owned_story(db, request, story_id.hex)
        clip = db.execute("SELECT audio FROM clips WHERE id = ? AND story_id = ?", (str(clip_id), story_id.hex)).fetchone()
        if not clip:
            raise HTTPException(404, "Clip not found")
        return Response(clip["audio"], media_type="audio/wav", headers={"Cache-Control": "private, no-store"})


def find_recording(db: sqlite3.Connection, story_id: str, recording_id: str) -> dict:
    recording = next((item for item in recording_groups(db, story_id) if item["id"] == recording_id), None)
    if recording is None:
        raise HTTPException(404, "Recording not found")
    return recording


@app.get("/api/stories/{story_id}/recordings/{recording_id}/audio")
def get_recording_audio(story_id: UUID, recording_id: UUID, request: Request) -> Response:
    with connection() as db:
        owned_story(db, request, story_id.hex)
        return recording_audio(db, story_id.hex, str(recording_id))


def recording_audio(db, story_id: str, recording_id: str) -> Response:
    recording = find_recording(db, story_id, recording_id)
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as combined:
        combined.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
        for clip_id in recording["clip_ids"]:
            row = db.execute("SELECT audio FROM clips WHERE id = ?", (clip_id,)).fetchone()
            with wave.open(io.BytesIO(row["audio"]), "rb") as part:
                combined.writeframesraw(part.readframes(part.getnframes()))
    return Response(buffer.getvalue(), media_type="audio/wav", headers={"Cache-Control": "private, no-store"})


@app.patch("/api/stories/{story_id}/recordings/{recording_id}")
def edit_recording(story_id: UUID, recording_id: UUID, body: RecordingTranscriptInput,
                   request: Request) -> dict:
    check_origin(request)
    with connection() as db:
        db.execute("BEGIN IMMEDIATE")
        owned_story(db, request, story_id.hex)
        recording = find_recording(db, story_id.hex, str(recording_id))
        previous = recording["transcript_edited"] if recording["transcript_edited"] is not None else recording["transcript_raw"]
        db.execute("""INSERT INTO recording_edits VALUES (?, ?, ?)
                      ON CONFLICT(story_id, recording_id) DO UPDATE SET transcript=excluded.transcript""",
                   (story_id.hex, str(recording_id), body.transcript))
        if body.transcript != previous:
            invalidate_publication(db, story_id.hex)
        return {"ok": True, "data": find_recording(db, story_id.hex, str(recording_id))}

class FollowupResolution(BaseModel):
    action: Literal["answer", "skip"]


class StoryboardApproval(chat.StoryboardProposal):
    revision: str


def transcript_context(db: sqlite3.Connection, story_id: str) -> list[dict]:
    rows = recording_groups(db, story_id)
    if not rows or any(row["transcript_raw"] is None and row["transcript_edited"] is None for row in rows):
        raise HTTPException(409, "Save a transcript for every recorded clip first")
    clips = [{"id": row["id"], "position": row["position"],
              "text": row["transcript_edited"] if row["transcript_edited"] is not None else row["transcript_raw"]}
             for row in rows]
    if not any(clip["text"].strip() for clip in clips):
        raise HTTPException(409, "Record a memory first")
    return clips


def followup_rows(db: sqlite3.Connection, story_id: str) -> list[dict]:
    return [dict(row) for row in db.execute(
        """SELECT id, position, question, language, start_position, status, generation_mode,
                  audio IS NOT NULL AS has_audio FROM followups WHERE story_id = ? ORDER BY position""",
        (story_id,))]


@app.get("/api/stories/{story_id}/followups")
def list_followups(story_id: UUID, request: Request) -> dict:
    with connection() as db:
        owned_story(db, request, story_id.hex)
        return {"ok": True, "data": followup_rows(db, story_id.hex)}


@app.post("/api/stories/{story_id}/followup")
def create_followup(story_id: UUID, request: Request) -> dict:
    check_origin(request)
    with connection() as db:
        owned_story(db, request, story_id.hex)
        previous = followup_rows(db, story_id.hex)
        if previous and previous[-1]["status"] == "pending":
            return {"ok": True, "data": previous[-1]}
        if len(previous) >= 3:
            raise HTTPException(409, "Three follow-ups already completed")
        clips = transcript_context(db, story_id.hex)
        start = db.execute("SELECT MAX(position) FROM clips WHERE story_id = ?", (story_id.hex,)).fetchone()[0] + 1
    context = {"clips": clips, "previous_questions": [row["question"] for row in previous]}
    generation_mode = "sarvam"
    try:
        result = chat.followup(context)
    except Exception as exc:
        logger.warning("Follow-up provider response unavailable or invalid: %s", type(exc).__name__)
        result = chat.fallback_followup(context)
        generation_mode = "fallback"
    with connection() as db:
        db.execute("BEGIN IMMEDIATE")
        if revision(transcript_context(db, story_id.hex)) != revision(clips):
            raise HTTPException(409, "Transcript changed; generate again")
        current = followup_rows(db, story_id.hex)
        if len(current) != len(previous):
            return {"ok": True, "data": current[-1]}
        question_id = uuid4().hex
        db.execute("""INSERT INTO followups (id, story_id, position, question, language,
                      start_position, status, audio, generation_mode)
                      VALUES (?, ?, ?, ?, ?, ?, 'pending', NULL, ?)""",
                   (question_id, story_id.hex, len(previous), result.question, result.language, start, generation_mode))
        invalidate_publication(db, story_id.hex)
        return {"ok": True, "data": followup_rows(db, story_id.hex)[-1]}


@app.post("/api/stories/{story_id}/followups/{question_id}/voice")
def generate_question_voice(story_id: UUID, question_id: UUID, request: Request) -> dict:
    check_origin(request)
    with connection() as db:
        owned_story(db, request, story_id.hex)
        row = db.execute("SELECT * FROM followups WHERE id = ? AND story_id = ?",
                         (question_id.hex, story_id.hex)).fetchone()
        if not row:
            raise HTTPException(404, "Question not found")
        if row["audio"] is not None:
            return {"ok": True, "data": {"has_audio": True}}
        question, language = row["question"], row["language"]
    try:
        audio = tts.speak(question, language)
    except Exception:
        raise HTTPException(503, "Question audio unavailable. You can read it or retry.")
    with connection() as db:
        db.execute("UPDATE followups SET audio = ? WHERE id = ? AND audio IS NULL", (audio, question_id.hex))
    return {"ok": True, "data": {"has_audio": True}}


@app.get("/api/stories/{story_id}/followups/{question_id}/voice")
def play_question_voice(story_id: UUID, question_id: UUID, request: Request) -> Response:
    with connection() as db:
        owned_story(db, request, story_id.hex)
        row = db.execute("SELECT audio FROM followups WHERE id = ? AND story_id = ?",
                         (question_id.hex, story_id.hex)).fetchone()
        if not row or row["audio"] is None:
            raise HTTPException(404, "Question audio not found")
        return Response(row["audio"], media_type="audio/wav", headers={"Cache-Control": "private, no-store"})


@app.patch("/api/stories/{story_id}/followups/{question_id}")
def resolve_followup(story_id: UUID, question_id: UUID, body: FollowupResolution, request: Request) -> dict:
    check_origin(request)
    with connection() as db:
        owned_story(db, request, story_id.hex)
        row = db.execute("SELECT * FROM followups WHERE id = ? AND story_id = ?",
                         (question_id.hex, story_id.hex)).fetchone()
        if not row:
            raise HTTPException(404, "Question not found")
        if row["status"] == "pending":
            if body.action == "answer":
                clips = transcript_context(db, story_id.hex)
                if not any(clip["position"] >= row["start_position"] and clip["text"].strip() for clip in clips):
                    raise HTTPException(409, "Record and transcribe your answer first")
            status = "answered" if body.action == "answer" else "skipped"
            db.execute("UPDATE followups SET status = ? WHERE id = ?", (status, question_id.hex))
        return {"ok": True, "data": followup_rows(db, story_id.hex)}


def current_storyboard(db: sqlite3.Connection, story_id: str, clips: list[dict]) -> dict | None:
    row = db.execute("SELECT * FROM storyboards WHERE story_id = ?", (story_id,)).fetchone()
    if not row or row["revision"] != revision(clips):
        return None
    proposal = json.loads(row["proposal"])
    approved = bool(row["approved"])
    if len(proposal["panels"]) != 1:
        if not proposal["panels"]:
            return None
        proposal["panels"] = [max(proposal["panels"], key=lambda panel: len(panel["caption"]))]
        approved = False
        db.execute("UPDATE storyboards SET proposal = ?, approved = 0 WHERE story_id = ?",
                   (json.dumps(proposal, ensure_ascii=False), story_id))
    return {"title": proposal["title"], "panels": proposal["panels"],
            "generation_mode": proposal.get("generation_mode", "sarvam"),
            "revision": row["revision"], "approved": approved}


@app.get("/api/stories/{story_id}/storyboard")
def read_storyboard(story_id: UUID, request: Request) -> dict:
    with connection() as db:
        owned_story(db, request, story_id.hex)
        try:
            clips = transcript_context(db, story_id.hex)
        except HTTPException:
            return {"ok": True, "data": None}
        return {"ok": True, "data": current_storyboard(db, story_id.hex, clips)}


@app.post("/api/stories/{story_id}/storyboard")
def generate_storyboard(story_id: UUID, request: Request) -> dict:
    check_origin(request)
    with connection() as db:
        owned_story(db, request, story_id.hex)
        clips = transcript_context(db, story_id.hex)
        saved = current_storyboard(db, story_id.hex, clips)
        if saved:
            return {"ok": True, "data": saved}
        if any(row["status"] == "pending" for row in followup_rows(db, story_id.hex)):
            raise HTTPException(409, "Answer or skip the current question first")
    excerpts = exact_excerpts(clips)
    if not excerpts:
        raise HTTPException(409, "Record or save more story text first")
    generation_mode = "sarvam"
    try:
        plan = chat.storyboard({"clips": clips, "excerpts": [
            {"excerpt_id": item["excerpt_id"], "caption": item["caption"]} for item in excerpts]})
        proposal = assemble_storyboard(plan, excerpts)
    except Exception as exc:
        logger.warning("Storyboard provider response unavailable or invalid: %s", type(exc).__name__)
        proposal = fallback_storyboard(excerpts, clips)
        generation_mode = "fallback"
    panels = validate_panels(proposal, clips)
    with connection() as db:
        db.execute("BEGIN IMMEDIATE")
        latest = transcript_context(db, story_id.hex)
        if revision(latest) != revision(clips):
            raise HTTPException(409, "Transcript changed; generate again")
        saved = current_storyboard(db, story_id.hex, latest)
        if saved:
            return {"ok": True, "data": saved}
        if any(row["status"] == "pending" for row in followup_rows(db, story_id.hex)):
            raise HTTPException(409, "Answer or skip the current question first")
        data = {"title": proposal.title, "panels": panels,
                "generation_mode": generation_mode}
        db.execute("""INSERT INTO storyboards (story_id, revision, proposal) VALUES (?, ?, ?)
                      ON CONFLICT(story_id) DO UPDATE SET revision=excluded.revision,
                      proposal=excluded.proposal, approved=0""",
                   (story_id.hex, revision(clips), json.dumps(data, ensure_ascii=False)))
        return {"ok": True, "data": current_storyboard(db, story_id.hex, clips)}


@app.post("/api/stories/{story_id}/approve")
def approve_storyboard(story_id: UUID, body: StoryboardApproval, request: Request) -> dict:
    check_origin(request)
    with connection() as db:
        db.execute("BEGIN IMMEDIATE")
        owned_story(db, request, story_id.hex)
        clips = transcript_context(db, story_id.hex)
        saved = current_storyboard(db, story_id.hex, clips)
        if body.revision != revision(clips) or not saved:
            raise HTTPException(409, "Transcript changed; generate a new storyboard")
        if any(row["status"] == "pending" for row in followup_rows(db, story_id.hex)):
            raise HTTPException(409, "Answer or skip the current question first")
        try:
            panels = validate_panels(body, clips)
        except ValueError:
            raise HTTPException(400, "Every caption must be an exact, unique excerpt from its selected transcript")
        data = {"title": body.title, "panels": panels,
                "generation_mode": saved.get("generation_mode", "sarvam")}
        if saved["title"] != body.title or saved["panels"] != panels:
            invalidate_publication(db, story_id.hex)
        db.execute("UPDATE storyboards SET proposal = ?, approved = 1 WHERE story_id = ?",
                   (json.dumps(data, ensure_ascii=False), story_id.hex))
        return {"ok": True, "data": current_storyboard(db, story_id.hex, clips)}

# Part 4: an approved, single-page comic and revocable listening link.
class ComicGeneration(BaseModel):
    redraw: StrictBool = False


class ComicPublication(BaseModel):
    consent: StrictBool


def approved_comic(db, story_id: str) -> tuple[dict, str]:
    board = current_storyboard(db, story_id, transcript_context(db, story_id))
    if not board or not board["approved"]:
        raise HTTPException(409, "Approve your current story first")
    key = hashlib.sha256(json.dumps(board, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    return board, key


def comic_translations(db: sqlite3.Connection, story_id: str, key: str) -> list[dict]:
    rows = db.execute("""SELECT language, title, caption FROM comic_translations
        WHERE story_id=? AND board_key=? AND title IS NOT NULL AND caption IS NOT NULL
        ORDER BY language""", (story_id, key))
    return [{**dict(row), "label": translation.LANGUAGES[row["language"]]} for row in rows]


class ComicTranslationInput(BaseModel):
    language: str = Field(max_length=6)


def comic_state(db, story_id: str) -> dict:
    board, key = approved_comic(db, story_id)
    art = db.execute("SELECT board_key, image IS NOT NULL AS ready, attempts, started FROM comic_art WHERE story_id=?", (story_id,)).fetchone()
    share = db.execute("SELECT token,token_hash FROM comic_shares WHERE story_id=? AND board_key=?", (story_id, key)).fetchone()
    token = None
    if share:
        token = decrypt_share(share["token"], story_id) if share["token_hash"] else share["token"]
        if not share["token_hash"] and os.getenv("AUTH_SHARE_SECRET"):
            db.execute("UPDATE comic_shares SET token=?,token_hash=? WHERE story_id=?", (encrypt_share(token, story_id), token_hash(token), story_id))
    public_url = os.getenv("KISSA_PUBLIC_URL", "").rstrip("/")
    return {**board, "art_ready": bool(art and art["ready"] and art["board_key"] == key),
            "art_version": art["attempts"] if art else 0,
            "provider_ready": image_provider.configured(),
            "translation_ready": translation.configured(),
            "translation_languages": translation.LANGUAGES,
            "translations": comic_translations(db, story_id, key),
            "attempts_remaining": max(0, int(os.getenv("KISSA_IMAGE_ATTEMPT_LIMIT", "3")) - (art["attempts"] if art else 0)),
            "token": token, "listen_url": public_url + "/listen/" + token if token and public_url else None}


@app.get("/api/stories/{story_id}/comic")
def get_comic(story_id: UUID, request: Request):
    with connection() as db:
        owned_story(db, request, story_id.hex)
        return {"ok": True, "data": comic_state(db, story_id.hex)}


@app.post("/api/stories/{story_id}/comic/translate")
def translate_comic(story_id: UUID, body: ComicTranslationInput, request: Request):
    check_origin(request)
    sid, language = story_id.hex, body.language
    if language not in translation.LANGUAGES:
        raise HTTPException(400, "Please select a supported comic language")
    with connection() as db:
        db.execute("BEGIN IMMEDIATE")
        owned_story(db, request, sid)
        board, key = approved_comic(db, sid)
        row = db.execute("""SELECT title, caption, started FROM comic_translations
            WHERE story_id=? AND board_key=? AND language=?""", (sid, key, language)).fetchone()
        if row and row["title"] is not None and row["caption"] is not None:
            return {"ok": True, "data": comic_state(db, sid)}
        if not translation.configured():
            raise HTTPException(503, "Translation is unavailable. Your original comic is ready.")
        if row and row["started"] and time.time() - row["started"] < 120:
            raise HTTPException(409, "This translation is already being prepared")
        lease = time.time()
        db.execute("""INSERT INTO comic_translations(story_id,board_key,language,started)
                      VALUES (?,?,?,?) ON CONFLICT(story_id,board_key,language)
                      DO UPDATE SET started=excluded.started""", (sid, key, language, lease))
        fields = {"title": board["title"], "caption": board["panels"][0]["caption"]}
        pending = [(field, text) for field, text in fields.items() if not row or row[field] is None]

    try:
        for field, text in pending:
            output = translation.translate_text(text, language)
            with connection() as db:
                db.execute("BEGIN IMMEDIATE")
                if approved_comic(db, sid)[1] != key:
                    raise HTTPException(409, "Story changed during translation. Please try again.")
                updated = db.execute(f"""UPDATE comic_translations SET {field}=?
                    WHERE story_id=? AND board_key=? AND language=? AND started=?""",
                    (output, sid, key, language, lease))
                if not updated.rowcount:
                    raise HTTPException(409, "Translation changed. Please try again.")
        with connection() as db:
            db.execute("""UPDATE comic_translations SET started=NULL
                WHERE story_id=? AND board_key=? AND language=? AND started=?""", (sid, key, language, lease))
            return {"ok": True, "data": comic_state(db, sid)}
    except Exception as exc:
        with connection() as db:
            db.execute("""UPDATE comic_translations SET started=NULL
                WHERE story_id=? AND board_key=? AND language=? AND started=?""", (sid, key, language, lease))
        if isinstance(exc, HTTPException):
            raise
        logger.warning("Comic translation failed: %s", type(exc).__name__)
        raise HTTPException(502, "Translation could not be completed. Your original comic is available; please retry.")


@app.post("/api/stories/{story_id}/comic/generate")
def render_comic(story_id: UUID, body: ComicGeneration, request: Request):
    check_origin(request)
    sid = story_id.hex
    with connection() as db:
        db.execute("BEGIN IMMEDIATE")
        owned_story(db, request, sid)
        board, key = approved_comic(db, sid)
        art = db.execute("SELECT * FROM comic_art WHERE story_id=?", (sid,)).fetchone()
        if art and art["board_key"] == key and art["image"] and not body.redraw:
            return {"ok": True, "data": comic_state(db, sid)}
        if not image_provider.configured():
            raise HTTPException(503, "Image provider is not configured")
        if art and art["started"] and time.time() - art["started"] < 180:
            raise HTTPException(409, "An illustration is already being generated")
        attempts = (art["attempts"] if art else 0) + 1
        if attempts > int(os.getenv("KISSA_IMAGE_ATTEMPT_LIMIT", "3")):
            raise HTTPException(429, "Illustration attempt limit reached")
        db.execute("""INSERT INTO comic_art(story_id,board_key,attempts,started) VALUES (?,?,?,?)
            ON CONFLICT(story_id) DO UPDATE SET attempts=excluded.attempts, started=excluded.started""",
            (sid, key, attempts, time.time()))
    try:
        image, mime = image_provider.generate_image(board["panels"][0]["scene"])
        with connection() as db:
            db.execute("BEGIN IMMEDIATE")
            if approved_comic(db, sid)[1] != key:
                raise HTTPException(409, "Story changed during illustration")
            db.execute("UPDATE comic_art SET board_key=?, image=?, mime=?, started=NULL WHERE story_id=? AND attempts=?",
                       (key, image, mime, sid, attempts))
            return {"ok": True, "data": comic_state(db, sid)}
    except Exception as exc:
        with connection() as db:
            if isinstance(exc, ImageQuotaExceeded):
                db.execute("UPDATE comic_art SET started=NULL, attempts=attempts-1 WHERE story_id=? AND attempts=?", (sid, attempts))
            else:
                db.execute("UPDATE comic_art SET started=NULL WHERE story_id=? AND attempts=?", (sid, attempts))
        if isinstance(exc, ImageQuotaExceeded):
            raise HTTPException(429, "The daily free illustration limit has been reached. Try again tomorrow.")
        if isinstance(exc, HTTPException):
            raise
        logger.warning("Comic image generation failed: %s", type(exc).__name__)
        raise HTTPException(502, "Illustration could not be generated. Try again.")


@app.get("/api/stories/{story_id}/comic/art")
def comic_image(story_id: UUID, request: Request):
    with connection() as db:
        owned_story(db, request, story_id.hex)
        _, key = approved_comic(db, story_id.hex)
        art = db.execute("SELECT image,mime FROM comic_art WHERE story_id=? AND board_key=?", (story_id.hex, key)).fetchone()
        if not art or not art["image"]:
            raise HTTPException(404, "Illustration not found")
        return Response(art["image"], media_type=art["mime"], headers={"Cache-Control": "private, no-store"})


@app.post("/api/stories/{story_id}/publish")
def publish_comic(story_id: UUID, body: ComicPublication, request: Request):
    check_origin(request)
    if not body.consent:
        raise HTTPException(400, "Listening link requires storyteller consent")
    with connection() as db:
        db.execute("BEGIN IMMEDIATE")
        owned_story(db, request, story_id.hex)
        _, key = approved_comic(db, story_id.hex)
        if not recording_groups(db, story_id.hex):
            raise HTTPException(409, "No recording to share")
        existing = db.execute("SELECT board_key FROM comic_shares WHERE story_id=?", (story_id.hex,)).fetchone()
        if not existing or existing["board_key"] != key:
            token = secrets.token_urlsafe(32)
            db.execute("""INSERT INTO comic_shares (story_id,board_key,token,token_hash) VALUES (?,?,?,?)
                ON CONFLICT(story_id) DO UPDATE SET board_key=excluded.board_key,token=excluded.token,token_hash=excluded.token_hash""",
                (story_id.hex, key, encrypt_share(token, story_id.hex), token_hash(token)))
        return {"ok": True, "data": comic_state(db, story_id.hex)}


@app.delete("/api/stories/{story_id}/publish")
def revoke_comic(story_id: UUID, request: Request):
    check_origin(request)
    with connection() as db:
        owned_story(db, request, story_id.hex)
        db.execute("DELETE FROM comic_shares WHERE story_id=?", (story_id.hex,))
        try:
            state = comic_state(db, story_id.hex)
        except HTTPException:
            state = None
        return {"ok": True, "data": state}


def shared_comic(db, token: str):
    share = db.execute("SELECT * FROM comic_shares WHERE token_hash=? OR (token_hash IS NULL AND token=?)", (token_hash(token), token)).fetchone()
    if share:
        try:
            board, key = approved_comic(db, share["story_id"])
            if key == share["board_key"]:
                return share["story_id"], board
        except HTTPException:
            pass
    raise HTTPException(404, "Listening link unavailable")


@app.get("/api/listen/{token}")
def listen_comic(token: str):
    with connection() as db:
        sid, board = shared_comic(db, token)
        _, key = approved_comic(db, sid)
        recordings = [{"id": item["id"], "duration_ms": item["duration_ms"]} for item in recording_groups(db, sid)]
        return JSONResponse({"ok": True, "data": {"title": board["title"], "caption": board["panels"][0]["caption"],
                                                  "recordings": recordings,
                                                  "translations": comic_translations(db, sid, key)}},
                            headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})


@app.get("/api/listen/{token}/recordings/{recording_id}/audio")
def listen_recording(token: str, recording_id: UUID):
    with connection() as db:
        sid, _ = shared_comic(db, token)
        return recording_audio(db, sid, str(recording_id))
