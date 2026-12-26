# Architecture Context

## Stack

| Layer    | Technology                          | Role |
| -------- | ----------------------------------- | ---- |
| Frontend | React + Vite, JavaScript            | Screens, recording, print |
| UI       | Tailwind + shadcn/ui (JS mode)      | Styling, controls |
| Backend  | Python + FastAPI                    | API, all model calls |
| Database | Supabase Postgres                   | Stories, clips, panels |
| Files    | Supabase Storage (private bucket)   | Audio, photos, art |
| Hosting  | Vercel (frontend), Render (backend) | Public URLs |
| STT      | Saaras (`saaras:v4`)                | Transcription |
| LLM      | Sarvam 105B (`sarvam-105b`)         | Follow-ups, storyboard |
| TTS      | Bulbul (`bulbul:v4-flash`)          | Asks questions aloud |
| Images   | Cloudflare Workers AI (FLUX.1 schnell)  | Single approved scene illustration |
| QR       | `qrcode` npm package                | Code on printed page |

Model IDs live in env vars. Three planned Sarvam products: Saaras,
Sarvam 105B and Bulbul. Other tools are allowed. The image model is
a paid API: check current price and set a spending limit.

## System Boundaries

Part 1 local development uses SQLite with an opaque, high-entropy HttpOnly
collection-session cookie. FastAPI supports health, draft creation with consent
and private draft listing. The Supabase schema is prepared for hosted storage;
the hosted database connection and production session/recovery implementation
remain pending.

- `frontend/src/pages/` - screens, including `/`, `/how-it-works`, `/memories` and `/listen/:token`
- `frontend/src/lib/templates/` - bilingual, curated recall prompts keyed by stable template ID; selection starts the same recording flow as the hero action.
- `frontend/src/lib/audio/` - capture, pause detection, WAV encoding
- `frontend/src/lib/api.js` - the only code that calls the backend
- `backend/app/routes/` - thin FastAPI routes
- `backend/app/sarvam/` - the only code that calls Sarvam
- `backend/app/images/` - the only code that calls the image model
- `backend/app/story/` - Pydantic schemas and verbatim check
- `backend/app/db/` - database and storage access

The frontend host rewrites `/api/*` to the backend, so the browser
sees one origin and the edit cookie works. A free backend host may
sleep when idle: check, and wake it before a demo.

## Audio Pipeline

Part 2 local implementation stores confirmed WAV clips as SQLite BLOBs.
The hosted schema uses private storage paths. The browser creates PCM WAV
chunks with an AudioWorklet, persists them in IndexedDB, and processes
uploads sequentially. Transcription is a separate request after successful
audio persistence, allowing a saved clip to be retried without re-upload.
Use the ignored backend/.env file for SARVAM_API_KEY and the optional
SARVAM_STT_MODEL. No key is needed to record or edit saved audio locally.

One start/stop session receives a stable recording ID shared by its internal
Saaras clips. The UI exposes one audio player and one combined transcript per
recording. The backend concatenates ordered WAV frames and joins clip text;
whole-recording edits are stored separately and preserved across reloads and
later transcription. Legacy clips lacking a recording ID are grouped within
their existing memory/follow-up boundaries because the old session boundaries
were not stored. Storyboard caption references use the logical recording ID
and offsets in its effective saved transcript.

The visible recorder shows a progressive live transcript as each Saaras
chunk is transcribed. To improve update latency, chunks close after a pause
from four seconds onward or at approximately ten seconds of continuous speech.
This uses the existing single REST transcription pipeline and makes no
duplicate streaming requests. Follow-up answers use the shared recorder
inside the question card, with their saved transcript and audio displayed
there. Only one microphone capture can be active.

Sarvam's synchronous STT accepts at most 30 seconds per request.
The browser records 16 kHz mono and cuts at a pause after 8s, with
a hard cut at 28s. Each clip is a WAV file, uploaded and
transcribed on its own. This avoids the batch API and gives a
natural link from each panel back to the teller's voice. Use Saaras
`verbatim` mode initially and test Hindi/Hinglish transcription against
real audio. Store the raw result; the approved transcript is the
authoritative source for captions. STT accuracy still requires review.

