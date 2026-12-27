# Kissa architecture

## Production stack

| Layer | Technology | Responsibility |
|---|---|---|
| Frontend | React, Vite, CSS | Bilingual memory capture, review, comic reader, PDF and print |
| API | Cloudflare Worker (`cloudflare/worker.js`) | Consent, authorization, story lifecycle, AI orchestration, media |
| Persistence | SQLite-backed Cloudflare Durable Object | Private story records, recordings, reference photos, images and published snapshots |
| Speech-to-text | Saaras V4 | Verbatim transcription of 16 kHz PCM WAV |
| Story assistant | Sarvam 105B v2 | Language-matched questions and grounded storyboard notes |
| Text-to-speech | Bulbul V4 Flash | Optional spoken follow-ups |
| Translation | Mayura / Sarvam Translate | Approved titles and captions in selected reading languages |
| Art | SDXL 1.0 Base via public Hugging Face Space, or FLUX.2 Klein 4B with photo consent | Illustrated scenes and photo-backed character continuity |
| Export | QRCode, html2canvas, jsPDF | A5 comic, browser-shaped multilingual captions, Unicode PDF search/copy layer and original-voice QR |

The public website serves the React build and same-origin `/api/*` routes from Cloudflare. The Python FastAPI/SQLite implementation in `backend/` is a separate local reference version. It does not serve production. The unused Supabase schema has been removed.

## Code and flow

- `frontend/src/App.jsx`: homepage, consent, memory library and navigation.
- `frontend/src/pages/Record.jsx`: one editor per recording session, local pending audio, capture and recovery.
- `frontend/src/lib/audio/`: AudioWorklet capture, WAV encoding and IndexedDB persistence.
- `frontend/src/pages/StoryFlow.jsx` and `CharacterDetails.jsx`: follow-up text/audio, optional cast and setting, draft review and approval.
- `frontend/src/pages/ComicStudio.jsx`, `BookPages.jsx`, `frontend/src/lib/exportComicPdf.js`: individual panel generation, comparison/restoration, swipeable A5 book, translation, export and listening links.
- `cloudflare/models.js`, `comic.js`, `comicFactory.js`, `factoryRenderer.js`: provider adapter, structured result validation, visual prompts, panel grouping and consent-based routing.

## Recording and conversation

A capture session has a stable recording ID and an explicit story or question association. The server accepts up to 300 seconds total per memory across answers and main narration. PCM samples are capped before upload; progressive chunks are no more than 30 seconds (normally 4–10 seconds). Audio uploads are acknowledged independently of transcription. Rejected local audio can be downloaded or discarded. Near-silent audio remains stored but bypasses Saaras. Missing transcripts expose retry/manual save controls. The first follow-up is automatic once text is available, with partial-transcript guidance. Question text is persisted before optional Bulbul audio, so TTS failure does not prevent an answer. Approved storyboards require complete or explicitly edited transcript text.

## Concurrency and storage

Story writes run under a per-story lock. AI calls release that lock while awaiting a provider and re-acquire it before saving. A separate per-story AI queue avoids simultaneous duplicate generation. The Worker reloads the story and validates revision, storyboard and question/art state before committing context-dependent results. Clip transcription and question voice merge into the fresh story by ID. A changed or deleted memory rejects stale results. Shared AI reservations refund explicit upstream rejection before inference only. The existing five-minute and daily/total AI limits remain in place. Empty drafts with no audio, approved story, reference photos or meaningful character/setting details expire after 48 hours. Cleanup runs on collection access and creation and uses an hourly Durable Object alarm once scheduled. Turnstile and per-network creation limits protect the public story cap.

## Comics and sharing

