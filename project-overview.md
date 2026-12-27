# Kissa

## Overview

Kissa turns spoken memories shared with friends and family into a comic book
you can hear. Someone tells a story in English, Hindi or Hinglish, answers a
few spoken follow-ups, optionally adds consented photos of the people in it, and gets a
printable book. A QR code plays the story in the teller's real voice.
Built for the Sarvam Year-End Hackathon (Dec 25-30, 2026), track:
Call Family More. The hackathon track is a submission category; the product serves friends and family equally.

"The teller" means whoever is speaking: a friend, classmate, teammate, parent, grandparent,
sibling or other loved one. Never hardcode a relationship in UI or prompts.

## Product direction

Kissa gives people a reason to reconnect with friends and family every week: ask
one meaningful question, listen together, and preserve one memory as a
shareable, illustrated keepsake. The original voice is the centerpiece.
The first use must feel rewarding and naturally lead to the next call.

- Home has one Start a memory button and a What's your story? section with illustrated memory templates. Each template opens a relevant prompt to help recall a real event. Users can also start freely.
- Initial templates: A trip to remember, The college days, A moment that made you laugh. Offer additional relationship-neutral prompts over time.
- After the call, record a memory with the teller's explicit consent.
  Kissa does not intercept or automatically record phone calls.
- The finished story transitions directly into a dedicated comic-book creation screen.
- A private keepsake link enables listening together later.

## Goals

1. One real memory goes from the end of recording to a printed
   page in under 10 minutes.
2. People across the story panels are recognizable through
   consistent illustrated features, clothing, and approved reference photos.
3. All narration is the speaker's own words.
4. Use Sarvam for speech-to-text, chat, text-to-speech and translation, plus Document AI, Dictate and Voice Agents in Kissa Labs.

## Core User Flow

The app is Kissa; the story collection is available under "My memories".
Flow: Start a memory or select a template, tell, stop, follow-up questions, approve, book.
Stories are saved, and a month's stories can become one book.

1. A person creates a story, for family or friends, and the teller
   speaks into the phone.
2. The teller gives consent, taps record and tells the memory.
3. Kissa asks up to 3 follow-ups aloud; the teller answers or skips each.
4. Kissa proposes up to eight grounded panels per story. Sarvam 105B helps choose exact transcript excerpts and describe their scenes; the teller reviews the storyboard and selects "Bring your memory into your hands" to open the comic-book creation screen.
5. Add one photo of each main person (optional).
6. Kissa draws the approved story panels, using character details and consented references when supplied.
7. Print the book (or saves as PDF); scanning the QR opens
   a listening page with the teller's voice.

## Features

### My memories and monthly book (monthly compilation is a stretch goal)
- Every story is saved and listed by month recorded
- "Make this month's book" combines that month's approved stories,
  ordered by when the events happened (year or age), not when
  recorded; the order can be changed by hand
- Kissa asks "when was this?"; an unknown date is placed by hand

### Language
- Hindi / English switch for the app's own text
- Story captions stay in the speaker's own words

### Telling
- Recording with automatic cuts at pauses
- Transcript shown in large text, editable
- Follow-up questions spoken aloud

### Comic
- One A5 comic book per story with a cover, story panels, approved captions and QR code. Legacy single-panel stories remain readable.
- Storyboard approval before any image is drawn
- Redraw a single panel
- Speech bubbles and captions drawn by the app, not the image model

### Keepsake
- A5 print layout
- QR code to a listening page

## Scope

### In Scope
- English, Hindi and Hinglish
- Family and friends stories, one teller each, many stories, one short book each
- Story library; monthly book is a stretch goal after the core flow passes
- Hindi / English switch
- Phone browser for recording, any browser for printing

### Future Scope

Not part of the hackathon build.

- Accounts and login
- Several people adding to the same story (group mode)
- Animation, video, voice cloning
- Family trees, payments
- Automatic month-end release

## Success Criteria

1. A Hindi recording within the five-minute total memory limit produces an editable transcript.
2. Every narration caption is an exact slice of that transcript.
3. A multi-page story keepsake prints on A5 with readable Devanagari.
4. The QR code plays the original audio on a second phone.
5. At least one friend-centered story and one family-centered story have completed the flow into the comic-book creation screen.
6. The approved comic draft survives a reload, and QR playback works without edit access.
7. If art generation fails, the approved story can still be printed with a designed text-and-photo layout.
