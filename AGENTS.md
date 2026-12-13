## Agent skills

### Issue tracker

Local markdown files under `docs/specs/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five canonical triage roles (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` and `docs/adr/` at the repo root). See `docs/agents/domain.md`.

### Sensitive data

`data/policies/` holds private local workplace documents — never read, sample, or commit files there. Use `data/sample_policies/` for all development, tests, and evaluation.

### Verification & review

Run `make check` before committing (enforced by `.githooks/pre-commit` via `make hooks`). Review against `CODING_STANDARDS.md` and `GLOSSARY.md`.
