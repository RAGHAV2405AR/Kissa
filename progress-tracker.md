# Progress Tracker

## Current Phase
- Part 4 merged into main. Automated free-plan image provider integration is on feature/free-comic-image-generation. Live Workers AI generation verified. Deployed QR scanning and extended real-phone recording remain pending.

## Current Goal
- Complete the public release checks with live image generation and a real friend and family story.

## Completed
- Context audit: clarified recurring conversation, consent, publication, retries, and submission deadline.

- Updated homepage per user sketch: orange #FF5400 and cream #F8EEE8, illustrated hero, scroll-through explanation and memory creation, separate image/text template cards. Browser breakpoint checks at 360, 768, 1280 and 1920 pixels found no horizontal overflow or card overlap. Friends and family have equal product priority.
- Centered the introductory line above the hero headline.
- Added Raghav Bhardwaj's bilingual creator bio and accessible GitHub, LinkedIn and X profile icons in About us.
- Audited published Git history for credentials; no actual API key was found. Documented secret handling and configured local pre-commit and pre-push checks.
- Local implementation commits: `90e949c` foundation, `61a90b3` redesign, `72da9b4` center introduction, `f075c43` creator bio, `0add72d` X link.

## In Progress
- Part 2: recording screen, PCM WAV encoding, IndexedDB queue, authenticated upload, original-audio playback, transcript editing and draft reopening implemented. Production build, WAV unit smoke check and API tests with synthetic audio/mock transcription passed. Browser recording screen opened from a saved draft. User confirmed a real recorded clip in the local app; SQLite metadata confirms one completed 7.7-second transcription.
- Live Saaras V4 API succeeded using the Python SDK and synthetic spoken audio. Kissa's own upload, live transcription and reload endpoints also returned the expected transcript. The credential is configured in ignored backend/.env; real-phone recording remains pending.
- Five-minute synthetic regression: 12 clips / 300 seconds persisted, idempotent uploads, private access, oversized clip rejection, failed-transcription recovery, raw/edit preservation and reload verified. No personal audio or transcript exported for these checks.
- Added provider request-ID logging and first-call output for dashboard usage reconciliation. Live request confirmed; dashboard billing/usage attribution remains unverified. User reported 1,100 available credits.
- Part 2 pre-push review: production build and five-minute synthetic regression passed again without live provider calls. SDK automatic retries disabled to avoid repeat provider charges; manual transcription retries remain available. Enhanced secret check to recognize Sarvam's key format. Work is on `feature/part-2-voice`; remote `main` remains the Part 1 baseline.
- Part 1 local React/FastAPI build verified; draft creation and Hindi switch tested in the browser. Supabase schema supplied; local SQLite and an opaque HttpOnly collection cookie are used until hosted configuration is available. GitHub origin is configured and the Part 1 code has been pushed. Hosting credentials and art consistency experiment remain pending.

## Daily Build Plan

Each part ends with a working, testable increment and at least one
meaningful commit pushed to the public GitHub repository that day.
Multiple smaller commits are fine. Never include credentials or personal media.

### Part 1 — Dec 25: Foundation and approved website

- [x] Initialize repository, gitignore, environment examples, React/Vite
      and FastAPI scaffold, database schema, private collection session.
- [x] Build the approved responsive homepage, header, How it works,
      My memories empty state, Hindi/English toggle and three recall templates.
- [x] Connect Start a memory and template selection to the consent screen.
- [x] Polish the orange-and-cream layout and fix responsive overlap.
- [x] Include creator biography and social profile links.
- [x] Verify frontend production build and local consent-to-draft flow.
- [x] Push today's commits to the GitHub repository. Verified origin/main at `9af2c11`, including the detailed model plan.
- [ ] Deploy frontend and backend; check the live URL on a phone.
- [ ] Time-box a separate character consistency experiment to 60 minutes;
      use consented or synthetic references and test four panels.
- Check: homepage builds, navigation and template selection work at mobile
  and desktop sizes, and backend health endpoint responds.
- Suggested commit: `feat: scaffold Kissa and build approved homepage`