Each storyboard contains one to eight ordered exact transcript excerpts and English scene notes. Optional character fields are user-supplied, with consented photos treated as references. Text-only SDXL prompts use a stable seed, a scene-first layout and a second text encoder; exact identity cannot be guaranteed. Photo-backed FLUX uses a shared identity reference. Art generation attempts count successful results. One previous successful illustration is retained per panel for comparison and swapping, with no extra inference or attempt reset. Editing a panel discards its artwork and prior image because they no longer represent that scene. Existing legacy single-panel comics remain readable.

Published listening links point to consented snapshots and original clip IDs. Changes create a new editable version independently of previously published listening links. Revocation and deletion remove published access. WAV responses support ordinary HTTP GET/HEAD and single byte ranges (206 or 416); combined audio remains byte-preserving. A5 PDF exports every book page at a fixed layout with an approximately 307 DPI canvas and separate searchable Unicode text. Browser-rendered lettering preserves multilingual shaping; effective illustration resolution remains limited by generated source artwork. The QR can be scanned after sharing is enabled.

## Account-free authentication and security

The Worker issues random 256-bit browser sessions. It stores SHA-256 token digests, independent collection identifiers, creation/expiry times and a revocation generation. A production `__Host-kissa_session` cookie uses Secure, HttpOnly and SameSite=Lax. Sessions expire server-side after one year. Existing `kissa_collection` cookies migrate during the first session bootstrap or library access if they match an existing collection. Migration issues a fresh credential and preserves stories and media. An interrupted migration can retry issuance until the new credential is confirmed; the legacy token is then retired permanently. Arbitrary client-selected cookies cannot become collection credentials.

Browser writes require the app origin and a session-bound `X-Kissa-CSRF` token obtained from `GET /api/session`. All private routes verify a current session and story ownership. My memories provides a one-time recovery code stored as a hash. Recovery exchanges it for a replacement code and session and invalidates earlier sessions for that collection. Disconnecting devices rotates the generation without touching stories or published QR links.

Published listening tokens authorize only the published snapshot and original audio. The Worker stores hashed token mappings and encrypts the active token with AES-GCM for QR redisplay. Existing token mappings migrate upon an owner's authenticated story access, preserving printed QR links. Explicit revocation and deletion remove their mappings. Turnstile remains mandatory in production; per-collection AI budgets and anonymous session, recovery and public listening limits supplement the global budget. The frontend has framing and content-security headers.

Before deployment, configure two additional server-only secrets:

- `AUTH_SHARE_SECRET` — an independent random secret of at least 32 characters (32 random bytes encoded as hex is suitable). Keep a secure backup and reuse it across deployments. Replacing it without re-encrypting stored tokens would prevent owners redisplaying encrypted QR links. Existing legacy QR links remain readable; new publication requires the encryption secret.
- `COMIC_FACTORY_PUBLIC_HF_TOKEN` — a dedicated, fine-grained Hugging Face token for public SDXL calls. Keep `COMIC_FACTORY_HF_TOKEN` for the private Space only. Rotate any previously shared broad credential with its provider. The public renderer requires its own token.

Set these using `wrangler secret put AUTH_SHARE_SECRET` and `wrangler secret put COMIC_FACTORY_PUBLIC_HF_TOKEN`. For local Worker development use ignored `.dev.vars`; for the separate local FastAPI backend configure `AUTH_SHARE_SECRET` in ignored `backend/.env`. Never commit real values. The local backend implements session migration, recovery, CSRF checks and encrypted QR storage as well.

## Development and verification

Run the Worker fixture tests listed in `.github/workflows/checks.yml`, the separate Python suite in `backend/tests`, and the Playwright frontend fixture tests in `frontend/tests`. CI builds the app, audits dependencies, scans for credentials and runs regression tests without real AI credentials. `scripts/test_voice_live.mjs` and the `--live` option of `scripts/test_cloudflare.py` are opt-in provider tests that consume credits. Production credentials are kept in ignored local environment files and encrypted Worker secrets. The README includes local and deployment commands. Third-party dependencies and the adapted AI Comic Factory workflow retain their upstream licenses.
