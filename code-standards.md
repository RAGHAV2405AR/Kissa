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
- Metadata in Postgres, media in Storage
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
- `supabase/` - schema SQL
- `context/` - these documents

## Testing
- `pytest` for the verbatim check and storyboard schema
- Everything else: manual run of the core flow each evening
