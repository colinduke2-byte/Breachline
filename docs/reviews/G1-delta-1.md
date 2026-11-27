# Review G1-delta-1 — 2026-11-27
Verdict: PASS
Summary: F1–F6 are resolved on a8c96bd: `npm run check` is green here (484 tests), and CI run 46082986010 on a8c96bd passed both jobs, with e2e at 16 passed, 4 skipped and 0 failed across all five projects (it was 15 passed, 1 failed on 0bb5658). The contract additions are all additive, consistent with their doc text, and safe to freeze. One new minor finding (D1) is internal sim behaviour, not contract, and goes to the Phase 2 carry-over; F7 is still open and needs the user.

**FREEZE: yes.** Schemas, patch format, events, commands, the behavior interface (`src/sim/behaviors/types.ts`), the world read API and the UI port freeze at a8c96bd.

## Status of the G1 findings

| # | Status | Evidence |
|---|---|---|
| F1 | resolved | tests/e2e/play.spec.ts takes the flow from `info.project.use.hasTouch`; the name-based assertion is gone; only desktop-chromium and pixel-7 write the committed screenshots. CI on da0dbe5 and on a8c96bd: e2e success, 16 passed, 4 skipped. No WebKit-only failure appeared behind the old assertion. |
| F2 | resolved | `collide` records `nextUnitId` before each direct hit and `splash` skips `exceptId` and every id at or above it. My lone-`quad` case is a test (4 sparks survive, same as without splash); neighbours that were already there are still splashed. |
| F3 | resolved | `homing[i] = -1` when the projectile directly hits its homing unit, so it flies straight on. My case with a unit behind the target is a test; a second test checks direction kept and the shot not parked. Schema and `fireProjectile` text match the code. |
| F4 | resolved | Ring stride is per world: `hitListCapFor` = largest interned pierce × largest leaf count, clamped to [32, 256]. The dense-stack test (20, 40, 80 shells within 4 px, pierce 100, slow shot) hits each unit exactly once. `compact`, `grow`, `snapshot` and `restore` use the stride correctly. Golden hash unchanged (`0edb730b`). |
| F5 | resolved | (1) `ctx.scratch(slot, minLength)` and `SCRATCH_SLOTS = 2`; rule 1 and the query-then-damage snippet use it. (2) `unitLeaked.{x,y,lane}` set in the leak path from the lane's last waypoint; Effects pulses only that exit. (3) `TargetsSchema` and `fireProjectile` say the domain is the tower's `loadout.targets`. |
| F6 | resolved for the gate | `SelectedTowerVM.targetingModes` wired in simPort (from the def) and mockPort; the HUD cycles through it. Point abilities, collect and `$`/`%` delta units are in docs/tasks/CARRYOVER-G1.md, as the review asked. |
| F7 | open (user action) | The deploy workflow still fails on a8c96bd (run 46082986137): GitHub Pages is not enabled. Not a gate blocker. |

## Rulings on the contract additions

| Addition | Ruling |
|---|---|
| `BehaviorContext.scratch` / `SCRATCH_SLOTS` | Accepted. No behavior hook is re-entered from inside a ctx call, so a buffer cannot be taken over mid-loop. `queryRadius` truncates to `out.length`, so an undersized buffer loses matches instead of overrunning. Two slots cover chain (candidates + already hit); more slots can be added later without breaking anything. |
| `unitLeaked.{x,y,lane}` | Accepted. `x`/`y` are the lane exit, not the unit position, and the doc says so. `lane` is the interned lane id string, so there is no allocation. |
| `SelectedTowerVM.targetingModes` | Accepted. The sim already rejects `setTargeting` with a mode outside the def's list (`invalidTargetingMode`), so the doc sentence is true. `hasTargeting` is now redundant but harmless. |
| `CompiledContent.hitListCap` / `hitListCapFor` | Accepted. The leaf-count bound is right: the in-place child keeps the parent's id, so one hit records at most the leaf count of the unit type. Old snapshots (at most 32 entries) still restore; SNAPSHOT_VERSION does not need a bump. |
| Homing text | Accepted: "stops steering once it has hit that unit or it is gone; never retargets". See D1 for a case the text does not cover. |
| Splash text | Accepted, including the per-hit rule: a later direct hit in the same sweep may splash an earlier hit's children. That is the consistent reading of "the stack as it was when the shot landed" and it is tested. |
| Targets text | Accepted. |

Edits outside the owned paths: `src/game/views/Effects.ts` (the card asked for the leak flash to use the new fields) and `src/game/ui/mockPort.ts` (one line, required for the new non-optional VM field to typecheck). Both are justified and are declared in the changelog. The Effects change is covered by a fake-scene test. No objection.

Performance check of the larger ring (throwaway probe, not committed): 300 units stacked within 8 px, 60 slow pierce-100 shots, ring 256. Average tick 0.12 ms (shells) and 0.07 ms (quads); worst tick 3.5 ms. No concern at this scale; the real number belongs to the G4 perf report.

## Findings (most severe first)

### D1 [minor] A homing shot still parks on a target it can no longer hit
- Where: src/sim/world.ts:1513-1525 (homing re-aim), :1624-1626 (`projectileCanHit` skip in `collide`)
- Problem: F3 clears homing only on a direct hit. If the target becomes unhittable while the shot is in flight (another tower pops it down to a layer that is immune to the shot's damage type), the shot passes through, keeps re-aiming at it and sits on it for the rest of its lifetime. Found by reading the code; I did not reproduce it with a probe. Phase 1 content does not trigger it.
- Why it matters: Phase 2 adds immunities next to homing towers (Drone Bay, Missile Battery), so players will see shots stuck on a unit, and any spare pierce is wasted. It is internal behaviour and one sentence of doc text, so it does not affect the freeze.
- Fix direction: In the re-aim step (or in `collide`), clear `homing[i]` when the shot is within reach of its homing unit and `projectileCanHit` is false. Add a test with a target popped into an immune layer mid-flight, and add "or can no longer be hit" to the `homing` schema comment. Put it in docs/tasks/CARRYOVER-G1.md for the first Phase 2 Opus primitives card.
- Owner: opus

## Not verified
- Frame rate on a real iPhone 13. CI covers the iphone-13-landscape project in emulated WebKit only, and the playtest deploy is blocked on F7.
