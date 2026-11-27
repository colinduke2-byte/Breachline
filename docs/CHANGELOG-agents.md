# Agent changelog

## P0-02: Docs templates + CI (sonnet-builder)
- Added `docs/templates/{task-card,review}.md`, `docs/requests.md` (request format) and `docs/README.md` (index + work loop from PLAN.md 3.2).
- Added `.github/workflows/ci.yml` (Node 22: `npm ci`, `npm run check`, `npm run build`; separate PR-only Playwright e2e job) and `.github/pull_request_template.md`.
- YAML validated with PyYAML. No TODOs. Note: CI depends on P0-01 providing `check`, `build`, `test:e2e` scripts and a `package-lock.json`.

## P0-01: Scaffold + core contracts (opus-engineer)
- Tooling: Vite 8 + TS 6.0 (strict, `noUncheckedIndexedAccess`) + Phaser 4.2.1, ESLint 10 flat config + typescript-eslint, Prettier, Vitest 5, Playwright (5 projects, smoke test). Aliases `@sim @data @game @meta @audio`. `npm run check` = typecheck (app + DOM-less `tsconfig.sim.json`) + lint + 134 unit tests. TS pinned `~6.0.3` (typescript-eslint supports `<6.1`; TS 7 is not supported yet).
- Contracts: `src/data/schemas.ts` (all defs + shared building blocks: DamageSpec, StatusApplication, Buff/StatMods, TowerSelector, AreaSelector, Effect, Ability, UpgradePatch), `src/data/patch.ts` (patch resolution), `src/data/validate.ts` (`validateAll`), `src/sim/{events,commands,world,rng}.ts`, `src/sim/behaviors/types.ts` (module interface + registry). Reference examples in `src/data/examples/`.
- Sim guard: ESLint `no-restricted-imports/globals/properties` on `src/sim/**`, proven by `tests/lint/sim-guard.test.ts`; plus `tsconfig.sim.json` (no DOM/Node types) for src/sim + src/data.
- For Fable at G0: (1) loadout = pure function of (def, tiers): structural ops → set → (base+Σadd)×Πmul, cross-path `set` conflicts and set+add mixing on one numeric stat are validation errors; (2) first child keeps parent's unitId on pop; (3) pooled event payloads (listeners must copy); (4) buff stacking by stackKey + priority; (5) ability cooldowns tick only during rounds; (6) `validateAll` lives in `validate.ts`, not `schemas.ts` (avoids an import cycle). Full list in the P0-01 handback.
- Not done / stubbed: `ctx.fireProjectile/damageUnit/applyStatus` throw until Phase 1; only `grantCash`/`grantLives` effects execute (others reject `notImplemented`); `placeHero` rejects `notImplemented`; no projectile module registered yet. Playwright browser download is blocked here; e2e passes on system Chrome via `PW_CHANNEL=chrome` (desktop-chromium + pixel-7 projects).
- Suggested Sonnet tasks: P1 Pulse Turret real data (`src/data/towers/pulse.ts`, copy `examples/pulse-turret.ts`); unit roster Spark→Bulwark + bosses (`src/data/units.ts`, copy `examples/units-basic.ts`); rounds 1–10 (`src/data/rounds/standard.ts`); Dustfall Mine map JSON once the map editor exists.
