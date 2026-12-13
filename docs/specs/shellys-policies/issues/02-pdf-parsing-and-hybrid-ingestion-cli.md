# 02 — PDF Parsing, Hybrid Qdrant Indexing & CLI Ingestion

Status: ready-for-agent
Category: enhancement
Blocked by: 01

## Goal

Implement the shared Python ingestion service that parses **Policy Document** PDFs into section-aware **Policy Passages**, embeds them with Gemini (dense) and `fastembed` BM25 (sparse), and upserts them idempotently into Qdrant — exposed via a CLI command.

## Scope

- **PDF Parser (`app/ingestion/parser.py`)**:
  - Parse text-selectable PDFs with PyMuPDF (`fitz` / `pymupdf4llm`), preserving `page_number` and detected `section_heading`.
  - Split into **Policy Passages** respecting heading boundaries with configurable chunk size & overlap.
- **Embeddings & Qdrant Store (`app/retrieval/qdrant_store.py`, `app/providers/gemini.py`)**:
  - Thin Gemini provider wrapper for dense embeddings (`GEMINI_EMBEDDING_MODEL`, swappable via env var).
  - Local BM25 sparse encoder via `fastembed`.
  - Ensure Qdrant collection `policy_passages` exists with named dense + sparse vectors and payload indexes (`document_id`, `filename`).
- **Unified Ingestion Service (`app/ingestion/service.py`)**:
  - Deterministic `document_id` (slug from filename) and `content_hash` (SHA-256).
  - Idempotent upsert: delete existing points for `document_id` before inserting new **Policy Passages**.
  - Methods for `ingest_file(path)`, `ingest_directory(dir_path)`, `delete_document(document_id)`, and `list_documents()`.
- **CLI (`app/cli.py`)**:
  - `uv run python -m app.cli ingest [--file <path>] [--reindex]`
- **Tests (`backend/tests/`)**:
  - Unit tests for section-aware PDF chunking & metadata extraction using a small generated PDF fixture.
  - Integration test for idempotent re-ingestion & deletion (using Qdrant in-memory mode or test collection + mocked Gemini embeddings).

## Acceptance Criteria

- [ ] Running `uv run python -m app.cli ingest` indexes all PDFs in `POLICIES_DIR` (default `data/sample_policies/`) into Qdrant with dense + sparse vectors and full metadata payloads.
- [ ] Re-running ingestion produces zero duplicate **Policy Passages** in Qdrant.
- [ ] `pytest` passes for parser and idempotent ingestion tests without requiring live Gemini API calls.