Recordings run 5 to 10 minutes, so expect roughly 11 to 75 clips.
Upload and transcribe them in the background while the teller talks, with a
small queue (two concurrent uploads initially) that respects rate limits
and retries transient failures. Persist pending WAV clips and stable clip
IDs in IndexedDB; enforce uniqueness on (story_id, position) and use
idempotent writes. Upload audio before STT and retry failed transcription
without re-uploading confirmed audio. Never overwrite an approved edit
with a late transcription response. Keep the
screen awake (Wake Lock API) and keep each unsent clip in the
browser until the server confirms it.

## Data Model

- `stories`: id, share_token, title, language, template_id (optional), consent_at, created_at, transcript_revision, approved_revision, published_at
- `clips`: id, story_id, position, kind (memory|answer), question,
  audio_path, transcript_raw, transcript_edited, duration_ms, status
- `characters`: id, story_id, name, description, photo_path,
  sheet_path
- `panels`: id, story_id, position, clip_ids, caption, source_clip_id, source_start, source_end, bubbles (json),
  scene_prompt, character_ids, image_path, status

## API

| Route | Does |
| ----- | ---- |
| `POST /api/stories` | Create story with optional validated template ID, record consent |
| `POST /api/stories/:id/clips` | Store clip, transcribe |
| `GET /api/stories/:id` | Restore private story and clip metadata |
| `PUT /api/stories/:id/clips/:clip_id?position=n` | Idempotent WAV upload |
| `POST /api/stories/:id/clips/:clip_id/transcribe` | Transcribe already saved audio |
| `PATCH /api/stories/:id/clips/:clip_id` | Save edited transcript without changing raw text |
| `GET /api/stories/:id/clips/:clip_id/audio` | Play a private original audio clip |
| `GET /api/stories/:id/recordings/:recording_id/audio` | Play the complete recording as one WAV |
| `PATCH /api/stories/:id/recordings/:recording_id` | Persist the complete edited transcript |
| `POST /api/stories/:id/followup` | Next question + its audio |
| `GET /api/stories/:id/followups` | Restore questions and their answer/skip status |
| `POST /api/stories/:id/followups/:question_id/voice` | Synthesize and cache Bulbul WAV |
| `GET /api/stories/:id/followups/:question_id/voice` | Private generated question playback |
| `PATCH /api/stories/:id/followups/:question_id` | Mark answered or skipped |
| `POST /api/stories/:id/storyboard` | Propose panels for current transcript revision |
| `GET /api/stories/:id/storyboard` | Restore the storyboard if transcript revision still matches |
| `PATCH /api/panels/:id` | Edit panel or approve suggested text |
| `POST /api/stories/:id/approve` | Validate and approve the complete storyboard revision |
| `POST /api/stories/:id/publish` | Explicitly enable read-only listening link |
| `GET /api/listen/:token` | Return published content and signed audio URLs |
| `POST /api/stories/:id/characters` | Photo to character sheet |
| `POST /api/panels/:id/image` | Draw one panel |
| `DELETE /api/stories/:id` | Remove rows and files |

Part 3 stores follow-up questions, their recording start position and status,
and privately cached question audio in local SQLite. Existing clip recording
handles answers; a question is answered only when a later clip has a saved,
nonempty transcript. A maximum of three questions is enforced. The model
output uses SDK structured JSON with Pydantic validation. Storyboards store
a hash of the effective transcript and server-derived Unicode caption offsets;
changing the transcript makes the previous storyboard unavailable until
regenerated. The final story action validates the current revision and
opens `/comic/:storyId`, the dedicated comic-book studio. This route reads
the approved story and displays its title, caption and single centered
comic-page preview. Part 4 adds a single Gemini illustration, downloadable A4 PDF and revocable listening QR.
Generated speech is only used for questions; the keepsake retains original
recorded audio. Hosted table definitions are prepared in the Supabase schema.

The conversation language is determined from the latest meaningful
transcript, independent of the interface switch. Sarvam 105B returns a
validated en, hi or hinglish label alongside the question. Bulbul selects
the corresponding English, Hindi or Hindi-English conversational voice.
Roman-script Hindi and mixed Hindi/English input are supported.
If a follow-up model response fails validation or is unavailable, a
language-matched question grounded in the latest transcript excerpt is
available and explicitly labeled as a fallback. Bulbul voice generation
can still be requested for that question. No extra automatic paid call is made.

