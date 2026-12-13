# Shelly's Policies — Feature Specification

## Problem Statement

Staff and managers at Shelly's Indigenous Bistro need a fast, accurate way to look up workplace policies stored across multiple PDF **Policy Documents**. Reading through multiple handbooks to answer a single question (e.g., time-off notice, dress code, opening/closing procedures, or safety rules) is slow and error-prone.

**Shelly's Policies** is a custom RAG-powered chat application that answers workplace policy questions with mandatory **Citations** backed by retrieved **Policy Passages**, refuses to hallucinate when policies do not cover a question, and flags conflicting policies when two **Policy Documents** disagree.

This project is built as a portfolio demonstration of scalable vector-database RAG engineering (see [ADR-0001](../../adr/0001-qdrant-for-policy-retrieval.md)), while remaining genuinely usable locally or as a hosted demo.

## Goals

- Provide a custom, multi-turn chat interface with grounded answers and inline **Citations** (`[1]`, `[2]`) linked to exact **Policy Passages** (document, section, page number, and PDF download/view).
- Demonstrate production-realistic **Qdrant** usage: hybrid search (dense Gemini embeddings + local BM25 sparse vectors fused via RRF) and metadata payload filtering by **Policy Document**.
- Support **both** a CLI ingestion workflow and an in-app **Policy Manager** UI sharing a single idempotent ingestion service and configurable `POLICIES_DIR` (committed synthetic `data/sample_policies/` by default; gitignored `data/policies/` for private local PDFs).
- Keep public demos safe via `READ_ONLY_MODE` + `ADMIN_PASSCODE` unlock flow.
- Include a lightweight CLI **RAG evaluation harness** measuring retrieval hit-rate, citation accuracy, and unanswerable-question refusal.

## Non-Goals (v1)

- User accounts, authentication for chat, or server-side conversation persistence (chat history is ephemeral in the browser).
- OCR for scanned image-only PDFs (v1 assumes digital, text-selectable PDFs).
- Multi-tenant organization management or role-based access control beyond the single `ADMIN_PASSCODE`.
- Automatic syncing with external cloud drives (Google Drive, SharePoint, etc.).

## Domain Language

See [GLOSSARY.md](../../../GLOSSARY.md) for canonical definitions of **Policy Document**, **Policy Passage**, and **Citation**. All API schemas, UI copy, and code identifiers should use this vocabulary consistently.

## Architecture Overview

```
┌─────────────────────────────┐         SSE / REST          ┌──────────────────────────────┐
│  Frontend (Vite + React +   │ ◄─────────────────────────► │  Backend (FastAPI + Python)  │
│  TypeScript + Tailwind CSS) │                             │  - Chat & Query Rewrite      │
│  - Chat + Citations UI      │                             │  - Unified Ingestion Service │
│  - Policy Manager Drawer    │                             │  - Admin Passcode Middleware │
└─────────────────────────────┘                             └──────────┬──────────┬────────┘
                                                                       │          │
                                                                       ▼          ▼
                                                            ┌──────────────┐  ┌────────────────┐
                                                            │    Qdrant    │  │   Gemini API   │
                                                            │ Hybrid Index │  │ Chat + Embed   │
                                                            │ (Dense+BM25) │  └────────────────┘
                                                            └──────────────┘
                                                                   ▲
                                                                   │ Shared ingestion service
                                                            ┌──────┴───────┐
                                                            │  CLI Ingest  │ ◄── data/policies/*.pdf
                                                            │  & CLI Eval  │ ◄── eval/golden_qa.json
                                                            └──────────────┘
```

### Repository Layout