### Part 2 — Dec 26: Voice recording and transcription

- [x] Implement consent, microphone capture, pause-based WAV clips,
      IndexedDB pending queue, authenticated upload and retries.
- [x] Connect Saaras STT, persist raw transcripts and render editable text.
- [x] Implement My memories list and saved draft restoration.
- [x] Verify provider response via SDK and local saved clip; verify five-minute synthetic recording pipeline.
- [ ] Extended 5–10 minute Hindi/Hinglish phone microphone and reconnection test.
- Check: record 5–10 minutes on a real phone; stop, reload and confirm
  acknowledged clips and edits are preserved. Test Hindi and Hinglish.
- Suggested commit: `feat: capture and transcribe memories with Saaras`

### Part 3 — Dec 27: AI conversation and approved storyboard

- [x] Use Sarvam 105B to ask up to three context-aware follow-ups;
      Bulbul reads them aloud and recorded answers join the transcript.
- [x] Generate a single-panel storyboard, validate exact caption sources,
      enable editing and explicit approval.
- [x] Replace the next conversation section with the dedicated comic-book
      creation screen. The final "Bring your memory into your hands" action
      validates and saves the story, then opens the comic studio.
- [x] Inline follow-up answer recording, timer and progressive Saaras
      transcript preview. One saved recording/transcript stays inside its
      question card. Added orange-and-cream background rings. Production
      build passed; speaking into the real microphone remains a manual check.
- [x] Digital comic library uses distinct storyboard titles and cover cards.
      Approved comics open the comic studio; unfinished drafts remain
      available separately. Verified private ownership and stale approval
      invalidation, plus observed a real inline answer upload/transcription
      and approval in the local application.
- [x] Verify live 105B question generation and structured storyboard output;
      Bulbul returned valid WAV for English and Hindi questions.
- [x] Regression: question and voice cache, ownership, answer and skip,
      three-question cap, exact caption check, approval and date restoration,
      and transcript revision invalidation passed with synthetic fixtures.
- [x] Fixed recording presentation: one merged audio player and one editable
      transcript per start/stop session, whole-recording save and confirmation.
      Synthetic two-chunk regression passed; current browser recording showed
      exactly one player and transcript and successful Save transcript.
- [x] Language matching: detect the storyteller's English, Hindi or Hinglish
      from the latest saved transcript instead of the interface language.
      Live tests passed for English, native-script Hindi, mixed-script Hinglish,
      Roman Hindi and Roman Hinglish; mixed-language Bulbul WAV verified.
- [x] Storyboard fix: exact caption excerpts selected before Sarvam 105B
      generates scene descriptions. Short memories and invalid provider
      responses produce an editable verified draft. Full synthetic API flow
      passed with live Hinglish question/Bulbul, answer and skip, three-question
      cap, English and Hinglish storyboards, approval, date restoration,
      caption rejection and revision invalidation. Verified current real
      memory's Create storyboard button generated five Sarvam panels with
      approval available; left the real storyboard for the storyteller to approve.
- [x] Revised per user feedback: exactly one panel per story, one representative
      caption, one approval step. Previous multi-panel drafts reduce to one
      grounded panel and need renewed review. Part 4 will render one illustration
      on a printable page with QR code.
- [x] Final review: added fallback for malformed or unavailable follow-up
      generation, preserving the conversation flow and showing the fallback
      status. Regression tests in backend/tests cover grouped recordings,
      language/voice, answer and skip, three-question limit, single-panel
      exact-caption approval, private comic-library access, draft naming,
      provider failures and stale transcript revision handling. Both tests
      and the production frontend build passed.
- [x] Pushed Part 3 to `feature/part-3-ai-storyboard` and verified remote
      commit `064083c`. Audited all ten outgoing commits (107 unique blobs);
      no actual environment file, API key, recording or local database found.
      Remote main remains at the merged Part 2 baseline `93aa02d`.
- [ ] Real friend and family end-to-end review and extended recording test.
- Check: both friend and family examples generate relevant follow-ups;
  invalid captions are rejected and transcript edits invalidate approval.
- Suggested commit: `feat: add AI follow-ups and verified storyboards`

