<div align="center">
  <img src="frontend/public/kissa-hero.webp" alt="Kissa illustration of friends and family sharing memories and an illustrated comic book" width="780" />
  <h1>Kissa · किस्सा</h1>
  <p><strong>Good times. Great stories.</strong></p>
  <p>Turn a conversation with friends or family into an illustrated comic you can read, print and hear.</p>
  <p>
    <a href="https://kissa.raghav-sunday-dev.workers.dev/"><strong>Open Kissa</strong></a> ·
    <a href="https://kissa.raghav-sunday-dev.workers.dev/labs">Kissa Labs</a> ·
    <a href="#architecture">Architecture</a> ·
    <a href="#run-locally">Run locally</a> ·
    <a href="LICENSE">MIT License</a>
  </p>
  <p><sub>Built by Raghav Bhardwaj for the Sarvam AI Year-End Hackathon 2026 · Call Family More</sub></p>
</div>

---

| Voice-first storytelling | Illustrated keepsakes | Multilingual reading |
| :--- | :--- | :--- |
| English, Hindi and Hinglish | A5 cover, up to 20 scenes across five reading pages, and a voice QR page | English and 22 scheduled Indian languages as translation targets |
| 7 Sarvam product integrations | Swipeable book and downloadable PDF | Original voice stays intact across translations |

## Why Kissa?

A college trip, a conversation over chai, an unexpected reunion or a story told by a grandparent can become a keepsake. Kissa helps people capture these moments in their own words and revisit them together. Every approved caption is grounded in the reviewed transcript, and the printed QR code lets the reader hear the storyteller's original recording.

## Experience Kissa

| Capture | Create | Keep forever |
| :--- | :--- | :--- |
| Choose a story prompt, speak, and review the transcript. | Answer or skip follow-ups, review scenes and add optional character details. | Generate illustrations, turn pages, translate, download the PDF and publish a listening QR with consent. |

