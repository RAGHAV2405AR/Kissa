# AI Workflow Rules

## Approach

Spec-driven and incremental. These context files define what to
build, how, and where things stand. Do not invent behaviour.

## Scoping Rules
- Work through one daily part from `progress-tracker.md` at a time, in small independently verifiable units.
- Small, verifiable increments
- Do not combine unrelated system boundaries in one step

## When to Split Work

Split a step if it combines:
- UI changes and a new external API integration
- Multiple unrelated API routes
- Behaviour not defined in the context files

If it cannot be verified end to end quickly, split it.

## Handling Missing Requirements
- Add it to Open Questions in `progress-tracker.md`
- Resolve it in the relevant file before implementing

## Protected Files
- `components/ui/*`
- Third-party library internals

## Keeping Docs in Sync

Update the relevant file when architecture, storage, conventions or
scope change.

## Before Moving to the Next Unit
1. The unit works end to end within its scope
2. No invariant in `architecture.md` is violated
3. `progress-tracker.md` is updated
4. Run the checks applicable to the changed code; run `npm run build`
   once the frontend exists.
5. Update the tracker with checks actually run and any missing external
   configuration. Commit verified work locally and push at least one
   meaningful commit daily to the designated public hackathon repository
   once its remote is configured. Record the commit hash in the tracker.
