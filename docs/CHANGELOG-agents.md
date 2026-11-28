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

## G0-fix-opus: G0 findings F1–F13 (opus-engineer)
- `npm run check` green: 197 tests (was 134); `npm run build` green. SNAPSHOT_VERSION 1 → 2.
- F# → change → test (tests/sim/…):
  - **F1** patch format (`src/data/patch.ts`, `UpgradePatchSchema`): cross-path add/remove of the same behavior/ability id is an error; new `append` op for arrays; `set` may create optional fields/objects (re-parse + new unknown-field check catch typos); per-patch `optional` list skips absent targets (must be used by its patch and apply somewhere); decision 2 loosened: a `set` discards the SAME path's earlier add/mul/append, other path stacks on top, cross-path set/set still an error; one patch may not set+add one stat. Resolved loadouts are now re-parsed (defaults filled). Pulse B4 is `set pierce 100`; new reference `examples/patch-patterns.ts`. → patch.test.ts `F1.1 …` (the [4,2] case), `F1.2 append …`, `F1.3 set may create …`, `F1.4 / decision 2 …`; schemas.test.ts `one patch both setting and adding the same stat`.
  - **F2** deferred removal (`src/sim/units.ts`): `kill` marks dead, pops transform in place, extras append, stable `compact()` once per tick (tick step 8); queries skip dead; `ctx.isAlive`; `damageUnit(self, ref, damage, scale): number` (layers popped). → units.test.ts `killing a unit mid-loop does not move any other unit`, `appended units go to the end; compaction is stable`.
  - **F3** buffs: generic stat vocabulary `range/rate/damage/pierce` + `grantCamo` (`BuffSchema.add/mul`, strict keys), `pathMods` only for scope `self` and validated against the owner's loadouts, new scope `range` (aura radius = source range), research must be `global`; `src/sim/buffs.ts` (`combineBuffs` stacking, `buffed*` helpers, round-half-up min-1 pierce), `applyPathMods` skips missing paths; `TowerSelf.buffs`; heroes are buff targets. → buffs.test.ts `buff layering …`; patch.test.ts `F3 buffs …` (typo'd Storm Gatling buff now fails).
  - **F4** undo refund only if `TowerState.used` is false, same epoch AND build phase (`isUndoSale`); ability use and every world-affecting ctx call set `used`. → world-g0.test.ts `place → use cash ability → sell no longer mints cash`, `placing during a round … no free rental`.
  - **F5** `BehaviorModule.onSignal`; `fillRamp` → generic `signalBehavior { behaviorId, signal, value }`; `collectTower` command (`SIGNAL_COLLECT`, reject `notInteractive`). → world-g0.test.ts `F5 signals …`.
  - **F6** `GameMode` drops `freeplay`; `WorldState.freeplay`; `continueFreeplay` (phase won, standard mode → build, `freeplayStarted`); round source seam `WorldConfig.roundGenerator` (pure, re-run on restore). → world-g0.test.ts `restoring a winning snapshot then continueFreeplay …`.
  - **F7** spec: extra children inherit the popping projectile/AoE hit-list; `layerPopped.childType`, `unitRegrew`, `UnitStore.origin` column (children inherit). → world-g0.test.ts `F7 split identity data`.
  - **F8** `rbeAt` = ceil(authored layer RBE × hp/maxHp) + childRbe (new `maxHp` column): HP multipliers never add layers. → world-g0.test.ts `unitHpMul 2: round 1 costs 12, round 2 costs 10 + 4×2`.
  - **F9** whole-loadout re-parse (top-level stats), radius-scope refine, `addBehavior` effect id collisions and `signalBehavior` targets per combination, heroes through the same checks, support drops can't use source-tower effects. → patch.test.ts `F9 validateAll holes` (6 cases).
  - **F10** status stacking defined (`isStrongerStatus` in `src/sim/status.ts`: strictly stronger replaces wholesale incl. credit, else refresh duration), tick-order slots for timers/expiry, buff recompute, statuses/regen, compaction; all match timers pause in build. → buffs.test.ts `status stacking …` (10 cases).
  - **F11** `queryRadius` returns store order (no sort), truncation = first matches. → world-g0.test.ts `no id sort: output follows the store`.
  - **F12** default registry is `createDefaultRegistry()`; missing modules throw at `createWorld` unless `allowMissingBehaviors`; compiled loadouts deep-frozen; `world.state`/`world.units` are `DeepReadonly`/`UnitView`, cheats via `internals()` (`src/sim/testing.ts`); `WorldSnapshot.contentHash`. → world-g0.test.ts `F12 world surface` (4 cases).
  - **F13** `cashChanged.towerId`, `bossDamaged`, `commandResult.entityId`, pop cash aggregated to one `cashChanged` per tick (`creditPop`). → world-g0.test.ts `F13 event payloads` (3 cases).
- Also fixed the wrong lookup-table advice in the src/sim/world.ts header (part of F14's comment item; the lint bans are still Sonnet's).
- Suggested Sonnet tasks: none new; G0-fix-sonnet (F14–F16) can proceed. Phase 1 Pulse data should copy the B4 `set` pattern and `patch-patterns.ts`.

