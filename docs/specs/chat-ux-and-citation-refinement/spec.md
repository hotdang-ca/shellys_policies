# Chat UX & Citation Refinement

Status: ready-for-agent

## Problem Statement

When using Shelly's Policies in production, three UX issues make policy lookup harder to scan and trust during a busy shift:

1. **Unclear waiting state**: After submitting a question, the assistant card shows only a small muted status label while retrieving **Policy Passages**, and as soon as retrieval finishes, all retrieved cards appear immediately while the answer area sits blank waiting for the first LLM token. Staff cannot tell at a glance whether the assistant is still working, stuck, or finished.
2. **Visual blending between chat and Citations**: The **Citations** section sits inside the same warm-tinted card as the assistant's answer, separated only by a faint divider, and shares the same muted surface palette as the user's question bubble and page background. As a result, the conversation and supporting **Citations** visually blur together.
3. **Excessive and irrelevant Citations**: Every retrieved **Policy Passage** (up to 6 per turn) is rendered as a **Citation** even when the assistant only relied on one or two of them—and even when the remaining **Policy Passages** are tangentially related or irrelevant. This contradicts the domain definition of a **Citation** (a reference linking a claim in an assistant response to the supporting **Policy Passage**) and clutters every answer.
4. **Raw error JSON on model overload (`529` / `503`)**: When the upstream LLM service is temporarily busy or overloaded (for example returning HTTP `529` or `503`), the raw JSON error payload is shown directly in the chat window and the already-retrieved Qdrant **Policy Passages** are hidden—leaving staff with an unreadable error instead of the matching **Policy Documents** they could review immediately.

## Solution

Refine the chat experience across three coordinated improvements while keeping the existing hybrid retrieval pipeline and `/api/chat` SSE contract intact:

1. **Unmistakable loading and streaming feedback**: Give each in-flight assistant turn clear, visible phase feedback (*Searching Policy Passages...* → *Drafting grounded answer...* → *Streaming grounded answer...*), an animated phase indicator and skeleton placeholder lines in the answer body until the first token arrives, a subtle live streaming indicator while tokens stream in, matching composer submit-button state, and smooth auto-scrolling to the newly submitted turn.
2. **Clear three-tier visual hierarchy**: Separate each conversation turn into three visually distinct surfaces within the Shelly's Indigenous Bistro palette—a right-aligned terracotta-tinted user question bubble, an elevated light assistant answer card with a sage left accent border, and a separate recessed **Citations** tray positioned underneath the answer card rather than inside it.
3. **Cited-only Citations with sequential renumbering**: Keep the **Citations** tray hidden during retrieval and streaming and reveal it cleanly when the turn completes, listing **only** the **Policy Passages** that the assistant actually referenced inline. Progressively remap inline markers and displayed **Citations** sequentially (`[1]`, `[2]`, ...) in order of first appearance so there are never numbering gaps or mid-stream number jumps, paired with a concise prompt rule telling the LLM to cite only **Policy Passages** that directly support a claim.
4. **Graceful model-busy fallback with retrieved Policy Passages**: Detect upstream model-busy errors (`529` / `503` / overloaded) on the backend, return a clear, friendly message instead of raw JSON, and still surface the Qdrant-retrieved **Policy Passages** and **Policy Document** links in the separate tray below so staff can review the relevant policies manually while the model service recovers.

## User Stories

### Loading & Streaming Feedback

1. As a staff member, I want an unmistakable loading state inside the assistant response card immediately after submitting a question, so that I know right away that the assistant is working on my request.
2. As a staff member, I want to see when the assistant is searching **Policy Passages** versus waiting for the model to begin writing an answer, so that I understand what is happening during each step of the wait.
3. As a staff member, I want animated placeholder lines in the assistant answer area while waiting for the first response token, so that the response card never looks empty or broken before text starts streaming.
4. As a staff member, I want the placeholder lines to be replaced seamlessly as soon as the first answer token arrives, so that reading the streamed response feels smooth and responsive.
5. As a staff member, I want a subtle live streaming indicator while the assistant is still generating tokens, so that I know the answer is not finished yet.
6. As a staff member, I want the streaming indicator to disappear once the answer finishes, so that I can clearly tell the response is complete.
7. As a staff member, I want the chat composer submit button label to reflect the active phase (searching versus answering), so that the control near my cursor reinforces the waiting state.
8. As a staff member, I want the page to smoothly scroll the newly submitted turn into view when I ask a question, so that I immediately see the assistant's loading state in multi-turn conversations.
9. As a staff member who prefers reduced motion in my operating system settings, I want all loading and streaming animations to respect reduced-motion preferences, so that the waiting state remains accessible without distracting motion.
10. As a staff member, I want a clear error banner in the assistant card if retrieval or generation fails, with the loading placeholder removed, so that I know the request stopped and can try again.

