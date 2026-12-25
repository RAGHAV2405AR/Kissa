# UI Context

## Current visual direction

Orange and warm cream editorial design based on the user's updated sketch.
Use #FF5400 for expressive branding and major headings and #F8EEE8 as the
page background. Dark text and controls anchor the layout. The hero
uses original orange ink artwork depicting friends and family with an
illustrated book, available at frontend/public/kissa-hero.png.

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
- My memories remains the private library of saved memories.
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
  playback, answer recording guidance and answer/skip controls.
- Storyboard review: display 4–6 panels (fewer for very short memories) with caption, referenced recording
  text and editable scene notes. Include next conversation question and date;
  offer one explicit approve action and a saved approval state. If AI notes
  are unavailable, explain the editable starter draft. Resume unapproved
  storyboards directly in review mode.
- Storyboard: vertical list of panel cards, edit in place
- Print: A4 portrait, one book page per sheet: cover, two story pages
  of 2-3 panels with varied sizes, back page with QR. 3px ink
  borders. Print CSS hides all app controls.

## Copy

English by default, with a Hindi option, for example "Speak".
Errors say what to do next.

## Icons

Lucide React, `h-5 w-5` in buttons, always with a text label.