### Part 4 — Dec 28: Comics and listening keepsakes

- [x] Single-panel Gemini image adapter, manual redraw, cached artwork and
      three-attempt budget per story. Text keepsake fallback remains downloadable.
- [x] A4 PDF download and browser print, retaining the approved caption and QR.
- [x] Explicit publication, revocable random listening link and read-only original
      audio playback. Changed story revisions invalidate existing links.
- [x] Local regression checks for approval, cached artwork, attempt limits,
      ownership, publication, playback and revocation with synthetic fixtures.
- [x] Local browser review: one-panel studio with the full approved caption,
      same-tab listening page and return link, QR publication/revocation and
      fresh consent on republishing. Audio metadata loaded successfully.
- [x] Responsive comic checks at 360 and 768 pixels, mobile library check,
      Hindi library labels and browser error-log check.
- [x] Downloaded compressed A4 PDF from the production build with caption and
      QR; sample export approximately 130 KB.
- [x] Added confirmed deletion from My memories for completed comics and drafts.
      Owner-only deletion cascades through recordings, transcripts, follow-ups,
      approved story, artwork and share tokens; local pending clips are removed.
- [x] Hardened story edits, new audio and approvals against stale QR access.
      Added no-store API headers, referrer protection, safe error responses,
      image payload checks, microphone cleanup and fresh consent after revocation.
- [x] Five regression tests passed, including malformed audio, cached/retried
      transcription, image response validation, missing and failing image
      provider, publication, deletion, ownership and stale-link invalidation.
      Frontend production build passed; npm production dependency audit reports
      zero known vulnerabilities. No additional paid provider calls used.
- [ ] Live Gemini image-generation call (credential missing).
- [ ] Optional reference-photo workflow (deferred; single-scene text-to-image is
      the core Part 4 implementation).
- [ ] Verify the printed QR on another phone after public HTTPS deployment.
      Set GEMINI_API_KEY and KISSA_PUBLIC_URL privately in the backend environment.
- Suggested commit: `feat: generate illustrated keepsakes and voice QR links`

### Part 5 — Dec 29: Release and submission

- [ ] Complete one real friend story and one real family story end to end;
      verify Hindi readability, retry behavior, mobile navigation and privacy.
- [ ] Fix release-blocking bugs; verify production deployment and build.
- [ ] Prepare README, screenshots, 90-second demo and submission package.
- [ ] Push final verified commit and submit by 9 PM IST.
- [ ] Stretch: monthly compilation only after core demo and submission
      package are ready; verify chronological ordering if shipped.
- Check: live link and public repository work, printed QR scans, demo
  shows real Sarvam-powered flow.
- Suggested commit: `release: finalize Kissa hackathon demo`

Official deadline: midnight at the start of Dec 30, 2026 (IST).
Get Sarvam and image API credentials during Part 1 and confirm any open
hackathon rules. Each day, run applicable checks, update this tracker,
commit and push the verified changes, and report progress for leaderboard points.

Daily: prepare public repo commits and progress updates. Social posts and
leaderboard form submission require the builder to authorize or complete.
Official FAQ: https://www.sarvam.ai/year-end-hackathon/faq
Official overview: https://www.sarvam.ai/year-end-hackathon
Leaderboard is 10% of final score; prioritize working demo for the 90%
judged review. Official FAQ states 1,000 hackathon credits.

## Cut List (in this order, if behind)
0. Monthly book, then the language switch
1. Follow-ups become 2 fixed questions, still spoken by Bulbul
2. Photos become text descriptions of each character
3. If image generation fails, ship the text-and-photo keepsake

Never cut: the teller's real voice, approved captions, the printed page,
  explicit sharing consent and the approved comic-book preview.

## Open Questions
- Is a non-Sarvam image model allowed?
- May setup or testing happen before Dec 25?
- Which languages will the friend and family participants use?
- Do the participants agree to photos going to the image provider and
  to showing the story in a public demo?
- Team or solo?

## Architecture Decisions
- Python (FastAPI) backend, JavaScript (React) frontend: the
  builder's choice.
