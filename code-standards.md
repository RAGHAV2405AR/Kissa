# Code Standards

## General
- Small, single-purpose modules
- Fix root causes; no layered workarounds
- Five-day build: choose the simple option and note it

## Python (backend)
- Python 3.11+, type hints on all functions
- Pydantic validates all external input, including model output
- Dependencies pinned in `requirements.txt`

## JavaScript (frontend)
- Plain JavaScript, ES modules, function components
- JSDoc comments on shared functions
- Check API responses before using them

## Styling
- Color tokens only, no hex values in components
- Radius scale from `ui-context.md`

## API Routes
- Validate, then check the edit cookie, then act
- Respond `{ "ok": true, "data": ... }` or `{ "ok": false, "error": ... }`
- On model or network failure: one retry, then a clear error

## Data and Storage
- Production metadata and media use a SQLite-backed Cloudflare Durable Object. The separate Python reference backend uses local SQLite and media storage.
- Save each clip as soon as it is recorded, so nothing is lost

## Credentials

- Read secrets from backend environment variables or hosting secret settings.
- Keep actual .env files and .env directories ignored; .env.example is
  versioned with empty credential fields only.
- Review staged content and run the secret check before committing or pushing.
- Never log, print or include actual API key values in error messages.

## File Organization
- `frontend/` - React app
- `backend/` - FastAPI app and tests
- `cloudflare/` - production Worker, Durable Object and model adapters
- `scripts/` - fixture checks and opt-in live verification
- Project documentation is in the repository root.

## Testing
- Run the Worker fixture suites, Python `unittest` suite, Playwright tests and PDF check through the commands in the README and CI workflow.
- Live provider checks are opt-in because they consume credits.
