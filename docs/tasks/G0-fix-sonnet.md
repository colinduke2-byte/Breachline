# G0-fix-sonnet: Fix G0 findings F14–F16
- **Tier:** sonnet-builder
- **Phase / gate:** Phase 0 → G0 delta review
- **Depends on:** G0-fix-opus (runs after it, not in parallel)
- **Owns:** eslint.config.js, tests/lint/**, src/data/examples/** (descriptions and tests only, no structural changes), tests/sim/** (only for the F15 tests), .github/workflows/ci.yml

## Deliverables
- **F14:** lint guards.
  - Ban `Math.sin`, `cos`, `tan`, `atan2`, `asin`, `acos`, `exp`, `log`, `pow` and `hypot` in `src/sim/**`, with a message pointing to the deterministic alternative.
  - Extend the `Math.random` / `Date` / `performance.now` bans to `src/data/**`.
  - Fix or remove the wrong lookup-table advice in the comment Fable cites.
  - Add lint-guard tests proving each ban fires.
- **F15:**
  - Remove hardcoded balance numbers from example descriptions. Use wording like "Increases fire rate" (stat deltas are computed by the UI from data later).
  - Strengthen the state-carry test to assert exact values.
  - Add a test for `targetRequired`.
- **F16:** make CI run the e2e job on pushes to `wave/**` branches as well as on PRs, so the Orchestrator can verify WebKit, Firefox and the iPhone profile on GitHub.

## Acceptance criteria
- `npm run check` is green.
- Each change is mapped in docs/CHANGELOG-agents.md.
- Committed on wave/0 with the standard trailers, staging only your own paths.
