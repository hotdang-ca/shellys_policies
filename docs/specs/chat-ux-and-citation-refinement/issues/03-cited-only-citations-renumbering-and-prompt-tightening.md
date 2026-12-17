# 03: Cited-only Citations, sequential renumbering, and prompt tightening

**What to build:** Eliminate excessive and irrelevant **Citations** end-to-end while keeping hybrid retrieval and the `/api/chat` SSE contract backward-compatible for the CLI RAG evaluation harness. Tighten the backend grounded system prompt with a concise rule instructing the assistant to cite only **Policy Passages** that directly support a factual claim and ignore tangentially related ones. On the frontend, keep the **Citations** tray hidden while retrieving and streaming and reveal it cleanly upon completion, showing only **Policy Passages** actually referenced inline in the answer. Progressively remap inline markers and displayed **Citations** sequentially (`[1]`, `[2]`, ...) in order of first appearance so there are never numbering gaps or mid-stream number jumps, and apply the same projection automatically to pre-existing turns loaded from browser local storage.

**Blocked by:** 02: Three-tier visual separation for chat turns and Citations tray

**Status:** ready-for-agent

- [ ] The backend grounded system prompt instructs the model to attach inline **Citations** only for **Policy Passages** that directly support a factual claim and ignore tangentially related **Policy Passages**.
- [ ] The `/api/chat` SSE contract (`meta` → `token` → `done`) remains backward-compatible, continuing to return retrieved **Policy Passages** in `meta` so the RAG evaluation harness works without changes.
- [ ] While a turn is retrieving or streaming, the **Citations** tray stays hidden; it appears only when the turn finishes (`complete`) and at least one **Policy Passage** was referenced inline.
- [ ] Displayed **Citations** include only **Policy Passages** actually referenced in the assistant's answer; unreferenced retrieved **Policy Passages** are excluded.
- [ ] Inline **Citation** markers and displayed **Citation** cards are renumbered sequentially (`[1]`, `[2]`, ...) in order of first appearance (progressively during streaming so numbers never flicker on completion), and clicking a remapped inline marker highlights and expands the exact matching **Citation** card.
- [ ] Refusal turns with zero inline **Citations** hide the **Citations** tray completely.
- [ ] Pre-existing conversation turns restored from browser local storage automatically display only cited **Policy Passages** with sequential numbering.
- [ ] Backend HTTP/SSE tests verify the updated system prompt instruction and SSE compatibility; top-level frontend UI tests verify tray deferral during streaming, cited-only filtering, sequential renumbering, inline-to-card clicking, refusals, and restored local-storage turns.
