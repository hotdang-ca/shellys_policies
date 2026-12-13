# Shelly's Policies

Status: ready-for-agent

## Problem Statement

Staff members and managers at Shelly's Indigenous Bistro need quick, reliable answers to everyday workplace policy questions—such as time-off notice, dress code, opening and closing procedures, and food safety rules—that are currently spread across multiple PDF **Policy Documents**. Searching through multiple handbooks manually is slow, easy to get wrong during a busy shift, and makes it hard to notice when two **Policy Documents** contain conflicting rules.

At the same time, the developer wants a practical, scalable, portfolio-grade RAG system built on a dedicated vector database (Qdrant) that can be safely showcased publicly on GitHub and as a live demo without exposing sensitive real-world restaurant documents or leaving document mutation endpoints open to the public.

## Solution

**Shelly's Policies** is a custom, multi-turn RAG chat application backed by a Python FastAPI service, Qdrant hybrid search, Google Gemini for embeddings and generation, and a React + TypeScript editorial interface tailored to Shelly's Indigenous Bistro.

Users ask workplace policy questions in plain language, optionally scoped to specific **Policy Documents**, and receive streamed answers grounded strictly in retrieved **Policy Passages** with clickable inline **Citations** (document title, section heading, page number, exact excerpt, and PDF download/view). When the indexed **Policy Documents** do not cover a question, the assistant refuses honestly rather than guessing; when two **Policy Documents** conflict, the assistant cites both **Policy Passages** and flags the discrepancy for management confirmation.

**Policy Documents** can be managed through either a CLI ingestion command or an in-app Policy Manager UI sharing a single idempotent ingestion pipeline. Sensitive real **Policy Documents** stay strictly local and gitignored, while committed synthetic sample **Policy Documents** power public demos and an automated CLI RAG evaluation harness.

## User Stories

### Chat & Grounded Policy Q&A

1. As a staff member, I want to ask a natural-language question about Shelly's Indigenous Bistro workplace policies, so that I can get an immediate answer without manually reading through multiple **Policy Documents**.
2. As a staff member, I want answers to stream token-by-token into the chat interface, so that the assistant feels responsive while generating longer policy explanations.
3. As a staff member, I want every factual claim in an answer to include an inline numbered **Citation**, so that I can verify where each rule comes from.
4. As a staff member, I want to click an inline **Citation** marker to highlight and expand the matching **Citation** card below the message, so that I can inspect the exact **Policy Passage** supporting that claim.
5. As a staff member, I want each **Citation** card to display the **Policy Document** title, section heading, page number, and quoted **Policy Passage**, so that I can confirm the context around the rule.
6. As a staff member, I want a link on each **Citation** card to open or download the original **Policy Document** PDF, so that I can read the full surrounding policy when needed.
7. As a staff member, I want the assistant to explicitly tell me when the indexed **Policy Documents** do not cover my question, so that I am never misled by fabricated workplace rules.
8. As a staff member, I want the assistant to cite both **Policy Passages** and explicitly flag a conflict when two **Policy Documents** disagree, so that I know to clarify the discrepancy with management.
9. As a staff member, I want to ask follow-up questions in the same conversation (such as "What about part-time staff?"), so that I do not have to repeat the full topic on every turn.
10. As a staff member, I want my multi-turn chat history to persist across browser refreshes in local browser storage, so that I do not lose my active conversation accidentally.
11. As a staff member, I want a "New Chat" control to clear the current conversation, so that I can start a fresh topic cleanly.
12. As a staff member, I want to see starter example policy questions when the chat is empty, so that I immediately understand what kinds of questions I can ask.
13. As a staff member, I want to filter my chat queries to one or more specific **Policy Documents** (or search across all **Policy Documents** by default), so that I can narrow retrieval to the exact handbook I care about.
14. As a staff member, I want to see which **Policy Document** filters are currently active above or inside the chat composer, so that I never forget that my search is scoped.
15. As a staff member, I want clear visual feedback while the assistant is retrieving **Policy Passages** and streaming a response, so that I know the system is working.
16. As a staff member, I want a friendly error message if the backend or LLM provider fails mid-request, so that I can retry without the interface breaking.
17. As a staff member, I want a warm, readable, editorial interface tailored to Shelly's Indigenous Bistro, so that policy lookup feels approachable and legible rather than like generic developer tooling.

