# 01: Walking Skeleton & Synthetic Policy Documents

**What to build:** Stand up a runnable end-to-end local stack—Docker Compose running Qdrant, a Python FastAPI backend managed with `uv`, and a Vite + React + TypeScript + Tailwind editorial shell styled for Shelly's Indigenous Bistro—where opening the browser confirms live connectivity to both the backend and Qdrant. Alongside the skeleton, generate and commit 3–4 realistic synthetic sample **Policy Documents** (including one intentional minor policy discrepancy between two documents to demonstrate conflict flagging) while ensuring private local **Policy Documents** remain gitignored.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] Starting Qdrant via Docker Compose brings up a healthy local Qdrant instance with persistent storage.
- [x] Starting the FastAPI backend exposes a health endpoint confirming both API readiness and live Qdrant connectivity.
- [x] Opening the React frontend in the browser renders the warm, earthy Shelly's Indigenous Bistro editorial layout and confirms backend and Qdrant health.
- [x] Three to four realistic, 100% synthetic sample **Policy Documents** are committed in the default sample policies folder, including at least one deliberate discrepancy between two documents on a specific rule.
- [x] The local private policies folder is gitignored so real workplace PDFs can never be committed accidentally.
- [x] Baseline backend (`pytest`) and frontend (Vitest) test runners execute and pass on the walking skeleton.
