# Shelly's Policies

Shelly's Policies is a retrieval-augmented generation (RAG) chat application for querying workplace policies at Shelly's Indigenous Bistro. Staff can ask natural-language questions across multiple PDF Policy Documents and receive streamed, grounded answers backed by inline Citations and verifiable Policy Passages.

This repository is built as a portfolio demonstration of scalable vector-database RAG engineering, structured domain modeling, and incremental delivery.

## Overview

Workplace policies are often spread across multiple handbooks and operational PDFs. Shelly's Policies indexes those documents into a dedicated vector database and pairs hybrid retrieval with strict LLM grounding rules:

- **Grounded answers with inline Citations:** Factual claims are tied to numbered Citations (`[1]`, `[2]`) that expand to show the Policy Document title, section heading, page number, exact Policy Passage, and a link to open the underlying Policy Document.
- **Multi-turn conversation & filtering:** Follow-up questions are contextualized into standalone search queries before retrieval, chat history persists in browser `localStorage`, and staff can scope queries to one or more specific Policy Documents.
- **Explicit refusal:** If the indexed Policy Documents do not answer a question, the assistant states so rather than fabricating policy guidance.
- **Conflict flagging:** If two Policy Documents contradict each other on a rule (such as the intentional 14-day vs. 21-day planned time-off notice discrepancy in the synthetic sample policies), the assistant cites both Policy Passages and flags the discrepancy for management review.
- **Unified Policy Document management:** Both a CLI ingestion command and an in-app Policy Manager drawer share the same idempotent ingestion pipeline (list, upload, delete, and re-index).
- **Safe public demo mode:** An optional `READ_ONLY_MODE` flag locks Policy Document mutations in public deployments unless unlocked in-browser with an `ADMIN_PASSCODE`.

## Engineering Highlights

- **Hybrid Retrieval + Metadata Filtering:** Combines Google Gemini dense embeddings with local `fastembed` BM25 sparse vectors fused via Qdrant Reciprocal Rank Fusion (RRF), with Qdrant payload filtering by Policy Document.
- **Resilient API Integration:** Batches document embeddings (100 Policy Passages per call) and handles `429 RESOURCE_EXHAUSTED` rate limits by respecting Gemini's server-provided `retryDelay` with bounded exponential backoff fallback, while failing fast on non-retryable `4xx` errors.
- **Offline, Seam-Isolated Test Suite:** 69 automated tests (46 backend `pytest`, 23 frontend `vitest`) exercise the real FastAPI ASGI app, PyMuPDF parsing, `fastembed` BM25 encoding, and `QdrantClient(":memory:")` while substituting only the Gemini `Protocol` seam—verified with `ruff`, `mypy --strict`, `biome`, and `tsc`.
- **Reproducible RAG Evaluation:** Ships a 14-question golden dataset (`eval/golden_dataset.json`) and threshold-enforced CLI harness (`python -m app.eval_rag`) measuring retrieval hit-rate, expected Policy Document Citation accuracy, and unanswerable refusal accuracy.
- **Defense-in-Depth Public Demo Mode:** Read-only enforcement lives on the FastAPI mutation endpoints (constant-time passcode verification, fail-closed when unconfigured) rather than relying on client-side UI hiding alone.

## Quick Start (Under 5 Minutes)

### Prerequisites

