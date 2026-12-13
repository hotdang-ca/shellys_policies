# 08: Graceful Gemini Embedding Rate-Limit Retry & Backoff

**What to build:** Handle Gemini API `429 RESOURCE_EXHAUSTED` rate-limit responses gracefully during **Policy Document** embedding in `GeminiProvider.embed_texts` (and `embed_query`), respecting the `retryDelay` returned by Gemini (with bounded exponential backoff fallback) and logging progress so ingesting large **Policy Documents** (>100 **Policy Passages**) succeeds hands-free on the Gemini Free Tier without crashing mid-ingest.

**Blocked by:** 07: CLI RAG Evaluation Harness & Complete README

**Status:** ready-for-agent

- [ ] When `embed_content` raises a `429 RESOURCE_EXHAUSTED` error, `GeminiProvider.embed_texts` waits for the server-provided `retryDelay` (or bounded exponential backoff) and retries the batch instead of aborting ingestion.
- [ ] Retry attempts are capped (failing cleanly with a clear error message if quota remains exhausted after max retries) and do not swallow non-rate-limit 4xx errors.
- [ ] Offline unit tests verify retry-on-429 behavior, retryDelay parsing, and immediate failure on non-retryable 4xx errors.
