# 05: In-App Policy Manager (Browse, Upload, Delete & Re-Index)

**What to build:** Add an in-app Policy Manager drawer or tab backed by the same shared Python ingestion service used by the CLI. A policy manager can inspect all indexed **Policy Documents** (title, filename, page count, **Policy Passage** count, last-indexed timestamp, and PDF link), upload new PDFs via drag-and-drop or file picker (with file type and size validation), delete a **Policy Document** after confirmation (removing both the file on disk and its Qdrant points), and trigger re-indexing for a single document or all documents—immediately syncing the available **Policy Documents** across the UI without a page reload.

**Blocked by:** 02: Hybrid Ingestion & Grounded Single-Turn Chat with Citations

**Status:** ready-for-agent

- [ ] Opening the Policy Manager displays all indexed **Policy Documents** with title, filename, page count, **Policy Passage** count, last-indexed timestamp, and a link to open/download the PDF.
- [ ] Uploading a valid PDF via drag-and-drop or file picker saves it to the configured policies directory, indexes its **Policy Passages** into Qdrant, and makes it immediately searchable and visible in the list and chat filter.
- [ ] Attempting to upload a non-PDF or oversized file is rejected with a clear user-facing validation error without modifying disk or Qdrant.
- [ ] Deleting a **Policy Document** prompts for confirmation, removes the file from disk and all of its **Policy Passages** from Qdrant, and updates the UI immediately.
- [ ] Triggering single-document or full re-indexing completes idempotently with zero duplicate **Policy Passages** and refreshes the document metadata in the UI.
- [ ] Backend and frontend tests verify listing, upload validation, deletion cleanup, and idempotent re-indexing end-to-end.