- Docker and Docker Compose (for local Qdrant)
- Python 3.12+ and [`uv`](https://docs.astral.sh/uv/)
- Node.js 20+ and `npm`
- A Google Gemini API key (`GEMINI_API_KEY`)

### 1. Configure Environment

```bash
cp .env.example .env
```

Open `.env` and set `GEMINI_API_KEY` to your Google Gemini API key. By default, `POLICIES_DIR` points to `../data/sample_policies`, which contains four committed synthetic Policy Documents for Shelly's Indigenous Bistro.

### 2. Start Qdrant

```bash
docker compose up -d
```

Qdrant exposes its HTTP API at `http://localhost:6333` and persists data to `./qdrant_storage`.

### 3. Install Backend Dependencies & Ingest Policy Documents

```bash
cd backend
uv sync
uv run python -m app.ingest
```

Ingestion parses each Policy Document into section-aware Policy Passages, generates Gemini dense embeddings and local `fastembed` BM25 sparse vectors, and upserts them idempotently into Qdrant.

### 4. Start the Backend Server

From `backend/`:

```bash
uv run uvicorn app.main:app --reload --port 8000
```

### 5. Start the Frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. The Vite dev server proxies `/api` requests to `http://localhost:8000`, and the header status indicator confirms live connectivity to both FastAPI and Qdrant.

## Environment Configuration

All settings are loaded from `.env` at the repository root (see `.env.example`):

| Variable | Default | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | *(required)* | Google Gemini API key for dense embeddings, query rewrite, and chat generation. |
| `GEMINI_CHAT_MODEL` | `gemini-2.5-flash` | Gemini model used for grounded chat generation and multi-turn query rewrite. |
| `GEMINI_EMBEDDING_MODEL` | `gemini-embedding-001` | Gemini model used for dense Policy Passage and query embeddings. |
| `QDRANT_URL` | `http://localhost:6333` | Qdrant HTTP endpoint (local Docker Compose or Qdrant Cloud URL). |
| `QDRANT_API_KEY` | *(empty)* | Optional API key when connecting to Qdrant Cloud. |
| `POLICIES_DIR` | `../data/sample_policies` | Directory containing Policy Documents (relative to `backend/` or absolute). |
| `READ_ONLY_MODE` | `false` | When `true`, blocks Policy Manager mutation endpoints unless unlocked with `ADMIN_PASSCODE`. |
| `ADMIN_PASSCODE` | *(empty)* | Passcode required in the `X-Admin-Passcode` header when `READ_ONLY_MODE=true`. |

## CLI Commands

### Ingest Policy Documents

Index all Policy Documents in `POLICIES_DIR` (re-running is idempotent and produces zero duplicate Policy Passages):

```bash
cd backend
uv run python -m app.ingest
```

Ingest a single Policy Document or override the policy directory:

```bash
cd backend
uv run python -m app.ingest --document ../data/sample_policies/01_employee_handbook.pdf
uv run python -m app.ingest --policies-dir ../data/policies
```

Regenerate the synthetic sample Policy Documents if needed:

```bash
cd backend
uv run python scripts/generate_sample_policies.py
```

### Run the RAG Evaluation Harness

The evaluation harness runs the golden Q&A dataset in `eval/golden_dataset.json` (14 questions against the committed synthetic Policy Documents, covering straightforward lookups, exact-term hybrid queries, the intentional time-off conflict, and 3 unanswerable refusal cases) against the live retrieval and generation pipeline:

```bash
cd backend
uv run python -m app.eval_rag
```

The command prints per-case results and a summary table reporting:

- **Retrieval Hit-Rate:** Percentage of answerable questions where every expected Policy Document appears in the retrieved Citations.
- **Citation Accuracy:** Percentage of answerable questions where the generated answer cites every expected Policy Document via valid inline `[n]` Citations.
- **Refusal Accuracy:** Percentage of unanswerable questions where the assistant explicitly refuses instead of fabricating policy guidance.

Override the dataset path or minimum pass thresholds (the command exits non-zero if any threshold is not met):

```bash
cd backend
uv run python -m app.eval_rag \
  --dataset ../eval/golden_dataset.json \
  --min-retrieval-hit-rate 0.85 \
  --min-citation-accuracy 0.80 \
  --min-refusal-accuracy 0.90
```

Example summary output format:

```text
Summary Metrics
------------------------------------------------------------------------
Metric                     Score                Threshold    Status
------------------------------------------------------------------------
Retrieval Hit-Rate         100.0% (11/11)       >=  80.0%    PASS
Citation Accuracy          100.0% (11/11)       >=  80.0%    PASS
Refusal Accuracy           100.0% (3/3)         >=  80.0%    PASS
------------------------------------------------------------------------
Overall: PASS
```

## Read-Only Demo Mode & Admin Passcode

For public deployments, enable read-only mode in `.env`:

```bash
READ_ONLY_MODE=true
ADMIN_PASSCODE=choose-a-strong-passcode
```

When `READ_ONLY_MODE=true`:

- Chat, Policy Document browsing, and Policy Document downloads remain publicly accessible.
- All mutation endpoints (`POST /api/policies/upload`, `DELETE /api/policies/{document_id}`, `POST /api/policies/reindex`, and `POST /api/policies/{document_id}/reindex`) reject requests with HTTP `403` unless a matching `X-Admin-Passcode` header is supplied (verified with constant-time comparison; if `ADMIN_PASSCODE` is empty, mutations fail closed).
- The Policy Manager UI displays a Read-Only Demo badge and an **Unlock Admin** dialog. After verifying the passcode via `POST /api/admin/verify`, the browser stores it in `sessionStorage` for the current tab only and reveals upload, delete, and re-index controls alongside a **Lock** button.

Locally, `READ_ONLY_MODE` defaults to `false` so Policy Manager mutations work with zero authentication friction.

## Production Deployment (Docker + `nginx-proxy`)

A production Compose stack (`docker-compose.prod.yml`) packages Qdrant, the FastAPI backend (`backend/Dockerfile`), and the static React frontend + `/api/` reverse proxy (`frontend/Dockerfile`, `frontend/nginx.conf`). Only the `web` container joins the external `nginx-proxy` network; Qdrant and FastAPI stay isolated on an internal Docker network.

```bash
# 1. Configure .env on the server (set GEMINI_API_KEY, READ_ONLY_MODE=true, ADMIN_PASSCODE)
cp .env.example .env

# 2. Build and start the stack
docker compose -f docker-compose.prod.yml up -d --build

# 3. Ingest the synthetic Policy Documents into Qdrant
docker compose -f docker-compose.prod.yml exec backend uv run --no-sync python -m app.ingest

# 4. (Optional) Run the RAG evaluation harness inside the container
docker compose -f docker-compose.prod.yml exec backend uv run --no-sync python -m app.eval_rag --dataset /eval/golden_dataset.json
```

## Testing & Verification

Run the full verification suite (backend `ruff`, `mypy --strict`, `pytest`, plus frontend `biome`, `tsc`, `vitest`, and production build):

```bash
make check
```

Run backend or frontend checks individually:

```bash
make check-backend
make check-frontend
```

Run the live smoke check against a running Qdrant instance and configured Gemini key:

```bash
make smoke
```

Install the repository pre-commit hook:

```bash
make hooks
```

Automated backend tests exercise the real FastAPI ASGI app, PyMuPDF parsing, `fastembed` BM25 encoding, and `QdrantClient(":memory:")` while substituting only the Gemini provider seam with a deterministic offline fake, so `make check` runs fast and completely offline.

## Architecture

```
+-----------------------------+         SSE / REST          +------------------------------+
|  Frontend                   | <-------------------------> |  Backend                     |
|  Vite + React + TypeScript  |                             |  Python 3.12 (uv) + FastAPI  |
|  Tailwind CSS               |                             |  - Multi-turn query rewrite  |
|  - Chat & Citation UI       |                             |  - Unified ingestion service |
|  - Policy Manager Drawer    |                             |  - Admin passcode middleware |
+-----------------------------+                             +--------------+---------------+
                                                                           |
                                                          +----------------+----------------+
                                                          v                                 v
                                                +------------------+              +------------------+
                                                |      Qdrant      |              |    Gemini API    |
                                                |  Hybrid Search   |              |  Chat + Dense    |
                                                |  (Dense + BM25)  |              |  Embeddings      |
                                                +------------------+              +------------------+
```

### Technology Choices

- **Vector Database — Qdrant:** Chosen deliberately for scalability, native hybrid search (dense Gemini embeddings + local BM25 sparse vectors via `fastembed`, fused with Reciprocal Rank Fusion), and metadata payload filtering by Policy Document. See [ADR-0001](docs/adr/0001-qdrant-for-policy-retrieval.md) for the trade-offs behind this choice.
- **Backend — Python 3.12 (`uv`) + FastAPI:** Provides strong PDF parsing (`pymupdf`), local sparse vector encoding (`fastembed`), Server-Sent Events (SSE) streaming, and a single shared ingestion service used by both the REST API and CLI.
- **LLM & Embeddings — Google Gemini API:** Used for dense document/query embeddings, multi-turn query contextualization, and grounded answer generation, wrapped behind a thin `Protocol` interface with 100-passage batching and automatic `429 RESOURCE_EXHAUSTED` retry/`retryDelay` backoff.
- **Frontend — Vite + React + TypeScript + Tailwind CSS:** Custom chat interface with ephemeral browser-side conversation history (`localStorage`), Policy Document filtering, interactive Citations, and a Policy Manager drawer.

### Data Privacy

Real workplace Policy Documents are sensitive and are never committed to this repository:

- `data/policies/` is gitignored and reserved for private, local-only Policy Documents.
- `data/sample_policies/` contains synthetic sample Policy Documents created for public demonstration, automated testing, and reproducible RAG evaluation.
- Switching between the two requires only changing `POLICIES_DIR` in `.env` and re-running ingestion.

## Development Process

This project follows a documentation-first, vertical-slice workflow so design decisions and trade-offs remain transparent alongside the code:

1. **Domain Modeling:** Canonical project vocabulary is maintained in [GLOSSARY.md](GLOSSARY.md) (`Policy Document`, `Policy Passage`, `Citation`) so API schemas, UI copy, and code stay aligned.
2. **Architecture Decision Records:** Non-obvious, high-impact technical trade-offs are recorded concisely in `docs/adr/`.
3. **Committed Specifications & Tickets:** Feature specifications and ordered vertical-slice tickets live in `docs/specs/shellys-policies/`:
   - [Feature Specification](docs/specs/shellys-policies/spec.md)
   - [01 — Walking Skeleton & Synthetic Policy Documents](docs/specs/shellys-policies/issues/01-walking-skeleton-and-synthetic-policies.md)
   - [02 — Hybrid Ingestion & Grounded Single-Turn Chat with Citations](docs/specs/shellys-policies/issues/02-hybrid-ingestion-and-grounded-chat.md)
   - [03 — Multi-Turn Conversation, Follow-Up Retrieval & Browser History](docs/specs/shellys-policies/issues/03-multi-turn-conversation-and-history.md)
   - [04 — Policy Document Filtering in Chat](docs/specs/shellys-policies/issues/04-policy-document-filtering-in-chat.md)
   - [05 — In-App Policy Manager (Browse, Upload, Delete & Re-Index)](docs/specs/shellys-policies/issues/05-in-app-policy-manager.md)
   - [06 — Read-Only Demo Mode & Admin Passcode Unlock](docs/specs/shellys-policies/issues/06-read-only-demo-mode-and-admin-unlock.md)
   - [07 — CLI RAG Evaluation Harness & Complete README](docs/specs/shellys-policies/issues/07-rag-eval-harness-and-complete-readme.md)
   - [08 — Graceful Gemini Embedding Rate-Limit Retry & Backoff](docs/specs/shellys-policies/issues/08-gemini-embedding-rate-limit-retry.md)
4. **Verification & Evaluation:** Automated tests run via `make check`, complemented by the CLI RAG evaluation harness (`eval/golden_dataset.json` + `python -m app.eval_rag`).

## Repository Layout

```
.
├── AGENTS.md                 # Agent workflow & repo conventions
├── CODING_STANDARDS.md       # Review standards for domain vocabulary, backend & frontend
├── GLOSSARY.md               # Canonical domain vocabulary
├── Makefile                  # check, smoke, and git hook targets
├── docker-compose.yml        # Local Qdrant service
├── docker-compose.prod.yml   # Production stack (Qdrant + FastAPI + nginx) for nginx-proxy
├── .env.example              # Environment variable reference
├── backend/
│   ├── app/                  # FastAPI service, hybrid Qdrant store, ingestion, chat & eval CLI
│   ├── scripts/              # Sample Policy Document generator & live smoke check
│   └── tests/                # Offline pytest suite using Qdrant in-memory & FakeLLMProvider
├── frontend/
│   └── src/                  # React + TypeScript chat UI, Citations & Policy Manager drawer
├── eval/
│   └── golden_dataset.json   # Golden Q&A evaluation dataset for synthetic Policy Documents
├── data/
│   ├── sample_policies/      # Committed synthetic sample Policy Documents
│   └── policies/             # Gitignored local private Policy Documents
└── docs/
    ├── adr/                  # Architecture Decision Records
    ├── agents/               # Issue tracker, triage, and domain doc rules
    └── specs/
        └── shellys-policies/ # Feature specification and implementation tickets
```
