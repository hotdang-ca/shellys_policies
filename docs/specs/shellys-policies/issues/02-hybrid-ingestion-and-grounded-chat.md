# 02: Hybrid Ingestion & Grounded Single-Turn Chat with Citations

**What to build:** Deliver the core end-to-end RAG tracer bullet: a CLI ingestion command that parses **Policy Documents** into section-aware **Policy Passages** (preserving page numbers and headings) and idempotently indexes them into Qdrant using hybrid vectors (Gemini dense embeddings + local BM25 sparse vectors), paired with a streaming SSE chat endpoint and React chat UI. A staff member can ask a single-turn workplace policy question, watch the grounded answer stream token-by-token with clickable inline `[1]` **Citations**, expand any **Citation** card to read the exact **Policy Passage** and open/download the underlying PDF safely, receive an honest refusal when the policies do not cover the question, and see both **Policy Passages** cited and flagged when two **Policy Documents** disagree.

**Blocked by:** 01: Walking Skeleton & Synthetic Policy Documents

**Status:** ready-for-agent

- [x] Running the CLI ingestion command parses all PDFs in the configured policies directory into section-aware **Policy Passages** and indexes them into Qdrant with both dense Gemini embeddings and local BM25 sparse vectors.
- [x] Re-running ingestion on the same **Policy Documents** replaces prior points idempotently with zero duplicate **Policy Passages** in Qdrant.
- [x] Submitting a policy question in the chat UI streams the answer incrementally over SSE and renders inline numbered **Citation** pills.
- [x] Clicking a **Citation** pill highlights and expands the matching **Citation** card showing the **Policy Document** title, section heading, page number, quoted **Policy Passage**, and a working link to open or download the original PDF (with path-traversal protection).
- [x] Asking a question not covered by the indexed **Policy Documents** produces an explicit refusal rather than fabricated policy guidance.
- [x] Asking a question where two **Policy Documents** disagree cites both **Policy Passages** and explicitly flags the conflict for management confirmation.
- [x] Backend tests (driving FastAPI + CLI against in-memory Qdrant and a deterministic fake LLM/embedding provider) and frontend DOM tests (stubbing the HTTP/SSE boundary) verify the complete flow and pass offline.
