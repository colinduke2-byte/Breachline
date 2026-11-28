/**
 * REFERENCE EXAMPLE: `aura` selectors and stacking (support towers, Overwatch, heroes). A pure
 * data behavior: the world's buff runtime (tick step 4) applies `buff` to every tower the
 * `selector` picks, every tick, while this tower has the behavior. Numbers are placeholders.
 * Runtime: src/sim/behaviors/aura.ts (rules) and src/sim/abilities.ts `selectTowers`.
 *
 * Patterns shown:
 * - base `field`: scope `range` (this tower's LOADOUT range, so B1's `add range` grows the aura),
 *   `categories: ['attack']`, `mul: { rate }` (Overcharge Grid). Not on itself (`includeSelf`
 *   defaults to false).
 * - B2 `sight`: scope `radius` with `grantCamo` (Command Relay / Commander Rook).
 * - A1 `doctrine`: scope `global` + `towerIds` (every Pulse Turret on the map: Overwatch "all
 *   snipers +rate"). Ids must exist in the content.
 * - A2 `set` on an aura's buff field (`behaviors.field.buff.mul.rate`) and `priority` (use the
 *   tier: when two towers' auras share a stackKey, only the highest priority applies, then the
 *   lowest tower id; different stackKeys always stack).
 * - Research nodes use the same `TowerSelector` + `Buff` shape with scope `global`, applied for
 *   the whole match (`WorldConfig.research`).
 * Aura buffs may not use `pathMods` (that is for self-scope ability buffs).
 */
import { defineTower } from '../schemas';

export const exampleAuraPatterns = defineTower({
  id: 'aura-example',
  name: 'Aura Example',
  flavor: 'Shows aura selectors and stacking.',
  category: 'support',
  cost: 450,
  footprint: 22,
  visualKey: 'tower-aura-example',
  targetingModes: [],
  base: {
    range: 140,
    targets: 'both',
    behaviors: [
      {
        kind: 'aura',
        id: 'field',
        selector: { scope: 'range', categories: ['attack'] },
        buff: { stackKey: 'aura-field', priority: 0, mul: { rate: 1.1 } },
      },
    ],
  },
  paths: [
    {
      name: 'Doctrine',
      tiers: [
        {
          name: 'Doctrine',
          description: 'Every Pulse Turret on the map fires faster.',
          cost: 300,
          patch: {
            addBehavior: [
              {
                kind: 'aura',
                id: 'doctrine',
                selector: { scope: 'global', towerIds: ['pulse-turret'] },
                buff: { stackKey: 'doctrine', priority: 1, add: { rate: 0.1 } },
              },
            ],
          },
        },
        {
          name: 'Strong Field',
          description: 'The field speeds towers up more.',
          cost: 500,
          patch: {
            set: { 'behaviors.field.buff.mul.rate': 1.25, 'behaviors.field.buff.priority': 2 },
          },
        },
        { name: 'A3', description: 'Placeholder.', cost: 100, patch: {} },
        { name: 'A4', description: 'Placeholder.', cost: 100, patch: {} },
      ],
    },
    {
      name: 'Sight',
      tiers: [
        {
          name: 'Wide Field',
          description: 'Increases range, and with it the field.',
          cost: 200,
          patch: { add: { range: 40 } },
        },
        {
          name: 'Spotter Net',
          description: 'Nearby towers detect camo units.',
          cost: 400,
          patch: {
            addBehavior: [
              {
                kind: 'aura',
                id: 'sight',
                selector: { scope: 'radius', radius: 200 },
                buff: { stackKey: 'aura-sight', grantCamo: true },
              },
            ],
          },
        },
        { name: 'B3', description: 'Placeholder.', cost: 100, patch: {} },
        { name: 'B4', description: 'Placeholder.', cost: 100, patch: {} },
      ],
    },
  ],
});
