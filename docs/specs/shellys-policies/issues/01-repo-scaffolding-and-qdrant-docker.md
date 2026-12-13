# 01 — Repo Scaffolding, Docker Compose & Qdrant Setup

Status: ready-for-agent
Category: enhancement

## Goal

Stand up the runnable project skeleton so both backend (`backend/`), frontend (`frontend/`), and local **Qdrant** start cleanly with zero manual glue.

## Scope

- Initialize git repository (if not already initialized) and add a clean `.gitignore` (Python, Node, `.env`, local caches; do **not** ignore `data/policies/` or `docs/specs/`).
- Create `docker-compose.yml` running Qdrant (`qdrant/qdrant:latest`) with a persistent local volume and healthcheck.
- Create `.env.example` documenting all environment variables from [spec.md](../spec.md).
- Scaffold `backend/` with `uv` (`pyproject.toml`, Python 3.12+), FastAPI app (`app/main.py`), typed settings (`pydantic-settings`), CORS for local Vite dev server, and `GET /api/health` (checks FastAPI + Qdrant connectivity).
- Scaffold `frontend/` with Vite + React + TypeScript + Tailwind CSS, configured with a dev proxy (`/api` -> FastAPI) and a minimal landing shell confirming backend health.
- Create `data/policies/.gitkeep` ready for sanitized **Policy Document** PDFs.

## Acceptance Criteria

- [ ] `docker compose up -d qdrant` starts Qdrant cleanly on port `6333`.
- [ ] `cd backend && uv run uvicorn app.main:app --reload` serves `GET /api/health` returning `{ "status": "ok", "qdrant": "connected" }`.
- [ ] `cd frontend && npm run dev` renders the app and displays the backend health check.
- [ ] `.env.example` lists all required and optional variables with sensible local defaults.
