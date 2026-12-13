# 07 — RAG Evaluation Harness & Portfolio README

Status: ready-for-agent
Category: enhancement
Blocked by: 03, 06

## Goal

Add a lightweight CLI RAG evaluation suite (`eval/`) to measure retrieval and grounding quality against the synthetic **Policy Documents** in `data/sample_policies/`, and write a polished portfolio `README.md`.

## Scope

- **Evaluation Dataset (`eval/golden_qa.json`)**:
  - 10–15 curated questions derived from the synthetic **Policy Documents** in `data/sample_policies/`:
    - Straightforward policy lookups (expected `document_id` + expected key facts).
    - Exact-term / keyword queries demonstrating hybrid BM25 + dense retrieval.
    - 2–3 unanswerable questions expecting explicit refusal (`expect_refusal: true`).
- **Evaluation Runner (`eval/run_eval.py` & `uv run python -m app.cli eval`)**:
  - Runs each case against the retrieval and generation pipeline.
  - Reports:
    - **Retrieval hit-rate** (expected `document_id` in top-K retrieved **Policy Passages**).
    - **Citation accuracy** (expected `document_id` cited in the final answer).
    - **Refusal accuracy** (unanswerable questions properly refused without hallucinating).
  - Prints a concise summary table and exits non-zero if a configurable threshold fails.
- **Portfolio `README.md`**:
  - Project overview, architecture diagram, why Qdrant hybrid search (linking [ADR-0001](../../../adr/0001-qdrant-for-policy-retrieval.md)), quickstart (Docker Compose + `uv` + Vite), CLI ingest/eval commands, `READ_ONLY_MODE` + `ADMIN_PASSCODE` demo guide, and links to [GLOSSARY.md](../../../../GLOSSARY.md) and [spec.md](../spec.md).

## Acceptance Criteria

- [ ] `uv run python -m app.cli eval` runs all golden cases and outputs a readable metrics table.
- [ ] Unanswerable test cases are explicitly checked for refusal.
- [ ] `README.md` enables a reviewer or recruiter to understand the architecture and run the project from scratch in under 5 minutes.