### Policy Document Management & Ingestion

18. As a policy manager, I want to open a Policy Manager panel in the web interface to view all indexed **Policy Documents**, so that I know which policies are currently searchable.
19. As a policy manager, I want to see each **Policy Document**'s title, filename, page count, **Policy Passage** count, and last-indexed timestamp, so that I can verify ingestion succeeded and check freshness.
20. As a policy manager, I want to upload a new **Policy Document** PDF via drag-and-drop or a file picker in the UI, so that new workplace policies become searchable immediately.
21. As a policy manager, I want non-PDF uploads or oversized files to be rejected with a clear validation message, so that invalid files never corrupt the policy directory or index.
22. As a policy manager, I want to delete a **Policy Document** from the UI (with a confirmation step), so that retired policies are removed from both disk and Qdrant and stop appearing in answers.
23. As a policy manager, I want to trigger re-indexing for a single **Policy Document** or all **Policy Documents** from the UI, so that I can refresh embeddings or chunking without leaving the browser.
24. As a policy manager, I want newly uploaded or deleted **Policy Documents** to update the chat's **Policy Document** filter list immediately without a page reload, so that the UI stays consistent.
25. As a developer, I want to ingest all **Policy Documents** (or a single specified PDF) from the command line using the exact same ingestion pipeline as the web UI, so that batch indexing and local scripting behave identically.
26. As a developer, I want re-running ingestion on an already-indexed **Policy Document** to replace its prior **Policy Passages** idempotently, so that Qdrant never accumulates duplicate passages.
27. As a developer, I want PDF parsing to split **Policy Documents** along section/heading boundaries while retaining page numbers and headings, so that retrieved **Policy Passages** remain coherent and accurately cited.
28. As a developer, I want retrieval to combine dense semantic embeddings with sparse BM25 keyword matching via Qdrant hybrid search, so that both natural-language questions and exact policy terms (such as leave types or safety acronyms) are retrieved accurately.

### Privacy, Demo Safety & Portfolio Verification

29. As a developer, I want real, sensitive **Policy Documents** stored in a gitignored local directory while synthetic sample **Policy Documents** are committed to the repository, so that no confidential restaurant information is ever pushed to GitHub.
30. As a developer, I want to switch between synthetic sample **Policy Documents** and local private **Policy Documents** with a single environment variable, so that local personal use and public portfolio demos share the exact same codebase.
31. As a portfolio owner hosting a public demo, I want to enable a read-only mode via environment variable so that visitors can chat and browse **Policy Documents** without being able to upload, delete, or re-index files.
32. As a portfolio owner hosting a public demo, I want an "Unlock Admin" flow where I or a recruiter can enter an admin passcode in the browser to temporarily enable Policy Manager mutations for that tab session, so that recruiters can test the full ingestion workflow safely.
33. As a portfolio owner, I want invalid or missing admin passcodes in read-only mode to be rejected cleanly by the backend, so that API-level mutation attempts cannot bypass the UI lock.
34. As a portfolio owner, I want the read-only mode disabled by default locally, so that day-to-day local development has zero authentication friction.
35. As a developer, I want to run a lightweight CLI RAG evaluation harness against a golden question set (including unanswerable questions), so that I can objectively measure retrieval hit-rate, citation accuracy, and refusal behavior after retrieval or prompt changes.
36. As a reviewer or recruiter cloning the repository, I want to start Qdrant via Docker Compose, configure a single environment file, and run the backend and frontend with the committed synthetic **Policy Documents**, so that I can evaluate the entire system in minutes.

## Implementation Decisions

### Architectural Split & Services

