/**
 * Radar Array (P5-11): the support tower with no attack. Its `reveal` behavior makes every camo
 * unit inside its radius targetable by EVERY tower, the third camo answer next to Arc Coil
 * and Commander Rook. Pattern copied from `../examples/radar-array.ts`
 * and `../examples/aura-patterns.ts`. 2 paths x 4 tiers; descriptions are QUALITATIVE.
 *
 * Stack keys (documented so auras never stack past a sane cap; same key = ONE applies):
 *   radar-painter     A2 +damage (towers in range)        radar-weakpoint  A3 x damage
 *   radar-signal      B1 x range                          radar-fire       B2 x rate
 *   radar-network     B3 small x range + x rate (own key; the "reduced strength" layer)
 *   satellite-uplink  B4 ability buff (x range + camo), 10 s
 * Several Radars never double up on a key (that is the cap: each tower gets at most one
 * application per key). The Network key is the only thing a second Radar adds, once. Worst case
 * with a Radar at B3 present: range x1.10 x1.05 = x1.155 and rate x1.12 x1.05 = x1.176, which
 * multiplies with Overcharge Grid's own key (arc-coil x1.15) to about x1.35. None of these keys
 * collide with `overcharge-grid` or `command-relay`, so Arc and Radar support still stack by
 * the frozen buff formula, but only once each. Auras only target `attack` towers, never other
 * support or economy towers.
 *
 * Interpretation notes (no new primitive allowed on this card, see docs/requests.md):
 * - A2 Target Painter ("units in radius take +1 damage") is a tower-side aura of +1 damage on
 *   attack towers in range, not a unit mark.
 * - A3 Weak-Point Scan ("x1.5 vs bosses") is a flat damage multiplier on attack towers in range,
 *   because aura buffs cannot carry `vsBoss` (only self-scope pathMods can).
 * - Deep Scan strips camo for good from every unit entering the radius (children included).
 * - Unlocks at player level 7 via `unlockLevel`. Tuning numbers are first-pass.
 * - P5-56: T3/T4 have `xpRequired: 0`. Tower XP comes only from a type's own pops and economy
 *   payouts, and the Radar has neither, so any gate would lock its T3/T4 forever. Gating it
 *   needs an "assist XP" source first (docs/requests.md).
 */
import { defineTower } from '../schemas';

export const radarArray = defineTower({
  id: 'radar',
  name: 'Radar Array',
  flavor: 'Nothing hides from a dish the size of a dinner table.',
  category: 'support',
  cost: 450,
  footprint: 24,
  unlockLevel: 7,
  visualKey: 'tower-radar',
  targetingModes: [],
  base: {
    range: 130,
    targets: 'both',
    behaviors: [{ kind: 'reveal', id: 'scan' }],
  },
  paths: [
    {
      name: 'Intel',
      tiers: [
        {
          name: 'Long Sweep',
          description: 'Scans a much wider area.',
          cost: 250,
          patch: { add: { range: 40 } },
        },
        {
          name: 'Target Painter',
          description: 'Nearby attack towers hit harder.',
          cost: 500,
          patch: {
            addBehavior: [
              {
                kind: 'aura',
                id: 'painter',
                selector: { scope: 'range', categories: ['attack'] },
                buff: { stackKey: 'radar-painter', priority: 2, add: { damage: 1 } },
              },
            ],
          },
        },
        {
          name: 'Weak-Point Scan',
          description: 'Nearby attack towers deal extra damage to everything, bosses included.',
          cost: 1400,
          xpRequired: 0, // P5-56: ungated, Radar never pops or pays (no XP source)
          visualKey: 'tower-radar-a3',
          patch: {
            addBehavior: [
              {
                kind: 'aura',
                id: 'weakpoint',
                selector: { scope: 'range', categories: ['attack'] },
                buff: { stackKey: 'radar-weakpoint', priority: 3, mul: { damage: 1.2 } },
              },
            ],
            add: { range: 20 },
          },
        },
        {
          name: 'Deep Scan',
          description: 'Camo units that pass through the scan lose their camo for good.',
          cost: 3400,
          xpRequired: 0, // P5-56: ungated (see header)
          visualKey: 'tower-radar-a4',
          patch: { set: { 'behaviors.scan.strip': true }, add: { range: 30 } },
        },
      ],
    },
    {
      name: 'Uplink',
      tiers: [
        {
          name: 'Signal Boost',
          description: 'Nearby attack towers gain range.',
          cost: 300,
          patch: {
            addBehavior: [
              {
                kind: 'aura',
                id: 'signal',
                selector: { scope: 'range', categories: ['attack'] },
                buff: { stackKey: 'radar-signal', priority: 1, mul: { range: 1.1 } },
              },
            ],
          },
        },
        {
          name: 'Fire Control',
          description: 'Nearby attack towers fire faster.',
          cost: 550,
          patch: {
            addBehavior: [
              {
                kind: 'aura',
                id: 'fire',
                selector: { scope: 'range', categories: ['attack'] },
                buff: { stackKey: 'radar-fire', priority: 2, mul: { rate: 1.12 } },
              },
            ],
          },
        },
        {
          name: 'Network',
          description:
            'Links into a wider grid: a small extra range and rate boost, once per tower.',
          cost: 1300,
          xpRequired: 0, // P5-56: ungated, Radar never pops or pays (no XP source)
          visualKey: 'tower-radar-b3',
          patch: {
            addBehavior: [
              {
                kind: 'aura',
                id: 'network',
                selector: { scope: 'radius', radius: 220, categories: ['attack'] },
                buff: {
                  stackKey: 'radar-network',
                  priority: 3,
                  mul: { range: 1.05, rate: 1.05 },
                },
              },
            ],
          },
        },
        {
          name: 'Satellite Uplink',
          description:
            'Gains an ability: every tower on the map gains range and camo detection for a while.',
          cost: 3000,
          xpRequired: 0, // P5-56: ungated (see header)
          visualKey: 'tower-radar-b4',
          patch: {
            addAbility: [
              {
                id: 'satellite-uplink',
                name: 'Satellite Uplink',
                description: 'Every tower gains range and sees camo units for a while.',
                cooldown: 60,
                iconKey: 'ability-satellite-uplink',
                effects: [
                  {
                    effect: 'buffTowers',
                    selector: { scope: 'global', categories: ['attack'] },
                    buff: {
                      stackKey: 'satellite-uplink',
                      priority: 4,
                      mul: { range: 1.25 },
                      grantCamo: true,
                    },
                    duration: 10,
                  },
                ],
              },
            ],
          },
        },
      ],
    },
  ],
});
