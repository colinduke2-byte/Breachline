/**
 * P5-00 `reveal` behavior (Radar Array): a PURE DATA behavior, like `aura`. The module has no
 * `update`: the world's `stepReveal` (tick step 4, after the buffs and before every tower's
 * `update`, src/sim/world.ts) reads every `reveal` def on every tower each tick and marks the
 * live units within `radius` (default: the tower's range after range buffs), centre to unit
 * edge, as REVEALED for that tick (`world.units.revealed`). A revealed camo unit is targetable by
 * EVERY tower and ability as if it were not camo; it hides again the tick it leaves the radius.
 * `strip: true` (Deep Scan) also removes the camo modifier for good (children inherit the
 * stripped modifiers, so they are not camo either). Phased units are revealed but stay
 * untargetable. Data: `RevealBehaviorSchema`; reference content: src/data/examples/radar-array.ts.
 * Signals: none. State: `{}`.
 */
import type { BehaviorModule } from './types';

export const revealBehavior: BehaviorModule<'reveal', Record<string, never>> = {
  kind: 'reveal',
  init: () => ({}),
};
