# G0-fix-opus: Fix G0 findings F1–F13
- **Tier:** opus-engineer
- **Phase / gate:** Phase 0 → G0 delta review
- **Depends on:** docs/reviews/G0.md
- **Owns:** src/sim/**, src/data/** (including examples), tests/sim/**. Don't edit eslint config or tests/lint (Sonnet's G0-fix-sonnet follows you and owns those).

## Goal
Resolve every finding in `docs/reviews/G0.md` with `Owner: opus` (F1–F13), following Fable's fix directions and its rulings on the 12 flagged decisions. In particular:
- **#2:** within one path, a later `set` discards that path's earlier add/mul; the cross-path set/set error stays.
- **F4:** use the default recorded in `docs/requests.md`. The full refund requires a per-tower "used" flag to be false: the tower hasn't fired, used an ability or generated cash, and it's still the same build phase. Otherwise the refund is 70%.

## Acceptance criteria
- Each finding has at least one test that would have failed before the fix (reproduce Fable's verified cases: the F1 [4,2] case, the F4 cash loop, F6 freeplay restore, F8 hp-mul RBE, the F9 bad loadouts).
- The example tower uses `set pierce 100` style where intended (no magic `add 94`).
- `npm run check` and `npm run build` are green.
- Append a summary to docs/CHANGELOG-agents.md mapping F# → change → test name.
- Commit on wave/0 with the standard trailers. Stage only your own paths.

## Contract changes (flag for the G0 delta review)
All pre-G1, so not freeze violations, but each changes a surface Fable reviewed:
- `UpgradePatch`: new `append`, `optional`; `set` accepts objects and may create fields; decision 2 replaced by "set discards the same path's earlier ops"; cross-path structural conflict error.
- `Buff`: `mods` → `add`/`mul` over `BUFF_STATS` + optional `pathMods` (scope self only); `TowerSelector.scope` gains `range`, `radius` refine. `Effect.fillRamp` → `signalBehavior`.
- Behavior interface: `onSignal`, `ctx.isAlive`, `damageUnit(..., scale): number`, `ctx.units: UnitView`, `TowerSelf.buffs`, `SIGNAL_COLLECT`.
- Commands: `collectTower`, `continueFreeplay`; reasons `notInteractive`, `freeplayUnavailable`.
- Events: `layerPopped.childType`, `cashChanged.towerId`, `commandResult.entityId`, new `unitRegrew`, `bossDamaged`, `freeplayStarted`; pop cash aggregated per tick.
- World: `GameMode` without `freeplay`; `WorldState.freeplay`, `TowerState.used`; `WorldSnapshot.contentHash`; SNAPSHOT_VERSION 2; `WorldConfig.allowMissingBehaviors`, `roundGenerator`; `world.state`/`units` read-only.
