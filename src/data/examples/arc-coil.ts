/**
 * REFERENCE EXAMPLE: `chain` + support auras (Arc Coil shape). Copy it for chain attacks and for
 * a tower whose upgrade path turns it into a support tower. Numbers are placeholders.
 * Runtime: src/sim/behaviors/chain.ts, src/sim/behaviors/aura.ts (+ world `stepBuffs`).
 *
 * Patterns shown:
 * - `chain`: hit the target, then `jumps` more units, each the CLOSEST within `jumpRadius` of the
 *   last one that this chain hasn't hit (deterministic; never its own children). `falloff`
 *   scales damage per jump. Pierce buffs add jumps.
 * - A1 `add` on `jumps` / `jumpRadius`; A2 `mul` on `interval`; A3 `set` on `falloff` (no loss).
 * - A4 ability `strike` on `area: 'screen'` with `requiresCamoDetection: true`: hits camo only
 *   if this tower sees camo (B1 or a Command Relay aura).
 * - B1 `set camoDetection`; B2 Ionize: `append` a `vulnerable` status to the chain's `onHit`
 *   (+1 damage from all sources on hit units, refreshed by each hit).
 * - B3 Overcharge Grid: `addBehavior` of an `aura` (scope `range` = this tower's range,
 *   `categories: ['attack']`, `mul: { rate }`). `priority` = tier, so a higher-tier aura with
 *   the same stackKey wins over a lower one; two equal auras never stack.
 * - B4 Command Relay: a SECOND aura (different stackKey) with `grantCamo: true` on a fixed
 *   `radius`, `includeSelf: true`.
 * More aura selectors (global + towerIds, research-style): ./aura-patterns.ts.
 */
import { defineTower } from '../schemas';

export const exampleArcCoil = defineTower({
  id: 'arc-example',
  name: 'Arc Example',
  flavor: 'Shows chain lightning and support auras.',
  category: 'attack',
  cost: 550,
  footprint: 24,
  visualKey: 'tower-arc-example',
  base: {
    range: 150,
    targets: 'both',
    behaviors: [
      {
        kind: 'chain',
        id: 'main',
        interval: 1.2,
        damage: { amount: 1, type: 'energy' },
        jumps: 3,
        jumpRadius: 70,
        falloff: 0.8,
        visualKey: 'fx-arc',
      },
    ],
  },
  paths: [
    {
      name: 'Storm',
      tiers: [
        {
          name: 'Longer Chains',
          description: 'Lightning jumps to more units, further apart.',
          cost: 250,
          patch: { add: { 'behaviors.main.jumps': 2, 'behaviors.main.jumpRadius': 20 } },
        },
        {
          name: 'Capacitor',
          description: 'Increases fire rate.',
          cost: 400,
          patch: { mul: { 'behaviors.main.interval': 0.75 } },
        },
        {
          name: 'Storm Coil',
          description: 'Jumps lose no strength.',
          cost: 1200,
          patch: { set: { 'behaviors.main.falloff': 1 } },
        },
        {
          name: 'Tempest',
          description: 'Gains an ability that strikes every unit on screen.',
          cost: 3500,
          patch: {
            addAbility: [
              {
                id: 'tempest',
                name: 'Tempest',
                description: 'Lightning strikes every unit on screen.',
                cooldown: 50,
                iconKey: 'ability-tempest',
                effects: [
                  {
                    effect: 'strike',
                    area: { area: 'screen' },
                    damage: { amount: 3, type: 'energy' },
                    requiresCamoDetection: true,
                  },
                ],
              },
            ],
          },
        },
      ],
    },
    {
      name: 'Signal',
      tiers: [
        {
          name: 'Signal Scanner',
          description: 'Detects camo units.',
          cost: 200,
          patch: { set: { camoDetection: true } },
        },
        {
          name: 'Ionize',
          description: 'Units hit take extra damage from every source for a while.',
          cost: 450,
          patch: {
            append: {
              'behaviors.main.onHit': [{ status: 'vulnerable', duration: 2, bonusDamage: 1 }],
            },
          },
        },
        {
          name: 'Overcharge Grid',
          description: 'Nearby attack towers fire faster.',
          cost: 1100,
          patch: {
            addBehavior: [
              {
                kind: 'aura',
                id: 'grid',
                selector: { scope: 'range', categories: ['attack'] },
                buff: { stackKey: 'overcharge-grid', priority: 3, mul: { rate: 1.15 } },
              },
            ],
          },
        },
        {
          name: 'Command Relay',
          description: 'Nearby towers detect camo units.',
          cost: 2600,
          patch: {
            addBehavior: [
              {
                kind: 'aura',
                id: 'relay',
                selector: { scope: 'radius', radius: 220, includeSelf: true },
                buff: { stackKey: 'command-relay', priority: 4, grantCamo: true },
              },
            ],
          },
        },
      ],
    },
  ],
});
