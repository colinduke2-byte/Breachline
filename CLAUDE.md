# CLAUDE.md: Breachline

Browser tower defense game (BTD5-like mechanics, original sci-fi theme). Read `PLAN.md` for the full design and phases.

## Golden rules
1. **`src/sim/` must never import Phaser or touch the DOM.** It is pure, deterministic TypeScript (fixed 60 ticks/s, seeded RNG from `sim/rng.ts`). Never use `Math.random()` or `Date.now()` in sim code.
2. **All balance numbers live in `src/data/`** and are validated by zod schemas in `src/data/schemas.ts`. Logic code must not contain tuning constants.
3. **Phaser layer = render + input only.** It reads sim state and sends commands. It never mutates sim state directly.
4. **No per-tick allocations** in hot paths (units, projectiles, targeting). Use pools and preallocated arrays.
5. **Upgrade rule (paths v2, Colin 2026-11-29):** a tower has 2 paths × 4 tiers (legacy) or 3 paths × 5 tiers. At most one path above T2, at most two paths above T0 (e.g. 5-2-0, 0-2-5; never 3-3-0). For 2×4 towers this is the original 4/2 rule. **One T5 per tower type** on the map (`rules.maxT5PerType`, Colin 2026-11-29). Enforced in sim (`src/sim/upgrades.ts`), not UI.
6. Original IP only: no Ninja Kiwi names, art, sounds or "monkey/bloon" terms in code or assets.

## Team (see PLAN.md §3)
- **Orchestrator** = the main session (Opus). Writes task cards in `docs/tasks/`, spawns workers in git worktrees, merges into `wave/<n>`, and routes findings. Doesn't do bulk work itself.
- **`fable-reviewer`** (Fable): gate reviews G0–G4, delta reviews, escalated diagnosis. Read-only. Give it the wave diff + task cards + test output, never "look around the repo".
- **`opus-engineer`** (Opus): sim core, math, perf, determinism, primitives, saves, PWA, balance runner, integration, BLOCK fixes.
- **`sonnet-builder`** (Sonnet): bulk content against frozen interfaces: tower data, roster, rounds, art, UI, audio, maps, tests, tuning.
- Routing:
  - new architecture/math/perf/contracts → Opus
  - fill in an existing pattern → Sonnet
  - quality judgment → Fable
- Escalation: Sonnet fails twice → Opus. Opus stuck twice → Fable diagnoses → Opus fixes.
- `main` only moves forward after a Fable PASS (or after the delta review of a PASS WITH FIXES).

## Commands
- `npm run dev`: dev server (`npm run dev -- --host` to test on iPhone over LAN)
- `npm run check`: typecheck + lint + unit tests. **Must pass before you finish any task.**
- `npm run test:e2e`: Playwright smoke tests (desktop + mobile landscape)
- `npm run atlas`: rebuild sprite atlases from `assets/svg/`
- `npm run balance -- --map outpost --difficulty hard`: headless balance report

## Conventions
- TypeScript strict. Named exports. Small modules. Composition over inheritance (tower = stats + behaviors).
- Event names and the behavior interface are **frozen after gate G1**. Only Opus engineers may change `schemas.ts`, `sim/world.ts` events or `sim/behaviors/types.ts`.
- Every new sim feature ships with Vitest tests in `tests/sim/`.
- Logical resolution 1600×900. Touch targets ≥ 44px. Respect safe-area insets.
- When working in parallel: **only edit the directories your task owns** (see PLAN.md §3 Phase 2 table). If you need a change elsewhere, write it down in `docs/requests.md` for the Orchestrator.
- On finishing a task: append a 3–5 line summary to `docs/CHANGELOG-agents.md`.

## Glossary
- **Layer**: one tier of a Swarm unit. Popping a layer pays $1 and spawns its children.
- **RBE**: total layers inside a unit, including all children. Used for leak damage and round budgets.
- **Lane**: a path a unit follows (`ground-0`, `ground-1`, `air`).
- **Shards**: meta currency earned per match.