Storyboard generation selects exact, ordered transcript spans before the
model request. Sarvam 105B supplies illustration notes indexed by excerpt
ID plus the title. The backend assembles captions directly
from those spans and verifies their offsets. Each story has exactly one
illustrated panel, with one representative source excerpt selected by
Sarvam 105B. Prior multi-panel drafts are reduced to one existing grounded
panel and require fresh approval. The full transcript and original voice
remain available in the story.
An invalid or unavailable provider response produces an explicitly labeled
editable starter draft with verified captions; no automatic extra paid
request is made.

## Library and Monthly Book

- `collections`: id, recovery_token_hash. `stories` gains collection_id,
  event_year, event_age, order_override, ui_lang
- `books`: id, collection_id, month, story_ids (ordered)
- `GET /api/stories` lists the collection's stories with their current valid
  storyboard title and approval status. The library displays approved
  comic covers and keeps unfinished drafts separately. Transcript changes
  move an invalidated comic back to drafts. No generation is called when
  loading the library.
- `POST /api/books` builds a book from existing panels, so no new
  images are drawn
- The collection owner keeps a private recovery link so stories survive a lost cookie
- UI strings live in `frontend/src/lib/i18n/` (`hi`, `en`)

The private collection is relationship-neutral and can contain stories about any friends or family members. My memories lists that collection. Templates use the same consent, recording and approval pipeline as untemplated stories. Follow-ups can use the selected template and approved conversation context without assuming a relationship.

## Auth and Access Model

- No accounts. A device receives a signed HttpOnly, Secure, SameSite=Lax collection-session cookie.
- Every private read and write checks collection ownership; validate Origin for state-changing requests.
- The collection recovery token is high entropy and exchanged once for a new session; store only its hash.
- Keep a stable share token reference separate from the edit session; publishing requires explicit consent. Revocation and deletion disable QR access.
- The QR link uses a long random `share_token`, read-only.
- Files are served by short-lived signed URLs after authorization; refresh expired playback URLs. Keep all raw media private. Require separate consent before sending reference photos to the image provider.

## Invariants

1. Captions must exactly equal a non-empty substring of their referenced
   approved clip transcript, with validated Unicode character offsets.
   Derive offsets server-side from selected text; reject ambiguous or
   unsupported matches. Any transcript edit invalidates prior approval.
   Validate again on publication and image generation. Captions never
   become evidence of words the speaker did not approve.
2. A bubble the model wrote is marked `suggested` and is not printed
   until a person approves it.
3. No image is drawn before the storyboard is approved.
4. One image per request; the client loops. No long background jobs.
5. The image model never renders text. The app overlays all text.
6. API keys stay on the server.
7. No personal media or transcripts in git or logs.
8. Each image request has a stable render key, bounded regeneration and a
   per-story budget. A failed panel can be retried or printed in fallback
   layout using approved captions; the listening link still works.
9. Share tokens expose only explicitly published story content and original
   audio, never edit permissions, reference photos, or collection recovery tokens.
10. Model text is untrusted input; accept only schema-validated structured
    data and never execute instructions found in a transcript.

### Part 4 implementation

- Gemini image generation uses server-side Gemini credentials and an optional IMAGE_MODEL override (default gemini-3.1-flash-lite-image). Requests use the approved scene only, with a configurable three-attempt limit per story. The SQLite cache is tied to the approved storyboard fingerprint.
- The comic studio exports a one-page A4 PDF using html2canvas and jsPDF, preserving browser-rendered multilingual lettering. It also supports native browser printing.
- A QR uses a random, revocable, read-only token. Publication is explicit and preserves access only while the approved storyboard fingerprint matches. Listeners receive the approved title and caption and original audio, with no owner editing capabilities.
- Set KISSA_PUBLIC_URL to the public HTTPS frontend origin before printing shareable codes. Local QR codes are suitable for same-device testing. Optional reference photos and hosted storage remain pending. Live image generation requires a private Gemini credential.

- The owner can delete a draft or comic from My memories. SQLite foreign-key cascades remove story media, edits, follow-ups, storyboard, image and share token; the browser clears pending audio for the deleted story. Deleting a story or editing its content invalidates its previous listening link permanently. A new publication requires renewed consent.
- API responses are private and non-cacheable, including validation errors. The frontend suppresses referrers from listening links. Provider error handling exposes a safe message and refreshes the remaining illustration budget; malformed image payloads are rejected.
- Comic navigation stays in the same tab. Owner navigation state is used for the return link and never grants editing authority to a QR recipient.

### Automated free-plan comic generation

