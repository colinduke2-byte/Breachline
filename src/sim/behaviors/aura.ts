/**
 * `aura` behavior (Overcharge Grid, Command Relay, Overwatch, Commander Rook): a PURE DATA
 * behavior. The module has no `update`: the world's buff runtime (tick step 4, src/sim/world.ts
 * `stepBuffs`) reads every `aura` def on every tower each tick and puts `def.buff` on each tower
 * `def.selector` picks (src/sim/abilities.ts `selectTowers`). So an aura appears the tick its
 * tower gains the behavior (placement, upgrade) and disappears the tick it loses it (sale,
 * upgrade that removes it). Data: `AuraBehaviorSchema`; reference content:
 * src/data/examples/aura-patterns.ts.
 *
 * Rules (also on the schema):
 *  - scope `range` = this tower's LOADOUT range (upgrades yes, range buffs no: no feedback loop),
 *    center to center; `radius` = fixed px; `global` = every tower; `self` = this tower only.
 *  - `towerIds` / `categories` filter further; `includeSelf` (default false) lets the source
 *    tower buff itself under `range`/`radius`/`global`.
 *  - same stackKey on one target → one applies (priority, then lowest source id): two Overcharge
 *    Grids next to one tower do not stack; use the tier as `priority` so a T4 aura wins.
 *  - `grantCamo: true` lets the targets' queries see camo (Command Relay).
 * Signals: none. State: `{}`.
 */
import type { BehaviorModule } from './types';

export const auraBehavior: BehaviorModule<'aura', Record<string, never>> = {
  kind: 'aura',
  init: () => ({}),
};