### Visual Separation of Chat & Citations

11. As a staff member, I want my submitted question bubble to look visually distinct from the assistant's answer card, so that I can scan a multi-turn conversation effortlessly.
12. As a staff member, I want the assistant's answer card to stand out as the primary elevated surface in each turn, so that my eye goes straight to the policy answer first.
13. As a staff member, I want the **Citations** for a turn to appear in a separate recessed tray underneath the assistant's answer card rather than inside it, so that the conversational response and its supporting **Policy Passages** do not blend together.
14. As a staff member, I want the **Citations** tray to have a clear heading showing the exact count of **Citations** supporting that answer, so that I can gauge the supporting evidence at a glance.
15. As a staff member, I want all three surfaces (question bubble, assistant answer card, and **Citations** tray) to stay cohesive with the Shelly's Indigenous Bistro warm color palette, so that stronger contrast never feels jarring or off-brand.
16. As a staff member on a narrow mobile screen, I want the stacked layout of question bubble, assistant answer card, and **Citations** tray to remain clean and readable without horizontal cramping, so that I can check policies on my phone during a shift.

### Cited-Only Citations & Sequential Renumbering

17. As a staff member, I want the **Citations** tray to stay hidden while the assistant is still searching and streaming, so that unreferenced **Policy Passages** never flash into view and shift the layout while I am reading.
18. As a staff member, I want the **Citations** tray to appear cleanly once the assistant finishes responding, so that I only see the final, verified list of **Citations**.
19. As a staff member, I want the **Citations** tray to include only **Policy Passages** that were actually referenced inline in the assistant's answer, so that I am not overwhelmed by irrelevant retrieved **Policy Passages**.
20. As a staff member, I want displayed **Citations** and their inline markers to be numbered sequentially starting from `[1]` in order of first appearance, so that I never see confusing gaps like `[2]` and `[5]` when earlier retrieved **Policy Passages** were not cited.
21. As a staff member, I want inline **Citation** markers to be remapped progressively as text streams in, so that numbers do not jump or change when the response finishes.
22. As a staff member, I want clicking a remapped inline **Citation** marker (for example `[1]`, originally retrieved as `[3]`) to scroll to, highlight, and expand the exact matching **Citation** card in the tray, so that inline references and cards always stay in sync.
23. As a staff member, I want expanding any **Citation** card to still show the **Policy Document** title, section heading, page number, exact quoted **Policy Passage**, and link to open the **Policy Document**, so that full verification remains one click away.
24. As a staff member, I want the **Citations** tray to stay completely hidden when the assistant refuses an unanswerable question with no inline **Citations**, so that irrelevant **Policy Passages** are never shown beneath a refusal.
25. As a staff member with an existing conversation already saved in browser local storage from an earlier session, I want those older turns to automatically display only cited **Policy Passages** with sequential numbering, so that upgrading does not break or clutter my saved history.
26. As a staff member, I want the assistant to cite only **Policy Passages** that directly support its claims and ignore tangentially related **Policy Passages**, so that inline **Citations** stay concise and genuinely relevant.
27. As a developer maintaining the RAG evaluation harness, I want the backend chat streaming contract to continue returning all retrieved **Policy Passages** in its metadata event, so that automated retrieval hit-rate and citation-accuracy evaluations continue working without breaking changes.

### Model-Busy Fallback (`529` / `503`)

