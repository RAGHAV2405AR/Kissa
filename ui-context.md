# UI Context

## Approved visual direction

Bright, social and scrapbook-inspired. Use a near-white page, bold rounded
dark typography, hot pink Kissa branding, black pill-shaped primary
actions, and pink, lavender and yellow paper accents. Realistic candid
photographs of friends and family sit alongside illustrated comic art,
torn paper, tape and subtle hand-drawn marks. Both groups receive equal
prominence in imagery, copy and examples.

Approved mockup: [kissa-approved-ui.png](kissa-approved-ui.png).
The written navigation below supersedes the extra Memories label in the
mockup. The mockup is a visual reference; implement accessible controls
and separate responsive assets.

## Colors

| Role | CSS variable | Value |
| --- | --- | --- |
| Page background | `--bg-base` | `#FAF8F8` |
| Surface | `--bg-surface` | `#FFFFFF` |
| Primary text | `--text-primary` | `#181419` |
| Muted text | `--text-muted` | `#625C63` |
| Primary action | `--accent-primary` | `#181419` |
| Branding | `--accent-ink` | `#E92377` |
| Pink | `--block-pink` | `#F8A5C9` |
| Lavender | `--block-lavender` | `#D0B4F9` |
| Yellow | `--block-yellow` | `#FFDA69` |
| Border | `--border-default` | `#E8DCD4` |
| Error | `--state-error` | `#A32620` |
| Success | `--state-success` | `#1F6B45` |

## Typography

Use a heavy rounded display typeface (Baloo 2, 800) and a clean readable
UI face (Mukta, 400–700), with Devanagari support. Body text is at least
18px; small labels at least 15px. Use strong hierarchy and natural sentence case.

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

- Header: pink Kissa wordmark on the left; How it works, My memories,
  English / हिंदी on the right. No duplicate Memories link or New memory button.
- Home hero: left-aligned headline "Good times. Great stories." and copy
  "Turn conversations with friends and loved ones into comics you can hear."
  One prominent dark pill button, "Start a memory". On the right, a
  photographic scrapbook collage with friends, family, a comic and voice
  waveform. Use a stacked layout on mobile.
- Below hero: "What's your story?" with subtitle "Pick a prompt to bring a
  memory back." Three illustrated, clickable template cards with arrows:
  A trip to remember, The college days, A moment that made you laugh.
  Each opens a matching recall prompt, then the normal recording flow.
  Cards represent templates and carry no saved-story dates.
- My memories: private library for actual saved stories; show next planned
  conversation after a story is finished. How it works explains record,
  approve and share. Keep both routes accessible on small screens.
- Hindi / English switch in every app header
- Order: tell, stop, questions, approve, book
- One task per screen, one main button, reachable by thumb.
  Consent and recording state are always visible; controls are at least
  44px high. Provide keyboard focus and accessible status announcements.
- Record screen: large round button, live transcript above it
- Storyboard: vertical list of panel cards, edit in place
- Print: A4 portrait, one book page per sheet: cover, two story pages
  of 2-3 panels with varied sizes, back page with QR. 3px ink
  borders. Print CSS hides all app controls.

## Copy

English by default, with a Hindi option, for example "Speak".
Errors say what to do next.

## Icons

Lucide React, `h-5 w-5` in buttons, always with a text label.
