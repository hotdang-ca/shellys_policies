# Coding Standards

Judgement-call standards enforced during code review. Mechanical formatting, lint, and type rules are enforced automatically by `make check` (`ruff`, `mypy --strict`, `biome`, `tsc`).

## Domain Vocabulary

- Use canonical terms from `GLOSSARY.md` (**Policy Document**, **Policy Passage**, **Citation**) in UI copy, API field names, and domain-level test names.
- Replace avoided synonyms (`PDF`, `doc`, `file`, `source`, `link`, `chunk`, `snippet`) with the canonical term whenever referring to domain concepts. Low-level library variables (`pdf_path`, `pymupdf` handles) are acceptable.

## Backend (FastAPI & Python)

- Define typed Pydantic models for FastAPI request and response payloads rather than returning ad-hoc `dict` literals inside `JSONResponse`.
- Keep `Settings` in `backend/app/config.py` scoped to fields actively read by the codebase; add new settings only when the ticket that consumes them lands.
- Isolate external providers (Qdrant, Gemini) behind minimal `Protocol` interfaces so tests exercise the real FastAPI ASGI app with `QdrantClient(":memory:")` and deterministic fakes.

## Frontend (React & TypeScript)

- Classify HTTP error responses explicitly by payload shape and status code; never let unexpected 5xx JSON fall through into a healthy or partially-connected UI state.
- Test rendered components at the DOM and `fetch` network boundary via Vitest + React Testing Library rather than asserting internal hook state.
- Route `fetch` test stubs by request URL path rather than positional `mockResolvedValueOnce` chains so adding background endpoints does not break unrelated tests.
- Target current evergreen browsers (Chrome, Firefox, Safari); skip custom CSS/JS fallbacks for web platform features already supported across them.
