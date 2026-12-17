# 04: Model-busy (529/503) fallback with retrieved Policy Passages

**What to build:** Handle upstream LLM overload errors (`529` and `503`) gracefully across backend and frontend so staff never see raw JSON error payloads and can still review matching **Policy Documents** immediately. When answer generation fails because the model service is busy, emit a structured `model_busy` SSE error with a clear, plain-language message instead of raw JSON—while preserving the Qdrant-retrieved **Policy Passages** from the `meta` event. On multi-turn follow-ups, if query contextualization hits a model-busy error before retrieval, fall back to searching Qdrant with the latest user message directly. In the UI, when a turn receives a `model_busy` error with retrieved **Policy Passages**, show the friendly busy notice inside the assistant card and render the separate recessed tray underneath labeled `Relevant Policy Passages (N)` with expandable cards and `Open Policy Document` links for manual review.

**Blocked by:** 03: Cited-only Citations, sequential renumbering, and prompt tightening

**Status:** done

- [x] When the LLM provider raises a `529` or `503` (overloaded/unavailable) error during answer generation, `/api/chat` emits the retrieved **Policy Passages** in `meta` followed by an `error` event with `code: "model_busy"` and a plain-language message prompting manual review (with no raw JSON error text).
- [x] When query contextualization on a multi-turn follow-up raises a `529` or `503` model-busy error, the backend falls back to the latest user message as the search query so Qdrant retrieval still executes.
- [x] When a chat turn receives an SSE `error` event with `code: "model_busy"` and retrieved **Policy Passages**, the assistant card displays the friendly busy notice (removing any loading placeholder) and renders the separate recessed tray below labeled `Relevant Policy Passages (N)` containing all retrieved **Policy Passages** and their `Open Policy Document` links.
- [x] Non-busy errors continue to display their error alert without rendering the **Policy Passages** / **Citations** tray.
- [x] Model-busy fallback turns remain excluded from subsequent multi-turn conversation history sent to `/api/chat`.
- [x] Backend HTTP/SSE tests and top-level frontend UI tests cover `529`/`503` detection, contextualization fallback, friendly message rendering, and manual **Policy Passage** review tray display.
