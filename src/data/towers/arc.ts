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
        {
          name: 'Cataclysm Coil',
          description:
            'Chains tear through whole crowds in double volleys. Tempest becomes Cataclysm: a screen-wide strike that also stuns.',
          cost: 14000,
          xpRequired: 1000,
          visualKey: 'tower-arc-a5',
          patch: {
            add: { 'behaviors.main.jumps': 8, 'behaviors.main.damage.amount': 1 },
            mul: { 'behaviors.main.interval': 0.7 },
            set: { 'behaviors.main.volley': { shots: 2, spacing: 0.18 } },
            removeAbility: ['tempest'],
            addAbility: [
              {
                id: 'cataclysm',
                name: 'Cataclysm',
                description:
                  'A huge lightning strike on every unit on screen; non-boss units are stunned.',
                cooldown: 70,
                iconKey: 'ability-cataclysm',
                effects: [
                  {
                    effect: 'applyStatus',
                    area: { area: 'screen' },
                    status: {
                      status: 'stun',
                      duration: 2,
                      appliesTo: 'nonBoss',
                      stackKey: 'cataclysm',
                    },
                  },
                  {
                    effect: 'strike',
                    area: { area: 'screen' },
                    damage: { amount: 10, type: 'energy', vsBoss: 1.5 },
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
        {
          name: 'Overmind Relay',
          description:
            'Every attack tower on the map fires faster and detects camo. Gains an ability that supercharges towers around it.',
          cost: 11000,
          xpRequired: 1000,
          visualKey: 'tower-arc-b5',
          patch: {
            add: { range: 60 },
            addBehavior: [
              {
                kind: 'aura',
                id: 'overmind',
                selector: { scope: 'global', categories: ['attack'], includeSelf: true },
                buff: {
                  stackKey: 'overmind',
                  priority: 5,
                  mul: { rate: 1.2 },
                  grantCamo: true,
                },
              },
            ],
            addAbility: [
              {
                id: 'overload-grid',
                name: 'Overload Grid',
                description: 'Nearby attack towers fire much faster for a while.',
                cooldown: 75,
                iconKey: 'ability-overload-grid',
                effects: [
                  {
                    effect: 'buffTowers',
                    selector: {
                      scope: 'radius',
                      radius: 380,
                      categories: ['attack'],
                      includeSelf: true,
                    },
                    buff: { stackKey: 'overload-grid', priority: 5, mul: { rate: 1.6 } },
                    duration: 10,
                  },
                ],
              },
            ],
          },
        },
      ],
    },
    {
      // P6-12 path C: Tesla Field, an aura-like zap on every unit near the tower (a `burst`).
      name: 'Tesla Field',
      tiers: [
        {
          name: 'Static Field',
          description: 'A crackling field zaps every unit close to the tower.',
          cost: 250,
          patch: {
            addBehavior: [
              {
                kind: 'burst',
                id: 'field',
                interval: 1.5,
                range: 85,
                damage: { amount: 1, type: 'energy' },
                visualKey: 'fx-arc-field',
              },
            ],
          },
        },
        {
          name: 'Ground Loop',
          description: 'The field reaches further and pulses faster.',
          cost: 450,
          patch: {
            add: { 'behaviors.field.range': 25 },
            mul: { 'behaviors.field.interval': 0.75 },
          },
        },
        {
          name: 'Stun Lattice',
          description: 'Each pulse hits harder and briefly stuns what it touches.',
          cost: 1200,
          xpRequired: 100,
          visualKey: 'tower-arc-c3',
          patch: {
            add: { 'behaviors.field.damage.amount': 1 },
            append: {
              'behaviors.field.statuses': [{ status: 'stun', duration: 0.3, appliesTo: 'nonBoss' }],
            },
          },
        },
        {
          name: 'Storm Shell',
          description: 'A wider, much faster field that leaves its victims vulnerable.',
          cost: 3200,
          xpRequired: 500,
          visualKey: 'tower-arc-c4',
          patch: {
            add: { 'behaviors.field.damage.amount': 1, 'behaviors.field.range': 30 },
            mul: { 'behaviors.field.interval': 0.8 }, // P6-60: was 0.6 (a stun wall)
            append: {
              'behaviors.field.statuses': [{ status: 'vulnerable', duration: 1.5, bonusDamage: 1 }],
            },
          },
        },
        {
          name: 'Tesla Dome',
          description:
            'The field becomes a roaring dome of lightning. Gains an ability that overdrives it.',
          cost: 15000,
          xpRequired: 1000,
          visualKey: 'tower-arc-c5',
          patch: {
            // P6-60: was +2 damage / +50 range / x0.75 interval (a lone Dome held Hard r71-73)
            add: { 'behaviors.field.damage.amount': 1, 'behaviors.field.range': 35 },
            mul: { 'behaviors.field.interval': 0.9 },
            addAbility: [
              {
                id: 'field-surge',
                name: 'Field Surge',
                description: 'The tower fires and pulses much faster for a while.',
                cooldown: 60,
                iconKey: 'ability-field-surge',
                effects: [
                  {
                    effect: 'buffTowers',
                    selector: { scope: 'self' },
                    buff: { stackKey: 'field-surge', priority: 5, mul: { rate: 3 } },
                    duration: 8,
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
