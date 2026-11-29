/**
 * REFERENCE EXAMPLE (P5-00): the `reveal` behavior (Radar Array shape). Copy it for the `radar`
 * tower (P5-11). Numbers are placeholders. Runtime: src/sim/world.ts `stepReveal` (the module in
 * src/sim/behaviors/reveal.ts is data-only, like `aura`); schema: `RevealBehaviorSchema`. Tests:
 * tests/sim/p5-00-towers.test.ts.
 *
 * Patterns shown:
 * - A support tower with no attack: `reveal` makes every camo unit within `radius` (omitted =
 *   the tower's range, range buffs included) targetable by EVERY tower and ability while it is
 *   inside. No targeting modes.
 * - Range upgrades grow the reveal radius for free when `radius` is omitted (B1).
 * - A2 `addBehavior` of an `aura` that gives nearby towers `grantCamo` (they see camo anywhere
 *   in their own range), a different mechanic that stacks with the reveal.
 * - A4 Deep Scan: `set` `behaviors.scan.strip` true: every unit entering the radius LOSES camo for
 *   good (and its children are not camo either).
 */
import { defineTower } from '../schemas';

export const exampleRadarArray = defineTower({
  id: 'radar-example',
  name: 'Radar Example',
  flavor: 'Reveals camo units near it to every tower.',
  category: 'support',
  cost: 350,
  footprint: 22,
  visualKey: 'tower-radar-example',
  targetingModes: [],
  base: {
    range: 140,
    targets: 'both',
    behaviors: [{ kind: 'reveal', id: 'scan' }],
  },
  paths: [
    {
      name: 'Signal',
      tiers: [
        {
          name: 'Sweep',
          description: 'Increases range.',
          cost: 150,
          patch: { add: { range: 30 } },
        },
        {
          name: 'Uplink',
          description: 'Nearby towers can see camo units.',
          cost: 400,
          patch: {
            addBehavior: [
              {
                kind: 'aura',
                id: 'uplink',
                selector: { scope: 'range' },
                buff: { stackKey: 'radar-uplink', grantCamo: true },
              },
            ],
          },
        },
        {
          name: 'Wide Array',
          description: 'Much larger range.',
          cost: 800,
          patch: { add: { range: 60 } },
        },
        {
          name: 'Deep Scan',
          description: 'Camo units that enter the scan lose camo for good.',
          cost: 2500,
          patch: { set: { 'behaviors.scan.strip': true } },
        },
      ],
    },
    {
      name: 'Targeting',
      tiers: [
        {
          name: 'Spotter',
          description: 'Nearby towers shoot faster.',
          cost: 300,
          patch: {
            addBehavior: [
              {
                kind: 'aura',
                id: 'spotter',
                selector: { scope: 'range' },
                buff: { stackKey: 'radar-spotter', mul: { rate: 1.1 } },
              },
            ],
          },
        },
        {
          name: 'Lock',
          description: 'Nearby towers shoot even faster.',
          cost: 600,
          patch: { set: { 'behaviors.spotter.buff.mul.rate': 1.2 } },
        },
        {
          name: 'Tracking Net',
          description: 'Nearby towers gain range.',
          cost: 1500,
          patch: { set: { 'behaviors.spotter.buff.add': { range: 20 } } },
        },
        {
          name: 'Overwatch Grid',
          description: 'Huge range.',
          cost: 3000,
          patch: { add: { range: 100 } },
        },
      ],
    },
  ],
});