```
/
├── backend/                  # Python 3.12+ (uv), FastAPI, qdrant-client, google-genai, pymupdf, fastembed
├── frontend/                 # Vite + React + TypeScript + Tailwind CSS
├── data/
│   ├── sample_policies/      # Committed 100% synthetic sample Policy Document PDFs (public demo & evals)
│   └── policies/             # Gitignored local directory for real, sensitive Policy Document PDFs
├── eval/                     # Golden Q&A dataset + CLI evaluation runner
├── docs/
│   ├── adr/                  # Architecture Decision Records
│   ├── agents/               # Agent workflow configuration
│   └── specs/                # Committed feature specs & vertical-slice tickets
├── docker-compose.yml        # Qdrant + optional backend/frontend services
├── GLOSSARY.md               # Canonical domain vocabulary
└── .env.example              # Required & optional environment variables
```

## Detailed Design

### 1. Ingestion Pipeline (Shared by CLI & Web UI)

1. **Source of truth**: `POLICIES_DIR` (defaults to `data/sample_policies/` with committed synthetic PDFs; set to gitignored `data/policies/` locally for real documents).
2. **Parsing & Section-Aware Chunking**:
   - Parse each PDF with PyMuPDF (`fitz` / `pymupdf4llm`), preserving page numbers and detected section headings.
   - Split into **Policy Passages** respecting heading boundaries with configurable target size and small overlap so sentences are never severed mid-thought.
   - Each **Policy Passage** payload stored in Qdrant includes: `document_id`, `document_title`, `filename`, `section_heading`, `page_number`, `passage_index`, `text`, `ingested_at`, and `content_hash`.
3. **Hybrid Indexing in Qdrant**:
   - Dense vector: Gemini embedding model (`text-embedding-004` / configurable via env var).
   - Sparse vector: Local BM25 via `fastembed` (zero extra API keys).
   - Named vectors in a single Qdrant collection (e.g., `policy_passages`), queried with Qdrant's Reciprocal Rank Fusion (RRF).
4. **Idempotency**:
   - Deterministic `document_id` derived from filename (normalized slug) and `content_hash` (SHA-256 of PDF bytes).
   - Re-indexing a **Policy Document** deletes existing points with that `document_id` before upserting new **Policy Passages**, guaranteeing zero duplicates.
5. **CLI Entrypoint**:
   - `uv run python -m app.cli ingest [--file <path>] [--reindex]` ingests all (or one) PDFs from `data/policies/`.

### 2. Retrieval & Chat API (FastAPI + SSE)

- **`POST /api/chat`** (SSE stream):
  - Request: `{ messages: [{ role, content }], document_ids?: string[] }`
  - Step 1 — **Query Contextualization**: If `messages` has prior turns, Gemini rewrites the latest user turn into a standalone search query using recent conversation context.
  - Step 2 — **Hybrid Retrieval**: Query Qdrant with dense + sparse vectors using RRF. Apply a Qdrant `FieldCondition` payload filter when `document_ids` is non-empty.
  - Step 3 — **Grounded Generation**: Prompt Gemini with the retrieved **Policy Passages** (numbered `[1]..[N]`) and strict system instructions:
    - Answer *only* from the provided **Policy Passages**.
    - Attach inline `[n]` **Citations** to factual claims.
    - If the passages do not answer the question, explicitly state that Shelly's policies do not appear to cover the topic (no fabrication).
    - If two **Policy Passages** conflict, cite both and explicitly flag the conflict, advising the user to confirm with management.
  - SSE Events:
    - `meta`: `{ contextualized_query, citations: [{ index, document_id, document_title, filename, section_heading, page_number, text, score }] }`
    - `token`: `{ text }` (streamed incrementally)
    - `done`: `{}`
    - `error`: `{ message }`

### 3. Policy Manager API & Demo Safety

- **`GET /api/policies`**: Lists all indexed **Policy Documents** with `document_id`, `title`, `filename`, `page_count`, `passage_count`, `ingested_at`, and `read_only_mode` status.
- **`GET /api/policies/{document_id}/pdf`**: Streams the PDF file so users can open or download the original **Policy Document** from a **Citation** card.
- **`POST /api/policies`** (multipart PDF upload): Saves to `data/policies/`, runs ingestion, returns document metadata.
- **`DELETE /api/policies/{document_id}`**: Removes the PDF from `data/policies/` and deletes its points from Qdrant.
- **`POST /api/policies/{document_id}/reindex`** (and `POST /api/policies/reindex`): Re-runs idempotent ingestion.
- **`POST /api/admin/verify`**: Validates `X-Admin-Passcode` so the frontend can unlock admin actions cleanly.
- **Access Control**:
  - `READ_ONLY_MODE=false` (local default): mutation endpoints are open.
  - `READ_ONLY_MODE=true`: mutation endpoints (`POST`, `DELETE`) require `X-Admin-Passcode` matching `ADMIN_PASSCODE` (constant-time comparison). Returns `403` if missing/invalid.

