# Shelly's Policies

Shelly's Policies is a retrieval-augmented generation (RAG) chat application for querying workplace policies at Shelly's Indigenous Bistro. Staff can ask natural-language questions across multiple PDF Policy Documents and receive streamed, grounded answers backed by inline Citations and verifiable Policy Passages.

This repository is built as a portfolio demonstration of scalable vector-database RAG engineering, structured domain modeling, and incremental delivery.

> **Project status:** Architecture, domain model, and implementation specification are complete. Usage and local setup instructions will be added here as the implementation tickets are completed.

## Overview

Workplace policies are often spread across multiple handbooks and operational PDFs. Shelly's Policies indexes those documents into a dedicated vector database and pairs hybrid retrieval with strict LLM grounding rules:

- **Grounded answers with inline citations:** Factual claims are tied to numbered citations (`[1]`, `[2]`) that expand to show the source Policy Document, section heading, page number, exact Policy Passage, and a link to the underlying PDF.
- **Explicit refusal:** If the indexed policies do not answer a question, the assistant states so rather than fabricating policy guidance.
- **Conflict flagging:** If two Policy Documents contradict each other on a rule, the assistant cites both passages and flags the discrepancy for management review.
- **Unified document management:** Both a CLI ingestion command and an in-app Policy Manager UI share the same idempotent ingestion pipeline (list, upload, delete, and re-index).
- **Safe public demo mode:** An optional `READ_ONLY_MODE` flag locks document mutations in public deployments unless unlocked in-browser with an `ADMIN_PASSCODE`.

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
- **LLM & Embeddings — Google Gemini API:** Used for dense document/query embeddings, multi-turn query contextualization, and grounded answer generation, wrapped behind a thin provider interface.
- **Frontend — Vite + React + TypeScript + Tailwind CSS:** Custom chat interface with ephemeral browser-side conversation history (`localStorage`), Policy Document filtering, interactive citations, and a Policy Manager drawer.

### Data Privacy

Real workplace policy documents are sensitive and are never committed to this repository:

- `data/policies/` is gitignored and reserved for private, local-only PDFs.
- `data/sample_policies/` contains synthetic sample Policy Documents created for public demonstration, automated testing, and reproducible RAG evaluation.
- Switching between the two requires only changing the `POLICIES_DIR` environment variable.

## Development Process

This project follows a documentation-first, vertical-slice workflow so design decisions and trade-offs remain transparent alongside the code:

1. **Domain Modeling:** Canonical project vocabulary is maintained in [GLOSSARY.md](GLOSSARY.md) (`Policy Document`, `Policy Passage`, `Citation`) so API schemas, UI copy, and code stay aligned.
2. **Architecture Decision Records:** Non-obvious, high-impact technical trade-offs are recorded concisely in `docs/adr/`.
3. **Committed Specifications & Tickets:** Rather than keeping planning artifacts out-of-band, the feature specification and ordered vertical-slice tickets live in `docs/specs/shellys-policies/`:
   - [Feature Specification](docs/specs/shellys-policies/spec.md)
   - [01 — Walking Skeleton & Synthetic Policy Documents](docs/specs/shellys-policies/issues/01-walking-skeleton-and-synthetic-policies.md)
   - [02 — Hybrid Ingestion & Grounded Single-Turn Chat with Citations](docs/specs/shellys-policies/issues/02-hybrid-ingestion-and-grounded-chat.md)
   - [03 — Multi-Turn Conversation, Follow-Up Retrieval & Browser History](docs/specs/shellys-policies/issues/03-multi-turn-conversation-and-history.md)
   - [04 — Policy Document Filtering in Chat](docs/specs/shellys-policies/issues/04-policy-document-filtering-in-chat.md)
   - [05 — In-App Policy Manager (Browse, Upload, Delete & Re-Index)](docs/specs/shellys-policies/issues/05-in-app-policy-manager.md)
   - [06 — Read-Only Demo Mode & Admin Passcode Unlock](docs/specs/shellys-policies/issues/06-read-only-demo-mode-and-admin-unlock.md)
   - [07 — CLI RAG Evaluation Harness & Complete README](docs/specs/shellys-policies/issues/07-rag-eval-harness-and-complete-readme.md)
4. **Verification & Evaluation:** Each slice includes automated unit/integration tests, complemented by a CLI RAG evaluation harness (`eval/`) that measures retrieval hit-rate, citation accuracy, and refusal behavior on unanswerable questions.

## Repository Layout

```
.
├── AGENTS.md                 # Agent workflow & repo conventions
├── GLOSSARY.md               # Canonical domain vocabulary
├── .env.example              # Environment variable reference
├── data/
│   ├── sample_policies/      # Committed synthetic sample PDFs
│   └── policies/             # Gitignored local private PDFs
└── docs/
    ├── adr/                  # Architecture Decision Records
    ├── agents/               # Issue tracker, triage, and domain doc rules
    └── specs/
        └── shellys-policies/ # Feature specification and implementation tickets
```

*(As implementation proceeds, `backend/`, `frontend/`, `eval/`, and `docker-compose.yml` will be added to the root alongside full setup and usage instructions here.)*
