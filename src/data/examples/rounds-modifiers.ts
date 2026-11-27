/**
 * REFERENCE EXAMPLE: spawn groups with every modifier and lane option (P2-02 runtime). Copy the
 * group shapes into `src/data/rounds/`. This set is not used by a difficulty; it is validated
 * with the example bundle and played by tests/sim/p2-02-modifiers.test.ts.
 *
 * - `modifiers: ['camo']`: only towers with camo detection (or a grantCamo buff) can target it.
 * - `['regen']`: grows back one layer every `rules.regenInterval` s it isn't popped, up to the
 *   type it spawned as.
 * - `['flying']`: takes the air lane (`lane` must be 'auto' or 'air'); ground-only towers can't
 *   hit it; its children fly too.
 * - `['fortified']`: double layer HP; only on `fortifiable` units (shells and bosses).
 * - Modifiers combine (`['camo', 'regen']`), except on bosses (fortified only).
 * - `lane: 'ground-1'` pins a group to a ground lane (modulo the map's ground lanes);
 *   `'auto'` follows the map's `laneAlternation`.
 */
import { defineRoundSet } from '../schemas';

export const exampleModifierRounds = defineRoundSet({
  id: 'modifiers-example',
  rounds: [
    {
      round: 1,
      groups: [
        { unit: 'striker', count: 6, spacing: 0.8, modifiers: ['camo'] },
        { unit: 'striker', count: 6, spacing: 0.8, delay: 2, modifiers: ['regen'] },
        { unit: 'striker', count: 4, spacing: 1, delay: 4, modifiers: ['flying'], lane: 'air' },
      ],
    },
    {
      round: 2,
      groups: [
        { unit: 'bastion', count: 3, spacing: 1.5, modifiers: ['fortified'], lane: 'ground-1' },
        { unit: 'drone', count: 10, spacing: 0.4, modifiers: ['camo', 'regen'] },
      ],
    },
    {
      round: 3,
      groups: [{ unit: 'warship', count: 1, spacing: 0, modifiers: ['fortified'] }],
      bonusOverride: 250,
    },
  ],
});
