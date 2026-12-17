# 01: Multi-phase LLM loading and streaming feedback

**What to build:** Give staff unmistakable visual feedback while waiting for and receiving an assistant response. Immediately after submitting a question, scroll the new turn smoothly into view and display a clear animated phase indicator and skeleton placeholder lines inside the Policy Assistant card through retrieval (*Searching Policy Passages...*) and while awaiting the first model token (*Drafting grounded answer...*). As soon as tokens begin arriving, replace the placeholder lines with the streamed answer alongside a subtle live streaming indicator (*Streaming grounded answer...*), clear the indicator on completion, reflect the active phase on the composer submit button, remove the loading placeholder if an error occurs, and respect reduced-motion preferences throughout.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Submitting a question smoothly scrolls the newly created turn container into view (safely guarded when scroll APIs are unavailable in tests).
- [ ] While retrieving **Policy Passages**, the assistant card displays an animated phase indicator reading `Searching Policy Passages...` alongside skeleton placeholder lines in the answer area, and the submit button reflects the searching state.
- [ ] After retrieval completes and before the first answer token arrives, the assistant card transitions to an animated phase indicator reading `Drafting grounded answer...` while keeping skeleton placeholder lines visible, and the submit button reflects the drafting state.
- [ ] Once the first answer token arrives, the skeleton placeholder lines disappear, the streamed answer text renders, and a subtle live streaming indicator remains visible until completion.
- [ ] When the turn completes or encounters an error, all loading placeholders and streaming indicators disappear cleanly.
- [ ] Loading and streaming animations respect `prefers-reduced-motion`.
- [ ] Top-level frontend UI tests cover the full phase progression (`Searching Policy Passages...` → `Drafting grounded answer...` → streaming → complete) and error cleanup using controllable SSE streams.
