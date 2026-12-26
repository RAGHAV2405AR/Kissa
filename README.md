# Kissa

**Good times. Great stories.**

**[Open Kissa](https://kissa.raghav-sunday-dev.workers.dev/)**

Kissa is a platform for friends and family to preserve their shared memories as illustrated comics that can be read, heard and treasured.

## The idea

Some of our best memories live in conversations: college days, road trips, spontaneous adventures and stories shared over chai. Kissa helps people capture those moments and turn them into personal keepsakes.

## What Kissa does

- Help users recall memories through illustrated story prompts.
- Capture conversations in English, Hindi and Hinglish.
- Ask personalized follow-up questions to uncover meaningful details.
- Transform approved memories into multi-panel, illustrated A5 comic books with swipe navigation and translated reading options.
- Create printable keepsakes with QR codes that play the original storyteller's voice.

## Powered by Sarvam AI

Kissa integrates Saaras V4 in its recording workflow, Sarvam 105B for
conversational assistance and storyboards, Bulbul for spoken prompts, and Mayura / Sarvam Translate for multilingual comics.

### 1. Saaras V4 — Speech-to-text

**Model ID:** `saaras:v4`

**Status:** Implemented and verified against the live API.

- Transcribe spoken memories and follow-up answers in English, Hindi and Hinglish.
- Process short audio clips while preserving their order and association with the original recording.
- Present a reviewable, editable transcript that becomes the source for the comic's approved captions.

### 2. Sarvam 105B — Conversational intelligence and storyboarding

**Model ID:** `sarvam-105b`

**Status:** Implemented in Part 3 and verified with live synthetic-data requests.

- Understand the storyteller's approved transcript and ask relevant follow-up questions about people, places, events and emotions.
- Propose one unified illustration, a representative caption and a title for each story.
- Work with exact narration excerpts selected and verified by Kissa from the saved transcript.
- Bring the reviewed story into a dedicated comic-book creation screen.

Kissa validates caption references against the approved transcript and requires the storyteller's approval before rendering the comic.

### 3. Bulbul V4 Flash — Text-to-speech

**Model ID:** `bulbul:v4-flash`

**Status:** Implemented in Part 3 and verified with live English and Hindi speech.

- Read personalized follow-up questions aloud in the storyteller's language.
- Support a conversational, voice-first experience that makes it easier to continue sharing a memory.
- Guide users through spoken interaction during the storytelling session.

### 4. Mayura / Sarvam Translate — Multilingual comic reading

**Models:** `mayura:v1` and `sarvam-translate:v1`

**Status:** Implemented and verified with live Hindi translation of a synthetic comic.

- Translate the approved title and caption into a preferred reading language.
- Offer English and 22 scheduled Indian target languages through the model pair.
- Preserve the approved text and original voice, including on the listening page and translated PDF.

The finished keepsake's QR code plays the original recorded voice of the storyteller.

## Comic generation

Kissa adapts the Apache-licensed AI Comic Factory panel workflow and uses its original SDXL 1.0 base model through the public Hugging Face SDXL Space for text-character stories. The hosted AI Comic Factory's own free inference service was discontinued. The original provider settings and scene-first prompts are used with Sarvam-generated, transcript-grounded storyboards. Explicitly consented photo-based stories use FLUX.2 Klein 4B through Cloudflare Workers AI for image-reference support.

SDXL uses a shared free ZeroGPU allowance, so availability is limited. Before SDXL generation, Kissa asks permission to send the approved visual story text to the public inference service. It never sends reference photos or original audio to that endpoint.

Together, these integrations support the flow from spoken memory to editable transcript, personalized follow-up conversation, approved storyboard and illustrated keepsake.

## Hackathon

Built by **Raghav Bhardwaj** for the **Call Family More** track of the Sarvam AI Year-End Hackathon 2026. The project serves friends and family equally.

The public website is deployed on Cloudflare Workers, with persistent cloud storage. An illustrated, printable keepsake gives friends and family a reason to revisit a conversation and make another call.

## Try a sample memory

[The Steel Pot Sunday](https://kissa.raghav-sunday-dev.workers.dev/listen/3ade75025e4948d7ac3d214fc3d931e9cba575c39c7a4238af6489fe10fe0cd5) is a fictional, consented demo using synthetic recordings processed through the live Kissa pipeline. [Read it in Hindi](https://kissa.raghav-sunday-dev.workers.dev/listen/3ade75025e4948d7ac3d214fc3d931e9cba575c39c7a4238af6489fe10fe0cd5?language=hi-IN). Both versions play the same original demo recordings.

## How to use Kissa

1. Open Kissa and select **Start a memory** or a story prompt.
2. Get the storyteller's consent, record a memory, and review the transcript.
3. Answer or skip the follow-up questions, then create and approve the storyboard.
4. Generate the comic illustration and optionally translate its title and caption.
5. Create a listening QR with consent and download or print the comic.

Open **My memories** in the same browser to revisit or delete stories. The public hackathon deployment has shared AI usage limits and a five-minute total recording limit per memory (including follow-up answers). The public deployment also enforces a daily memory-creation limit per network.
