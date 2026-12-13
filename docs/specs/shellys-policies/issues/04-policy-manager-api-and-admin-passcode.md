# 04 — Policy Manager REST API & Admin Passcode Protection

Status: ready-for-agent
Category: enhancement
Blocked by: 02

## Goal

Expose the shared ingestion service over REST so the frontend can list, view/download, upload, delete, and re-index **Policy Documents**, protected by optional `READ_ONLY_MODE` + `ADMIN_PASSCODE` enforcement.

## Scope

- **Endpoints (`app/api/policies.py`, `app/api/admin.py`)**:
  - `GET /api/policies`: Returns list of indexed **Policy Documents** (`document_id`, `title`, `filename`, `page_count`, `passage_count`, `ingested_at`) plus `{ read_only_mode: bool }`.
  - `GET /api/policies/{document_id}/pdf`: Streams the PDF from `data/policies/` safely (preventing path traversal).
  - `POST /api/policies`: Accepts multipart PDF upload (validates `.pdf` content/extension & max file size), saves to `data/policies/`, runs ingestion, returns updated metadata.
  - `DELETE /api/policies/{document_id}`: Deletes the PDF file and removes all its **Policy Passages** from Qdrant.
  - `POST /api/policies/{document_id}/reindex` and `POST /api/policies/reindex`: Triggers idempotent re-indexing.
  - `POST /api/admin/verify`: Verifies `X-Admin-Passcode` header and returns `200` / `403`.
- **Access Control Dependency (`app/api/auth.py`)**:
  - When `READ_ONLY_MODE=false`, all mutation endpoints are allowed.
  - When `READ_ONLY_MODE=true`, mutation endpoints require `X-Admin-Passcode` matching `ADMIN_PASSCODE` via `hmac.compare_digest` (and fail closed if `ADMIN_PASSCODE` is empty).
- **Tests (`backend/tests/`)**:
  - Test `READ_ONLY_MODE=false` vs `READ_ONLY_MODE=true` (missing, wrong, and valid passcode).
  - Test upload validation (reject non-PDF), delete cleanup, and path-traversal protection on PDF download.

## Acceptance Criteria

- [ ] Uploading a PDF via `POST /api/policies` persists it to `data/policies/` and immediately makes its **Policy Passages** searchable.
- [ ] Deleting a **Policy Document** removes both the file on disk and all Qdrant points.
- [ ] `READ_ONLY_MODE=true` blocks mutations with `403` unless a valid `X-Admin-Passcode` header is sent.
- [ ] `pytest` passes for all policy-manager and auth tests.
