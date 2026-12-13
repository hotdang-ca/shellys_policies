# 06 — Policy Manager UI & Admin Passcode Unlock Flow

Status: ready-for-agent
Category: enhancement
Blocked by: 04, 05

## Goal

Build the in-app **Policy Manager** drawer/tab so users can inspect, upload, delete, and re-index **Policy Documents** from the browser, with a clean read-only + **"Unlock Admin"** passcode flow for public demos.

## Scope

- **Policy Document List**:
  - Displays all indexed **Policy Documents** with title, filename, page count, **Policy Passage** count, last-indexed timestamp, and a link to view/download the PDF.
- **Management Actions**:
  - Drag-and-drop or file-picker PDF upload with progress/indexing feedback and error display.
  - Delete button with confirmation modal (updates both the list and the chat's **Policy Document** filter).
  - Re-index button (per document and "Re-index All").
- **Read-Only & Admin Unlock Flow**:
  - When backend reports `read_only_mode: true` and no passcode is stored, display a subtle "Read-only Demo" badge and an **"Unlock Admin"** button (mutation controls disabled/hidden).
  - Clicking **"Unlock Admin"** opens a clean passcode modal -> validates via `POST /api/admin/verify` -> stores valid passcode in `sessionStorage` and attaches `X-Admin-Passcode` to mutation requests (with a "Lock" button to clear it).
- **Tests**:
  - Component tests covering read-only locked state, unlock flow, and error feedback on invalid passcode.

## Acceptance Criteria

- [ ] Uploading a PDF in the UI indexes it and makes it immediately available in the list and chat filter.
- [ ] Deleting or re-indexing a **Policy Document** updates the UI state cleanly without a full page reload.
- [ ] In `READ_ONLY_MODE=true`, mutations are locked until unlocked with the valid `ADMIN_PASSCODE`, and clear when the browser tab closes (`sessionStorage`).
