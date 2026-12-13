# 04: Policy Document Filtering in Chat

**What to build:** Let staff members scope their chat questions to one or more specific **Policy Documents** (defaulting to searching across all **Policy Documents**) directly from the chat composer. Selecting documents applies a Qdrant metadata payload filter during hybrid retrieval so only **Policy Passages** from the chosen **Policy Documents** are retrieved and cited, with clear visual indicators in the UI whenever a filter is active.

**Blocked by:** 02: Hybrid Ingestion & Grounded Single-Turn Chat with Citations

**Status:** ready-for-agent

- [ ] The backend exposes the list of currently indexed **Policy Documents** so the chat UI can populate the filter selector dynamically.
- [ ] The chat composer defaults to "All Policies" and allows selecting or clearing one or more specific **Policy Documents**, clearly displaying active filter pills/state.
- [ ] Submitting a chat request with selected **Policy Documents** applies a Qdrant metadata payload filter so retrieved **Policy Passages** and **Citations** come exclusively from those documents.
- [ ] Backend tests (with in-memory Qdrant) confirm payload filtering excludes passages from unselected **Policy Documents**, and frontend tests verify selecting/clearing filters sends the expected document IDs.