- Short WAV clips instead of batch STT: 30s sync limit, and clips
  map to panels.
- No login: saves a day; edit cookie plus random share token.
- Browser-rendered text for native print and one-page A4 PDF export, preserving Devanagari.
- Text overlaid by the app: image models can garble Hindi.

## Session Notes
- Specifications reviewed and revised. Part 1 application source is now in frontend/ and backend/. Local production build and browser consent-to-library flow passed. GitHub push completed at https://github.com/RAGHAV2405AR/Kissa. Public deployment requires hosting configuration.

## Automated comic image provider

- [x] Reviewed the Canva free comic editor and service API terms. Server-side no-sign-in access requires purchased API credits, so it does not meet the project's free requirement.
- [x] Implemented Cloudflare Workers AI FLUX.1 schnell server-side adapter, approved-scene prompt, payload validation, retry and quota handling. Existing comic studio, artwork cache, QR and PDF export use the selected provider. Gemini is available through explicit configuration only.
- [x] Verified provider and comic regression tests using mocked HTTP responses and no paid requests.
- [x] Configured the Workers AI account ID and scoped API token privately in ignored backend/.env. One live request through Kissa's approved-comic endpoint returned a valid 1024 × 1024 JPEG (745072 bytes) for a synthetic friend memory. The browser loaded the full illustration and QR successfully; no personal memory was sent. Adjusted the artwork frame to preserve the generated image's native aspect ratio.

- [x] Exported the live-generated illustrated keepsake as a one-page PDF from the browser, with the caption and listening QR. No additional image request was needed.

## Multilingual comic reading

- [x] Added owner-authorized title and caption translation using Mayura and Sarvam Translate for English and 22 Indian target languages. The original approved text, artwork and audio are preserved.
- [x] Added language selector, cached translation reuse, selected-language PDF export, language-aware QR listening page, and same-tab return navigation preserving language.
- [x] Validated permission checks, cache, partial failure recovery, unsupported language rejection, source invalidation, original WAV byte equality and model routing with regression tests. All eight backend tests and production frontend build pass.
- [x] Verified live Hindi translation through Mayura and explicit-source Sarvam Translate. Browser confirmed Hindi text and exported PDF, unchanged audio link when switching languages, and same-tab return. Reused the existing generated synthetic art; no additional image request.
- [ ] Live multilingual evaluation beyond Hindi and printed QR on another device after deployment.

## Cloudflare public deployment

- [x] Implemented Cloudflare Worker and SQLite-backed Durable Object backend preserving Kissa's API and frontend workflow. Local development data stays in its local database.
- [x] Configured same-origin SPA routing, secure HTTPS owner cookies, private audio and image storage, revocable QR playback, translation caching, bounded public AI requests and storage.
- [x] Wrangler local smoke test passed (consent, idempotent audio upload, transcript editing, ownership, question fallback, storyboard, approval, original WAV playback, revoke and delete). Existing eight Python regressions and production build passed. Wrangler dry run passed.
- [x] Permanent deployment verified at https://kissa.raghav-sunday-dev.workers.dev/. A scoped deployment token was used after the OAuth session failed; both the deployment token and Sarvam credential are stored outside Git.
- [x] Production browser check verified homepage, consent, recording screen, memory library and draft deletion. Live synthetic speech end-to-end smoke test verified Saaras transcription, actual Sarvam 105B follow-up and storyboard, Bulbul WAV, FLUX illustration, Hindi translation, share URL, original audio equality, revocation and cleanup.
- [x] Resolved a deployed Sarvam 105B REST path/schema mismatch and reran both explicit generation-mode checks and the full live smoke test.
- [ ] Extended real-phone and printed QR scanning checks remain pending.

## Final release review