28. As a staff member, I want a clear, plain-language message telling me the model service is temporarily busy when the LLM returns a `529` (or `503` overloaded) error, so that I never see raw JSON error dumps in the chat window.
29. As a staff member, I want the Qdrant-retrieved **Policy Passages** and **Policy Document** links to still be displayed below the assistant card when the model is busy, so that I can manually review the relevant workplace policies without waiting for the model to recover.
30. As a staff member, I want the fallback tray to be clearly labeled as **Relevant Policy Passages** (rather than **Grounded Citations**) with a brief prompt explaining that I can review them manually while the model is busy, so that I understand these are search results rather than an AI-synthesized answer.
31. As a staff member asking a follow-up question when the model is busy during query contextualization, I want the backend to fall back to searching Qdrant with my latest question directly, so that I still receive relevant **Policy Passages** instead of failing before retrieval.
32. As a staff member, I want a model-busy fallback turn to be excluded from future multi-turn LLM conversation history, so that an error notice does not pollute subsequent questions once the model recovers.

## Implementation Decisions

- **Preserve the backend SSE contract and hybrid retrieval pipeline**: Hybrid Qdrant retrieval (per ADR-0001) and the `/api/chat` SSE event sequence (`meta` → `token` → `done` / `error`) remain unchanged. Keeping retrieved **Policy Passages** in the `meta` event preserves full compatibility with the CLI RAG evaluation harness (which measures both retrieval hit rate and citation accuracy) and avoids any migration for existing browser chat history.
- **Tighten grounded system prompt**: Add one concise rule to the grounded chat system prompt in the backend chat service instructing the model to attach inline **Citations** only for **Policy Passages** that directly support a factual claim and to ignore tangentially related **Policy Passages**.
- **Frontend citation projection (cited-only filtering + progressive sequential renumbering)**: Introduce a pure frontend helper (or module) that takes raw streamed answer text and the turn's retrieved **Policy Passages** and produces:
  - The display answer text with inline `[n]` markers progressively remapped to sequential indices (`[1]`, `[2]`, ...) in order of first appearance (ignoring any `[n]` whose raw index does not correspond to a retrieved **Policy Passage**).
  - The ordered list of displayed **Citations** (only those referenced in the answer), each assigned its new sequential `index`.
  - Because this projection runs on both live turns and turns loaded from browser storage, numbers never flicker when streaming completes and pre-existing saved conversations are upgraded automatically.
- **Reveal Citations tray only on completion**: Render the **Citations** tray only when `turn.status === "complete"` and at least one **Citation** is present after cited-only filtering. While retrieving or streaming, the tray stays hidden so unreferenced **Policy Passages** never flash in and the layout stays stable while reading. Inline markers rendered during streaming remain visually styled but become interactive once the turn is complete and the tray is mounted (or clicking them after completion highlights and expands the remapped card by its sequential index).
- **Explicit multi-phase loading and streaming state**:
  - Derive three distinct UI phases for an active turn from existing turn state without changing the persisted storage schema:
    1. **Retrieving** (`status === "retrieving"`): Show animated phase badge *"Searching Policy Passages..."* and skeleton placeholder lines inside the assistant card; composer button reads *"Searching..."*.
    2. **Awaiting first token** (`status === "streaming"` and empty answer): Show animated phase badge *"Drafting grounded answer..."* and skeleton placeholder lines inside the assistant card; composer button reads *"Drafting..."*.
    3. **Streaming tokens** (`status === "streaming"` and non-empty answer): Replace skeleton lines with the streamed answer text, show a subtle live streaming indicator (*"Streaming grounded answer..."* with an animated dot/cursor), and keep the composer disabled until completion.
  - All pulse/spin animations respect `prefers-reduced-motion`.
  - On question submission, smoothly scroll the newly created turn container into view (guarded for test environments where `scrollIntoView` may not be implemented).
- **Three-tier visual hierarchy for conversation turns**:
  - **User question bubble**: Right-aligned warm terracotta-tinted surface with terracotta border.
  - **Policy Assistant answer card**: Elevated light surface (`bg-white/90` or equivalent high-contrast light tone) with a crisp cedar border, subtle shadow, and a sage left accent border so the answer clearly leads the visual hierarchy.
  - **Citations tray**: Rendered as a separate sibling region directly beneath the assistant answer card (outside the answer `<article>`), styled as a recessed warm parchment surface with a cedar border, slight visual offset/indentation, and a clear `Grounded Citations (N)` heading above the **Citation** cards.
