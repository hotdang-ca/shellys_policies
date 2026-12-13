# 03: Multi-Turn Conversation, Follow-Up Retrieval & Browser History

**What to build:** Extend the chat experience from single-turn Q&A into full multi-turn conversations. When a staff member asks a follow-up question that relies on prior turns (such as "What about part-time staff?"), the backend contextualizes it into a standalone search query before querying Qdrant (skipping contextualization on single-turn requests). In the browser, conversation history persists across page refreshes in `localStorage`, empty conversations present clickable starter example policy questions, and a "New Chat" button resets the conversation cleanly.

**Blocked by:** 02: Hybrid Ingestion & Grounded Single-Turn Chat with Citations

**Status:** ready-for-agent

- [ ] Sending a follow-up question with prior conversation turns triggers query contextualization so Qdrant receives a standalone search query rather than the ambiguous follow-up fragment.
- [ ] Single-turn questions skip the contextualization call to avoid unnecessary latency.
- [ ] The chat thread persists across browser refreshes using `localStorage`, and clicking "New Chat" clears the active thread and returns to the empty state.
- [ ] An empty chat displays 3–4 realistic starter policy questions that submit immediately when clicked.
- [ ] Backend tests verify contextualization is invoked for multi-turn requests and skipped for single-turn requests; frontend tests verify `localStorage` persistence, starter prompts, and "New Chat" reset behavior.
