# Review G0-delta-1 — 2026-11-27
Verdict: PASS WITH FIXES
Summary: All sixteen G0 findings are resolved or, for the contract-only ones (F2, F3, F7, F10, F13), specified well enough to build Phase 1 on; `npm run check` is green locally (213 tests) and CI run 46075945416 on b7cae29 passed both jobs, with e2e reporting 10 passed across the five Playwright projects, so F16 is verified. The fixes introduced six new findings (one major, five minor), all in contracts that Phase 1 is the first to implement: D1–D4 belong in the Phase 1 Opus card and must be closed before the G1 freeze, D5–D6 are small Sonnet lint tasks. No second delta is needed; wave/0 can merge and the new findings are re-checked at G1.

## Status of G0 findings

| # | Status | Note |
|---|---|---|
| F1 | resolved, one residual | The [4,2] silent loss is now an error; `append`, creating `set`, `optional`, and "set discards same path's earlier ops" all work and are tested. Residual: D2. |
| F2 | resolved (contract sufficient) | Deferred kill, in-place pop, append, stable compaction at tick step 8, `isAlive`, `damageUnit(..., scale): number`. The damage pipeline itself is Phase 1. |
| F3 | partly (contract nearly sufficient) | Generic stat vocabulary, layering formula, skip-on-missing, rounding, hero targets, validation are all in. Open: D1 and D3. |
| F4 | resolved | `used` flag + same epoch + build phase. The 650 → 900 loop and the in-round rental are both covered by tests. Still awaiting user confirmation in docs/requests.md. |
| F5 | resolved | `onSignal`, `signalBehavior`, `collectTower`. Nit folded into D4. |
| F6 | resolved (contract sufficient) | `WorldState.freeplay`, `continueFreeplay`, `roundGenerator` seam re-run on restore, `gameWon` fires once. The generator and HP/speed scaling are Phase 3 and are world-internal. |
| F7 | resolved (contract-only) | Hit-list inheritance is specified; `childType`, `unitRegrew`, `origin` column exist. The tests only prove the fields exist; the behaviour is a G1 item. |
| F8 | resolved | `rbeAt` scales the authored layer RBE by remaining HP fraction; tested for leak cost and `strong`. |
| F9 | resolved | Whole-loadout re-parse, unknown-field check, radius refine, effect id checks, heroes. |
| F10 | resolved (contract-only), one residual | Status comparison and credit rule are defined and tested; tick-order slots exist; all match timers pause in build. Residual: D4. |
| F11 | resolved | Store order, no sort, truncation documented and tested. |
| F12 | resolved, one residual | Default registry, missing-module error, deep-frozen loadouts, read-only views, `internals()`, `contentHash`. Residual: D6. |
| F13 | resolved | `cashChanged.towerId`, `bossDamaged`, `commandResult.entityId`, aggregated pop cash. `bossDamaged` emission is Phase 1. |
| F14 | resolved, one residual | Bans and tests are in; the comment is corrected. Residual: D5. |
| F15 | resolved | Qualitative descriptions, identity-based state-carry test, `targetRequired` tests. `heroAlreadyPlaced` stays untestable until Phase 3 (accepted). |
| F16 | resolved | CI run 46075945416 (b7cae29, wave/0): `check` and `e2e` both succeeded, e2e log shows "10 passed". |

## Findings (most severe first)

### D1 [major] Nobody is named as the one who applies `damage` and `pierce` buffs, and `fireProjectile` cannot carry them
- Where: src/sim/behaviors/types.ts:26-29 (rule 2), :157-166 (`fireProjectile`), :175 (`damageUnit`); src/sim/buffs.ts:105-110
- Problem: Rule 2 tells behaviors to pass all four generic stats through the `buffed*` helpers. That works for range and rate, which the behavior consumes itself. It does not work for damage and pierce: `fireProjectile` takes the frozen `ProjectileSpec` and has no scale or pierce argument, so a behavior cannot hand over buffed values without allocating a new spec (forbidden) or mutating the def (throws). `damageUnit` has `scale`, which is multiplicative only, so `damage` adds need a division to express. The text does not say whether the world applies `self.buffs` at the ctx boundary. It is also unstated whether a buff is sampled when a projectile is fired or when it hits, and whether it covers burn ticks and splash damage.
- Why it matters: The Phase 1 projectile module is the template for eight more kinds, and the two readings (behavior applies, world applies) produce either no buff or a double buff. `fireProjectile` freezes at G1, one phase before the buff runtime exists to expose the gap.
- Fix direction: Make the world the single owner. `fireProjectile`, `damageUnit` and `applyStatus` already receive `self`, so they apply `buffedDamage` / `buffedPierce` from `self.buffs`, sampled at fire time for projectiles (store the resolved amount and pierce on the pooled projectile) and at call time for instant hits; burn uses the value at application. Rewrite rule 2 to say behaviors apply only range and rate, and that `scale` composes multiplicatively on top of the buffed amount. Add a unit test with a non-neutral `self.buffs` as soon as `fireProjectile` is real.
- Owner: opus

### D2 [minor] A same-path `set` of an ancestor, or a same-path behavior swap, does not discard earlier ops beneath it
- Where: src/data/patch.ts:185-219 (`effectiveOps`, keyed by exact path), :136-182 (`structural`); src/data/schemas.ts:428-433
- Problem: The discard rule matches the exact stat path only. Verified two cases that pass `validateAll`:
  1. Pulse example with A4 changed to remove and re-add `main` with `interval: 0.1`: `[4,0]` resolves to interval 0.04, because A1 (x0.8) and A3 (x0.5) still multiply the restated behavior.
  2. Pattern example with A4 `set: { 'behaviors.main.projectile.damage': { amount: 5, type: 'energy' } }`: `[4,0]` resolves to amount 6, because A1's `add ... damage.amount 1` survives.
