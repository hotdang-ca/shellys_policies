# 03 — Hybrid Retrieval, Query Contextualization & Streaming Chat API

Status: ready-for-agent
Category: enhancement
Blocked by: 02

## Goal

Implement `POST /api/chat` with multi-turn query contextualization, Qdrant hybrid RRF retrieval with optional **Policy Document** payload filtering, strict grounding + conflict-flagging prompts, and SSE streaming.

## Scope

- **Query Contextualization (`app/chat/contextualize.py`)**:
  - For multi-turn conversations, rewrite follow-up questions into standalone search queries using Gemini and recent chat history.
  - Skip rewrite on single-turn queries to save latency.
- **Hybrid Retrieval (`app/retrieval/search.py`)**:
  - Query Qdrant using dense Gemini query embedding + sparse `fastembed` BM25 vector fused via RRF.
  - Support optional `document_ids: list[str]` filter mapped to Qdrant `FieldCondition` payload filter.
- **Grounded Generation & SSE Streaming (`app/chat/service.py`, `app/api/chat.py`)**:
  - Prompt Gemini with numbered **Policy Passages** (`[1]..[N]`) and strict rules:
    - Answer exclusively from retrieved **Policy Passages** with inline `[n]` **Citations**.
    - Explicitly refuse / state when policies do not cover the question.
    - Flag conflicts and cite both **Policy Passages** when two **Policy Documents** disagree.
  - Stream SSE events: `meta` (contextualized query + structured **Citations**), `token` (incremental text), `done`, `error`.
- **Tests (`backend/tests/`)**:
  - Unit tests verifying prompt construction, refusal/conflict instructions, payload filter generation, and SSE event formatting with mocked Gemini/Qdrant.

## Acceptance Criteria

- [ ] `POST /api/chat` streams valid SSE `meta`, `token`, and `done` events.
- [ ] Follow-up questions rewrite accurately into standalone retrieval queries.
- [ ] Passing `document_ids` restricts retrieval strictly to those **Policy Documents**.
- [ ] Unanswerable questions trigger a clear, honest refusal rather than fabricated policy advice.
- [ ] `pytest` passes for chat and retrieval tests.