### 4. Frontend UX (Vite + React + TS + Tailwind)

- **Visual Direction**: Warm, grounded editorial aesthetic tailored to **Shelly's Indigenous Bistro** (earthy cedar, terracotta, sage, and warm cream palette; refined typography; clean layout).
- **Chat View**:
  - Multi-turn chat thread persisted in browser `localStorage` (with a "New Chat" reset button).
  - Optional **Policy Document filter** selector above/in the chat bar ("All Policies" or specific documents).
  - Starter example policy questions when the chat is empty.
  - Streamed markdown responses with clickable inline `[1]` **Citation** pills.
  - Expandable **Citation** cards beneath each assistant message showing document title, section heading, page number, exact **Policy Passage** excerpt, and a link to view/download the PDF.
- **Policy Manager Drawer/Tab**:
  - Displays all indexed **Policy Documents** with page count, passage count, and last-indexed timestamp.
  - Upload (drag-and-drop or file picker), Delete (with confirmation), and Re-index actions.
  - When `READ_ONLY_MODE=true`, shows a subtle read-only badge and an **"Unlock Admin"** button that prompts for `ADMIN_PASSCODE` (stored in `sessionStorage` for the tab).

### 5. Evaluation Harness (`eval/`)

- `eval/golden_qa.json`: 10–15 curated questions derived from the synthetic **Policy Documents** in `data/sample_policies/`, including:
  - Straightforward single-document lookups (with expected `document_id` and key facts).
  - Keyword-heavy queries testing hybrid BM25 + dense retrieval.
  - 2–3 unanswerable questions expecting explicit refusal.
- CLI runner (`uv run python -m app.cli eval`): Runs each question against the live retrieval/generation pipeline and outputs a summary table (retrieval hit-rate, expected-document citation rate, and refusal accuracy).

## Configuration (`.env.example`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | *(required)* | Google Gemini API key |
| `GEMINI_CHAT_MODEL` | `gemini-2.5-flash` | Chat & query-rewrite model |
| `GEMINI_EMBEDDING_MODEL` | `text-embedding-004` | Dense embedding model |
| `QDRANT_URL` | `http://localhost:6333` | Qdrant endpoint (local Docker or Qdrant Cloud) |
| `QDRANT_API_KEY` | *(empty)* | Optional API key for Qdrant Cloud |
| `POLICIES_DIR` | `../data/sample_policies` | Directory containing Policy Document PDFs (use `../data/policies` locally for private PDFs) |
| `READ_ONLY_MODE` | `false` | Locks Policy Manager mutations unless unlocked |
| `ADMIN_PASSCODE` | *(empty)* | Passcode to unlock mutations when `READ_ONLY_MODE=true` |

## Testing & Verification Strategy

- **Backend unit & integration tests (`pytest`)**:
  - PDF section-aware chunking & metadata extraction (using small synthetic PDF fixtures).
  - Idempotent ingestion & deletion against Qdrant (local container or in-memory Qdrant client).
  - `READ_ONLY_MODE` + `ADMIN_PASSCODE` middleware enforcement.
  - Query contextualization & grounded prompt formatting (mocked Gemini client).
- **Frontend tests**: Component tests for citation rendering, document filter selection, and read-only admin unlock state.
- **End-to-end smoke check**: Start Qdrant via Docker Compose, ingest sample PDFs via CLI, verify chat streaming + citations + upload/delete in browser, and run the CLI eval harness.