- [x] Tested the deployed family-story workflow with synthetic audio through live Saaras V4, Sarvam 105B, Bulbul, FLUX.1 schnell and Hindi translation.
- [x] Produced a single illustrated comic named The Steel Pot Sunday, approved its source caption and exported the English and Hindi A4 PDFs.
- [x] Programmatically decoded both exported QR codes and verified the public listening page with both source recordings, byte-identical original audio and Hindi text.
- [x] Checked desktop and 360px mobile layouts, including the public listening page and loaded audio controls.
- [x] Verified owner isolation, share revocation and story deletion using synthetic smoke-test data.
- [x] Re-ran all eight backend regression tests and the frontend production build.
- [ ] Physical phone microphone and printed QR scan, plus an actual consented family conversation, remain unverified.
- [ ] Final hackathon submission form and public demo video link are pending. The public fictional sample is linked from README.

## A5 realistic comic preview (feature/realistic-comic-books)

- New versioned A5 book format with up to eight ordered transcript-backed panels, a cover, flexible story-page grouping, selected-language captions and a listening QR page. Existing single-panel records remain readable in their original format.
- Optional character profiles, place and time fields plus explicit reference-photo consent. Four character photos maximum, resized client-side. A shared neutral character reference sheet is generated by FLUX.2 Klein 4B and reused for individual panels. The prompts emphasize natural colors and change scene composition between events.
- Panel-level actions support editing the exact caption, changing the scene, and regenerating only that artwork. Successful image generation increments panel attempts; failed requests keep prior art and remain retryable. Global provider reservations remain conservative and unchanged.
- Published listening snapshots retain their original recording clip IDs and captions across edits. The owner can revoke all prior links and delete the story.
- Verified two isolated live FLUX samples (five image calls each, one Sarvam storyboard request in the first). Initial 105B response returned placeholders and first artwork sequence reused the station; the second successful illustration sample used manually approved transcript-grounded English scene notes and a neutral character sheet. The revised four 1024×1024 illustrations show the station, tea, train window and arrival. This exposes the remaining need to validate live multilingual 105B storyboard quality and photo-based generation.
- Verified local Worker regression tests and all eight Python tests; production frontend build passed. The local browser exported an A5 PDF with four pages and the QR decoded. Local listening and original synthetic WAV playback endpoint returned HTTP 200. Sample assets are outside Git.
- This feature is a review preview and has not been deployed. Physical print quality review, live reference-photo tests and remaining recording/quota/abuse-protection tasks are pending.

## Comic Factory reader and layout refinement

- Added a page-turn reader that displays one page at a time, with right-swipe forward and left-swipe backward, accessible arrow buttons, keyboard navigation and reduced-motion support. Desktop controls sit beside the reader and mobile puts the book above controls.
- Adapted AI Comic Factory's Apache-2.0 modern comic preset and staggered four-panel Layout1. The source caption length determines flexible page grouping, and the renderer requests landscape or portrait dimensions for the chosen slot. Included upstream attribution and license.
- The public Hugging Face Space is a separate Next.js application with provider credentials and no documented external generation API. Its free anonymous fictional sample failed story prediction twice and did not produce artwork. The source adaptation uses Kissa's existing authorized Workers AI renderer; no paid service or production deployment was added.
- Browser verified both swipe directions, navigation bounds, complete three-page A5 PDF export and QR decoding with existing test illustrations. A fresh sample with the adapted renderer is evaluated separately.

- A fresh five-request FLUX custom-renderer sample (one neutral character sheet and four images) succeeded using Comic Factory's adapted aspect-ratio layout: 1024×768, 768×1024, 768×1024, 1024×768. Visually reviewed all four events. Character appearance is broadly consistent, although some frames omit the narrator's glasses. The final browser-generated PDF contains three A5 pages, and its local listening QR decodes. The sample uses actual custom-renderer images, not outputs of the failed hosted Space.

## Actual Comic Factory SDXL integration

- Confirmed the original hosted Space maintainer discontinued the free SDXL/LLM API in October 2025. The Cloudflare SDXL models were retired in November 2026.
- Added a private Gradio ZeroGPU service using SDXL 1.0 base, original Comic Factory render settings (30 steps, guidance 9), and optional IP-Adapter reference conditioning. Added a server-only Worker adapter with validated output provider, dimensions, and media; no fallback to FLUX when the Space is configured.
- Ported the upstream panel instruction workflow to Sarvam 105B with Kissa's transcript-grounding constraints and exact captions.
- Local adapter regression tests and existing Worker checks pass. Actual ZeroGPU rendering, hardware eligibility and production deployment require the owner's Hugging Face account authorization. No paid hosting or provider added.

