/**
 * REFERENCE EXAMPLE (P6-00): a fake tower with 3 paths × 5 tiers (upgrade paths v2, BTD6-style).
 * Copy this shape for Wave 6 content (P6-1x): add path C as the THIRD entry of `paths` and a
 * fifth tier to paths A and B. Numbers are placeholders.
 *
 * The rule (src/sim/upgrades.ts, enforced in the sim): one path may go to T5, a second path to
 * at most T2, the third stays at 0 (5-2-0, 2-0-5, 0-2-4 legal; 3-3-0 and 1-1-1 not).
 *
 * Patterns shown:
 * - `paths` has 3 entries, each `tiers` has 5 entries (a path may also keep 4 tiers; tiers per
 *   path are independent, e.g. while a tower is half converted)
 * - XP gates on T3/T4/T5 (`xpRequired`, never lower than the tier before; validate.ts checks it)
 * - head art per tier from T3: `visualKey: '<tower visualKey>-<a|b|c><tier>'`
 *   (`tower-tri-a3` .. `tower-tri-c5`). T1/T2 look comes from mod overlays
 *   `<tower visualKey>-mod-<a|b|c><1|2>` (no data needed). Missing art falls back to the highest
 *   lower head of the same path, then to `<visualKey>-head` (src/game/input/placement.ts).
 * - path C ops combine with A/B: `add`/`mul` on the same stat path from two paths both apply;
 *   a `set` of a stat path may come from ONE path only; a behavior/ability id may be added or
 *   removed by ONE path only (C3 adds behavior `shard`; only path C touches it)
 * - T5 "ultimate": big cost, high XP gate, usually an ability (A5) or a dramatic stat jump (B5/C5)
 * - Descriptions stay qualitative (the UI computes the numbers from the patch)
 *
 * Not part of `exampleContent` (that would change the golden content hash): tests build
 * `{ ...exampleContent, towers: [...exampleContent.towers, exampleTriPathTower] }`.
 */
import { defineTower } from '../schemas';

export const exampleTriPathTower = defineTower({
  id: 'tri-path-example',
  name: 'Prism Spire',
  flavor: 'Three ways to be dangerous; pick two.',
  category: 'attack',
  cost: 300,
  footprint: 22,
  visualKey: 'tower-tri',
  base: {
    range: 170,
    targets: 'both',
    behaviors: [
      {
        kind: 'projectile',
        id: 'main',
        interval: 0.9,
        projectile: {
          speed: 900,
          damage: { amount: 1, type: 'kinetic' },
          pierce: 1,
          lifetime: 0.4,
          visualKey: 'proj-pulse',
        },
      },
    ],
  },
  paths: [
    {
      name: 'Focus',
      tiers: [
        {
          name: 'Tight Focus',
          description: 'Increases fire rate.',
          cost: 150,
          patch: { mul: { 'behaviors.main.interval': 0.85 } },
        },
        {
          name: 'Hot Lens',
          description: 'Shots hit harder.',
          cost: 300,
          patch: { add: { 'behaviors.main.projectile.damage.amount': 1 } },
        },
        {
          name: 'Beam Splitter',
          description: 'Greatly increases fire rate.',
          cost: 1000,
          xpRequired: 300,
          visualKey: 'tower-tri-a3',
          patch: { mul: { 'behaviors.main.interval': 0.6 } },
        },
        {
          name: 'Prism Storm',
          description: 'Shots pierce more units.',
          cost: 3000,
          xpRequired: 900,
          visualKey: 'tower-tri-a4',
          patch: { add: { 'behaviors.main.projectile.pierce': 2 } },
        },
        {
          name: 'Singularity Lens',
          description: 'Much stronger shots. Gains a fire-rate overdrive ability.',
          cost: 18000,
          xpRequired: 2000,
          visualKey: 'tower-tri-a5',
          patch: {
            add: { 'behaviors.main.projectile.damage.amount': 3 },
            addAbility: [
              {
                id: 'overfocus',
                name: 'Overfocus',
                description: "Temporarily boosts this tower's fire rate.",
                cooldown: 50,
                iconKey: 'ability-storm',
                effects: [
                  {
                    effect: 'buffTowers',
                    selector: { scope: 'self' },
                    duration: 8,
                    buff: { stackKey: 'tri-overfocus', mul: { rate: 3 } },
                  },
                ],
              },
            ],
          },
        },
      ],
    },
    {
      name: 'Reach',
      tiers: [
        {
          name: 'Long Optics',
          description: 'Increases range.',
          cost: 120,
          patch: { add: { range: 30 } },
        },
        {
          name: 'Spectral Sight',
          description: 'Can see camo units.',
          cost: 250,
          patch: { set: { camoDetection: true } },
        },
        {
          name: 'Lance Rounds',
          description: 'Shots pierce in a line and can hit Plated units.',
          cost: 1200,
          xpRequired: 300,
          visualKey: 'tower-tri-b3',
          patch: {
            add: { 'behaviors.main.projectile.pierce': 3 },
            set: { 'behaviors.main.projectile.damage.bypassImmunity': ['kinetic'] },
          },
        },
        {
          name: 'Horizon Lance',
          description: 'Much more range and faster shots.',
          cost: 3500,
          xpRequired: 900,
          visualKey: 'tower-tri-b4',
          patch: {
            add: { range: 80 },
            mul: {
              'behaviors.main.projectile.speed': 1.5,
              'behaviors.main.projectile.lifetime': 1.5,
            },
          },
        },
        {
          name: 'Event Horizon',
          description: 'Shots pierce nearly everything.',
          cost: 20000,
          xpRequired: 2000,
          visualKey: 'tower-tri-b5',
          patch: {
            set: {
              'behaviors.main.projectile.pierce': 60,
              'behaviors.main.projectile.damage.amount': 5,
            },
          },
        },
      ],
    },
    {
      name: 'Lattice',
      tiers: [
        {
          name: 'Split Emitter',
          description: 'Slightly faster fire rate.',
          cost: 100,
          patch: { mul: { 'behaviors.main.interval': 0.9 } },
        },
        {
          name: 'Twin Facets',
          description: 'Two shots per volley.',
          cost: 350,
          patch: { set: { 'behaviors.main.count': 2, 'behaviors.main.spreadDeg': 10 } },
        },
        {
          name: 'Shard Lattice',
          description: 'Also fires a second stream of shards.',
          cost: 1100,
          xpRequired: 300,
          visualKey: 'tower-tri-c3',
          patch: {
            addBehavior: [
              {
                kind: 'projectile',
                id: 'shard',
                interval: 1.2,
                projectile: {
                  speed: 700,
                  damage: { amount: 1, type: 'kinetic' },
                  pierce: 2,
                  lifetime: 0.5,
                  visualKey: 'proj-pulse',
                },
              },
            ],
          },
        },
        {
          name: 'Crystal Choir',
          description: 'Shards fire faster.',
          cost: 3200,
          xpRequired: 900,
          visualKey: 'tower-tri-c4',
          patch: { mul: { 'behaviors.shard.interval': 0.6 } },
        },
        {
          name: 'Cathedral of Glass',
          description: 'Shards pierce far more and hit harder.',
          cost: 19000,
          xpRequired: 2000,
          visualKey: 'tower-tri-c5',
          patch: {
            set: { 'behaviors.shard.projectile.pierce': 20 },
            add: { 'behaviors.shard.projectile.damage.amount': 3 },
          },
        },
      ],
    },
  ],
});