- **Backend & Frontend Separation**: Build a Python 3.12+ backend (managed with `uv` and served via FastAPI) paired with a React + TypeScript frontend (bundled with Vite and styled with Tailwind CSS). The frontend communicates with FastAPI over REST for policy management and Server-Sent Events (SSE) for chat streaming.
- **Vector Database (Qdrant)**: Use Qdrant as the dedicated vector store per ADR-0001, running locally via Docker Compose and configurable via URL and optional API key for Qdrant Cloud. Store **Policy Passages** in a single collection configured with named dense and sparse vectors plus payload indexes on document identity fields for fast metadata filtering.
- **Hybrid Retrieval**: Combine Google Gemini dense embeddings with local BM25 sparse vectors generated via `fastembed` (requiring no additional external API keys), fused with Qdrant's Reciprocal Rank Fusion (RRF). Apply Qdrant payload filtering whenever the user scopes a chat request to specific **Policy Documents**.
- **Thin LLM & Embedding Provider Layer**: Isolate all Google Gemini API interactions (dense embeddings, multi-turn query contextualization, and streamed grounded chat generation) behind a minimal provider interface so models are configurable via environment variables and cleanly swappable in tests.

### Unified Ingestion Pipeline

- **Shared Service**: Both the CLI ingestion command and the FastAPI Policy Manager endpoints invoke the same Python ingestion service operating on a single configurable policy directory (`POLICIES_DIR`).
- **Section-Aware PDF Parsing**: Parse digital, text-selectable PDFs using PyMuPDF, tracking page numbers and detected section headings to produce coherent **Policy Passages** with configurable size and overlap.
- **Idempotent Document Identity**: Derive a deterministic `document_id` from the normalized filename and record a SHA-256 content hash alongside metadata (`document_title`, `filename`, `section_heading`, `page_number`, `passage_index`, `text`, `ingested_at`). Re-indexing a **Policy Document** deletes existing Qdrant points matching its `document_id` before upserting new **Policy Passages**, guaranteeing zero duplicates.

### Chat, Contextualization & Grounding Contract

- **Multi-Turn Query Contextualization**: When a chat request includes prior conversation turns, run a lightweight Gemini rewrite step to convert the latest user message into a standalone search query before querying Qdrant. Skip contextualization on single-turn requests.
- **Strict Grounding & Conflict Prompting**: Supply retrieved **Policy Passages** numbered `[1]..[N]` in the generation prompt with explicit rules to answer exclusively from provided passages, attach inline `[n]` **Citations**, refuse when the passages do not answer the question, and cite both passages while flagging the discrepancy when two **Policy Documents** conflict.
- **SSE Streaming Contract**: The chat endpoint accepts conversation messages and optional `document_ids` and emits typed SSE events:
  - `meta`: contextualized query and ordered **Citation** objects (`index`, `document_id`, `document_title`, `filename`, `section_heading`, `page_number`, `text`, `score`).
  - `token`: incremental answer text chunks.
  - `done`: stream completion marker.
  - `error`: structured error payload on failure.

### Policy Manager API & Demo Safety

- **REST Endpoints**: Provide endpoints to list indexed **Policy Documents** (including read-only status), stream a **Policy Document** PDF safely (with path-traversal protection), upload a new PDF (validating file type and size), delete a **Policy Document** from both disk and Qdrant, re-index a single or all **Policy Documents**, and verify an admin passcode.
- **Read-Only Mode & Admin Passcode**: Controlled by `READ_ONLY_MODE` (default `false`) and `ADMIN_PASSCODE`. When `READ_ONLY_MODE=true`, all mutation endpoints require a matching `X-Admin-Passcode` header checked via constant-time comparison (failing closed if no passcode is configured). The frontend stores an unlocked passcode in `sessionStorage` so it clears automatically when the browser tab closes.

### Data Privacy & Evaluation Harness