**Try a real deployed sample.** [The Steel Pot Sunday](https://kissa.raghav-sunday-dev.workers.dev/listen/3ade75025e4948d7ac3d214fc3d931e9cba575c39c7a4238af6489fe10fe0cd5) is a fictional memory using synthetic speech processed through Kissa's live pipeline. [Read the Hindi version](https://kissa.raghav-sunday-dev.workers.dev/listen/3ade75025e4948d7ac3d214fc3d931e9cba575c39c7a4238af6489fe10fe0cd5?language=hi-IN) to hear the same original recording alongside translated text.

<details>
<summary>Explore the interactive comic features</summary>

- New A5 comics put four transcript-backed scenes on each full reading page, with four or five full reading pages when the memory supports 16 or 20 scenes. The cover and original-voice QR each get a separate page. Shorter memories use the scenes available. Existing comics keep their layout.
- Swipe gestures, keyboard navigation and previous/next controls.
- Individual panel editing, regeneration, comparison and restoration of the previous successful illustration.
- Optional names, relationships, ages, appearance, clothing, setting and consented reference photos.
- A selected-language PDF with browser-shaped text and a searchable Unicode layer. Legacy single-panel comics remain readable.
- An account-free memory library with a private recovery code and device revocation.

</details>

## From voice to comic

```mermaid
flowchart TD
    A(["Choose a memory prompt or start freely"]):::entry --> B["Storyteller consent + Turnstile"]:::gate
    B --> C["Record up to 5 minutes total<br/>Original audio saved in short chunks"]:::process
    C --> D["Saaras V4 · editable transcript"]:::sarvam
    D --> E["Sarvam 105B · grounded follow-up"]:::sarvam
    E --> F["Bulbul · optional question audio"]:::sarvam
    F --> G{"Answer or skip?"}:::gate
    G -->|Record answer| C
    G -->|Review story| H["Optional character and setting details"]:::process
    H --> I["Sarvam 105B · up to 20 scenes<br/>Exact transcript excerpt references"]:::sarvam
    I --> J{"Validate and approve storyboard"}:::gate
    J -->|Edit| I
    J -->|Approve| K{"Consented character photos?"}:::gate
    K -->|No photos| L["SDXL · consented public inference<br/>Scene-first prompts and stable seed"]:::art
    K -->|Photos provided| M["FLUX.2 Klein 4B<br/>Shared character reference sheet"]:::art
    L --> N["Render individual illustrated panels"]:::process
    M --> N
    N --> P["A5 book reader<br/>Cover · story pages · original-voice page"]:::entry
    P --> Q["Mayura / Sarvam Translate<br/>Optional translated title and captions"]:::sarvam
    P --> R["Consent to share · publish snapshot"]:::gate
    Q --> S["Download or print selected-language PDF"]:::output
    R --> T["QR opens revocable listening page"]:::output
    T --> U(["Hear the original recorded voice"]):::entry
    P --> S
    R --> S
    classDef entry fill:#FF5400,stroke:#A83700,color:#17120F,font-weight:bold,stroke-width:2px;
    classDef gate fill:#F8EEE8,stroke:#B96742,color:#211A17,stroke-width:1.5px;
    classDef process fill:#FFF9F5,stroke:#C5A696,color:#211A17;
    classDef sarvam fill:#FCE0D0,stroke:#FF5400,color:#211A17;
    classDef art fill:#E9E5F5,stroke:#7866A3,color:#211A17;
    classDef output fill:#DCEDE3,stroke:#43805C,color:#173729;
```

## Seven Sarvam product integrations

| Product | API or model | What it does inside Kissa |
| :--- | :--- | :--- |
| **Saaras V4** | `saaras:v4` | Transcribes the original story and follow-up answers in verbatim mode. Keeps the recorded audio and editable transcript associated. |
| **Sarvam 105B** | `sarvam-105b` | Generates language-matched follow-up questions, a story title and ordered scene notes from actual transcript passages. Kissa validates caption references before approval. |
| **Sarvam Prism** | `sarvam-prism` · `POST /v2/systemone` | Flags illustration notes that may go beyond the transcript before approval. Review each flag, edit the notes, or use the exact transcript excerpt as the illustration direction. |
| **Token Factory** | `embeddinggemma-2` · `POST /v2/embeddings` | Ranks a collection's approved comics by the meaning of their titles and captions. My memories sends one request per submitted search, and search vectors are kept in memory only for that request. |
| **Content Studio** | Dubbing API · `/dubbing/jobs` | Localizes synthetic recap narration into a selected supported language. Kissa assembles the video on the device from up to three illustrated scenes and includes any existing original-voice QR. |
| **Bulbul V4 Flash** | `bulbul:v4-flash` | Reads follow-up questions aloud. The saved text question remains available if audio synthesis fails. |
| **Mayura / Sarvam Translate** | `mayura:v1`, `sarvam-translate:v1` | Translates approved titles and captions into the selected reading language. The PDF and listening page can use that translation while original audio is preserved. |
| **Document AI** | `/doc-ai/v1/job/parse` | Extracts text from a consented photo of a letter or diary page. Kissa polls the job and returns an editable preview in Labs. |
| **Dictate** | `/v2/dictate` | Turns a short voice note into finished text and exposes the raw transcript for review in Labs. |
| **Voice Agents** | Voice Agents Web SDK + committed Story Guide | Streams a consented one-minute browser conversation, provides grounded follow-up questions and shows a live transcript in Labs. |

### Kissa Labs

[Open Kissa Labs](https://kissa.raghav-sunday-dev.workers.dev/labs) to try the three additional experiences independently of the comic creation workflow.

| Document AI | Dictate | Kissa Story Guide |
| :--- | :--- | :--- |
| One JPEG or PNG page, up to 4 MB. | Upload a short audio file or record up to 20 seconds. | English, Hindi and Hinglish storytelling, with consent and a one-minute call limit. |
| Review and edit extracted text. | Review finished text and raw transcription. | View live conversation text and end the session whenever you want. |

Labs previews are separate from saved memory records. The storyteller reviews or copies the result before using it in a story.

## Architecture

The production application runs on Cloudflare Workers. A single SQLite-backed Durable Object owns persistent story data, session authorization, rate limiting and AI orchestration. The Python/FastAPI implementation is a separate local reference backend.

```mermaid
flowchart TB
    subgraph Client["CLIENT · React 19 / Vite · same-origin application"]
        direction LR
        Editor["Record + Storyflow<br/>AudioWorklet · IndexedDB pending audio"]:::client
        Reader["Comic reader + PDF<br/>html2canvas · jsPDF · QRCode"]:::client
        Labs["Kissa Labs<br/>Document AI · Dictate · Voice SDK"]:::client
        Listener["Public listening page<br/>Original voice playback"]:::client
    end

    subgraph Edge["CLOUDFLARE · production trust boundary"]
        direction TB
        Assets["Worker Assets<br/>React production build"]:::infra
        Router["Worker gateway · /api/*<br/>Same-origin routing + CSP"]:::infra
        subgraph Durable["MEMORIES · SQLite-backed Durable Object"]
            direction TB
            Auth["Session · CSRF · ownership<br/>Turnstile verification · rate limits"]:::security
            Story["MemoryStore<br/>Story lifecycle · consent · validation<br/>Revision checks · per-story AI queue"]:::infra
            LabsAPI["Labs routes<br/>Consent · owner-bound document jobs<br/>Signed voice session proxy"]:::infra
            Store[("Durable storage<br/>Audio · transcripts · boards · photos<br/>Illustrations · published snapshots<br/>Hashed sessions · share mappings")]:::data
            Auth --> Story
            Auth --> LabsAPI
            Story <-->|Read / write| Store
            LabsAPI <-->|Job handle and limits| Store
        end
        Router --> Auth
    end

    Editor -->|HTTPS| Router
    Reader -->|HTTPS| Router
    Labs -->|HTTPS| Router
    Listener -->|Public share token| Router
    Assets -.-> Client

    subgraph Sarvam["SARVAM · model and agent services"]
        direction TB
        Core["Saaras · 105B · Bulbul<br/>Mayura / Sarvam Translate"]:::sarvam
        Media["Document AI · Dictate"]:::sarvam
        Voice["Voice Agent runtime<br/>Kissa Story Guide"]:::sarvam
    end
    subgraph Images["ILLUSTRATION PROVIDERS"]
        direction TB
        SDXL["Public Hugging Face SDXL<br/>Approved visual text only"]:::art
        Flux["Cloudflare Workers AI<br/>FLUX.2 Klein 4B · photo references"]:::art
    end
    Turnstile["Cloudflare Turnstile"]:::security

    Auth -->|Creation challenge verification| Turnstile
    Story <-->|Server-side API calls| Core
    Story <-->|Consent-based renderer| SDXL
    Story <-->|AI binding| Flux
    LabsAPI <-->|Server-side API calls| Media
    LabsAPI -->|Server obtains signed session| Voice
    LabsAPI -.->|Temporary WebSocket URL| Labs
    Labs <-->|Consented live audio and transcript via WSS| Voice

    classDef client fill:#F8EEE8,stroke:#B96742,color:#211A17;
    classDef infra fill:#FFF9F5,stroke:#FF5400,color:#211A17,stroke-width:1.5px;
    classDef security fill:#FCE0D0,stroke:#A83700,color:#211A17,stroke-width:1.5px;
    classDef data fill:#DCEDE3,stroke:#43805C,color:#173729;
    classDef sarvam fill:#FF5400,stroke:#A83700,color:#17120F,font-weight:bold;
    classDef art fill:#E9E5F5,stroke:#7866A3,color:#211A17;
```

### Recording and generation sequence

```mermaid
sequenceDiagram
    autonumber
    actor User as Storyteller
    participant App as Kissa browser
    participant Worker as Worker / MemoryStore
    participant DB as Durable storage
    participant Sarvam as Sarvam models
    participant Renderer as SDXL or FLUX

    User->>App: Consent and record a memory
    App->>Worker: Create story with security challenge
    Worker->>DB: Save authorized story
    loop Progressive audio clips, 300 seconds total
        App->>Worker: Upload WAV with recording and clip IDs
        Worker->>DB: Persist original bytes
        Worker-->>App: Acknowledge clip
        opt Non-silent audio
            App->>Worker: Request transcription
            Worker->>Sarvam: Saaras V4, verbatim
            Sarvam-->>Worker: Transcript
            Worker->>DB: Merge transcript by clip ID
            Worker-->>App: Editable text
        end
    end
    App->>Worker: Request follow-up from reviewed text
    Worker->>Sarvam: 105B grounded question
    Sarvam-->>Worker: Text and language
    Worker->>DB: Save question
    Worker-->>App: Text first
    opt Spoken question
        App->>Worker: Request question voice
        Worker->>Sarvam: Bulbul synthesis
        Sarvam-->>Worker: WAV audio
        Worker->>DB: Save question voice
        Worker-->>App: Question audio available
    end
    User->>App: Answer or skip and review details
    App->>Worker: Create storyboard
    Worker->>Sarvam: 105B with exact excerpt references
    Sarvam-->>Worker: Title and scene notes
    Worker->>DB: Validate and save proposed storyboard
    Worker-->>App: Editable scenes and original captions
    User->>App: Approve storyboard
    loop Each approved panel
        App->>Worker: Generate or redraw selected panel
        Worker->>Renderer: Scene context and approved references
        Renderer-->>Worker: Illustration
        Worker->>DB: Check revision and save successful art
        Worker-->>App: Refresh panel state
    end
    opt Translate book
        App->>Worker: Selected reading language
        Worker->>Sarvam: Mayura or Sarvam Translate
        Sarvam-->>Worker: Translated title and captions
        Worker->>DB: Save translation
        Worker-->>App: Translated book content
    end
    opt Share original voice
        User->>App: Explicit sharing consent
        App->>Worker: Publish memory
        Worker->>DB: Store snapshot and hashed share mapping
        Worker-->>App: Revocable listening URL
        App-->>User: A5 PDF with QR linked to original audio
    end
```

### Illustration strategy

| Story type | Renderer | Character continuity |
| :--- | :--- | :--- |
| Text and optional descriptions | SDXL 1.0 via public Hugging Face SDXL Space | Scene-first prompts, second text encoder and stable seed derived from story identity. |
| Stories with consented photos | FLUX.2 Klein 4B via Workers AI | Reusable character reference sheet and approved photo references. |

Kissa adapts the Apache-licensed AI Comic Factory panel workflow. The public SDXL service uses a shared free ZeroGPU allowance. Generation requires explicit permission to send approved visual story text to that service. Reference photos and original audio remain outside the public SDXL request. Identity continuity and source-image resolution depend on the renderer; the app provides individual redraw and comparison controls.

Each illustration uses one image request. The Cloudflare deployment uses FLUX for new panels, with one additional character-reference request per comic. The collection cap is 21 image requests per day, and the shared cap remains 30. A full twenty-panel comic can run in one session when the shared and provider allowances are available. Kissa resumes from saved panels, including artwork made with SDXL.

Each panel is prompted from its own approved transcript excerpt and illustration notes. Kissa rejects an identical image returned for another panel and lets the user retry that scene. An explicit ZeroGPU quota rejection before rendering releases Kissa's reserved image slot.

## Security and reliability

| Protection | Implementation |
| :--- | :--- |
| Private memories | Server-created, HttpOnly browser sessions with hashed tokens, collection ownership and session-bound CSRF. |
| Abuse prevention | Turnstile for story creation, per-network and per-collection limits, shared AI quota and per-panel generation limits. |
| Original audio | Progressive saves, local pending-audio recovery, silent-audio handling and a five-minute total recording cap. |
| Grounded content | Exact transcript caption validation and storyteller approval before rendering. |
| Concurrent requests | Per-story locks and an AI queue, with state/revision checks before saving provider results. |
| Printed QR continuity | Published snapshots survive story edits. Sharing revocation and story deletion remove public access. |
| Secrets | Worker secret bindings; ignored `.dev.vars` and `backend/.env`; pre-commit and pre-push credential scans. |

## Tech stack

| Layer | Stack |
| :--- | :--- |
| Web and UI | React 19, Vite, React Router, CSS |
| Recording | Web Audio API, AudioWorklet, IndexedDB, 16 kHz PCM WAV |
| Production backend | Cloudflare Workers, Durable Objects, SQLite storage |
| AI and illustration | Seven Sarvam products, Hugging Face SDXL, Workers AI FLUX.2 Klein |
| Export | html2canvas, jsPDF, QRCode, Mukta font |
| Reference backend | Python 3.13, FastAPI, SQLite |
| Verification | Node.js fixture tests, Playwright, Python unittest, pypdf, GitHub Actions |

## Run locally

Use Node.js 24 and Python 3.13. From the repository root:

```bash
npm ci --prefix frontend
npm run build --prefix frontend
npx wrangler dev --var TURNSTILE_REQUIRED:no
```

The local Worker preview serves the React build and its same-origin API. Story creation protection is disabled explicitly for this local development command. Production keeps Turnstile enabled.

<details>
<summary><strong>Provider configuration and deployment</strong></summary>

For live calls, place your own credentials in the ignored `.dev.vars` file. Configure production credentials as Worker secrets with `wrangler secret put`:

| Secret name | Purpose |
| :--- | :--- |
| `SARVAM_API_KEY` | Speech, chat, translation, Document AI and Dictate |

Set the Worker variable `PRISM_SCENE_REVIEW=yes` to enable server-side reviews using the existing Sarvam secret and request budget. This adds one Decisions API request when approving or saving changed illustration notes that go beyond the exact excerpt. A flagged review leaves the storyboard and existing illustrations intact.

`CONTENT_STUDIO_RECAP=yes` enables the narrated recap in the comic studio. The source is a short Bulbul narration built from the approved title and up to three captions. Content Studio uses a preset voice when dubbing into a different language. Kissa permits up to three new dubbed recap requests across all collections per UTC day. Checking a pending recap or downloading the completed video does not start another job. The story stores one private job reference that is usable for 24 hours. Kissa sends the synthetic WAV to Sarvam and assembles the downloadable WebM or MP4 in the browser. Original recordings and illustrations stay out of the dubbing request. [Dubbing workflow and pricing](https://docs.sarvam.ai/creative/api/dubbing/overview.md)
| `SARVAM_VOICE_API_KEY` | Dedicated Voice Agent runtime authentication |
| `COMIC_FACTORY_PUBLIC_HF_TOKEN` | Dedicated public SDXL inference credential |
| `TURNSTILE_SITE_KEY` | Story creation challenge site key |
| `TURNSTILE_SECRET` | Challenge verification credential |
| `AUTH_SHARE_SECRET` | Stable encryption secret for active QR redisplay |

The public Voice Agent identifiers and socket origin live in `wrangler.toml`. Keep the same `AUTH_SHARE_SECRET` across deployments and consult [the architecture notes](architecture.md) before rotating it. The optional private Comic Factory Space uses separate credentials when configured.

```bash
npm run build --prefix frontend
npx wrangler deploy --dry-run
npx wrangler deploy
```

Check `/api/health`, `/api/config`, `/api/labs/config`, the existing listening page and a consented synthetic memory after deployment. Live provider tests consume credits and run only when explicitly requested.

</details>

## Repository map

```text
Kissa/
├── frontend/                 React app, artwork, book reader and browser tests
│   ├── src/pages/            Recording, StoryFlow, ComicStudio, Listen, Labs
│   ├── src/lib/              Audio capture, pending recovery and PDF export
│   └── tests/                Playwright regression tests
├── cloudflare/               Production Worker and model integration
│   ├── worker.js             MemoryStore, sessions, media and published links
│   ├── models.js             Sarvam and image provider adapters
│   ├── labs.js               Document AI, Dictate and Voice Agent routes
│   ├── comic.js              Grounded comic data and prompts
│   ├── comicFactory.js        Panel layout and comic workflow helpers
│   └── factoryRenderer.js     Hugging Face renderer adapter
├── backend/                  Separate FastAPI reference implementation
├── comic-factory-space/      Optional private Comic Factory renderer
├── scripts/                  Fixture checks, secret scan and opt-in live tests
├── .github/workflows/        Continuous integration
└── wrangler.toml             Cloudflare production configuration
```

## Quality checks

The latest maintenance release passed the seven Worker regression suites, five browser tests, eleven Python tests, the offline Cloudflare smoke flow, A5 PDF inspection and the frontend and Python dependency audits. Production checks confirmed the homepage, Labs, Turnstile configuration, signed Voice Agent issuance and original audio playback for the existing demo. A fresh full production story generation and physical microphone session were outside that maintenance check.

<details>
<summary><strong>Run the test suites</strong></summary>

```bash
node scripts/test_auth_security.mjs
node scripts/test_comic_worker.mjs
node scripts/test_release_hardening.mjs
node scripts/test_recording_limit.mjs
node scripts/test_factory_renderer.mjs
node scripts/test_remaining_issues.mjs
node scripts/test_labs.mjs
python -m pip install -r backend/requirements.txt pypdf pip-audit
python -m unittest discover -s backend/tests
npm --prefix frontend exec -- playwright install chromium
npm run test:e2e --prefix frontend
python scripts/check_comic_pdf.py
npm audit --prefix frontend --audit-level=moderate
python -m pip_audit --requirement backend/requirements.txt
python scripts/check_secrets.py HEAD
```

CI runs these checks without real provider credentials. See [the workflow](.github/workflows/checks.yml) and [progress tracker](progress-tracker.md) for the implementation and verification history.

</details>

## Author

**Raghav Bhardwaj** · Student developer and creator of Kissa

[GitHub](https://github.com/RAGHAV2405AR) · [LinkedIn](https://www.linkedin.com/in/raghav-bhardwaj-a89013318/) · [X](https://x.com/RAGHAVB24)

Kissa was built for **Call Family More** at the Sarvam AI Year-End Hackathon. Its storytelling experience is designed equally for friends and family.

## License

Kissa's original code is available under the [MIT License](LICENSE). Adapted AI Comic Factory code, the bundled voice SDK and typography retain their respective licenses. See [third-party notices](THIRD_PARTY_NOTICES.md) and [AI Comic Factory license](AI-COMIC-FACTORY-LICENSE.md).

<div align="center">
  <strong>Every good story deserves to be remembered.</strong><br/>
  <a href="https://kissa.raghav-sunday-dev.workers.dev/">Start your memory with Kissa</a>
</div>
