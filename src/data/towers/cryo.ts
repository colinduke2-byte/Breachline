/**
 * Cryo Emitter (PLAN §1.4): ground-only freeze field, 2 paths x 4 tiers, on the `burst` behavior.
 * Pattern copied from `../examples/cryo-emitter.ts`; numbers are first-pass (the balance runner
 * owns the final values). Re-checked after G2a F2 (whole splits inherit freeze, P2-41): no number
 * changed, one A2 or B2 Cryo plus 2 Pulse still leaks 69% / 50% of what 2 Pulse leak alone over
 * rounds 20-30 (tests/sim/p2-28-cryo.test.ts).
 * Descriptions are QUALITATIVE: numbers live only in the patches.
 *
 * - Path A (Deep Cold): longer freeze, two-layer pulses, post-thaw slow, Absolute Zero ability.
 * - Path B (Wide Field): range, Shatter (vulnerable: +1 damage, kinetic immunity removed),
 *   Cryo Lance (second attack), Glacier Core (freezes cryo-immune units too).
 * - Freeze duration stays below the pulse interval at every tier combination (A1 x1.5 = 1.5 s
 *   < 2.2 s), otherwise re-application would make a permanent freeze. Shatter's `vulnerable`
 *   duration equals that longest reachable freeze (1.5 s) because A1 does not scale it.
 * - TODO(assets): `fx-cryo-pulse` / `proj-cryo-lance` are not in the manifest; the pulse uses
 *   `proj-cryo` and the lance reuses it. Artists: add dedicated keys, then swap here.
 * - Unlocks at player level 3 (PLAN §1.7) via `unlockLevel`.
 */
import type { z } from 'zod';
import { defineTower, type SubmunitionSchema } from '../schemas';

/** P6-12: a frost mine (a near-stationary sub-munition); shared by onImpact and onExpire. */
const MINE_SPEC: z.input<typeof SubmunitionSchema> = {
  count: 1,
  spreadDeg: 0,
  projectile: {
    speed: 6,
    damage: { amount: 1, type: 'cryo' },
    pierce: 3,
    lifetime: 8,
    radius: 20,
    onHit: [{ status: 'freeze', duration: 0.8 }],
    visualKey: 'proj-cryo-mine',
  },
};
/** P6-12: Frostbite Mines burst: freezes units around the mine. */
const MINE_SPLASH = {
  radius: 55,
  pierce: 6,
  damage: { amount: 1, type: 'cryo' },
  onHit: [{ status: 'freeze', duration: 0.8 }],
};

