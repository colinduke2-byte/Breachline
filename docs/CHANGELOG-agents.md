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