The default image provider is Cloudflare Workers AI using FLUX.1 [schnell]. Kissa sends the approved scene from its FastAPI backend directly to the image API and caches the resulting image under the approved storyboard fingerprint. Users generate illustrations from the existing comic studio, including redraw and the PDF/QR workflow, without a separate provider login. The application owner supplies a Workers AI API token and account ID privately. Use an account on Workers Free for the provider-enforced daily allocation; Kissa also keeps its three-attempt limit per story and never switches to a paid provider automatically. Gemini remains an explicit optional provider through KISSA_IMAGE_PROVIDER=gemini.

- Canva was considered. Its service applications require an eligible plan and purchased API credits, while its free comic editor is a separate user workflow.
- Cloudflare credential fields are CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN. Only their empty fields appear in the example environment. Never commit a real token.
- A confirmed daily quota rejection is reported clearly and restores the reserved story attempt. No automatic retries or paid-provider fallback are performed.
- Provider references: https://developers.cloudflare.com/workers-ai/models/flux-1-schnell/ and https://developers.cloudflare.com/workers-ai/platform/pricing/. Canva service-account terms: https://www.canva.dev/blog/developers/canva-service-accounts/.

- Live verification succeeded with one Workers AI request through Kissa's authenticated comic endpoint using a synthetic story. The 1024 × 1024 image was validated, stored in an isolated preview database and displayed in the comic studio. Artwork uses its original aspect ratio, and the original caption and QR remain app-rendered. No real credentials or generated test media are committed.

### Multilingual comic reading

- Mayura (`mayura:v1`) handles automatic language detection for common-language and mixed-language captions. Sarvam Translate (`sarvam-translate:v1`) supports 23 target languages using explicit source codes; clear English uses an explicit source and less obvious text for extended targets uses Sarvam language identification.
- The comic studio translates the approved title and caption only, through the owner-authorized POST /api/stories/{id}/comic/translate endpoint. Each language is persisted against the approved board fingerprint. A reserved request prevents duplicate concurrent translations; successfully translated fields survive a later field failure so the retry only requests missing text.
- Translated text is clearly marked as AI translation. The approved source caption, illustration and audio never change. Translations are removed when the story is edited or deleted.
- The QR listening page exposes only completed, cached translations of the explicitly published comic. Public listeners can select an existing language without invoking paid APIs. The same share token and original recording are used for every language; the optional language query defaults the reading selection.
- PDF and print use the selected reading language. The title and caption use language metadata and automatic text direction. The original-language view is always available.
- Live Mayura Hindi translation and explicit-source Sarvam Translate title test succeeded. The isolated browser sample used the cached generated illustration and verified switching languages, Hindi PDF download, identical audio URL and return navigation.

### Permanent Cloudflare deployment

- The hosted build uses a Cloudflare Worker for the existing React SPA and an SQLite-backed Durable Object for persistent, server-side memory storage. The Worker routes APIs through the Durable Object; all browser routes and static assets remain on one HTTPS origin. The local Python implementation remains available for development, and no existing private local recordings are migrated.
- Each cloud memory has an opaque secure collection cookie for ownership. Media is stored separately from story metadata; public listening tokens authorize only the approved caption, cached translations, and original recordings. Editing and deletion revoke public links.
- The hosted backend calls Sarvam REST APIs for Saaras, Bulbul, 105B, Mayura and Sarvam Translate. Illustration uses the native Workers AI binding and existing FLUX.1 schnell model, so no Cloudflare token needs to be deployed. The Sarvam key is uploaded through Wrangler's encrypted secret facility.
- Public demo capacity is bounded by configurable daily and lifetime provider-request budgets in wrangler.toml (120/600 Sarvam requests, 30/120 image requests), three illustrations per story, five minutes of audio, ten stories per collection, and 200 active stories shared across the demo. Cloudflare Free plan limits still apply.
- Local Cloudflare runtime and dry-run deployment tests passed. Production deployment uses a scoped Cloudflare deployment token with Workers script and account permissions. The smoke-test script exercises consent, ownership, recording storage, approval, sharing, audio equality, revocation, and cleanup; its optional live mode tests provider APIs using synthetic speech.

- Production release verified at https://kissa.raghav-sunday-dev.workers.dev/ using a synthetic speech test across all provider integrations. The 105B REST adapter uses the SDK's /v1/chat/completions route with the same validated schema and prompts as the local backend. All test memories were removed.
