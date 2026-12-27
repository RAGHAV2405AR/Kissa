# UI Context

## Current visual direction

Orange and warm cream editorial design based on the user's updated sketch.
Use #FF5400 for expressive branding and major headings and #F8EEE8 as the
page background. Dark text and controls anchor the layout. The hero
uses original orange ink artwork depicting friends and family with an
illustrated book, available at frontend/public/kissa-hero.webp.

## Colors

| Role | Value |
| --- | --- |
| Page background | #F8EEE8 |
| Brand accent | #FF5400 |
| Surface | #FFFAF6 |
| Text / primary action | #211B18 |
| Secondary text | #64564F |
| Border | #DCC9BE |

## Typography

Barlow Condensed 900 for oversized English display headings, Mukta
for UI copy and Devanagari. Maintain readable scale, strong hierarchy
and natural sentence case outside display headings.

## Border Radius

| Context             | Class          |
| ------------------- | -------------- |
| Buttons, chips      | `rounded-full` |
| Cards, dialogs      | `rounded-3xl`  |
| Comic panels        | `rounded-xl`   |

## Polish

- Skeleton loaders shaped like the final content (story cards,
  panels, pages); no blank screens or lone spinners
- Optimistic UI for edits, deletes and approvals, with rollback and
  a clear message on failure. Never show a recording as saved until
  the server confirms it
- No layout shifts: fixed aspect ratios for images and panels, space
  reserved for late content, fonts with close fallbacks
- Responsive, phone first: check 360px, 768px and 1280px
- Empty states with one line and one action (no stories yet, no book
  yet, microphone blocked)
- Short page transitions (about 200ms); off when the user prefers
  reduced motion

## Component Library

shadcn/ui on Tailwind, in `components/ui/`. Add through the CLI.

## Layout Patterns

- Header: orange Kissa wordmark, About us, How it works, My memories,
  and English / हिंदी language switch.
- Hero: centered typographic headline "Good times. Great stories."
  and centered introductory line "Every good story deserves to be
  remembered." and original horizontal orange illustration. Scroll action leads to
  How it works, a full-width orange section with three steps.
- Next section: "Bring your memories to pages." with one Start a memory
  action, followed by "What's your story?" recall templates.
- Template cards use vertical image and text regions, independent width
  constraints and responsive columns. Never overlap text and art.
- About us footer explains the equal focus on friends and family and
  introduces Raghav Bhardwaj, student and creator, with the Call Family
  More hackathon track. Include accessible GitHub, LinkedIn and X icon
  links opening the creator's profiles in separate tabs.
  - GitHub: https://github.com/RAGHAV2405AR
  - LinkedIn: https://www.linkedin.com/in/raghav-bhardwaj-a89013318
  - X: https://x.com/RAGHAVB24
- My memories is a private digital comic library, with each approved story
  shown as a book-cover card using its AI-generated, editable title.
  Cards open the comic studio. Unfinished recordings remain available
  in a separate collapsed Drafts section with a continue action.
- Hindi / English switch in every app header
- Order: tell, stop, questions, approve, book
- One task per screen, one main button, reachable by thumb.
  Consent and recording state are always visible; controls are at least
  44px high. Provide keyboard focus and accessible status announcements.
- Record screen: selected recall prompt, recording status and timer,
  start/stop action, upload progress and one editable transcript with one
  private audio player per start/stop recording. Technical transcription
  chunks remain internal. Save transcript is an explicit action with
  visible success feedback; retry missing transcription within that recording.
- Follow-up section: show up to three personalized questions, cached voice
  playback, inline answer start/stop recorder, live transcript and answer/skip
  controls. Display each answer's one audio player and editable transcript
  within its question card. Subtle orange line rings decorate the cream
  recording-page background without overlapping content.
- Storyboard review: display one illustration for the entire story with caption, referenced recording
  text and editable scene notes. End with "Bring your memory into your hands",
  which validates and saves approval and opens the dedicated comic-book studio.
  If AI notes
  are unavailable, explain the editable starter draft. Resume unapproved
  storyboards directly in review mode.
- Comic studio: dedicated page with a centered comic-page preview, title,
  one approved caption and illustration area.
  Keep the title and caption on a centered orange-and-cream paper layout. Show private generated artwork or the text keepsake, with generation, redraw, PDF and print controls outside the paper. Add a listening QR only after storyteller consent. The listening page opens in the same tab, with a Back to comic book link when reached from the studio. Revocation removes the QR and resets the consent control. My memories offers confirmed deletion of a comic or unfinished draft.
- Print: one A4 portrait keepsake per story with title, illustration,
  caption and QR. Print CSS hides all app controls.

## Copy

English by default, with a Hindi option, for example "Speak".
Errors say what to do next.

## Icons

Lucide React, `h-5 w-5` in buttons, always with a text label.

### Multilingual comic reading

- The comic studio includes a compact reading-language selector above the paper. Cached languages display immediately; selecting an uncached language exposes the Translate comic action. PDF and Print are available for the original or completed translation.
- The title and caption render in the selected language and are labeled as AI translations. Original voice and illustration remain available. The listening screen offers the original text plus available cached translations, and the return link preserves the chosen language.