- Hugging Face access verified; private ZeroGPU creation was rejected with HTTP 402 because the account is under 30 days old. No paid service was created.
- The public hysts/SDXL ZeroGPU Space exposes a documented /predict endpoint running SDXL 1.0 base. Two fictional requests succeeded, including a call through Kissa's actual adapter. The builder approved original SDXL as the default for text-based stories and FLUX for explicitly consented character photos. Public SDXL requires per-generation text consent; reference photos and recordings remain outside that service.
- Public and private adapters reject invalid output and never silently change a selected provider following an error. Free GPU capacity is shared and limited; no paid quota or image limits were raised. Provider/consent regression tests, eight existing Python tests and build passed.
- Hugging Face credentials are stored only as server secrets; the Git credential hook now detects Hugging Face token patterns.

- Deployed the approved mixed-provider release to Cloudflare. Live smoke test confirmed Sarvam storyboard generation, public SDXL provider readiness, consent enforcement, image retrieval, byte-identical listening audio, existing public link availability and synthetic-draft cleanup.
- Visual inspection of the initial live SDXL artwork showed the provider's output did not match the scene. Corrected prompt construction to put the approved action first, preserve short CLIP prompts, and use both SDXL text encoders for character and art guidance. A further actual SDXL preview depicted the two friends sharing tea at a railway station. Exact clothing and face consistency still require review, especially for text-only profiles.

- Deployed scene-first prompt correction as Cloudflare version e0c194a5-8952-4e3b-a35f-a4c671437d95. Existing secrets preserved.

- Final production smoke test on the corrected deployment returned a real SDXL image (1024×1024 WebP, 79,392 bytes) depicting the specified two-person railway-station scene. The final Sarvam storyboard call used its reviewable transcript fallback; an earlier live smoke test succeeded with Sarvam-generated storyboard status. Public site and pre-existing listening sample returned HTTP 200, and the test draft was removed. Text-only SDXL character wardrobe and colors may still vary.
- Exact provided Hugging Face token verified absent from every staged file and built public frontend asset. No credential is in the repository.

## Final release hardening

- Capture now enforces remaining five-minute total recording duration at the PCM sample boundary and by wall-clock timeout. Start controls account for prior recordings and pending uploads. Permanently rejected local clips no longer block transcript or storyboard actions and can be downloaded before explicitly discarding.
- Server detects near-silent PCM and preserves the uploaded original bytes without making a Saaras call. Confirmed upstream rejections before inference refund reservations with bounded rejection rate and cooldown; ambiguous failures keep reservations since charges cannot be inferred. Existing total and daily limits remain unchanged.
- Sarvam uses documented v2 structured completion with reasoning disabled. Valid scene notes map to exact source excerpt IDs, missing entries become reviewable transcript-backed panels, and title language is checked. The first follow-up appears automatically after saved transcript readiness and text is independent of optional audio.
- SDXL carries a shared story seed and both text encoder prompts include explicit approved cast traits; redraw varies the seed. The photo path retains the FLUX shared character reference sheet. Generated character identity remains subject to review, rather than guaranteed by text-only prompting.
- Turnstile client and Siteverify server guard are implemented, including same-host/action validation, fail-closed configuration and one-request token usage. Both existing Cloudflare API keys returned HTTP 403 for widget creation. Production widget credentials remain pending. Independent ten-creations-per-network-per-day guard is active after deployment; it stores a daily salted hash instead of raw addresses.
- Local tests passed for capture truncation and cleanup, server recording ceiling, silence handling, refundable quota idempotency, storyboard fallback, Turnstile verification and network creation cap; existing Worker/renderer tests, all eight Python regressions and frontend build passed.
- Synthetic live Sarvam call returned three exact-source panels and an English follow-up through v2. Deployed independent hardening as Cloudflare version eafba08d-b06c-4e66-bd66-9eb24c163608; production home, health and config HTTP 200. Production Turnstile is explicitly disabled pending credentials. Browser automation stopped due unavailable Windows browser URL-policy support; live API review continued.

