# 05 — Chat UI, Citations & Shelly's Bistro Editorial Theme

Status: ready-for-agent
Category: enhancement
Blocked by: 03, 04

## Goal

Build the custom React + TypeScript chat experience for **Shelly's Policies** with a warm, earthy editorial aesthetic, SSE streaming, optional **Policy Document** filtering, and rich interactive **Citations**.

## Scope

- **Visual Theme**:
  - Warm earthy palette tailored to Shelly's Indigenous Bistro (cedar/terracotta accents, sage secondary tones, warm cream/parchment surfaces, high-contrast readable typography).
  - Clean header with bistro branding, "New Chat" button, and a toggle to open the Policy Manager drawer/tab.
- **Chat Experience**:
  - Multi-turn conversation state persisted in `localStorage`.
  - Empty state with 3–4 realistic starter policy questions.
  - Optional **Policy Document** filter control above/in the composer ("All Policies" or multi-select specific documents loaded from `GET /api/policies`).
  - SSE client consuming `meta`, `token`, `done`, and `error` events with smooth incremental rendering and a stop/loading state.
- **Citations UX**:
  - Render inline `[1]`, `[2]` **Citation** pills inside streamed markdown answers.
  - Clicking a pill highlights/expands the corresponding **Citation** card below the message.
  - Each **Citation** card displays **Policy Document** title, section heading, page number, exact **Policy Passage** excerpt, and a "View PDF" link (`/api/policies/{document_id}/pdf`).
- **Tests**:
  - Frontend component tests for citation pill rendering/expansion and Policy Document filter selection.

## Acceptance Criteria

- [ ] Streaming answers render token-by-token without flicker and parse markdown cleanly.
- [ ] Inline `[n]` **Citations** map accurately to expandable **Policy Passage** cards with working PDF links.
- [ ] Filtering by a **Policy Document** passes `document_ids` to `POST /api/chat` and visibly indicates active filters.
- [ ] Chat history survives page refresh via `localStorage` and clears via "New Chat".
