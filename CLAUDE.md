## Application Building Context

These files currently live at the workspace root; use that location until
the application repository is scaffolded. Read them in order before implementing
or making any architectural decision:

1. `project-overview.md` — product definition,
   goals, features, and scope
2. `architecture.md` — system structure,
   boundaries, storage model, and invariants
3. `ui-context.md` — theme, colors, typography,
   and component conventions
4. `code-standards.md` — implementation rules
   and conventions
5. `ai-workflow-rules.md` — development workflow,
   scoping rules, and delivery approach
6. `progress-tracker.md` — current phase,
   completed work, open questions, and next steps

Update `progress-tracker.md` after each
meaningful implementation change.

If implementation changes the architecture, scope, or
standards documented in the context files, update the
relevant file before continuing.

## Non-negotiables

- This repo is public. Never commit API keys, family photos,
  recordings, transcripts or generated comics.
- Never stage or push a real .env file, .env directory, service-role
  key, password, private key or access token. Only .env.example files
  with empty credential fields may be committed.
- Store credentials in an ignored backend environment file or the hosting
  provider's secret configuration. Never expose secrets in frontend code,
  logs, screenshots or documentation.
- Never invent words for a real person. See invariant 1 in
  `architecture.md`.
- Build units in the order given in
  `progress-tracker.md`, one at a time.