- Full production provider smoke test passed on the hardening deployment: actual Saaras speech transcription, Sarvam v2 question and grounded storyboard, Bulbul WAV, SDXL generation, Hindi translation, owner isolation, original recording playback, share revocation and test deletion.
- A separate production test used consented synthetic reference crops with FLUX and generated two actual story panels. Visual inspection confirmed broadly consistent glasses, braid, skin and clothing across the station and train-window scenes. The original silent clip bypassed Saaras and was retained; the synthetic test story and its media were deleted.
- Production home and health returned HTTP 200, existing published family sample retained its Hindi translation and original WAV. API checks confirmed the Turnstile widget is not enabled until credentials are installed. Physical phone microphone/QR scanning and browser-level verification of the final deployment remain pending.

- Enabled mandatory production Turnstile verification using encrypted Worker secrets, deployed as Cloudflare version 13195346-8780-4a0e-a415-5b499ee65b2e. Live configuration confirms enforcement; missing and invalid tokens return HTTP 403.
- Verified the real production browser widget displays Success, consent enables Save and continue, and a verified request opens the recording screen with the five-minute allowance. Deleted the empty synthetic draft and confirmed the library returned to its empty state. Existing public listening page and original WAV still return HTTP 200.
- Frontend production build and release-hardening regressions passed. Credential scanning now detects Turnstile key patterns; local environment and deployed secrets remain outside Git. Physical phone recording and printed QR scanning remain pending.

## Remaining-issue audit and remediation

- Added story-lock release/reacquire around slow model calls, fresh-state merge and stale-context rejection; regression test verifies that same-story reads and transcript edits proceed while a synthetic question call waits. Uploads now proceed independently of transcription. Partial text can generate questions, with retry/manual save guidance before complete storyboard approval.
- Explicit question association preserves later main-story recordings. Unsaved transcripts and storyboard edits recover within the browser session; generation waits for saved transcript changes, validated unapproved boards can be saved, and stale storyboard drafts can be downloaded. Approved character/setting and photo changes require confirmation while preserving earlier published voice links.
- Added full single-range WAV responses (206, 416 and HEAD), 48-hour cleanup for completely empty drafts, and one previous illustration per panel with reversible restore without extra model use. Local regression tests cover audio byte counts, expired draft retention, restoration and QR stability.
- Localized new controls and API errors in Hindi. Recolored the hero's people, clothing and scenery to natural tones while retaining Kissa's orange accents. Switched public hero/scrapbook files from 4,041,727 bytes of PNGs to 693,908 bytes of WebP assets (83% smaller).
- Added fixed-size A5 and legacy A4 PDF export with undistorted original artwork fitting, 600px voice QR and Unicode selectable text. Browser fixture tests exported and decoded a three-page A5 Hindi book; PDF extraction confirmed selectable title and captions, and a visual check confirmed no blank/cut pages. This uses synthetic fixtures and existing fictional artwork, not new production AI calls.
- Updated Vite to 7.3.8, FastAPI to 0.168.5, Starlette to 1.11.2 and python-dotenv to 1.2.5. Both npm and pip-audit reported no known vulnerabilities. Added GitHub Actions, browser suite, MIT license and upstream font notice; removed the unused Supabase schema and updated production architecture and setup instructions.
- Concurrent authentication/security updates in the same workspace introduced CSRF sessions, collection recovery and encrypted QR tokens. Browser tests were adapted to those interfaces, and the combined Worker suite and eleven Python tests passed. The new shared encryption secret must be configured before the combined release is deployed. Existing global provider limits were unchanged.
- Fresh live provider generation, physical-phone microphone, iPhone audio playback and physical printed QR checks are still pending for the new release. Production deployment remains unchanged pending release authorization and secret configuration.
- Re-ran the Worker fixture suites, eleven Python tests, Hindi PDF extraction, production frontend build and npm audit. An isolated Wrangler instance with temporary SQLite storage and a test-only QR encryption setting passed the synthetic end-to-end flow. The HTTP smoke test now also checks exact WAV bytes, partial playback and preserved QR access after a transcript edit. This run made no live AI calls or production writes.
- Deployed the release to Cloudflare as version `058b1310-47b3-41f2-95f2-83f536382445`. Verified the dedicated public SDXL credential and QR encryption secret as hidden Worker bindings. Homepage, health, Turnstile configuration, and the existing published sample passed live checks, including Hindi content and HTTP 206 for original WAV audio. The automated live creation run stopped at Turnstile before creating a test draft. Fresh production illustration and PDF export still need a verified browser session.