## G0-fix-sonnet (F14-F16)
- F14: eslint.config.js bans Math.sin/cos/tan/atan2/asin/acos/exp/log/pow/hypot in src/sim/** (message names the deterministic alternative); new DATA_GUARD_RULES extend the Math.random/Date/performance bans to src/data/**. Tests in tests/lint/sim-guard.test.ts prove each ban fires (plus data and exact-Math controls). The wrong lookup-table advice in the src/sim/world.ts header was already fixed by Opus (F1-F13); no other copy found (src/sim/lanes.ts "lookup table" is about arc length, not trig, and is untouched).
- F15: pulse-turret.ts descriptions are now qualitative and the header says numbers live only in patches. tests/sim/world.test.ts: state-carry test now asserts identity and exact pre-upgrade state via an onDefChanged spy (prev/next checked); added targetRequired tests (point ability: missing, partial, NaN, Infinity rejected; valid accepted; untargeted needs none).
- F16: .github/workflows/ci.yml e2e job now also runs on pushes to wave/** branches.
- TODO/not done: `heroAlreadyPlaced` is still untestable (placeHero is unconditionally notImplemented until Phase 3). Also the pre-existing numbers in src/data/examples/patch-patterns.ts descriptions were already qualitative; no change.

## P1-02 (Phase 1 game data + lint hardening)
- Data: `src/data/units.ts` (Spark/Drone/Striker), `src/data/towers/pulse.ts` (Pulse Turret: cost 200, range 160, interval 0.95, dmg 1, pierce 2, speed 900; A: x0.8 / count 2 / x0.55 / x0.8 + storm ability; B: +40 range / +1 pierce + AP / +4 pierce, speed and lifetime x1.5 / pierce 100 + dmg 2), `src/data/maps/dustfall-mine.json` (serpentine ground lane, 6 bends, 3770 px, halfWidth 22, air lane, 3 blocked), `src/data/rounds/standard.ts` (r1-10), `src/data/standard.ts` (`standardContent`, `dustfallMine`). The bundle is `partial` (10 rounds < finalRound) until Phase 2.
- Lint (G0 D5/D6): Math is now an allow-list in src/sim and src/data (`no-restricted-syntax`; `**`, `**=` and `const {x} = Math` banned); `RENDER_LAYER_GUARD_RULES` blocks `@sim/testing` and `WORLD_INTERNALS` in src/game, src/meta, src/audio. Fixture tests in tests/lint/sim-guard.test.ts. No existing code needed changes.
- Tests: tests/sim/content-standard.test.ts (validateAll, map geometry, Pulse numbers, rounds). Beatability is an analytic fluid-model check only.
- TODO: the real-sim zero-leak test for r1-10 is an `it.todo` until P1-01's `projectile` module lands. Round tuning is first-pass for the Phase 4 balance runner.

## P1-07 (starter SFX)
- `src/audio/`: `sfxr.ts` (pure seeded synth), `presets.ts` (15 presets), `throttle.ts` (pure), `AudioManager.ts` (lazy unlock/bake on first pointerdown/keydown/touchend, SFX/music gains, DynamicsCompressor limiter, music crossfade stub), `events.ts` (`attachSimAudio`, type-only sim imports). Docs: `docs/audio.md`.
- Throttle: 50 ms window; pop group (pop1..4, rotating) max 3, pulseShot 2, leak 1, others 2.
- Tests in `tests/audio/audio.test.ts` (determinism, range, preset length, throttle, mock AudioContext, event mapping).
- TODO: no music tracks; `popBig` is not wired to any event (needs a boss/big-layer signal); `roundEnded` is unmapped (only `gameWon` plays `roundWin`).
## P1-05 (playtest deploy + PWA shell)
- `.github/workflows/deploy.yml`: build with `GITHUB_PAGES=1`, deploy via configure-pages/upload-pages-artifact/deploy-pages on push to `main` and `wave/**` (plus manual dispatch). vite `base` is `/Breachline/` only when `GITHUB_PAGES=1`.
- PWA via `vite-plugin-pwa` (autoUpdate, fullscreen, landscape, theme/background derived from `COLORS.background`, precache of all build output); `src/pwa.ts` registers the SW in prod and calls `navigator.storage.persist()`; one import line in `src/main.ts`.
- Icons: `public/icons/icon.svg` (+ maskable SVG), PNGs 192/512/maskable/apple-touch generated by `scripts/make-icons.mjs` with `sharp` (devDependency; installed fine). index.html: apple-web-app meta, status bar style, icons, `touch-action: none` on `#game`. `docs/PLAYTEST.md` written.
- Note: `scripts/make-icons.mjs` is a new file outside the card's owned list (icon regeneration helper only). TODO: none.
## P1-06 art (sonnet-builder)
- Added original SVG art: units (spark/drone/striker + 2 pop frames each, face +x), Pulse base/heads (base, a3, a4, b3, b4; heads point +x, pivot at 96x96 centre), projectile, 13 UI icons, Dustfall Mine background; `assets/palette.json`.
- `tools/gen-dustfall-bg.ts` generates the background from `dustfall-mine.json` (run `node tools/gen-dustfall-bg.ts`; `npx tsx` is not installed). Path surface is 2*halfWidth+4, border 2*halfWidth+16.
- `src/game/assets/manifest.ts` (`manifest`, `preloadAll(scene)`, 2x raster, bundler URLs via import.meta.glob) + `tests/assets/`. `docs/art/preview.{html,png}` is the contact sheet.
- TODO: `tower-pulse` key = static base, `tower-pulse-head` = base head; renderer must draw the head per tier key. Remaining roster art and `ability-*` icons beyond storm are Phase 2.
## P1-04 (side panel HUD against the UI port)
- `src/game/ui/hud/` (Hud, format, diff, theme, widgets) renders `UiViewModel` and calls `UiActions` only; sections rebuild on signature change, once per frame in `Hud.update()`. Icons are placeholders keyed by `iconKey` (an atlas texture with the same key is used automatically).
- `src/game/ui/mockPort.ts` (`createMockUiPort`, fake state machine + debug hooks), `src/game/scenes/HudPreview.ts` reachable via `?scene=hud-preview` (`&touch=1`, `&state=tower|upgraded|placing|boss|toast|won|lost`); `src/main.ts` only got the query switch.
- Tests: `tests/ui/` (format, diff/versioning, mock port; no Phaser). Screenshots: `docs/screens/p1-04-{desktop,pixel7}-*.png`.
- Notes: single global `version` in the port, so per-section diffing uses derived signatures. Support Drops row not built (not in the port). Upgrade cards are tight at 22px in the 2-column layout; long deltas wrap. Settings button is a stub (`onSettings` option).
## P1-01: Combat sim core + G0 carry-over (opus-engineer)
- The sim fights. It has a spatial grid, targeting, the pooled projectile pool and `projectile` behavior, and the full damage pipeline (immunity/bypass, vsBoss/vsFlying, fortified, overkill into every child). It also has the golden replay, a perf bench and the render read API. `npm run check` is green with 283 tests (was 213); `npm run build` is green. SNAPSHOT_VERSION is now 3.
- D#/deliverable → change → test (tests/sim/…):
  - **D1**: the world applies damage/pierce buffs at the ctx boundary. `fireProjectile` samples them at fire time and stores amount/pierce/splash on the projectile; `damageUnit` applies buffs × `scale`. Rule 2 is rewritten. → g0-delta `D1 …` (4 cases).
  - **D2**: prefix discard in `effectiveOps` (patch.ts); add/remove of behavior/ability X is a barrier for `behaviors.X.`. Schema rule 2 is rewritten. → g0-delta `D2 …` (both review cases + stacking).
  - **D3**: the timer idiom is `cooldown -= dt*rateFactor`; `rateFactor` is clamped to [0, 16]; the schema requires `mul.rate` > 0 and `add.rate` > −1; `beats` breaks the final tie by list position; `buffedInterval` is display-only. → g0-delta `D3 …` (5 cases, incl. no `"cooldown":null`).
  - **D4**: `ctx.inRound` + rule 7; idle cooldown clamps to 0; `BehaviorModule.signals`; `collectTower` and signal delivery use it; `createWorld` rejects undeclared `signalBehavior` targets. → g0-delta `D4 …` (4); world-g0 F5/F12 updated.
  - **D6**: `World.rng` is now an ES `#rng`. → g0-delta `D6 …`.
  - Grid (`sim/spatial.ts`) → spatial.test.ts. Targeting + aim → targeting.test.ts. Projectiles, hit list and F7 inheritance → projectiles.test.ts. Damage → damage.test.ts. Golden → golden.test.ts (hash `0edb730b`, cash 468, lives 136, 153 pops + 14 leaked = 167 RBE). Perf → perf.test.ts.
- **Perf** (Node 22, 2 vCPU container), 1,500 units + 40 towers + ~402 projectiles (max 416) for 600 ticks: **0.71–0.74 ms/tick**. A churn scenario (a stream of 4-child splitters popped under load) runs at about 0.05 ms/tick. Pool sizes (units, projectiles, grid, scratch, event payloads) don't grow after warm-up; this is asserted. The CI budget is 10 ms.
- **Read API for P1-03.** Read between ticks; it's zero-copy and has no dead slots; full doc in the src/sim/world.ts header.
  - `world.units`: `id`, `x/y`, `prevX/prevY` (lerp with alpha), `type` → `content.units[t].def` (changes in place on pop), `lane`, `mods` (masks.ts), `hp/maxHp`.
  - `world.projectiles`: `id`, `x/y`, `prevX/prevY`, `dirX/dirY`, `visual` → `world.projectileVisualKeys`, `tower`.
  - `towerList()[i].state.aimX/aimY`: facing; the renderer does `Math.atan2`. (0, −1) means it hasn't aimed yet.
  - Events for fx: `projectileFired`, `layerPopped`, `unitRemoved`, `bossDamaged`, `unitLeaked`.
- **Contracts touched**: listed in docs/tasks/P1-01.md, "Contracts touched". The headline items are rules 2/6/7, `ctx.inRound`/`ctx.aim`/`module.signals`, buff rate schema + tie-break, prefix patch discard, `TowerState.aimX/aimY`, `WorldSnapshot.projectiles`, `world.projectiles`, `world.rng` removed, and `UnitView.prevX/prevY`.
- Decisions to confirm at G1:
  1. Overkill carries into every child, converted to raw damage per layer multiplier.
  2. Projectiles ignore camo for collision and pass through units they can't damage.
  3. Splash excludes the directly hit unit, picks in store order, and doesn't add its children to the projectile hit list.
  4. The hit list is a 32-entry ring.
  5. Extra children are spread deterministically (no RNG).
  6. Pop cash is `cashPerLayer` per layer. Freeplay pop-income scaling is still Phase 3.
- Deferred / not done:
  - The status engine: `applyStatus`/`onHit` are a no-op hook `applyStatusTo` (Phase 2).
  - The buff runtime (tick step 4).
  - Projectile specs created at runtime: hero levels that `set` projectile fields, or pathMods buffs, need interning (Phase 2/3). `fireProjectile` throws on an un-interned spec.
  - Freeplay HP/pop scaling (the hook is `layerHp`).
  - Zero allocation is verified by inspection plus the pool-size assertions, not by heap profiling.
- Suggested Sonnet tasks:
  - Projectile-only towers: Rail Sniper data (high speed + pierce), Drone Bay guns (homing). Copy `examples/projectile-patterns.ts`.
  - Missile Battery data on `splash` (ground-only, blast).
  - A Scatter Node ring (`spreadDeg: 360`).
  - Unit roster Void → Bulwark + bosses (the pipeline handles immunities/fortified/boss multipliers).
  - Tests per tower: rounds 1–14 beatable by each tower type on Dustfall, using the golden-test harness pattern.

## P1-08: headless beatability tests (sonnet-builder)
- Added `tests/sim/beatability.test.ts` and `tests/sim/standard-harness.ts`; replaced the `it.todo` in `content-standard.test.ts` with a real sim test. No tuning changes: every round passed first try. Sim looked correct.
- Spots (valid per `world.check`): (1000,265), (300,495), (1000,705). Medium, seed 2026.
- Per-round leaks / cash after (lives stayed 150 in every scenario):

| Round | 3 unupgraded: leaks / cash | 1 tower + greedy upgrades: leaks / cash | Spam bot: leaks / cash |
|---|---|---|---|
| 1 | 0 / 171 | 0 / 571 | 0 / 171 |
| 2 | 0 / 298 | 0 / 548 | 0 / 298 |
| 3 | 0 / 433 | 0 / 383 | 0 / 233 |
| 4 | 0 / 577 | 0 / 427 | 0 / 177 |
| 5 | 0 / 734 | 0 / 334 | 0 / 334 |
| 6 | 0 / 894 | - | 0 / 294 |
| 7 | 0 / 1075 | - | 0 / 275 |
| 8 | 0 / 1263 | - | 0 / 263 |
| 9 | 0 / 1456 | - | 0 / 256 |
| 10 | 0 / 1676 | - | 0 / 276 |
- TODO: none. Note the margin is large (zero leaks even with one turret in r1-5), so rounds 1-10 may be too easy; Phase 4 balance runner should judge.
## P1-03: Phaser game layer (opus-engineer)
- First playable build. It has Dustfall Mine with the real background, Pulse Turrets placed by mouse (click) or touch (the ghost is drawn 70 px above the finger, then you confirm with ✓/✕), upgrades, sell, targeting, rounds 1-10 with fast-forward, win/lose and restart. The Sonnet HUD runs unchanged on the new `SimUiPort` (`src/game/ui/simPort.ts`). Other new modules: `loop/stepper.ts` (fixed step × speed, catch-up capped at 4×speed ticks per frame, backlog dropped), `views/` (pooled Unit/Projectile/Tower/Ghost views and Effects: pop debris, leak flash, boss-only shake, `reducedEffects`), `input/placement.ts`, `ui/statDeltas.ts`, `ui/rejectText.ts`, `matchContent.ts` (the final round = authored count, set as a game-layer override; `?stress=N`), `debug/FrameOverlay.ts` (backtick or `?debug=1`), and a Boot loading bar. Extra hotkeys: `,`/`.` upgrade, Tab cycles targeting, P pauses (the HUD's pause button does the same). The game auto-pauses on `visibilitychange` and in portrait.
- Fix: production builds inline small SVGs as URL-encoded `data:` URIs, which Phaser's loader `atob`s and crashes on. `assetUrl` now re-encodes them as base64 (`toLoadableUrl`). Before this fix, the deployed build would never have got past Boot.
- Tests: tests/game (stepper, placement/confirm-anchor, rejectText, statDeltas, matchContent, simPort against a real world including the r1-10 win, assetUrl): 39 tests. `npm run check` 463 passed. e2e `tests/e2e/play.spec.ts` (desktop-chromium + pixel-7-landscape via `PW_CHANNEL=chrome`): 7 passed, 1 skipped (the perf test runs on desktop only). Screenshots: `docs/screens/p1-03-{desktop,pixel7}-{placing,round,tower}.png`, `p1-03-desktop-stress.png`.
- **Frame time** (headless system Chrome, 2 vCPU container, software GL = llvmpipe): 320 units + 2 towers at 3×, JS CPU per frame (PRE_STEP→POST_RENDER) **3.1 ms avg / 12.3 ms max**, sim 0.26 ms/frame. Idle is 1.4 ms. The frame interval was 55 ms (18 fps), but empty-scene software rasterization alone gives 42 ms (24 fps), so the frame interval here is GPU-emulation bound and does not reflect real devices. It still needs an on-device check on the iPhone 13.
- **Contracts touched:** no frozen contract changed. `port.ts`, the HUD, sim events, schemas and the behavior interface are untouched. Additive changes: `window.__breachlineTest` (a `GameTestHook`; `window.__breachline` is still the Phaser.Game), and `assetUrl` now returns base64 data URIs (`toLoadableUrl` export) in `src/game/assets/manifest.ts`.
- Known gaps: Storm Gatling's `buffTowers` effect is not implemented in the sim yet, so using the ability toasts "Coming soon". The camera shake moves the HUD too (main camera). `unitLeaked` has no position, so the leak flash plays at every ground exit. iPad in desktop-mode Safari is detected as PC (use `?touch=1`). WebKit was not run (no browser available here). Phase 1 runs `unlockAll`, so the T3/T4 XP gates are not exercised in play (they are covered in simPort tests).
- Suggested Sonnet tasks: (1) settings panel behind the pause button (volume, Graphics Low → `Effects(reducedEffects)`), (2) floating "+$N" text and a muzzle flash on `projectileFired`, (3) per-tower e2e screenshots for upgraded heads (a3/a4/b3/b4) once more towers exist.

## G1-fix-sonnet (F1: e2e touch/mouse flow)
- tests/e2e/play.spec.ts: expected flow now comes from `info.project.use.hasTouch`, not the project name, so `iphone-13-landscape` expects touch and the `touch === (tag === 'pixel7')` assertion is gone.
- Added a ready wait (sim in `build` phase and canvas laid out) before the first interaction, to make the WebKit/iPhone path less timing dependent.
- Only desktop-chromium and pixel-7-landscape write to the committed docs/screens/p1-03-*.png; other projects write to the Playwright output dir.
- Local: desktop-chromium and pixel-7-landscape pass (7 passed, 1 skipped). iPhone/WebKit not run locally; needs GitHub CI. TODO: if a WebKit-only failure appears, escalate to opus.
## G1-fix-opus: G1 findings F2–F6 (opus-engineer)
- All changes are additive. e2e desktop-chromium (`PW_CHANNEL=chrome`) passes 4/4. `npm run check` is green with **484 tests** (up from 468: 12 in tests/sim/g1-fixes.test.ts and 4 in tests/game/g1-fixes.test.ts), and `npm run build` is green. The **golden replay hash did not change** (`0edb730b`). The golden run fires no splash or homing shots, and the larger ring changed no outcome there. SNAPSHOT_VERSION is unchanged.
- F# → change → test (in the g1-fixes tests unless noted):
  - **F2** (world.ts `collide`/`splash`): `nextUnitId` is recorded before each direct hit, and splash skips the unit hit directly and every id ≥ that value. The rule is per hit: a later hit in the same sweep may splash an earlier hit's children. The rule is written in the schemas.ts `splash` doc, the `fireProjectile` doc and examples/projectile-patterns.ts. → Fable's lone quad case (4 sparks survive, same as without splash), the "pre-existing neighbours are still splashed" case, and the per-hit rule case.
  - **F3** (world.ts `collide`): when a projectile directly hits its homing unit, `homing[i] = -1` is set, so it flies straight on with its spare pierce and never retargets. This is written in the schema `homing` comment and the `fireProjectile` doc. → Fable's case with a second unit behind the target (shell hit once, spark behind popped), plus a case for direction kept, homing cleared and the shot not parked.
  - **F4**: the ring stride is now per world. `CompiledContent.hitListCap = hitListCapFor(specs, units)` is computed as the largest interned pierce × the largest leaf count over unit types, clamped to [`HIT_LIST_MIN` 32, `HIT_LIST_MAX` 256] (constants.ts; `HIT_LIST_CAP` was removed). `ProjectileStore(capacity, hitCap)` takes the stride. `compact` copies only the used entries, `restore` rejects an oversized list, and the ring stays as the fallback. → a dense stack of 20, 40 or 80 shells within 4 px with pierce 100 and a slow shot: every shell is hit exactly once. Other tests cover `hitListCapFor` bounds, the world cap of 256 for the current content, and ring wrap + compact + snapshot round trip.
  - **F5**: (1) `ctx.scratch(slot, minLength): Int32Array` was added, with `SCRATCH_SLOTS = 2` in behaviors/types.ts. These are world-owned, grow by doubling and are reused. Rule 1 and the query-then-damage snippet now point to them. (2) `unitLeaked` gains `x`, `y` (the lane's exit waypoint) and `lane` (lane id). Effects.ts now pulses only that lane's exit, with one timer per exit. (3) The `TargetsSchema` and `fireProjectile` docs now say the domain is the tower's `loadout.targets`, with no per-spec override yet. → a test for ground and air leak payloads; a scratch probe (per-slot buffers, growth, reuse across ticks, bad slot throws); tests/game: a fake-scene Effects test that draws one circle at the leaking lane's exit and then clears.
  - **F6**: `SelectedTowerVM.targetingModes` is wired in simPort (from the def) and mockPort (all four). The HUD button cycles through it via the new `nextTargetingMode` in hud/format.ts. → tests/game: adapter equals def, mock carries the field, cycling. The remaining F6 gaps (point abilities, collect, `$`/`%` delta units) are in docs/tasks/CARRYOVER-G1.md.
- **Contracts touched (all additive, flag for the G1 delta review):** `BehaviorContext.scratch` + `SCRATCH_SLOTS` (types.ts); `unitLeaked.{x,y,lane}` (events.ts); `SelectedTowerVM.targetingModes` (port.ts); `CompiledContent.hitListCap` and `hitListCapFor`; doc text for `homing`, `splash` and `TargetsSchema` (schemas.ts; no schema shape change). Internal: `HIT_LIST_CAP` was replaced by `HIT_LIST_MIN/MAX`, and `ProjectileStore` has a new optional ctor argument. Outside the owned dirs, I touched src/game/views/Effects.ts (the card asks for the leak flash), src/game/ui/mockPort.ts (the review asks for the new field) and comment-only edits in src/data/examples/projectile-patterns.ts.

## P2-12 unit art (sonnet-builder, p2/art-units)
- Added SVGs for Racer, Swarmer, Void, Cryo, Hybrid, Plated, Prism, Bulwark (+2 pop frames each) and bosses Carrier/Dreadnought/Titan (128/192/256px, 3 damage overlays `-dmg-0..2`, 4-frame explosion `-pop-0..3`); fx-camo/regen/flying/frozen/burn/stun in `assets/svg/fx/`.
- Manifest: `// units (P2-12)` block plus `bossUnit` helper; tests in `tests/assets/p2-12-units.test.ts`. Contact sheet: `docs/art/units-preview.{html,png}`.
- TODO: units.ts only has spark/drone/striker; the Orchestrator/data builder must point the new units' `visualKey` at `unit-<id>`. Boss damage overlays are drawn over the body by the render layer (no render code written here).
## P2-13: tower art for towers 2-9 (sonnet-builder)
- Added base, default head and A3/A4/B3/B4 heads for scatter, sniper, missile, cryo, arc, drone, ore and laser (96x96, head faces +x, pivot at centre), in `assets/svg/towers/<id>-base.svg` and `<id>-head-{base,a3,a4,b3,b4}.svg`. Keys are `tower-<id>[-head|-a3|-a4|-b3|-b4]`.
- Effect sprites: `proj-scatter`, `proj-sniper`, `proj-missile`, `proj-cryo` (pulse ring), `proj-arc` (lightning segment), `proj-drone-dart`, `proj-laser-beam` (horizontally tileable texture), `proj-ore-pickup`, plus the patrol drone sprite `tower-drone-craft`. Ability icons (`ability-*`): maelstrom, supply-drop, overwatch, bunker-buster, shockwave, absolute-zero, tempest, strafing-run, orbital-strike, central-reserve, solar-lance. Storm already existed.
- Manifest entries sit in a `// towers (P2-13)` block after `ability-storm`. Tests: `tests/assets/p2-13-towers.test.ts` (keys, sizes, distinct heads, palette-only colours, tileable beam). Contact sheet: `docs/art/towers-preview.png` (+ `.html`).
- TODO: the data files for these towers must use the keys above (the card did not fix names for the drone craft or ore pickup; I chose `tower-drone-craft` and `proj-ore-pickup`). The Overwatch tier is passive in PLAN; its icon is kept anyway as `ability-overwatch`.
## P2-10 swarm roster + rounds 1-80 (sonnet-builder)
- Added Racer..Titan to `src/data/units.ts` per PLAN 1.3 (visual keys `unit-<id>`, distinct layer colors; Bulwark hp 10, Carrier 200 / Dreadnought 700 / Titan 4000, all fortifiable). Unit RBE: spark 1, drone 2, striker 3, racer 4, swarmer 5, void 11, cryo 11, hybrid 23, plated 23, prism 47, bulwark 104, carrier 616, dreadnought 3164, titan 16656.
- Rounds 11-80 are generated by `tools/round-gen.ts` (budget curve + slot tables + hand-placed boss rounds) into `src/data/rounds/standard-11-80.ts`, spread into `standard.ts`. Milestones: flying r15, camo r22, void r24, regen r25, plated r28, cryo r27, Carrier r40, Dreadnought r60, Titan r80 (only r80). r11-14 are Spark..Swarmer, no modifiers.
- Tests: `tests/sim/p2-10-swarm.test.ts` (roster, RBE, milestones, monotone-ish RBE, spawn windows, visual keys; prints the table). Outside-ownership test edits, needed because the content grew from 10 to 80 rounds: `content-standard.test.ts` (rounds describe sliced to 1-10, full-validate now passes, first-3-units assertion), `tests/game/simPort.test.ts` (match capped at 10 rounds via `finalRound: 10`), `tests/game/matchContent.test.ts` (min(60, authored)).
- RBE per round: r11 118, r12 128, r13 131, r14 146, r15 149, r16 166, r17 175, r18 186, r19 203, r20 216, r21 232, r22 252, r23 262, r24 303, r25 328, r26 323, r27 386, r28 440, r29 383, r30 434, r31 511, r32 495, r33 524, r34 550, r35 611, r36 698, r37 705, r38 890, r39 822, r40 1162 (Carrier), r41 890, r42 903, r43 935, r44 1219, r45 1033, r46 1096, r47 1124, r48 1956, r49 1216, r50 1407, r51 1379, r52 2122, r53 1569, r54 1612, r55 1859, r56 1731, r57 1741, r58 3090, r59 2048, r60 4637 (Dreadnought), r61 2479, r62 2620, r63 2817, r64 2956, r65 6333, r66 3500, r67 3662, r68 3965, r69 4162, r70 9018, r71 4755, r72 5139, r73 5592, r74 7484, r75 6369, r76 6799, r77 7272, r78 12622, r79 8409, r80 21911 (Titan). (r1-10: 20 25 32 40 52 54 74 80 84 110.)
- TODO / known: `tests/assets/assets.test.ts` fails 2 tests until the art builder adds `unit-racer`..`unit-titan` manifest entries and pop-debris frames (not mine to edit). Beatability of rounds 11+ and the 1-14 "any single tower" rule are unverified until towers and the balance runner exist; regen/flying runtime lands in P2-02.
## P2-11: Maps 2 and 3 + map editor (sonnet-builder)
- Added `verdant-hollow` (intermediate; ground-0 3,540 px, crosses itself exactly twice, glowing tree blocked in the loop centre, diagonal air lane) and `rimeholm-colony` (advanced; ground-0/ground-1 2,750 px each, mirrored, never cross, two ridge blocks, straight air lane). Both are registered in `src/data/standard.ts` (`verdantHollow`, `rimeholmColony`) with manifest entries in a `// maps (P2-11)` block.
- Generators `tools/gen-verdant-bg.ts` and `tools/gen-rimeholm-bg.ts` (shared helpers in `tools/gen-common-bg.ts`; run with `node`) emit the 1280x900 SVGs from the JSON. Contact sheet: `docs/art/maps-preview.png` (dustfall, verdant, rimeholm).
- Dev map editor at `/tools/map-editor/` (`npm run dev`): load a map, add/move/delete lane points and blocked polygons, shows lane lengths, exports JSON. Dev only, not in the build.
- Tests: `tests/sim/p2-11-maps.test.ts` (bounds, lengths, spawns clear, crossings, 2 ground lanes, flavor, background/JSON sync). `npm run check` green (504 tests).
- TODO: no pad zones on either map (no Drone Bay yet); the dustfall generator was not refactored onto the shared helpers. Round data still only targets Dustfall; Rimeholm's ground-1 needs rounds that use `lane: ground-1`.
## P2-14: HUD polish + settings + juice (sonnet-builder)
- HUD: upgrade cards are now stacked full-width (pips + buy/lock pill on top, name, flexing description, one line per stat delta), real `icon-<type>` damage icons with the Graphics glyph as a fallback, badges spread evenly (Ground spacing fixed), damage-type name + pops on one row. Closes the CARRYOVER-G0 HUD polish item (Support Drops port field is still Phase 3).
- Settings: `src/meta/settings.ts` (`SettingsStore`, localStorage with try/catch, sanitized) and `src/game/ui/settings/` panel behind the pause button and `P` (music/SFX sliders, Graphics Low/High, auto-start default, Unlock all (stored only), Resume/Restart/Quit). All controls >= 56 px. Low = pop pool ÷4, no shake, switched live (`Effects.setReducedEffects`).
- Juice (`views/Effects.ts`, `effectsConfig.ts`, `effectsMath.ts`): floating "+$N" from economy/ability/supportDrop `cashChanged` (at the tower) and from a boss dying (summed boss pop cash); muzzle flash on `projectileFired`; boss-hit and boss-death shake now scrolls the main camera while all HUD roots use scroll factor 0, so the panel no longer shakes (G1 known issue).
- Game.ts hooks (minimal): settings store/panel creation, `toggleSettings` replaces `togglePause` and the PAUSED text, settings applied to audio/effects/auto-start (auto-start default re-applied on every new world), key handling blocked while the panel is open. Hud gets an `isBlocked` option.
- Tests: tests/ui (settings, slider math, panel sizing, effects math, Effects juice with a fake scene). Screenshots: docs/screens/p2-14-{desktop,pixel7}-{tower,round,settings}.png.
- TODO: Quit to menu is a stub (panel shows a "later update" note) until a menu scene exists; export/import save code is not in this card; no boss-death event exists so it is derived from `bossDamaged` + `unitRemoved`.
## P2-02: Opus primitives II: drones, economy, modifiers, lanes, rounds (opus-engineer)
- **Done.** The `drone` behavior (orbit / figure8 / hunt patrols, turn-limited steering, per-drone rule-6 reloads, `airPriority`, count upgrades, `strafe` signal) with the `world.drones` render view (`DroneView`: stable `key`, prev/cur, heading, `world.droneVisualKeys`). Strike helpers `strikeCircle` / `strikeLine` (query-then-damage, store order, pierce limit). The `economy` behavior (payouts per round during rounds only, catch-up at round end, pickups + collect, Auto-Collect, vault with interest and capacity, `withdraw` signal, round-end bonus; selling collects first). Modifier runtime: regen growth to the origin (`buildRegenTable`, per-unit countdown reset on every pop, `unitRegrew`); camo/flying/fortified verified with tests; boss-bar data (`bossDamaged.unitType`, `belowHp`). Lanes: `MapDef.laneAlternation` `'unit'` (default, the old round-robin) or `'group'`, pinned lanes don't move the cursor, flyers to the air lane, leaks carry the lane. Freeplay: HP and speed scale per round past `finalRound`, pop income × 0.5 after r80 (`src/sim/rounds.ts`), and the seeded generator `createRoundGenerator(units)` with `rbeBudget` / `roundRbe` / `countForBudget` (`src/data/roundgen.ts`, numbers in `rules.roundgen`). UI port: `collect` action, `SelectedTowerVM.canCollect` / `collectable`, `'$'` / `'%'` delta units, economy and drone stat deltas, a Collect button in the HUD panel.
- **Contracts added (all additive; flag for G2a):** schemas: `DroneBehaviorSchema`, `EconomyBehaviorSchema` (+ `MAX_DRONES`) in the `BehaviorDefSchema` union, `MapDef.laneAlternation` (default `'unit'`), optional `GameRules.roundgen`, doc text on `freeplay` scaling and `LaneSelector`. Events: new `towerCash {towerId,x,y,amount}` (after each economy `cashChanged`); `bossDamaged` gains `unitType`, `belowHp`. World read API: `world.drones`, `world.droneVisualKeys`. `UnitView.regen` column (snapshot field, **SNAPSHOT_VERSION 3 → 4**). Port: `UiActions.collect`, `SelectedTowerVM.canCollect/collectable`, `StatDeltaVM.unit` gains `'$' | '%'`. No change to `behaviors/types.ts`, commands or existing event fields. Signals: `strafe` (drone), `withdraw` + `collect` (economy).
- **Golden hash** 0edb730b → e92568a4, every pinned number unchanged (snapshot column + content hash). Tests: 549 (was 484): tests/sim/p2-02-{drone,economy,modifiers,rounds,examples,perf}.test.ts, tests/game/p2-02-port.test.ts. Existing tests that read `.projectile` off the now-union `BehaviorDef` use a `P()` narrowing helper (tests/sim/helpers.ts). `npm run check`, `npm run build` and e2e desktop-chromium (4/4) green.
- **Perf:** 10 Drone Bays × 6 hunting drones + 2 extractors over 1,500 units (half regen, 300 flying): **0.37 ms/tick**, 2,000 shots / 600 ticks, zero pool growth (units, projectiles, drone view, scratch, events). The P1 perf benchmark is unchanged (0.56 ms/tick).
- **Examples added** (src/data/examples/): `drone-bay.ts` (Drone Bay 2×4: count, homing, hunt, figure8, strafe ability, point strike ability), `ore-extractor.ts` (Ore Extractor 2×4: pickups, auto, vault set/add/mul, withdraw ability), `map-two-lanes.ts` (two ground lanes + `laneAlternation: 'group'`), `units-modifiers.ts` (fortifiable shell, boss), `rounds-modifiers.ts` (camo / regen / flying / fortified / pinned lanes), `freeplay-example.ts` (generator wiring + budget helpers). Bundles: the units, map and round set are in `exampleContent`; the two towers are in `exampleContentWave2` (so tests with partial registries keep working).
- **Edits outside the owned paths (minimal):** src/game/ui/hud/Hud.ts (Collect button, 16 lines) and hud/format.ts (`$`/`%` cases) for the F6 carry-over; src/game/ui/mockPort.ts (stub + fields); src/sim/constants.ts (snapshot version); src/sim/events.ts (new event + fields); src/sim/behaviors/index.ts (registry lines); docs/tasks/CARRYOVER-G1.md (my two items marked done).
- **Deferred / not done:** the `strike` ability effect (Orbital Carrier) is not executed by the world yet: it belongs with P2-01's ability runtime and point-targeted `useAbility`; wire it to `strikeCircle` semantics (the example ability is rejected `notImplemented` until then). Nothing renders `world.drones` or ore pickups yet, and the game layer does not pass `createRoundGenerator` to `createWorld` for freeplay. Generated rounds under-fill when the roster has a gap between unit RBEs wider than `maxCount` (documented; the real roster is dense enough).
- **Suggested Sonnet task cards:** (1) Drone Bay data `src/data/towers/drone.ts` from `examples/drone-bay.ts`. (2) Ore Extractor data `src/data/towers/ore.ts` from `examples/ore-extractor.ts`. (3) `src/game/views/DroneView.ts`: pooled sprites keyed by `world.drones.key`, interpolated, rotated by heading. (4) Ore pickup sprites at extractors from `economyCollectable(...).pickups`, plus the floating "+$N" on `towerCash`. (5) Boss bar segmented by layer from `bossDamaged.belowHp`. (6) Freeplay wiring: pass `createRoundGenerator(content.units)` in the match setup, and a freeplay e2e. (7) Rimeholm: set `laneAlternation` in the map JSON.
## P2-20: Drone Bay tower data (sonnet-builder)
- Added `src/data/towers/drone.ts` (`droneBay`, cost 850, `unlockLevel: 5`, `allowPadZones`) from the example, 2 paths x 4 tiers per PLAN §1.4; registered in the Wave 2.1 marker blocks of `src/data/standard.ts`. Drone craft sprite uses `tower-drone-craft`.
- Tests `tests/sim/p2-20-drone.test.ts`: validateAll, names/cost/unlock, every legal tier combo, manifest keys, base bay pops a flyer on Dustfall, A2 has 2 drones, Strafing Run usable at B3.
- TODO: Orbital Strike (B4) data is in place but `useAbility` is `notImplemented` until P2-01's `strike` runtime (docs/requests.md).
## P2-21: Ore Extractor data (sonnet-builder)
- `src/data/towers/ore.ts` (`oreExtractor`, cost 1000, economy, no targeting) copied from the example; registered in the `// towers (Wave 2.1)` marker blocks of `standard.ts`. Visual keys `tower-ore`, `tower-ore-head`, heads `-a3/-a4/-b3/-b4`, `proj-ore-pickup`, `ability-central-reserve` all exist in the manifest (tested).
- Tuning (all in data): base 4 pickups x $28 = $112/round. A: Rich Veins +$7/pickup, Refinery +2 pickups, Ore Market $100 round-end bonus, Credit Exchange x2 per pickup. B: Auto-Collect, Vault (cap 3000, 5%), Investment Fund (+5%, cap x2), Central Reserve (+50% withdraw, 60 s cooldown).
- Payback (rounds, medium prices, income/round, cost = tower + tiers; B vault excludes interest):

| Build | Total cost | Income/round | Payback |
|---|---|---|---|
| base | 1000 | 112 | 8.9 |
| A1 | 1400 | 140 | 10.0 |
| A2 | 2100 | 210 | 10.0 |
| A3 | 4600 | 310 | 14.8 |
| A4 | 13600 | 520 | 26.2 |
| B1 | 1300 | 112 | 11.6 |
| B2 (vault) | 2500 | 112 + 5% interest | ~17 with compounding |
| B4 | 10500 | 112 + 10% interest, +50% on withdraw | long-game; see TODO |

- Tests: tests/sim/p2-21-ore.test.ts (validateAll, 21 combinations, manifest keys, per-round payout base/A2/B1/B2, vault interest, sell collects first, payback bounds). `npm run check` green.
- TODO: B path income is vault-driven and only pays off over long games (interest is on a 112/round base); the balance runner (Phase 4) should decide whether B3/B4 need a larger per-pickup amount. First-pass numbers.
## P2-24: Rimeholm two-lane rounds + pad zones (sonnet-builder)
- Rimeholm `laneAlternation: 'unit'` (explicit). Chosen over `'group'` because standard rounds are mostly one or two groups: with `'group'` a one-group round sends everything down a single lane (round r uses lane (r-1) mod 2) and half the defences idle; `'unit'` splits every round near-evenly. Test runs rounds 1-20 headless on Rimeholm: both ground lanes get units every round, split within 1 + 20%.
- Pad zones (Drone Bay only): Verdant gets a floating raft on the pond's east half (the pond `blocked[1]` was cut at x=215 so the pad is not shadowed, since `blocked` beats `padZones` in placement); Rimeholm gets a frozen landing pad at (70..230, 350..550) west of the lane column, off both lanes. Generators draw the pads (`drawPad` in `tools/gen-common-bg.ts`, `makeClear` now keeps decorations off pads); SVGs regenerated.
- `standard` rounds only use `auto` / `air`, so they work on all 3 maps; test added across all 3 (no pinned lane a map lacks, round 1 runs).
- Tests: `tests/sim/p2-24-lanes.test.ts`. `npm run check` green (968 tests).
- TODO: the pad placement test uses `checkPlacement` directly because no standard tower sets `allowPadZones` yet (Drone Bay data pending).
## P2-01: Opus primitives I: statuses, burst/chain/beam/ramp, auras, abilities (opus-engineer)
- **Done.**
  - The status engine runtime (src/sim/status.ts `StatusStore`: freeze, slow, stun, burn DoT credited to its source with buffs sampled at application, and vulnerable bonus damage + `removeImmunity` for hits AND targeting; stacking via `isStrongerStatus`; owned by the unit id through pops; paused in build).
  - Five behaviors: `burst` (AoE pulse with a main `status` + `statuses`), `chain` (closest-unhit jumps, falloff, never its own children), `beam` (instant line pierce), `rampBeam` (Laser Lance: multi-beam locks, ramp, Refractor retain, Prism cross-boost, `fill-ramp` overdrive) and `aura`.
  - The buff runtime (tick step 4: research → auras → timed buffs; `grantCamo`).
  - The ability runtime: `buffTowers`, `addBehavior`, `strike`, `applyStatus`, `signalBehavior` and cash; areas screen/point/self/strongest/line.
  - Point-targeted abilities through the port with a HUD pick-a-point mode.
  - Compile-time loadout variants for `pathMods` / `addBehavior` and hero level loadouts (src/sim/variants.ts), so every runtime spec and status is interned.
  - Homing D1, and the hit ring sized for buffed pierce. **Storm Gatling works end to end** ("Coming soon" is gone).
- **Contracts added (all additive, flag for G2a):** listed in docs/tasks/P2-01.md "Contracts touched", together with the 7 decisions to confirm. In short: 5 behavior kinds, area `line`, ctx `nextUnitId` / `isTargetable` / `queryLine` / `buffedPierce` / `fx`, findTarget exclusions, event `towerFx`, `WorldState.timed`, `TowerState.variant`, `WorldSnapshot.statuses`, `world.statusMask`, `WorldConfig.research`, and port `useAbility(x?, y?)` / `beginAbilityTarget` / `vm.aiming`. SNAPSHOT_VERSION stays 4.
- **Merged with wave/2 (P2-02).** The golden hash is re-pinned to `95e17799`: with the new empty `timed` / `statuses` fields stripped it equals P2-02's `e92568a4`, and every number is unchanged. P2-02's Orbital Carrier test now expects `ok` (the point `strike` runs). Tests: 1013 (P2-01 added tests/sim/p2-01-{status,behaviors,buffs,carryover,perf}.test.ts and tests/game/p2-01-port.test.ts). `npm run check`, `npm run build` and e2e (desktop-chromium + pixel-7: 7 passed, 1 skipped) are green.
- **Perf:** 1,500 units + 20 auras + 10 chain + 10 two-beam ramp towers + 10 freeze fields (~330 live statuses): **0.11–0.16 ms/tick**, zero pool growth. The P1 benchmark is unchanged (0.53–0.58 ms/tick).
- **Examples added** (src/data/examples/, bundle `exampleContentP2` / `exampleTowersP2`):
  - `cryo-emitter.ts`: burst freeze field, Deep Freeze, Permafrost, Shatter, Glacier bypass, Absolute Zero screen freeze.
  - `arc-coil.ts`: chain jumps/falloff, Ionize, an Overcharge Grid aura via `addBehavior`, Command Relay `grantCamo`, Tempest screen strike with `requiresCamoDetection`.
  - `laser-lance.ts`: rampBeam, every Lance upgrade, and Solar Lance `fill-ramp`.
  - `rail-beam.ts`: beam, a projectile→beam kind swap, and `optional` paths.
  - `ability-patterns.ts`: every effect: self/range buffs, a pathMods variant, Maelstrom `addBehavior`, point/strongest/line strikes, a stun area, and cash.
  - `aura-patterns.ts`: range/radius/global+towerIds selectors, priority stacking, and research shape.
  - `status-patterns.ts`: burn, stacking burns, slow, boss-only stun, and vulnerable on hit.
- **Edits outside the owned paths (minimal):**
  - src/sim/content.ts: variants, interning and pierce bound.
  - src/sim/events.ts: `towerFx`.
  - src/sim/behaviors/index.ts: registry lines.
  - src/game/ui/{port,simPort,mockPort}.ts: the port additions.
  - src/game/ui/hud/Hud.ts (3 lines) and hud/diff.ts (1 line): the HUD side of pick-a-point.
  - src/game/scenes/Game.ts (4 lines) and src/game/views/GhostView.ts (`drawAim`).
  - Tests: `proj` helper, narrowing fixes, the world.test Storm case, and the golden re-pin.
- **Deferred:**
  - `trackHazard` (Spike Strip) is still `notImplemented`.
  - The renderer does not draw `towerFx` or `world.statusMask` yet.
  - A per-spec `ProjectileSpec.targets` override is still open (CARRYOVER-G1).
  - Research `livesPerRound` throws (Phase 3).
- **Suggested Sonnet task cards:**
  1. Cryo Emitter data from `cryo-emitter.ts`.
  2. Arc Coil data from `arc-coil.ts`.
  3. Laser Lance data from `laser-lance.ts`.
  4. Pulse B3 Rail Conversion as a `beam` kind swap (optional) from `rail-beam.ts`.
  5. Scatter Node (Incendiary burn, Maelstrom `addBehavior`) from `status-patterns.ts` + `ability-patterns.ts`.
  6. Missile Battery (Stun Charge boss stun, Bunker Buster `strongest` strike, Shockwave burst stun).
  7. Rail Sniper Overwatch aura (global + `towerIds`) and Supply Drop cash.
  8. Render `towerFx` (lightning segments, beams with ramp intensity, pulse rings) and status tints from `world.statusMask` in src/game/views.
## P2-22: Render views: drones, pickups, modifier overlays, boss visuals (sonnet-builder)
- New views in `src/game/views/`: `DroneView.ts` (`DroneViews`, sprites keyed by `world.drones.key`, interpolated, rotated to heading), `PickupViews.ts` (one `proj-ore-pickup` per waiting pickup on a ring around economy towers, tap zone 48 px calls the port's `collect`), `UnitOverlays.ts` (camo dashed ring + 50% alpha, regen pulsing pip, flying thrusters + black shadow with flying drawn above ground, fortified tint, boss `-dmg-0..2` by HP fraction, `fx-frozen/burn/stun`), `BossExplosions.ts` (4-frame `-pop-0..3` on every boss layer pop; Effects debris now skips bosses), `bossBar.ts`, `viewsConfig.ts` (all numbers). Effects floats "+$N" from `towerCash` (economy removed from the `cashChanged` float reasons to avoid doubles).
- Boss bar: `UiViewModel.boss` gained optional `segments` (dividers per boss generation); `hp`/`maxHp` are now TOTAL boss HP over all live boss units and layers inside them (fixed max = largest seen), name = the root boss type. `simPort.ts` computes it; Hud.renderBoss draws dividers (+ diff.ts key). Game.ts: view instantiation only.
- Dev preview scene `?scene=view-preview` (`src/dev/ViewPreview.ts`, registered in `src/main.ts`; lives outside src/game because it uses `@sim/testing` to spawn units). Screens: `docs/screens/p2-22-overview.png`, `p2-22-running.png` (`PW_CHANNEL=chrome node tools/shots-p2-22.mjs` with the dev server on 5199). Tests: `tests/game/p2-22-views.test.ts`; `tests/ui/effectsJuice.test.ts` updated for `towerCash`.
- TODO(P2-01): the unit store has no status columns, so `statusBits()` in UnitViews returns 0; overlays for frozen/burn/stun are implemented and wait for that hook. Standard content has no Drone Bay / Ore Extractor yet (data cards), so Game.ts shows neither in a real match until they are registered. Example drone `visualKey` `drone-scout` has no art; the preview remaps to `tower-drone-craft`; the real tower data must use a manifest key.
## P2-23: Menus, map/difficulty select, Sandbox, Freeplay wiring (sonnet-builder)
- New scenes `Menu` (title, Play / Settings / Credits stub), `MapSelect` (3 map cards with background thumbnails, tier badge, flavor; Easy/Medium/Hard from `difficulties.ts`; Standard/Sandbox; Back/Start; picks are remembered) and `Sandbox` (overlay scene hosting `ui/sandbox/SandboxPanel`), plus `MenuBackdrop`. Boot goes to Menu; dev flags (`scene=game`, `seed`, `stress`, `debug`, `touch`, `map`, `difficulty`, `mode`) start a match directly so the old e2e and `?scene=hud-preview` still work.
- `matchContent.ts`: `MatchConfig`, `matchConfigFromParams`, `startsDirectly`, `worldConfigFor` (mode, `createRoundGenerator` for Freeplay, sandbox = rule mods infiniteCash/infiniteLives). The Phase 1 final-round cap is gone (`MATCH.finalRound` is now `'data'`: 40/60/80). Game.ts hooks: `init(config)`, `worldConfigFor`, Quit/Menu -> `scene.start('Menu')`, launch/stop Sandbox.
- Additive port/HUD changes (outside owned dirs, small): `UiActions.continueFreeplay()` + `result.canContinueFreeplay` (SimUiPort, mockPort), result overlay in Hud.ts gets "Continue (Freeplay)" and "Menu" (`HudOptions.onMenu`). SettingsPanel: `context: 'menu'` (Close only), Quit now calls `onQuit` (the "later update" note is removed).
- Tests: tests/game/p2-23-{match,sandbox}.test.ts, tests/e2e/menu.spec.ts (menu -> Medium Dustfall -> game, back, quit to menu, sandbox, panel swallows clicks). Screenshots docs/screens/p2-23-{desktop,pixel7}-*.png.
- TODO: Sandbox spawn and skip-to-round run on a stub backend until the sim has sandbox commands (docs/requests.md "Sandbox sim commands"). Challenges mode and locked maps/difficulties are Phase 3. No e2e reaches a real win (Continue is covered by a unit test with a 2-round final).
## P2-25: Scatter Node tower data (sonnet-builder)
- `src/data/towers/scatter.ts` (`scatterNode`, id `scatter-node`, cost 300, ground-only, unlockLevel 1) registered in `standard.ts`. Base is a 360-degree ring of 8 kinetic shards. A: Fast Cycle, Wide Burst (12), Plasma Ring (energy, hits Plated), Supernova Ring (20 heavier shards, +pierce). B: Long Shards, Incendiary (burn on hit), Blade Disc (+pierce), Maelstrom (`addBehavior` blade storm ability, 8 s, 50 s cooldown). First-pass numbers; Phase 4 owns balance.
- Tests: `tests/sim/p2-25-scatter.test.ts` (validateAll, names/cost/unlock, all tier combos, manifest keys, base pops units on Dustfall, ground-only, Plated vs A3, A4 ring size, B2 burn status, B4 storm starts and expires; the ability test runs in the round phase because match timers pause in build).
- TODO: the manifest has no blade/nova projectile art, so every shard (including the Maelstrom storm) uses `proj-scatter`; an art card could add `proj-scatter-blade` and swap the keys.
## P2-26: Rail Sniper tower data (sonnet-builder)
- `src/data/towers/sniper.ts` (registered in the Wave 2.1 blocks of `standard.ts`): 350 cost, both targets, range 3000 (no global-range flag exists; larger than the 1600x900 field). The attack is a hitscan `chain` with `jumps: 0, jumpRadius: 0` so Strong/Last at any range hits the chosen unit. A1 Full Metal (2 dmg + kinetic bypass), A2 camo detection, A3 7 dmg, A4 18 dmg with `vsBoss: 2`; B1 rate, B2 rate, B3 Supply Drop (`grantCash`), B4 Overwatch (global aura, `towerIds: ['rail-sniper']`, `includeSelf`).
- Tests: `tests/sim/p2-26-sniper.test.ts` (validate, combos, manifest keys, Dustfall pops, hitscan at far range, Plated/camo counters, Deadeye boss x2, Supply Drop, Overwatch).
- TODO(G2a-F4 volley): B2 Burst Fire is a rate-change placeholder until the `volley` primitive lands. First-pass costs and numbers; the balance runner owns the final values.
## P2-27: Missile Battery data (sonnet-builder)
- `src/data/towers/missile.ts` (`missileBattery`, id `missile-battery`, 600, unlock level 2, ground-only, blast splash) registered in `src/data/standard.ts`. A: Bigger Warheads, Cluster Payload, Swarm Missiles (`count` 2), Bunker Buster (`strongest` boss strike, 200 blast). B: Long Range, Fragmentation (`bypassImmunity: ['blast']` on direct hit and splash), Stun Charge (direct-hit boss stun), Shockwave.
- Tests `tests/sim/p2-27-missile.test.ts`: validation, 21 tier combos, manifest keys, 4/2 rule, Dustfall pops, splash clump, hard counters (air, Plated, Void base vs B2), Bunker Buster, Swarm, Stun Charge.
- TODO(G2a-F4 sub-munition): A2 Cluster Payload is a placeholder (wider blast, more splash pierce). TODO(G2a-F4 splash onHit): B4 Shockwave is a placeholder (much wider blast); fill both once the Opus primitives land. Numbers are first-pass for the balance runner.
## P2-28: Cryo Emitter data (sonnet-builder)
- `src/data/towers/cryo.ts` (cost 400, unlock lvl 3, ground-only `burst` freeze field, all 8 tiers per PLAN §1.4) registered in `standard.ts` marker blocks. Copied from the cryo example; freeze duration stays below the 2.2 s interval at every tier combination (A1 gives 1.5 s), Shatter's `vulnerable` duration = 1.5 s (longest reachable freeze).
- Tests `tests/sim/p2-28-cryo.test.ts`: validate, all 21 tier combinations, manifest keys, base pops/freezes on Dustfall, Deep Freeze, Permafrost, Absolute Zero (grunts frozen, boss slowed), Shatter, Cryo Lance, Glacier Core, ground-only/cryo-immune/Plated/Void counters. No test relies on split children staying unfrozen.
- TODO(assets): manifest has no `fx-cryo-pulse` or `proj-cryo-lance`; burst pulse and lance use `proj-cryo`. Numbers are first-pass, to be re-checked after G2a F2 (split children inherit freeze).
## P2-29: Arc Coil tower data (sonnet-builder)
- `src/data/towers/arc.ts` (`arcCoil`, id `arc-coil`, cost 550, `unlockLevel` 4), registered in the Wave 2.1 marker blocks of `src/data/standard.ts`. Copied from `examples/arc-coil.ts`: chain on `both`, A Storm (Longer Chains, Capacitor, Storm Coil, Tempest `strike` on screen with `requiresCamoDetection`), B Signal (Scanner, Ionize `vulnerable`, Overcharge Grid aura `priority` 3 `categories: ['attack']`, Command Relay camo aura with own stackKey and `includeSelf`). T3/T4 carry `xpRequired` 300/900 and `-a3/-a4/-b3/-b4` visual keys; the chain uses `proj-arc` (the manifest has no `fx-arc`).
- Tests `tests/sim/p2-29-arc.test.ts`: validateAll, names/cost/unlock, all legal tier combos, manifest keys, base pops on Dustfall, flying and Plated hit but camo not, B1 camo, Storm Coil, Ionize, Tempest (screen strike; camo only via a Relay), Overcharge Grid raises nearby fire rate, Relay lets a Pulse Turret hit camo.
- TODO: all numbers are first-pass for the Phase 4 balance runner. No new requests needed.
## P2-30: Laser Lance tower data (sonnet-builder)
- `src/data/towers/laser.ts` (`laserLance`, cost 750, unlock level 7): `rampBeam` main behavior, A Focus Lens/Overcharge/Melt/Solar Lance (ability `solar`, `overdriveMul` set in the same tier), B Split Beam/Refractor/Thermal Optics (camo)/Prism Array; tier visual keys a3/a4/b3/b4; registered in the `standard.ts` Wave 2.1 marker blocks.
- Tests: `tests/sim/p2-30-laser.test.ts` (validateAll, tier combos, manifest keys, Dustfall pops, ramp, Plated/flying/camo counters, Melt vs boss, Solar fill-ramp, Split/Prism beam counts, Refractor).
- Descriptions note that extra beams are multi-target (no gain on a lone boss), per G2a. xpRequired 300/900 on T3/T4 copied from the Drone Bay pattern. No TODOs, no new requests.

## P2-31: status + tower FX rendering (sonnet-builder)
- `UnitViews` now reads `world.statusMask` (TODO(P2-01) removed): frozen/burn/stun overlays, subtle blue tint for slow, purple silhouette outline (new `K_VULN` overlay) for vulnerable. `viewsConfig.STATUS_BIT` was wrong vs the sim; it now mirrors `STATUS_*`.
- New `views/TowerFx.ts` (+ `fxConfig.ts`, `fxMath.ts`): pooled rendering of `towerFx` (jagged chain 120 ms, rail beam streak, Laser Lance ramp beam with thickness/glow by ramp, burst rings) and `abilityUsed` strikes (orbital column + ring, shockwave ring, Tempest flash, Absolute Zero frost + ring), keyed by ability id in config. Graphics Low: fewer chain segments, no glow, no flash, half frost. Wired in `Game.ts`.
- `?scene=view-preview&fx=1` (fixed: duplicate drone/ore ids since they ship in standardContent) places cryo/arc/laser/rail/status/ability examples; `tools/shots-p2-31.mjs` -> `docs/screens/p2-31-*.png`.
- TODO: ability FX are matched by ability id in `fxConfig` (new abilities need an entry); the laser beam is stretched, not tiled; burst ring screenshot was not clearly captured.
## G2a-fix-opus: G2a findings F1–F8, F4 primitives, Sandbox commands (opus-engineer)
- **Done.** F#→change→test mapping:
  - **F1** `restore()` runs `stepBuffs()` → tests/sim/g2a-fixes.test.ts "F1" (an active damage aura plus a pending point strike: 990 in both worlds, snapshots equal after 1 and 121 ticks).
  - **F2** extra children inherit freeze/stun/slow/vulnerable with the time left, re-checked per child (appliesTo, boss freeze, cryo immunity minus the inherited removals). Burn is not inherited (`StatusStore.inherit`, world `inheritStatuses`). Post-hit statuses also reach the hit's spawned children in burst, chain, beam, rampBeam, projectile `onHit` and `splash.onHit` (`applyToSpawned`) → g2a-fixes "F2" (5 four-child units, one pulse: 20 of 20 frozen, was 5; Cryo child of a frozen split; boss-only stun; projectile onHit). The p2-01-status "extra children start clean" test is re-pinned.
  - **F3** `layerHp`: freeplay HP scales only layers with > 1 HP (round half up, never below authored). Pop cash goes through `WorldState.popCarry` and pays whole dollars only → p2-02-rounds re-pinned (spark stays 1 HP; pops pay [0, 1, 0]; cash stays an integer) and g2a-sandbox (shell 3 → 5, boss 4 → 6 at k = 30).
  - **F5** `strikeLine` runs on `ctx.queryLine` (hitbox, ordered along the line). `strikeCircle` is deleted. Geometry note in abilities.ts → p2-02-drone strike tests re-pinned, plus two new ones (pierce takes nearest-first, unit size counts).
  - **F6** unit column `regrown`: regrown layers pay $0, and extra children of a regrown pop get -1 (pay nothing) → g2a-fixes "F6" (a regen pair popped, regrown and destroyed pays 3, was 7; snapshot v5 round-trip).
  - **F7** an economy behavior that joins mid-round (`late` = `ctx.roundTime`) makes no timed payouts that round. At the round end it gets round(payouts × (T − late)/T), and the same for `roundEndBonus` → g2a-fixes "F7" (halfway: 2 of 4, then a full 4; last moment: 0; build-phase placement is unchanged).
  - **F8** the hunt lock uses `ctx.isTargetable`. Drones re-stagger after idle (`idle[]`: drone 0 fires, drone k waits k/n). `pierceBound` scans drone and sub-munition specs → g2a-fixes "F8".
  - **F4.1–F4.4**
    - `splash.onHit`; `onImpact` / `onExpire` sub-munitions; `volley` on projectile and chain; hitscan and Fragmentation docs.
    - Tests: tests/sim/g2a-f4.test.ts (12).
  - **Sandbox**
    - `sandboxSpawn` / `sandboxSkipToRound` → tests/sim/g2a-sandbox.test.ts (8).
    - `createSimSandboxBackend` over `SimUiPort` → tests/game/g2a-sandbox-backend.test.ts (3).
    - It is now the default in src/game/scenes/Sandbox.ts; the request is marked done.
- **Contracts added (all additive; full list in docs/tasks/G2a-fix-opus.md "Contracts touched"; flag for the delta review):**
  - schemas: `splash.onHit`, `onImpact`/`onExpire` (`SubmunitionSchema`, `SubProjectileSpecSchema`), `VolleySchema` on projectile and chain.
  - commands: `sandboxSpawn`, `sandboxSkipToRound`.
  - `ctx.roundTime`; `WorldState.popCarry`; `UnitView.regrown`.
  - **SNAPSHOT_VERSION 4 → 5.**
  - Removed `strikeCircle`. The P1 hint "Sniper = high speed + pierce" is superseded: hitscan = `chain` jumps 0.
- **Golden** 95e17799 → 6050b4e6, shape only: with `popCarry`, `regrown`, `shotsLeft`/`shotTimer` stripped and v = 4 it hashes exactly 95e17799. Cash, lives, pops, leaks and ticks are unchanged.
- **Verification**
  - Tests: 1099 (was 1061).
  - `npm run check` and `npm run build` green.
  - e2e (`PW_CHANNEL=chrome`, desktop-chromium + pixel-7): 9 passed, 1 skipped.
  - Perf unchanged: P1 0.55 ms/tick; P2-01 0.11–0.12; drones 0.17 (0.38 before, same 2,000 shots).
- **Examples added** (src/data/examples/, bundle `exampleTowersG2a` / `exampleContentG2a`):
  - `missile-battery.ts`: the full Missile 2×4, with Cluster Payload `onImpact`, Fragmentation, Stun Charge, Shockwave `splash.onHit` and Bunker Buster.
  - `rail-hitscan.ts`: the full Rail Sniper 2×4, with a "how to make hitscan" block, the Burst Fire `volley` on a chain, Supply Drop and the Overwatch aura.
  - `volley-patterns.ts`: projectile volley upgrades and an `onExpire` airburst.
  - Notes updated in projectile-patterns, status-patterns, cryo-emitter and drone-bay.
- **Edits outside the owned paths (minimal)**
  - src/data/validate.ts: the volley check.
  - src/game/scenes/Sandbox.ts: 3 lines.
  - src/game/ui/sandbox/index.ts: exports.
  - docs/requests.md: status update plus a follow-up request for a sandbox round generator in matchContent.ts.
- **Suggested Sonnet task cards**
  1. Missile Battery: fill the Cluster Payload (A2) and Shockwave (B4) placeholders from `missile-battery.ts`.
  2. Rail Sniper: Burst Fire (B2) `volley`, and switch the base attack to hitscan `chain` if it isn't yet.
  3. Cryo Emitter: re-tune Deep Freeze / Shatter now that whole splits freeze (F2).
  4. F9 test gaps: tighten the Refractor ramp assertion, and add the two-beams-one-unit case.
  5. Render: sub-munitions (`proj-bomblet`, `proj-flak-fragment`) and a hitscan tracer from `towerFx` 'chain'.
  6. matchContent: pass a round generator to sandbox matches (requests.md).

## P2-40: Missile + Sniper placeholder tiers filled (sonnet-builder)
- **Missile** (src/data/towers/missile.ts): A2 Cluster Payload is now `projectile.onImpact` (8 bomblets, 360 deg ring, `proj-missile`; a 6-ring never reached units on the lane, so 8 puts bomblets at 90 deg). B4 Shockwave appends a 0.6 s stun (`stackKey: shockwave`) to `splash.onHit` and `projectile.onHit`. B3 stays boss-only on the direct hit.
- **Sniper** (src/data/towers/sniper.ts): B2 Burst Fire is a real `volley` (3 shots, 0.12 s apart) on the hitscan `chain` (jumps 0, confirmed). The interval multiplier is gone, so Burst Fire is a damage upgrade, not a rate one.
- Removed the TODO(G2a-F4) comments. Tests: p2-26 (volley: 3 shots in one interval vs 1 at base) and p2-27 (Cluster pops units outside the blast; Shockwave stuns non-boss units in radius; Stun Charge alone does not).
- TODO left: no smaller bomblet art key in the manifest; bomblets use `proj-missile` (ask Art for `proj-bomblet`).
## P2-41: Cryo re-check after G2a F2, F9 test gaps, sandbox round generator (sonnet-builder)
- **Cryo: no data change.** Dustfall, Medium, sandbox from round 20 (infinite cash and lives, seed 2026), 2 Pulse + one Cryo built before round 20, leaked lives over rounds 20-30 / pops: 2 Pulse alone 2,519 / 1,054 → + base Cryo 1,998 / 1,601 → + A2 1,747 / 1,893 → + B2 1,256 / 2,389 (A3 1,613, B3 1,273 in an exploratory run). Whole splits now freezing makes B2 about twice as effective as 2 Pulse alone, but 1,256 leaks over 11 rounds is far from trivial, so Deep Freeze / Shatter / Permafrost stay as they were (before = after). A guard test (p2-28-cryo) keeps A2/B2 above 40% of the no-Cryo leaks; cryo.ts header notes the re-check.
- **F9:** Refractor carry pinned exactly (shell dies at 13 ticks held: next ramp = 0.5 × 13/30 + 1 tick/rampTime), plus "no target next tick drops the carry to 0" and "two beams, one unit in range: one beam fires, cross-boost 0 (5 per hit, not 10)" in p2-01-behaviors. The F1 snapshot test with a pending command and active aura already exists in g2a-fixes (checked, not duplicated), so no new `g2a-f9-*` file.
- **Sandbox generator:** `worldConfigFor` already passed `roundGenerator` to every mode (no change to matchContent.ts needed); added the missing test in tests/game/p2-23-match.test.ts (sandbox skip to authored+1 and to 150, then startRound lands on 150). requests.md entry can be marked done by the Orchestrator.
- **TODOs left:** none. No sim bug found.

## G2b-fix-rounds: F3 round variety, rounds 15-80 (sonnet-builder)
- **tools/round-gen.ts reworked:** spacing now comes from a per-slot density set by a round THEME (rush 0.12-0.24 s packs in two bursts, normal, spread files up to 2.4 s, mixed tight/spread, air, camo, regen); the spawn window only tightens spacing, never stretches it (`MAX_SPACING` 1.6 -> 2.4, no more clamp wall). Themes cycle by round % 10; theme rounds boost matching slots (x6) and damp the rest (x0.4). The round after a boss is a breather (spread, 80% budget). Rounds 11-14 are frozen literals (diff checked: byte-identical).
- **Hand-authored (HAND table, override the generator):** milestones 15, 22, 24, 25, 28, 40, 60, 80 plus 12 signature rounds: 17 (air swarm), 19 (swarmer rush), 27 (cryo debut pack), 31 (hybrid debut), 34 (camo/regen), 36 (prism debut), 38 (bulwark debut), 45 and 66 (breathers), 50 (triple rush), 56 (flying hybrid/prism), 72 (fortified wall + camo rush). Other bosses keep the BOSSES table.
- **Result (groups of 4+ units, r15-80):** under 0.35 s 18%, over 1.2 s 33% (before: 0% dense, 99% over 1.2 s, mostly one clamped 1.6 s value); no spacing value above 10% of groups; every 5 rounds has a 6+ unit group under 0.4 s. RBE per round within a few % of the old curve (breathers lower); r15-r80 RBE table printed by `p2-10-swarm` and spacing table by the new test.
- **Tests:** tests/sim/g2b-rounds-variety.test.ts (histogram, no dominant spacing, rush per 5 rounds, distinct spacings per 10, no cloned neighbours, mixed-lane air rounds, camo/regen theme rounds, breather, pacing, milestone anchors). p2-10-swarm unchanged and green; `npm run check` green (1202 tests).
- **Not done / TODO:** no re-run of the full balance runner (area towers were the point; Orchestrator should re-run `npm run balance` after merge); the F1 beatability bot only covers rounds 1-10, which are untouched.
## G2b-fix-data (sonnet-builder, branch g2b/data)
F1, F4, F6, F8 closed. `npm run check` green (1232 tests).
- **F1:** Missile Battery got `homing: true` and interval 1.6 -> 1.4 (homing alone cleared r14 on Medium with only 12/150 lives; 1.4 leaves 60%). Cryo needed no change. New `tests/sim/g2b-single-tower.test.ts` (bot: buy 3 copies, then tier 1-2 upgrades, then more copies; Dustfall; asserts r1-14 cleared with >= 40% lives). Drone/Laser/Ore and Hard exempt per the Orchestrator.
- **F4:** Ore `unlockLevel: 6`; Cryo T3/T4 `xpRequired` 300/900. `tests/sim/g2b-data.test.ts` pins the PLAN §1.4 costs, §1.7 unlock table and 300/900 on all nine towers.
- **F6:** Sniper B2 Burst Fire 3 shots/$400 -> 2 shots (spacing 0.15)/$550 (sniper test updated). Bunker Buster 200 -> 2000 damage, cooldown 60 -> 45 s. Missile B2 now also sets bypassImmunity on Cluster bomblets via an `optional` patch path (A2+B2 bomblets hurt Void). Boss answers still >= 2 (Laser Melt, Sniper A4, Missile A4, Drone B1).
- **F8:** stale Drone Bay TODO removed, standard.ts header updated, Orbital Strike / shop-test / sandbox-generator requests marked done.
- TODO: none. Rimeholm is not covered by the single-tower bot (needs a two-lane bot).

Rule results (Dustfall, seed 2026, lives left after r14):

| Tower | Easy | Medium |
|---|---|---|
| pulse-turret | 200/200 | 150/150 |
| scatter-node | 187/200 | 101/150 |
| rail-sniper | 200/200 | 150/150 |
| missile-battery | 172/200 | 90/150 |
| cryo-emitter | 200/200 | 150/150 |
| arc-coil | 175/200 | 110/150 |
## G2b-fix-audio: F2 audio (sonnet-builder)
- **SFX:** 21 new presets (per-tower shots, sniper/arc/cryo/laser fx, ore chime, 6 ability sounds, boss spawn/hit/death, status blips). Event mapping is data in `src/audio/soundMap.ts`: shots by `visualKey`, `towerFx` by tower type + kind (laser hum pitches up with ramp, hard-throttled to one per 110 ms via per-group windows), abilities by id (all 10 covered, tested against tower data), `towerCash` chime, boss sounds, `roundEnded` jingle.
- **Music:** three original procedural chiptune loops (menu/game/boss) in `musicTracks.ts`, rendered by pure `music.ts`; `AudioManager.setMusicMode` crossfades, defers until unlock, respects the music volume. `sharedAudio()` singleton; Menu/MapSelect play menu, Game plays game and switches to boss while a boss unit lives. Old URL-based `playMusic` stub removed.
- Hooks: Game.ts (audio wiring only), Menu.ts, MapSelect.ts (music only). Tests: tests/audio/g2b-audio.test.ts (presets render, mapping tables, boss flag, music determinism, crossfade).
- **TODOs left:** freeze/burn/stun blips are not played (no status event) and Missile explosion is approximated by pops credited to a missile tower (no impact event); both in docs/requests.md. No device listening test done.
## P3-10: Art for heroes, Support Drops, research, medals (sonnet-builder)
- 39 new SVGs in `assets/svg/{heroes,ui,fx}`, manifest block `// phase 3 art (P3-10)`. Heroes: `hero-{rook,vega}` (static pad base), `-head` (level 1), `-l4/-l7/-l10` (head variants, face +x, rotate about centre), `-portrait` (96x96).
- Abilities: `ability-{rally,airstrike,overload-beam,orbital-lance}`. Drops: `drop-*` icons and world sprites `world-{spike-strip,orbital-strike,shield-patch,cash-crate}`. Research: `research-{kinetic,ordnance,tech,logistics}`, `research-node-{locked,available,owned}`. Medals: `medal-{bronze,silver,gold,challenge,empty}` (bronze/silver/gold = Easy/Medium/Hard). `icon-shard`, `icon-xp`, `badge-level` (blank centre for the number).
- Tests: `tests/assets/p3-10-art.test.ts`. Contact sheet: `docs/art/p3-preview.{html,png}`. All colours are from palette.json.
- TODO: none. Spike strip is 64x32 drawn horizontally; the renderer rotates it to the track tangent.
## G2b-fix-fx (F5 + F7), sonnet-builder
- F5: TowerFx ramp slots keyed by (towerId, unitId) via `findRampSlot` (Split Beam / Prism Array draw every beam); `chain` events whose behavior `visualKey` is in `TOWER_FX.tracer.keys` (`proj-sniper`) draw a straight tracer (new kind 7) instead of lightning; ability FX added for `bunker`, `maelstrom`, `solar`, `strafe`, dead `shockwave` removed; pool 64 -> 128 so Arc A3 (8 segments/shot) next to Lasers does not recycle live beams.
- F7: `tests/e2e/phase2.spec.ts` (Verdant Hollow + Rimeholm Colony sandbox: 3 Phase 2 towers, sandboxSpawn incl. a boss, a round at 3x, no page errors, no rejected commands; green on desktop-chromium + pixel-7). Unit tests in `tests/game/p2-31-fx.test.ts`. Screenshots refreshed: `docs/screens/g2b-*-match.png`, p2-23-desktop-*, p2-31-* (+ maelstrom, - shockwave).
- TODO / not done: Verdant screenshot catches no live FX (units are still behind the sandbox panel); FX evidence for Laser/Arc/Cryo is in p2-31-*. Pages/deploy pipeline part of F7 is Opus-owned, untouched. The tracer is looked up through `world.getTower` + content (the towerFx payload has no visualKey); a payload field would be cleaner (not requested).
## P3-00: G2b delta N1-N4 (sonnet-builder)
- **N1:** camo theme boost 6 -> 2 (`CAMO_THEME_BOOST`) plus a generator cap on camo share of RBE (30% before r40, 45% from r40; the RBE removed from camo groups goes to the others). Camo RBE share now r22 20%, r26 30% (was 73%), r32 28% (was 75%), r42 38% (62%), r46 36% (61%), r62 45% (72%), r76 29% (54%). Regen/air boosts untouched. Variety test now asserts share caps (35%/50%), "never more than 2x the peak of earlier camo rounds before r40", and theme rounds still exist.
- **N2:** `HAND` delays/spacings stretched, same RBE: spawn end r22 15->23 s, r24 16->23, r25 16->22 (30-striker rush split into 2x15), r28 19->23, r40 18->46, r50 33->47, r56 34->48, r60 32->48, r72 34->50, r80 37->49 s. Tests: breather compares real RBE (`unitRbe`) and asserts 8+ boss rounds were checked; pacing pins every round 15..80 to 15-75 s, r40-60 >= 35 s (boss rounds included), milestones >= 45 s, debuts >= 22 s.
- **N3:** `AudioManager.setMusicMode('game')` now schedules `prerender('boss')` after the first frame (requestIdleCallback, 400 ms timeout fallback; injectable `defer`), so no render happens on the boss spawn. `towerFx` resolves presets through a nested map built once and calls new `AudioManager.canPlay` (non-recording `wouldPlay` in throttle.ts) before building the `{ detune }` object. Surgical: AudioManager.ts, events.ts, throttle.ts only; soundMap.ts untouched.
- **N4:** e2e spawns a `carrier` on Rimeholm and asserts the HUD `boss` view model (hp/maxHp); screenshots go to the Playwright output dir unless `PW_SCREENSHOTS=1`; duplicate Status removed in docs/requests.md; standard.ts header corrected (r1-10 hand-authored, 11-80 generator).
- **Mixed-tower bot (tests/sim/g3-bot-mixed.test.ts, Dustfall Medium, seed 2026, r1-40):** Pulse x3, Sniper (Full Metal + Thermal Scope), Arc (Signal Scanner, a second Arc with Scanner), Missile, Cryo, then cheapest-upgrade / more-copies fallback. Both detectors bought by r18 (limit r22).

| Round set | Lives at r40 (of 150) | Worst single round | Result |
|---|---|---|---|
| New (this commit) | 148 | r26, -2 | survives r40, passes <= 30 per round |
| Reviewer's generalist bot on previous rounds | dead at r32 | r26, -108 | (from G2b-delta-1, for reference) |

  An earlier draft of the bot (less early spending, one Arc) lost 48 at r40 and 31 at r32 on the new rounds, so the test is sensitive to the buy order but has a wide margin as committed.
- **TODOs / requests (docs/requests.md):** GameTestHook has no audio handle, so the e2e cannot assert the music mode is `'boss'` (marked `TODO(P3-00 N4)` in the spec). The boss pre-render hooks `setMusicMode('game')` rather than Game.ts (not my path). Not run: webkit/firefox e2e, device listening test.

## P3-01: Meta layer: saves, migrations, export codes, autosave/resume, progression (opus-engineer)
- **Saves:** `src/meta/kv.ts` (IndexedDB → localStorage → memory; never throws; 2 s open timeout for Safari), `service.ts` (`sharedMeta()`: sync profile/match API, serialized + coalesced writes, settings mirror, `storage.persist()` once on the first match save). Profile v1 with migrations (`profile.ts`; v0 = versionless); an unreadable or newer profile is backed up under `profile.backup.<ms>` and announced, never overwritten silently. A match save with another `SNAPSHOT_VERSION` (5) or `contentHash` is discarded with a menu notice.
- **Export codes:** `exportCode.ts`, `BL1:<crc32>:<lz-string base64>`; whitespace-tolerant; errors `format / newerCode / corrupt / newerProfile / invalid` with UI text; import `merge` (best of both, idempotent, local settings) or `replace` (applies the code's settings).
- **Progression:** `src/data/progression.ts` (numbers) + `src/meta/progression.ts` (pure): XP by rounds × difficulty (+ win, ×1.5 Challenge, Freeplay extra rounds), shards = base × `shardMultiplier` + first-win bonus per medal key, medals bronze/silver/gold/challenge, research points (1/level, buy/requires/reset), Support Drop buy/consume, per-tower XP from pops + economy cash (capped 250/match: T3 after 2 games, T4 after 4), `MatchEndSummary` for the match-end screen. A scripted 10 typical games reach level 7 (every PLAN §1.7 unlock), pinned in tests.
- **Sim feed + resume:** `worldInputsFor` → `worldConfigFor` `extra` (unlocks + tower XP, research in content order, drop inventory, "Unlock all"; Sandbox = `{}`). `MatchSession` (session.ts) counts pops per tower type (sold towers included), autosaves at build-phase round ends (and on tab hide / quit to menu), pays on `gameWon` / `gameLost` (Freeplay pays only the extra rounds), consumes drops, clears the save. `restoreMatch` rebuilds config + seed + snapshot. Menu shows "Continue match (Map, Round N)".
- **Hooks (minimal):** Game.ts (meta wait for direct boots, world factory resume/new match, session attach, `leaveToMenu`, save on hide, `matchSummary` test hook), Menu.ts (Continue button + notice text), matchContent.ts (doc comment only). MapSelect.ts untouched. Also docs/requests.md (5 follow-ups), contracts list in docs/tasks/P3-01.md.
- **Tests:** tests/meta/{progression,profile,kv,service,session,fixtures}.test.ts (56), e2e tests/e2e/meta.spec.ts (fresh profile locks Missile; round 1 autosave → reload → Continue → round 1 build phase, 1 tower; desktop-chromium + pixel-7-landscape). `npm run check` 1404 green, `npm run build` green; full e2e chromium + pixel-7 green (firefox/webkit not installed here).
- **Examples added:** `src/data/examples/progression-tuning.ts` (variant table pattern), `src/meta/fixtures.ts` (`SAMPLE_PROFILE`, `SAMPLE_SUMMARY_WIN/LOSS/SANDBOX` built with the real functions, for UI cards).
- **Suggested Sonnet cards:** (1) match-end screen from `MatchEndSummary` (XP bar, level-up, unlocks, shards, medal, tower tiers opened; Sandbox "no rewards"); (2) research scene (`researchPoints`, `canBuyResearch`, `buyResearch`, `resetResearch`, P3-10 node art); (3) profile/stats + Support Drop shop (`buySupportDrop`, inventory); (4) settings export/import UI (`exportCode`, `previewImport`, merge/replace prompt, `DECODE_ERROR_TEXT`); (5) map-select medals + challenge lock (`medalEarned`, `challengesUnlocked`) and a quit-without-saving option (`session.abandon()`).

## P3-20: Match-end rewards screen (sonnet-builder)
- `src/game/ui/matchEnd/`: `model.ts` (pure: rows, XP bar segments, layout constants) and `MatchEndPanel.ts` (Phaser). Shows an animated XP bar with level-up callouts, shards with first-win line, research points, the medal with "New!" badge, unlock cards, opened tower tiers; Sandbox shows "Sandbox: no rewards". Restart / Menu / Continue (Freeplay) kept (68 px tall).
- Hooks: `Hud.ts` renderResult delegates to the panel and redraws once if the summary arrives after the result; new `HudOptions.matchSummary`; `Game.ts` passes `matchSummary`; `HudPreview.ts` takes `summary=win|loss|sandbox` (fixtures). `playwright.config.ts`: `PW_PORT` env (another worktree held 4173).
- Tests: `tests/ui/p3-20-matchend.test.ts` (9), e2e `tests/e2e/p3-20-matchend.spec.ts`; screenshots `docs/screens/p3-20-*.png`.
- TODO: preview scene lacks the atlas, so screenshots show placeholder icons (real art loads in Game). Tower-icon lookup uses the shop `iconKey`, falling back to a placeholder.

## P3-02: Sim systems: heroes, research, Support Drops, Challenges, audio events (opus-engineer)
- **Done.** Heroes (`placeHero`, max 1 per match, `WorldConfig.hero` pick, levels 1–10 from round XP + cash spent + `buyHeroXp`, level patches incl. abilities unlocking and added behaviors, selling, buff-target rules; src/sim/heroes.ts). Research runtime: every effect (towerBuff, startCash, `livesPerRound`, new `startLives` / `roundBonus`). Support Drops: inventory/limits verified, `trackHazard` (Spike Strip) implemented as lane-crossing hazards (src/sim/hazards.ts), Orbital Strike / Shield Patch / Cash Crate exercised. Challenges via `WorldConfig.challenge` with new `nonstop`, `noLifeGain`, `heroesDisabled` modifiers; Restricted Arsenal picks only unlocked towers and always one attack tower. Port: hero shop card + hero panel (level, XP bar, Buy XP), Support Drops row (point drops reuse aiming), challenge banner; mockPort updated. Item 6: events `statusApplied` / `projectileImpact`; audio wired (`STATUS_SOUNDS`, `IMPACT_SOUNDS`; missile boom on real detonations).
- **Contracts added (additive; full list + 7 decisions in docs/tasks/P3-02.md "Contracts touched"):** HeroDef fields, `GameRules.hero`, RuleModifiers `nonstop`/`noLifeGain`/`heroesDisabled`, research `startLives`/`roundBonus`, `buyHeroXp` command, `offTrack` issue, 5 events, cash/lives reasons, `WorldConfig.hero`/`challenge`, `WorldState.hazards`/`nextHazardId`, `TowerState.hero`, port VMs/actions. SNAPSHOT_VERSION stays 5.
- **Golden** 6050b4e6 → cb2d81e8, shape only (stripping `hazards`/`nextHazardId` and hashing content without `rules.hero` gives exactly 6050b4e6; every number unchanged). Tests 1403 (was 1348): tests/sim/p3-02-{heroes,research,drops,challenges,events,examples}.test.ts, tests/game/p3-02-port.test.ts; world.test (placeHero / trackHazard cases) and g2b-audio (missile boom) updated. `npm run check`, `npm run build` green; e2e Chrome projects 13 passed / 1 skipped (firefox/webkit not installed here). Perf unchanged: P1 0.58, P2-01 0.14, drones 0.20 ms/tick; new P3-02 run (1,500 units over 3 hazards + hero + freeze fields) 0.09 ms/tick, zero pool growth.
- **Examples added** (src/data/examples/, bundle `exampleContentP3`): `hero-patterns.ts` (support hero: camo + command auras, Rally L3, Airstrike L7, ability restatement L10; damage hero: twin pistols, Overload Beam L3, Focus Lens `beam` L5, vsBoss ×2 L7, Orbital Lance L10), `research-patterns.ts` (every effect, family/category buffs, `requires` chains), `support-drops.ts` (the four v1.0 drops), `challenges.ts` (the five v1.0 challenges).
- **Edits outside the owned paths (minimal):** src/data/validate.ts (hero checks), src/game/ui/rejectText.ts (`offTrack` copy), src/game/views/GhostView.ts (draw param type), src/audio/{soundMap,events}.ts + tests/audio/g2b-audio.test.ts (item 6). Not edited: docs/requests.md (the G2b-F2 audio entry can be marked done).
- **Suggested Sonnet task cards:** (1) Commander Rook `src/data/heroes/rook.ts` from the support example. (2) Vega from the damage example (unlock lvl 4). (3) Research tree (~20 nodes, 4 branches) from research-patterns. (4) `src/data/supportDrops.ts` + `src/data/challenges.ts` from the examples, registered in standard.ts. (5) Render heroes (TowerViews: `content.heroes` keys, head swap at L4/L7/L10) and hazards (`state.hazards`, `world-spike-strip` rotated to dirX/dirY). (6) HUD: hero card, hero panel (XP bar, Buy XP), Support Drops row, challenge banner. (7) Loadout screen: hero pick → `WorldConfig.hero`, drops → `supportDropInventory`.
## P3-21: Research tree scene (sonnet-builder)
- **Content:** `src/data/research.ts`: 20 nodes, 5 per branch (Kinetic, Ordnance, Tech, Logistics), parsed with `ResearchNodeDefSchema`. Per branch: root -> two arms -> capstone (cost 2, needs both arms). The tree costs 24 points vs 10 at max level, so builds matter. Uses only `towerBuff` (global), `startCash`, `livesPerRound`. Wired into `standardContent` (`src/data/standard.ts`, one line).
- **Scene:** `src/game/scenes/Research.ts` + `src/game/ui/research/{config,layout,format,model}.ts`: branch columns (layout derived from `requires` depth), P3-10 node frames/icons, points counter, detail panel (qualitative text + exact effect lines + requirements), buy via `buyResearch` + `meta.commit`, reset with confirm. Menu: "Research" button (Settings/Credits now share a row); scene registered in `src/main.ts`.
- **Tests:** tests/sim/p3-21-research-data.test.ts, tests/ui/p3-21-research.test.ts, e2e tests/e2e/p3-21-research.spec.ts (desktop + pixel-7; screenshots `docs/screens/p3-21-*` with `PW_SCREENSHOTS=1`).
- **TODO / caveats:** the sim in this branch still throws on `livesPerRound` (P3-02 implements it): a player who owns Core Regen / Reinforced Core would crash match creation until P3-02 merges. Pierce/damage adds assume integer-safe buff runtime. Outside-owned edits: `Menu.ts` (allowed), `standard.ts`, `main.ts` (hooks).
## P3-22: Profile, Support Drop shop, save codes, map-select medals (sonnet-builder)
- **Profile scene** (`scenes/Profile.ts`, `ui/profile/{view,config,mapMedals}.ts`): level badge + XP bar (`levelProgress`), Shards, stats, tower/hero unlock list with per-tower XP bars to T3/T4 (`xpRequired`), Support Drop shop (`buySupportDrop`, owned + per-match max, `drop-*` icons). Menu got a Profile button (Settings/Credits share a row; Continue keeps its place).
- **Settings:** menu panel has Copy Save Code (clipboard, textarea fallback) and Import Save Code (DOM dialog: paste, preview, Merge/Replace, `DECODE_ERROR_TEXT`); pause panel has "Quit without saving" (confirm step) via new `onQuitNoSave` option; "Unlock all (next match)" label.
- **MapSelect:** bronze/silver/gold slots per map card and per difficulty (`medal-empty` when unearned), Challenges button with lock text (`challengesUnlocked`).
- Tests: `tests/ui/p3-22-{profile,medals,savecode}.test.ts`. Screenshots: `docs/screens/p3-22-*.png`.
- **TODOs (docs/requests.md):** register `ProfileScene` in `src/main.ts` (Menu adds it on first use meanwhile, marked `TODO(P3-22)`); Game.ts must pass `onQuitNoSave` (calls `session.abandon()` then Menu), the button is hidden until then; the shop is empty until P3-02 puts `supportDrops` in `standardContent`; Challenges only show lock state until `MatchMode 'challenge'` exists.
## P3-34: Loadout screen + Challenge mode wiring (sonnet-builder)
- **Loadout** (`scenes/Loadout.ts`, `ui/loadout/{config,model,ChallengeList}.ts`): hero picker (No hero + each hero, locked shows "Lvl N", Unlock all respected), Support Drop picker (0..min(owned, maxPerMatch, 3) per owned drop), Start. Pick is remembered and clamped. Empty hero/drop/challenge lists render notes. Challenge rules hide heroes (`heroesDisabled`), drops (`supportDropsDisabled`) and Cash Crate (`allowedInChallenges`).
- **MapSelect**: Start opens Loadout (Sandbox goes straight to Game); Challenges opens a list once unlocked (`challengesUnlocked`), Play goes to Loadout with `challengeConfig`. `MatchMode` is now `GameMode`; `MatchConfig` gained `challengeId`, `heroId`, `drops`; `?challenge=` deep link; `worldConfigFor` passes `challenge`; `withLoadoutInputs` applies hero + drops; `MATCH.unlockAll` removed.
- **Game.ts hooks (3)**: resume uses `matchConfigFromSave` (keeps challenge), inputs go through `withLoadoutInputs`, session config carries `challengeId`. Loadout registered in `main.ts`.
- **Tests**: tests/game/p3-34-loadout.test.ts (12, incl. resume round trip with hero + challenge); e2e tests/e2e/p3-34-loadout.spec.ts (skips until hero/challenge content is in standardContent; verified green with example content wired temporarily); screenshots docs/screens/p3-34-*.png.
- **TODO**: hero pick rides as an extra key in saved `inputs` (docs/requests.md, typed field wanted); HUD challenge banner pixels are the HUD card's.
## P3-31: Support Drops + Challenges data (sonnet-builder)
- `src/data/supportDrops.ts` (Spike Strip 60, Orbital Strike 90, Shield Patch 70, Cash Crate 80 shards; max 3 each; Cash Crate `allowedInChallenges: false`) and `src/data/challenges.ts` (Restricted Arsenal, Double Plating, Nonstop, Zero Tolerance on Hard, Austerity; `medal-challenge`), copied from the examples. Registered in `standard.ts` under `// support drops (P3-31)` and `// challenges (P3-31)` marker blocks.
- Costs: a repeat Medium win pays about 135 shards (195 with first win), so it buys 1-2 drops; Easy (about 70) buys one. Unlock rule is the meta `challengesUnlocked` (Medium Standard win on the map), pinned in the test.
- Tests: `tests/sim/p3-31-drops-challenges.test.ts` (validateAll, each drop in a headless world on the range map, each challenge's rules on Dustfall Mine, Cash Crate and Shield Patch rejections).
- TODO: none.
## P3-30: Hero data: Commander Rook and Vega (sonnet-builder)
- **Content:** `src/data/heroes/rook.ts` (`commanderRook`, id `commander-rook`: camo + range/rate auras, Rally L3, Airstrike L7, restated L10, unlock lvl 1) and `src/data/heroes/vega.ts` (`vega`: twin pistols, Overload Beam L3, Focus Lens L5, vsBoss ×2 L7, Orbital Lance L10, unlock lvl 4). Copied from `examples/hero-patterns.ts` with the same first-pass numbers; art keys per P3-10. Registered in `standard.ts` inside a `// heroes (P3-30)` marker block (plus an imports block).
- **Tests:** `tests/sim/p3-30-heroes.test.ts` (14): validateAll, unlocks, levels 1-10, manifest keys, Rook camo aura + Rally, Airstrike L7/L10, Vega Overload Beam pierce, ×2 vs bosses at L7, Lance L10, round XP, `buyHeroXp`.
- **Outside-owned test edits (heroes now in standardContent):** `tests/meta/progression.test.ts` (Vega listed at lvl 4), `tests/game/simPort.test.ts` (hotkey check skips hero cards). Vega Focus Lens uses `proj-laser-beam` (the example key `fx-rail-line` is not in the manifest).
- **TODO:** numbers are placeholders (Phase 4 balance); no new contracts requested.

## P3-33: HUD hero card/panel, Support Drops row, challenge banner (sonnet-builder)
- **Hud:** hero card first in the shop grid (portrait, gold frame, "Hero" tag); hero panel for `selected.hero` (level badge, XP bar, next-level text, Buy XP price, the hero's abilities, targeting, Sell if `canSell`); Support Drops row bottom-left above abilities (count badge, `+` for point drops, aiming drop highlighted, tap again cancels, `lockLabel` caption; unusable drops still send the click so the port toasts); challenge banner big for `BANNER_MS` (theme.ts) then a pill top-left, tap pill to re-open, tap banner to dismiss; toasts and banner move below the boss bar.
- **diff.ts:** new sections `drops` and `challenge`; `tower` signature includes the selected hero's ability readiness. tests/ui/diff.test.ts: section count 9 -> 11 (only edit outside owned paths).
- **Tests:** `tests/ui/p3-33-hud.test.ts` (helpers, diffing, mock + real SimUiPort VMs), `tests/e2e/p3-33-hud.spec.ts` (preview + Game scene). Screenshots `docs/screens/p3-33-*.png`.
- **TODO / caveats:** `standardContent` has no heroes, drops or challenges and Game.ts passes no hero/challenge, so the real-Game screenshot only proves nothing extra appears (`p3-33-game-*`); hero/drops/challenge visuals are from the mock preview. The sim shop shows hero cards even with `hero` unset (heroChoices) - HUD just renders what the port gives.
## P3-32: Render heroes, hazards, Support Drop FX (sonnet-builder)
- **Heroes:** `TowerViews` draws `state.hero` entries from the HeroDef (pad `hero-<id>`, head `-head` then `-l4/-l7/-l10` via `heroHeadKey`), head rotates to aim, range circle on select (existing). `heroLeveled` -> gold ring burst + "LEVEL N" float (`SupportFx`).
- **Hazards:** `HazardViews` (spike strip, rotated to dirX/dirY, alpha fades with `popsLeft`, fade-out on `hazardRemoved`). **Drops:** orbital column reuses TowerFx column/ring (`TOWER_FX.drops`), scorch sprite at target, shield patch pulse + ring + "+N lives" at the Core, cash crate fall + "+$N". Ability FX added for rally / airstrike / overload-beam / orbital-lance. `HazardViews` and `SupportFx` are owned by `TowerFx` (`.hazards`, `.support`), so Game.ts needs no wiring.
- Numbers: `supportFxConfig.ts`; pure math `supportFxMath.ts`; tests `tests/game/p3-32-views.test.ts`. Preview: `?scene=view-preview&p3=1&hero=rook|vega&level=N&select=1` + `window.__p3Preview.drop/cast`. Screenshots `docs/screens/p3-32-*.png`.
- TODO: Core FX are shifted 90 px left of the lane end (it sits under the side panel; `coreOffsetX`). Heroes/drops are not in `standardContent` yet, so the preview injects the examples.
- **P3-34 hero default:** `hero: null` ("No hero") and the picked id always reach `WorldConfig.hero`. A direct start (`?scene=game`, no Loadout) and pre-Loadout saves also get `hero: null` (omitting it would show every hero card); `?hero=<id>` picks one for dev; Sandbox still omits it (any hero). Merged wave/3; menu.spec now taps through the Loadout.

## G3-fix-sonnet (sonnet-builder): F5 + F6 Sonnet parts
- F5: hero card is now a full-width row above the 3-column grid (`shopCardRects` in hud/format.ts, tested); grid rows shrink to fit above Start, so all 10 cards show; hero name wraps in the wide card. `pickTower` footprint falls back to `content.heroes` (Game.ts, one-line edit).
- F6: `GameTestHook.musicMode()` (Game.ts) + boss-music assertion in the Rimeholm e2e; Menu `openProfile` workaround removed; five requests marked done / partly done.
- Game.ts edits: GameTestHook `musicMode`, hero footprint fallback in the tap pick. Screenshots: docs/screens/p3-33-shop-pill-{desktop,pixel7}.png (regenerated p3-33 set).
- TODO(G3-F6) in MapSelect.start: "Replace your saved match?" confirm, needs `meta.hasSavedMatch()` (not present yet). Firefox/WebKit/iphone projects not run (not installed).
