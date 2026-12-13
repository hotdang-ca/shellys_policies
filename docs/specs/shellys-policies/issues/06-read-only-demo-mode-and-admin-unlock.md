# 06: Read-Only Demo Mode & Admin Passcode Unlock

**What to build:** Protect public deployments with an optional `READ_ONLY_MODE` and `ADMIN_PASSCODE` flow. Locally (`READ_ONLY_MODE=false`), Policy Manager mutations remain open with zero friction. When `READ_ONLY_MODE=true`, the backend rejects all mutation endpoints with `403` unless a valid `X-Admin-Passcode` header is provided (verified via constant-time comparison and failing closed if no passcode is configured), while the Policy Manager UI displays a read-only badge and an "Unlock Admin" modal that verifies the passcode, stores it in `sessionStorage` for the browser tab, and reveals mutation controls alongside a "Lock" button.

**Blocked by:** 05: In-App Policy Manager (Browse, Upload, Delete & Re-Index)

**Status:** ready-for-agent

- [ ] When `READ_ONLY_MODE=false` (default), all Policy Manager actions work without a passcode prompt.
- [ ] When `READ_ONLY_MODE=true`, upload, delete, and re-index requests without a valid `X-Admin-Passcode` header are rejected with `403` (including when `ADMIN_PASSCODE` is unset).
- [ ] In read-only mode, the Policy Manager UI shows a read-only indicator and hides/disables mutation actions until unlocked via the "Unlock Admin" modal.
- [ ] Entering a valid passcode verifies against the backend, stores the passcode in `sessionStorage` for the current tab, unlocks upload/delete/re-index actions, and provides a "Lock" control to clear it; entering an invalid passcode shows a clear error.
- [ ] Backend tests verify read-only enforcement (missing, invalid, unset, and valid passcodes) and frontend tests verify locked, unlock-error, unlocked, and re-locked UI states.
