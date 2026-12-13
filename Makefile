.PHONY: check check-backend check-frontend hooks

check: check-backend check-frontend

check-backend:
	cd backend && uv run ruff check app tests scripts
	cd backend && uv run mypy app
	cd backend && uv run pytest

check-frontend:
	cd frontend && npm run lint
	cd frontend && npm run typecheck
	cd frontend && npm test
	cd frontend && npm run build

hooks:
	git config core.hooksPath .githooks
