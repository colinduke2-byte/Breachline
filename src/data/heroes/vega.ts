/**
 * Vega (damage hero, unlocks at player level 4; PLAN §1.5). Pattern copied from `../examples/hero-patterns.ts`.
 * All numbers are first-pass; the balance runner (Phase 4) owns the final values.
 */
import { defineHero } from '../schemas';

export const vega = defineHero({
  id: 'vega',
  name: 'Vega',
  flavor: 'Two pistols, one opinion. Hers wins.',
  cost: 650,
  footprint: 22,
  unlockLevel: 4,
  visualKey: 'hero-vega',
  portraitKey: 'hero-vega-portrait',
  base: {
    range: 170,
    targets: 'both',
    behaviors: [
      {
        kind: 'projectile',
        id: 'main',
        interval: 0.45,
        count: 2,
        spreadDeg: 8,
        projectile: {
          speed: 1000,
          damage: { amount: 1, type: 'energy' },
          pierce: 1,
          lifetime: 0.35,
          visualKey: 'proj-pulse',
        },
      },
    ],
  },
  levels: [
    {
      xp: 200,
      description: 'Faster trigger finger.',
      patch: { mul: { 'behaviors.main.interval': 0.85 } },
    },
    {
      xp: 500,
      description: 'Overload Beam: a piercing line toward a chosen point.',
      patch: {
        addAbility: [
          {
            id: 'overload-beam',
            name: 'Overload Beam',
            description: 'Fires a piercing energy line toward a chosen point.',
            cooldown: 35,
            targeting: 'point',
            iconKey: 'ability-overload-beam',
            effects: [
              {
                effect: 'strike',
                area: { area: 'line', width: 34, length: 900 },
                damage: { amount: 12, type: 'energy' },
              },
            ],
          },
        ],
      },
    },
    {
      xp: 950,
      description: 'Shots pierce one more unit.',
      patch: { add: { 'behaviors.main.projectile.pierce': 1 } },
    },
    {
      xp: 1600,
      description: 'Focus Lens: a piercing beam every 2 seconds.',
      patch: {
        addBehavior: [
          {
            kind: 'beam',
            id: 'lens',
            interval: 2,
            length: 320,
            width: 18,
            pierce: 8,
            damage: { amount: 3, type: 'energy' },
            visualKey: 'proj-laser-beam',
          },
        ],
      },
    },
    {
      xp: 2400,
      description: 'More range.',
      patch: { add: { range: 25 } },
    },
    {
      xp: 3400,
      description: 'Double damage against bosses.',
      patch: {
        mul: {
          'behaviors.main.projectile.damage.vsBoss': 2,
          'behaviors.lens.damage.vsBoss': 2,
        },
      },
    },
    {
      xp: 4700,
      description: 'The lens fires twice as often.',
      patch: { mul: { 'behaviors.lens.interval': 0.5 } },
    },
    {
      xp: 6300,
      description: 'Heavier pistol rounds.',
      patch: { add: { 'behaviors.main.projectile.damage.amount': 1 } },
    },
    {
      xp: 8400,
      description: 'Orbital Lance: obliterate a chosen spot.',
      patch: {
        addAbility: [
          {
            id: 'orbital-lance',
            name: 'Orbital Lance',
            description: 'A beam from orbit deletes everything at a chosen spot.',
            cooldown: 90,
            targeting: 'point',
            iconKey: 'ability-orbital-lance',
            effects: [
              {
                effect: 'strike',
                area: { area: 'point', radius: 70 },
                damage: { amount: 60, type: 'energy', vsBoss: 3 },
              },
            ],
          },
        ],
      },
    },
  ],
});
