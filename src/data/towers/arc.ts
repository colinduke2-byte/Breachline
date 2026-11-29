/**
 * Arc Coil (PLAN §1.4): energy chain lightning, the support/camo tower. 2 paths x 4 tiers.
 * Pattern copied from `../examples/arc-coil.ts` and `../examples/aura-patterns.ts`.
 *
 * - Descriptions are QUALITATIVE: numbers live only in the patches (the UI derives deltas).
 * - Path A (Storm): longer chains, fire rate, no jump falloff, then the Tempest ability
 *   (strike on every unit on screen; `requiresCamoDetection` so it only reaches camo if this
 *   tower sees camo, via B1 or a Command Relay aura).
 * - Path B (Signal): own camo detection, Ionize (`vulnerable` on hit), Overcharge Grid (attack
 *   tower rate aura, `priority` = tier) and Command Relay (camo-granting aura, own stackKey,
 *   `includeSelf`). Command Relay is the hard-counter answer for Camo (PLAN §1.3).
 * - Unlocks at player level 4 (PLAN §1.7) via `unlockLevel`.
 * - Tuning numbers are first-pass; the balance runner (Phase 4) owns the final values.
 * - Energy damage is never kinetic-immune, so Plated units are hittable by every tier.
 */
import { defineTower } from '../schemas';

export const arcCoil = defineTower({
  id: 'arc-coil',
  name: 'Arc Coil',
  flavor: 'A hum in the air, then every unit nearby remembers it has nerves.',
  category: 'attack',
  cost: 550,
  footprint: 24,
  unlockLevel: 4,
  visualKey: 'tower-arc',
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
        visualKey: 'proj-arc',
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
          description: 'Jumps lose no strength and the chain reaches further.',
          cost: 1200,
          xpRequired: 100, // P5-56: support scale (PLAN §1.7)
          visualKey: 'tower-arc-a3',
          patch: {
            set: { 'behaviors.main.falloff': 1 },
            add: { 'behaviors.main.jumps': 2 },
          },
        },
        {
          name: 'Tempest',
          description: 'Gains an ability that strikes every unit on screen.',
          cost: 3500,
          xpRequired: 500, // P5-56
          visualKey: 'tower-arc-a4',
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
          xpRequired: 100, // P5-56: support scale (PLAN §1.7)
          visualKey: 'tower-arc-b3',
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
          xpRequired: 500, // P5-56
          visualKey: 'tower-arc-b4',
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
