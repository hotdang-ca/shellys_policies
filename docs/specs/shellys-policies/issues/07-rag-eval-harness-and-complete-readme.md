# 07: CLI RAG Evaluation Harness & Complete README

**What to build:** Add a reproducible CLI evaluation harness running a curated golden Q&A dataset (10–15 questions derived from the committed synthetic **Policy Documents**, spanning straightforward lookups, exact-term hybrid retrieval queries, and 2–3 unanswerable refusal cases) against the live retrieval and generation pipeline, printing a concise metrics summary (retrieval hit-rate, expected-document citation accuracy, and refusal accuracy). Finish by updating the repository README with complete local setup, Docker Compose, CLI ingestion, demo mode, and evaluation instructions so a reviewer or recruiter can run the full project in under five minutes.

**Blocked by:** 03: Multi-Turn Conversation, Follow-Up Retrieval & Browser History, 04: Policy Document Filtering in Chat, 06: Read-Only Demo Mode & Admin Passcode Unlock

**Status:** ready-for-agent

- [ ] The golden Q&A dataset covers 10–15 questions against the synthetic **Policy Documents**, including exact-term queries and at least 2–3 unanswerable questions expecting refusal.
- [ ] Running the CLI evaluation command executes every case and prints a clear summary table reporting retrieval hit-rate, expected-document citation accuracy, and refusal accuracy (exiting non-zero if a configured threshold fails).
- [ ] Automated tests verify the evaluation runner's metric calculation and threshold exit behavior using the fake provider seam.
- [ ] The repository README is updated with verified end-to-end setup, environment configuration, CLI ingest/eval commands, and `READ_ONLY_MODE` / `ADMIN_PASSCODE` demo instructions (retaining its clean, no-emoji style).