- Why it matters: This is the F1.4 magic-number problem again, in the most common place a builder restates something (a T4 kind swap or a damage-type change). Authors would have to pre-divide by earlier tiers, and retuning T1 silently changes T4.
- Fix direction: Extend the rule by prefix: a `set` at tier t discards the same path's earlier `add`/`mul`/`append` on that stat path and on every path beneath it; a tier that re-adds behavior or ability id X discards the same path's earlier ops under `behaviors.X.` / `abilities.X.`. The other path's ops still stack (and still need `optional` if the field may be absent). Update the schema comment and add both cases above as tests.
- Owner: opus

### D3 [minor] Rate buffs: a non-positive rate yields an `Infinity` cooldown that does not survive a snapshot; equal-source ties stack
- Where: src/sim/buffs.ts:99-102 (`buffedInterval`), :50-53 (`beats`); src/data/schemas.ts:190, :198; src/sim/behaviors/types.ts:36-37 (rule 6)
- Problem: Three linked points.
  1. `mul: { rate: 0 }` and `add: { rate: -2 }` both parse. `buffedInterval` then returns `Infinity`; under rule 6 (`cooldown += interval`) the state holds `Infinity`, which never recovers when the buff ends and serialises to `null` (verified: `{"cooldown":null}`), breaking snapshot equality.
  2. Dividing the interval only affects the next reload. A rate buff that starts mid-cooldown does nothing until the current interval runs out, which is most of a short buff on a slow tower.
  3. Two buffs with the same stackKey, priority and `sourceId` both apply (verified: rate x2 and x3 from source -1 give x6). Research nodes and support drops all use -1, so "exactly one applies" is false for them.
- Why it matters: Rule 6 and the helper are what every module copies; the snapshot break is a determinism fault that only appears with a debuff-style buff.
- Fix direction: Change the timer idiom to scale elapsed time instead of the interval: `state.cooldown -= ctx.dt * rateFactor(self.buffs)` and `+= def.interval` on fire. A factor of zero or less then simply stops the timer, buffs act immediately, and no `Infinity` exists; drop `buffedInterval` or keep it for UI display only. Clamp `rateFactor` at 0. Give `beats` a final total-order tie-break (position in the active list, which must itself be in a documented deterministic order).
- Owner: opus

### D4 [minor] Behaviors cannot tell the build phase from a round, and rule 6 banks shots
- Where: src/sim/world.ts:22-24 (build phase rule), :384 (`stepBehaviors` runs in every phase); src/sim/behaviors/types.ts:36-37, :101-117 (ctx has no phase field); src/sim/world.ts:589-594
- Problem: `update` runs every tick in the build phase and "its own internal timers keep counting", but `ctx` exposes no phase. An interval-based economy behavior would pay out for as long as the player idles between rounds; a ramp or charge state would decay or fill off the clock. Separately, rule 6 as written (`fire while cooldown <= 0`) lets the cooldown run far negative with no target, then releases a burst when one appears. Small related nit: `collectTower` returns OK for any tower whose module has an `onSignal` hook (a ramp beam included), so the UI cannot use `check()` to decide whether to show a collect button.
- Why it matters: Idle income undoes the economy that F4 just closed, and the timer idiom is copied into every attack module.
- Fix direction: Add `readonly inRound: boolean` to `BehaviorContext` and state that income and time-based accrual happen only in rounds (or only in `onRoundEnd`). Amend rule 6: when there is nothing to fire at, clamp `cooldown` to 0 rather than accumulating. For collect, let a module declare the signals it handles (for example a `signals` string list on the module) and have `collectTower` check for `SIGNAL_COLLECT`.
- Owner: opus

### D5 [minor] Math ban list has gaps, and `src/data` is exempt although generators will run there
- Where: eslint.config.js:23, :91-98; tests/lint/sim-guard.test.ts:98
- Problem: `Math.atan` (the obvious next reach after `atan2` is refused), `sinh`/`cosh`/`tanh`, `log2`/`log10`/`log1p`/`expm1`, `cbrt` and the `**` operator are not banned; `**` has the same engine latitude as `Math.pow`. `src/data/**` gets only the random/clock bans, and a test asserts trig is allowed there, yet patch resolution and any data-side generator or scaling formula feed the sim directly.
- Why it matters: A freeplay scaling written as `base ** round` in data would pass lint and differ across engines.
- Fix direction: Invert to an allow-list if practical (permit only `sqrt`, `floor`, `ceil`, `round`, `trunc`, `abs`, `min`, `max`, `imul`, `sign`, `fround`, `clz32`), or add the missing names; ban `**` and `**=` with `no-restricted-syntax`; apply the same Math rules to `src/data/**` and flip the test that currently asserts the opposite.
- Owner: sonnet

### D6 [minor] The `internals()` escape hatch is guarded by a comment only
- Where: src/sim/testing.ts:1-13; src/sim/world.ts:214, :345-347; eslint.config.js (no rule for `src/game/**`)
- Problem: Nothing stops the render layer importing `@sim/testing` or `WORLD_INTERNALS`. Golden rule 3 is now enforced by types on `world.state` and `world.units` but is one import away from being bypassed. `world.rng` is also public and callable, and one stray call from the render layer desyncs a replay.
- Why it matters: The hatch exists precisely so that mutation is greppable; a lint rule makes it impossible instead.
- Fix direction: Add `no-restricted-imports` for `src/game/**`, `src/meta/**` and `src/audio/**` covering `@sim/testing` and the `WORLD_INTERNALS` named import, with a fixture test next to the sim guard tests. Opus to make `World.rng` private (the ctx already carries it) in the Phase 1 card.
- Owner: sonnet