## Kissa Labs preview

- Added `/labs` and separate Worker routes for consented Document AI page extraction, Dictate previews, and guided Voice Agent sessions. Document AI accepts one JPEG or PNG page. Labs previews are separate from saved memories. Provider access is disabled by default and uses separate request limits when enabled.
- Worker fixture suites, four browser tests, eleven Python tests, production build, npm audit and Wrangler dry run passed. The tests used fixtures and spent no Sarvam credits. The Voice Agent workspace configuration and live provider verification are pending. Labs has not been deployed.
- Ran two live provider tests through an isolated local Worker. Dictate returned finished text for a fictional six-second clip with no degraded response. Document AI completed a single-page PNG job and returned the expected heading and body. A committed Voice Agent and its workspace configuration are still required for the third live test.
- Deployed Document AI and Dictate to Cloudflare Worker version `2873e46f-cad8-4687-9149-25040420e698`. Re-ran all seven Worker test scripts, four Chrome browser tests, eleven Python tests, frontend production build, npm audit and Wrangler dry run successfully. Production home, Labs, health and Labs configuration returned HTTP 200 with media enabled and Voice Agent unconfigured. Unauthenticated Labs media and voice requests returned HTTP 403. No additional live provider calls were made during deployment verification.

## Kissa Story Guide

- Configured and committed the Sarvam agent with English and automatic language switching, grounding instructions, translated greeting and a one-minute maximum call length. Added consent enforcement to the signed WebSocket proxy and a direct Labs navigation link.
- Verified a live two-way voice conversation through the local Worker and bundled Web SDK using synthetic 16 kHz PCM audio. Sarvam produced greeting audio, transcribed the fictional Pune railway station memory, asked relevant follow-up questions and the SDK closed the session successfully. Physical microphone testing remains unverified.
- Patched the browser SDK to avoid logging temporary signed session URLs, handle WebSocket errors and wait for server acknowledgement or greeting audio before reporting a connection. All five Chrome UI regression tests, Labs, authentication and release hardening tests, production build and npm audit passed.
- Deployed Worker version `47ddfb8e-3573-4c9b-bfc1-57a706e4c6d1`. Production Labs configuration confirms both media tools and Voice Agent are available. The production socket CSP, authenticated signed session and unauthenticated rejection were checked. The API key is stored in Cloudflare Secrets and the ignored local environment file.

## Repository maintenance review

- Checked tracked files for exact duplicates. Extracted shared Worker test fixtures so importing them no longer re-runs the comic regression suite. Removed an unused test variable.
- Restricted the Labs voice proxy to the configured agent path and rejected missing media credentials before reserving request quota. Extended the Labs fixture tests for those cases.
- Updated the Cloudflare smoke script for protected deployments and explicit live testing, and corrected outdated storage, comic format and test instructions in the project documentation.
- Seven Worker fixture scripts, five browser tests, eleven Python tests, the A5 PDF check, offline local Cloudflare smoke flow, frontend build and both dependency audits passed. The review used no additional AI provider calls.
- Deployed maintenance Worker version `6c492d6b-2b4a-4395-a804-b5017d7d9433` after repeating all regression suites and credential checks. Production homepage, start, memories, Labs, help and configuration endpoints returned HTTP 200. Verified Turnstile stays enabled, invalid agent paths and missing consent are rejected, the authenticated agent can obtain a signed session, and the published demo QR still plays original audio with HTTP byte ranges. No new comic or voice conversation was generated during this deployment check.
