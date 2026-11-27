# Agent changelog

## P0-02: Docs templates + CI (sonnet-builder)
- Added `docs/templates/{task-card,review}.md`, `docs/requests.md` (request format) and `docs/README.md` (index + work loop from PLAN.md 3.2).
- Added `.github/workflows/ci.yml` (Node 22: `npm ci`, `npm run check`, `npm run build`; separate PR-only Playwright e2e job) and `.github/pull_request_template.md`.
- YAML validated with PyYAML. No TODOs. Note: CI depends on P0-01 providing `check`, `build`, `test:e2e` scripts and a `package-lock.json`.