- **Two-Folder Policy Split**: Keep real sensitive **Policy Documents** in a gitignored local directory while committing 3–4 synthetic sample **Policy Documents** (including one intentional minor discrepancy between documents to demonstrate conflict flagging) as the default `POLICIES_DIR` for public clones and demos.
- **CLI RAG Evaluation Harness**: Maintain a golden Q&A dataset targeting the committed synthetic **Policy Documents** (including exact-term queries and 2–3 unanswerable questions) and a CLI command that reports retrieval hit-rate, expected-document citation accuracy, and refusal accuracy.

### Frontend UX & Visual Direction

- **Warm Editorial Aesthetic**: Style the UI with an earthy palette (cedar, terracotta, sage, warm cream) and clear editorial typography tailored to Shelly's Indigenous Bistro, separating the primary Chat view from the slide-over or tabbed Policy Manager.
- **Client-Side Persistence Only**: Persist chat messages in browser `localStorage` with a "New Chat" reset action; no server-side conversation database or user accounts.

## Testing Decisions

### What Makes a Good Test

Tests verify **external, user-observable behavior** through high-level boundaries rather than internal helper functions or private state. Tests should remain resilient to internal refactoring (such as changing chunking internals, prompt wording tweaks, or React state hooks) as long as the externally observable contract holds.

### Testing Seams & Modules Tested

1. **Backend HTTP/SSE & CLI Boundary (`pytest`)**:
   - Drive the real FastAPI ASGI application (`TestClient` / `httpx.AsyncClient`) and CLI ingestion commands against a temporary `POLICIES_DIR` containing small generated PDF fixtures, real PyMuPDF parsing, real `fastembed` BM25 encoding, and **Qdrant's built-in in-memory mode** (`QdrantClient(":memory:")`).
   - Substitute only a **single external seam**: the LLM & Embedding Provider interface, replaced with a deterministic fake so tests run fast and offline without hitting live Gemini APIs or Docker.
   - Behaviors covered: section-aware ingestion and idempotent re-indexing (zero duplicate **Policy Passages**), hybrid retrieval and `document_ids` payload filtering, multi-turn query contextualization and SSE event streaming, Policy Manager CRUD and path-traversal protection on PDF downloads, and `READ_ONLY_MODE` + `ADMIN_PASSCODE` enforcement.
2. **Frontend Rendered DOM / Network Boundary (Vitest + React Testing Library)**:
   - Render top-level views and interact as a user (submitting questions, consuming streamed SSE responses, expanding inline **Citation** pills/cards, toggling **Policy Document** filters, uploading/deleting policies, and unlocking admin mode with `ADMIN_PASSCODE`), stubbing only the HTTP/SSE network boundary.
3. **Live RAG Quality Evaluation (CLI Eval Harness)**:
   - Run separately from unit/integration tests against real Gemini + Qdrant on the committed synthetic **Policy Documents** to measure retrieval hit-rate, citation accuracy, and refusal rate on unanswerable questions.

### Prior Art

This is a greenfield repository with no pre-existing test suite; the patterns established here (`pytest` against FastAPI ASGI + Qdrant in-memory + fake provider seam, and Vitest + React Testing Library at the network boundary) define the baseline testing conventions for the codebase.

## Out of Scope

- User accounts, login/authentication for chat users, or server-side conversation persistence.
- OCR for scanned or image-only PDFs (v1 assumes digital, text-selectable PDFs).
- Multi-tenant support or fine-grained role-based access control beyond the single `ADMIN_PASSCODE`.
- Automated syncing from external document repositories (Google Drive, SharePoint, Dropbox).
- Committing real, sensitive Shelly's Indigenous Bistro **Policy Documents** to git.

## Further Notes

- Canonical domain vocabulary (**Policy Document**, **Policy Passage**, **Citation**) is maintained in `GLOSSARY.md` and must be used consistently across API responses, UI labels, and documentation.
- Architectural rationale for choosing Qdrant over context-stuffing or simpler local stores is documented in ADR-0001.
- Implementation is broken down into ordered vertical-slice tickets (`01` through `07`) alongside this spec.