export const cryoEmitter = defineTower({
  id: 'cryo-emitter',
  name: 'Cryo Emitter',
  flavor: 'A hum, a shimmer, and the whole lane goes still.',
  category: 'attack',
  cost: 400,
  footprint: 24,
  unlockLevel: 3,
  visualKey: 'tower-cryo',
  base: {
    range: 110,
    targets: 'ground',
    behaviors: [
      {
        kind: 'burst',
        id: 'main',
        interval: 2.2,
        damage: { amount: 1, type: 'cryo' },
        status: { status: 'freeze', duration: 1 },
        visualKey: 'fx-cryo-pulse',
      },
    ],
  },
  paths: [
    {
      name: 'Deep Cold',
      tiers: [
        {
          name: 'Longer Freeze',
          description: 'Frozen units stay frozen longer.',
          cost: 250,
          patch: { mul: { 'behaviors.main.status.duration': 1.5 } },
        },
        {
          name: 'Deep Freeze',
          description: 'Each pulse pops two layers.',
          cost: 450,
          patch: { set: { 'behaviors.main.damage.amount': 2 } },
        },
        {
          name: 'Permafrost',
          description: 'Units stay slowed after they thaw.',
          cost: 1100,
          xpRequired: 100, // P5-56: support scale (PLAN §1.7)
          visualKey: 'tower-cryo-a3',
          patch: {
            append: {
              'behaviors.main.statuses': [{ status: 'slow', factor: 0.5, duration: 3 }],
            },
          },
        },
        {
          name: 'Absolute Zero',
          description: 'Gains an ability that freezes every ground unit on screen.',
          cost: 3500,
          xpRequired: 800, // P5-56
          visualKey: 'tower-cryo-a4',
          patch: {
            addAbility: [
              {
                id: 'absolute-zero',
                name: 'Absolute Zero',
                description: 'Freezes every ground unit on screen; bosses are only slowed.',
                cooldown: 60,
                iconKey: 'ability-absolute-zero',
                effects: [
                  {
                    effect: 'applyStatus',
                    area: { area: 'screen' },
                    status: {
                      status: 'freeze',
                      duration: 4,
                      bossSlowFactor: 0.5,
                      stackKey: 'absolute-zero',
                    },
                  },
                ],
              },
            ],
          },
        },
        {
          name: 'Heart of Winter',
          description:
            'Hits far harder and reaches further. Absolute Zero becomes Ice Age: the whole screen freezes, cracks and shatters.',
          cost: 15000,
          xpRequired: 1600,
          visualKey: 'tower-cryo-a5',
          patch: {
            set: { 'behaviors.main.damage.amount': 4 },
            add: { range: 30 },
            removeAbility: ['absolute-zero'],
            addAbility: [
              {
                id: 'ice-age',
                name: 'Ice Age',
                description:
                  'Freezes every ground unit on screen for a long time, strips their armor and shatters them; bosses are only slowed.',
                cooldown: 80,
                iconKey: 'ability-ice-age',
                effects: [
                  {
                    effect: 'applyStatus',
                    area: { area: 'screen' },
                    status: {
                      status: 'freeze',
                      duration: 6,
                      bossSlowFactor: 0.35,
                      stackKey: 'ice-age',
                    },
                  },
                  {
                    effect: 'applyStatus',
                    area: { area: 'screen' },
                    status: {
                      status: 'vulnerable',
                      duration: 7,
                      bonusDamage: 2,
                      removeImmunity: ['kinetic'],
                      stackKey: 'ice-age',
                    },
                  },
                  {
                    effect: 'strike',
                    area: { area: 'screen' },
                    damage: { amount: 12, type: 'cryo', vsBoss: 1.5 },
                  },
                ],
              },
            ],
          },
        },
      ],
    },
    {
      name: 'Wide Field',
      tiers: [
        {
          name: 'Wide Field',
          description: 'Increases range.',
          cost: 200,
          patch: { add: { range: 30 } },
        },
        {
          name: 'Shatter',
          description: 'Frozen units take extra damage from everything and lose their armor.',
          cost: 500,
          patch: {
            append: {
              'behaviors.main.statuses': [
                {
                  status: 'vulnerable',
                  duration: 1.5,
                  bonusDamage: 1,
                  removeImmunity: ['kinetic'],
                },
              ],
            },
          },
        },
        {
          name: 'Cryo Lance',
          description: 'Also fires slowing bolts at single targets.',
          cost: 1200,
          xpRequired: 100, // P5-56: support scale (PLAN §1.7)
          visualKey: 'tower-cryo-b3',
          patch: {
            addBehavior: [
              {
                kind: 'projectile',
                id: 'lance',
                interval: 1,
                range: 170,
                projectile: {
                  speed: 600,
                  damage: { amount: 2, type: 'cryo' },
                  pierce: 1,
                  lifetime: 0.5,
                  onHit: [{ status: 'slow', factor: 0.6, duration: 1.5 }],
                  visualKey: 'proj-cryo-lance',
                },
              },
            ],
          },
        },
        {
          name: 'Glacier Core',
          description: 'The field freezes cryo-immune units too.',
          cost: 3200,
          xpRequired: 800, // P5-56
          visualKey: 'tower-cryo-b4',
          patch: { set: { 'behaviors.main.status.bypassImmunity': true } },
        },
        {
          name: 'Glacial Bastion',
          description:
            'Lances fire in rapid, piercing volleys that burst into freezing shrapnel. The bastion sees camo units.',
          cost: 14000,
          xpRequired: 1600,
          visualKey: 'tower-cryo-b5',
          patch: {
            set: {
              camoDetection: true,
              'behaviors.lance.projectile.damage.amount': 6,
              'behaviors.lance.projectile.splash': {
                radius: 70,
                pierce: 10,
                damage: { amount: 3, type: 'cryo' },
                onHit: [{ status: 'slow', factor: 0.5, duration: 2 }],
              },
            },
            add: { range: 40, 'behaviors.lance.projectile.pierce': 3, 'behaviors.lance.range': 80 },
            mul: { 'behaviors.lance.interval': 0.5 },
          },
        },
      ],
    },
    {
      // P6-12 path C: Cryo Mines. TODO(request P6-12 "mine primitive"): a real stationary mine
      // (waits on the track, triggers on contact) does not exist; a sub-munition with speed 6
      // that lives 8 s is the closest expressible version (it hardly drifts).
      name: 'Cryo Mines',
      tiers: [
        {
          name: 'Mine Layer',
          description: 'Lobs frost mines onto the track that freeze whatever touches them.',
          cost: 300,
          patch: {
            addBehavior: [
              {
                kind: 'projectile',
                id: 'mines',
                interval: 3,
                range: 170,
                projectile: {
                  speed: 320,
                  damage: { amount: 1, type: 'cryo' },
                  pierce: 1,
                  lifetime: 0.35,
                  radius: 6,
                  visualKey: 'proj-cryo-mine',
                  onImpact: MINE_SPEC,
                  onExpire: MINE_SPEC,
                },
              },
            ],
          },
        },
        {
          name: 'Shaped Charges',
          description: 'Mines hit harder, hold more triggers and are laid faster.',
          cost: 550,
          patch: {
            add: {
              'behaviors.mines.projectile.onImpact.projectile.damage.amount': 2,
              'behaviors.mines.projectile.onExpire.projectile.damage.amount': 2,
              'behaviors.mines.projectile.onImpact.projectile.pierce': 2,
              'behaviors.mines.projectile.onExpire.projectile.pierce': 2,
            },
            mul: { 'behaviors.mines.interval': 0.8 },
          },
        },
        {
          name: 'Frostbite Mines',
          description:
            'Mines burst on contact and freeze everything around them. They last longer.',
          cost: 1300,
          xpRequired: 100,
          visualKey: 'tower-cryo-c3',
          patch: {
            set: {
              'behaviors.mines.projectile.onImpact.projectile.splash': MINE_SPLASH,
              'behaviors.mines.projectile.onExpire.projectile.splash': MINE_SPLASH,
            },
            mul: {
              'behaviors.mines.projectile.onImpact.projectile.lifetime': 1.5,
              'behaviors.mines.projectile.onExpire.projectile.lifetime': 1.5,
            },
          },
        },
        {
          name: 'Minefield Doctrine',
          description: 'Lays a fan of mines at once, much faster, and each bursts wider.',
          cost: 3600,
          xpRequired: 800,
          visualKey: 'tower-cryo-c4',
          patch: {
            set: { 'behaviors.mines.count': 3, 'behaviors.mines.spreadDeg': 50 },
            mul: { 'behaviors.mines.interval': 0.75 },
            add: {
              'behaviors.mines.projectile.onImpact.projectile.pierce': 3,
              'behaviors.mines.projectile.onExpire.projectile.pierce': 3,
              'behaviors.mines.projectile.onImpact.projectile.splash.pierce': 4,
              'behaviors.mines.projectile.onExpire.projectile.splash.pierce': 4,
            },
          },
        },
        {
          name: 'Glacial Minefield',
          description:
            'A carpet of huge, brittle mines that leave survivors vulnerable. Gains an ability: a cold-snap barrage on a chosen point.',
          cost: 16000,
          xpRequired: 1600,
          visualKey: 'tower-cryo-c5',
          patch: {
            set: { 'behaviors.mines.count': 5, 'behaviors.mines.spreadDeg': 70 },
            mul: {
              'behaviors.mines.interval': 0.7,
              'behaviors.mines.projectile.onImpact.projectile.splash.radius': 1.6,
              'behaviors.mines.projectile.onExpire.projectile.splash.radius': 1.6,
            },
            add: {
              'behaviors.mines.projectile.onImpact.projectile.damage.amount': 4,
              'behaviors.mines.projectile.onExpire.projectile.damage.amount': 4,
              'behaviors.mines.projectile.onImpact.projectile.splash.damage.amount': 3,
              'behaviors.mines.projectile.onExpire.projectile.splash.damage.amount': 3,
            },
            append: {
              'behaviors.mines.projectile.onImpact.projectile.splash.onHit': [
                { status: 'vulnerable', duration: 4, bonusDamage: 1 },
              ],
              'behaviors.mines.projectile.onExpire.projectile.splash.onHit': [
                { status: 'vulnerable', duration: 4, bonusDamage: 1 },
              ],
            },
            addAbility: [
              {
                id: 'cold-snap',
                name: 'Cold Snap Barrage',
                description: 'Flash-freezes and batters everything around a chosen point.',
                cooldown: 70,
                targeting: 'point',
                iconKey: 'ability-cold-snap',
                effects: [
                  {
                    effect: 'applyStatus',
                    area: { area: 'point', radius: 130 },
                    status: {
                      status: 'freeze',
                      duration: 4,
                      bossSlowFactor: 0.4,
                      stackKey: 'cold-snap',
                    },
                  },
                  {
                    effect: 'strike',
                    area: { area: 'point', radius: 130 },
                    damage: { amount: 15, type: 'cryo', vsBoss: 2 },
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
