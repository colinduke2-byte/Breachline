# Carry-over from G1 (for the first Phase 2 Opus primitives card)
Source: docs/reviews/G1.md (F6), docs/tasks/G1-fix-opus.md

All items are **additive** UI-port changes (src/game/ui/port.ts). Note them for G2a. None of them changes an existing field or method.

- **Point-targeted abilities.** `AbilityVM.needsPoint` already exists, but `useAbility(towerId, abilityId)` has no position. Add an optional point, either `useAbility(towerId, abilityId, x?, y?)` or a separate `useAbilityAt(towerId, abilityId, x, y)`. Wire it to the sim's ability command (check that the command carries a point first) and add the HUD's "pick a point" mode (ghost and cancel, reusing the placement flow).
- **[done in P2-02]** Collect action: `UiActions.collect(towerId)` (simPort pre-checks `collectTower` and toasts the reject text), `SelectedTowerVM.canCollect` (an economy behavior with pickups or a vault) and `collectable` (cash waiting), mockPort stubs, and a Collect button in the HUD tower panel. Tests: tests/game/p2-02-port.test.ts.
- **[done in P2-02]** Extra stat-delta units `'$'` and `'%'`: port.ts, `formatStatValue` in hud/format.ts, and economy/drone deltas in statDeltas.ts. Tests: tests/game/p2-02-port.test.ts.
- (original text) **Collect action for economy towers.** There is no `collect(towerId)` on `UiActions`. The sim side already exists: the `collectTower` command, which only towers whose behavior declares `SIGNAL_COLLECT` accept. Add the action plus a `SelectedTowerVM` flag, e.g. `canCollect: boolean`, with `collectable` cash if the behavior exposes it, so the HUD shows the button only when it applies.
- **Extra stat-delta units.** `StatDeltaVM.unit` is `'s' | 'px' | ''`. Widen it to include `'$'` (income, payouts) and `'%'` (slow, interest, buff strength). Update `formatDelta` in src/game/ui/hud/format.ts and src/game/ui/statDeltas.ts together.
- Done in G1-fix-opus (for reference): `SelectedTowerVM.targetingModes`, used by the HUD targeting button (`nextTargetingMode`).

Also from G1, not port changes:
- Per-spec `ProjectileSpec.targets` override (F5). The domain is the tower's `loadout.targets` today. Add the override only when a tower needs a mixed loadout.
- Hit-list ring (F4): pierce buffs can push a projectile past `CompiledContent.hitListCap` (max 256), and it then falls back to forgetting the oldest id. When the Phase 2 buff runtime lands, consider including the largest possible buffed pierce in the sizing.

## From G1 delta 1
- **D1 [minor, opus]:** a homing shot keeps re-aiming at a target it can no longer damage (the target popped into an immune layer). Clear homing when the shot is in reach but can't hit it, add a test, and amend the schema `homing` comment.

## Status after P2-01 (Wave 2.0)
- **Point-targeted abilities: done (P2-01).** `UiActions.useAbility(towerId, abilityId, x?, y?)` (optional point) and `beginAbilityTarget(towerId, abilityId)`; `UiViewModel.aiming?: AimingVM | null`. The HUD's ability button calls `beginAbilityTarget` when `needsPoint`; pick-a-point mode reuses the placement flow (ghost follows the pointer as a reticle, PC click / touch ✓ fires, ✕ / Esc / right click cancels). The sim command already carried x/y; the `strike` / `applyStatus` effects now use it.
- **Collect action and `$`/`%` delta units: done by P2-02.**
- **Per-spec `ProjectileSpec.targets` (F5): still open**, no tower needs a mixed loadout yet.
- **Hit-list ring with buffed pierce (F4): done (P2-01).** `VariantTables.pierceBound` = (largest spec pierce + Σ per stackKey of the largest pierce add) × Π per stackKey of the largest pierce mul, over every aura, `buffTowers` and research buff; `hitListCapFor(specs, units, pierceBound)`.
- **D1 homing: done (P2-01).** The re-aim step clears `homing` as soon as `projectileCanHit` is false for its unit (immune layer, out of domain, already hit); the schema `homing` comment says so. Test: tests/sim/p2-01-carryover.test.ts.