- **Domain terminology alignment**: Use **Policy Document**, **Policy Passage**, and **Citation** consistently across UI copy, accessible labels, and tests, matching the project glossary.
- **Model-busy error classification and graceful Qdrant fallback**:
  - Extend the SSE `error` event payload with an optional typed `code` field (for example `"model_busy"`), keeping it backward-compatible with existing clients and tests.
  - On the backend, classify upstream LLM errors with HTTP status `529` or `503` (or overloaded/unavailable status strings) as `model_busy` and emit a friendly, plain-language message explaining that the model service is temporarily busy and inviting the user to review the retrieved **Policy Passages** below (never forwarding raw JSON payloads).
  - If query contextualization on a multi-turn follow-up hits a model-busy error before retrieval, fall back to using the latest user message as the search query so Qdrant retrieval still runs.
  - On the frontend, when a turn fails with `code === "model_busy"` and retrieved **Policy Passages** are present from the `meta` event, display the friendly notice inside the assistant card and render the separate recessed tray underneath labeled `Relevant Policy Passages (N)` with all retrieved **Policy Passages** and their `Open Policy Document` links ready for manual inspection. Non-busy errors continue to hide the tray, and error turns remain excluded from subsequent multi-turn request history.

## Testing Decisions

- **What makes a good test**: Tests should assert externally observable user and API behavior (visible phase labels, loading placeholders appearing and disappearing, **Citations** tray visibility and separation from the answer card, filtered and sequentially renumbered inline markers and cards, interactive highlight/expand behavior, and HTTP/SSE responses) rather than internal component state, CSS class strings, or helper internals.
- **Test seams (reusing existing highest-level seams, no new seams)**:
  1. **Frontend top-level UI seam**: Render the top-level application component with React Testing Library and drive controllable `ReadableStream` SSE responses through mocked `fetch` (following the existing grounded chat test suite). Cover:
     - Transition through *Searching Policy Passages...* → *Drafting grounded answer...* (with loading placeholder visible) → streamed answer text (placeholder gone, streaming indicator shown) → completed state (streaming indicator gone).
     - **Citations** tray remaining hidden during retrieval and streaming, then appearing on completion as a separate region outside the assistant answer card.
     - Cited-only filtering when multiple **Policy Passages** are retrieved but only a subset are cited (for example retrieving 4 **Policy Passages** and citing only `[2]` and `[4]`), verifying sequential renumbering to `[1]` and `[2]` both inline and in the tray, and verifying clicking `[1]` expands and highlights the card for originally-retrieved passage `[2]`.
     - Refusal turns with zero inline **Citations** hiding the **Citations** tray.
     - Pre-existing turns restored from browser local storage displaying only cited **Policy Passages** with sequential numbering.
     - Model-busy (`code: "model_busy"`) error events showing the friendly busy notice (no raw JSON) while rendering the separate `Relevant Policy Passages (N)` tray with expandable cards and **Policy Document** links; non-busy errors continuing to hide the tray.
  2. **Backend HTTP/SSE seam**: Exercise `POST /api/chat` through FastAPI `TestClient` with an in-memory Qdrant client and fake LLM provider (following the existing backend chat test suite). Cover:
     - The grounded system prompt passed to the LLM provider instructs the model to cite only **Policy Passages** that directly support a claim and ignore tangentially related ones.
     - The `/api/chat` SSE event contract (`meta` → `token` → `done`) remains backward-compatible and still emits retrieved **Policy Passages** in `meta`.
     - When answer streaming raises a `529` (or `503`) overloaded API error, `/api/chat` still emits the Qdrant `meta` event followed by an `error` event with `code: "model_busy"` and a plain-language message (no raw JSON), and multi-turn contextualization falls back to the latest user message when overloaded so Qdrant retrieval still succeeds.

## Out of Scope

- Adding a dense cosine similarity cutoff, Qdrant score threshold, or secondary cross-encoder / LLM reranker step (can be revisited later if the LLM still cites weak **Policy Passages** in practice).
- Changing hybrid retrieval fusion strategy or `retrieval_top_k`.
- Introducing a desktop split-pane sidebar layout for **Citations** or collapsing the entire **Citations** tray behind a toggle button.
- Adding a "Stop generating" cancellation button or modifying multi-turn history persistence schema.
- Modifying `GLOSSARY.md` (which already accurately distinguishes **Policy Passage** and **Citation**) or adding an ADR (all changes are easily reversible UI/prompt refinements).

## Further Notes

- Keeping the SSE `meta` payload backward-compatible means zero changes are required to the CLI RAG evaluation harness, and running the existing `make check` suite will validate both backend and frontend quality gates before merging.
