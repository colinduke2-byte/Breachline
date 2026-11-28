/**
 * REFERENCE EXAMPLE (G2a F4): the Missile Battery's full 2×4 tree, PLAN §1.4 tower 4. Copy it for
 * src/data/towers/missile.ts. Every number is a placeholder (tune in the data card); the SHAPES
 * are what matter. Runtime: the `projectile` behavior (src/sim/behaviors/projectile.ts) and the
 * world's projectile pipeline (src/sim/world.ts `collide` / `splash` / `spawnSubmunitions`).
 *
 * Base: a slow blast missile with `splash` (the hit unit takes `damage`; up to `splash.pierce`
 * OTHER units within `splash.radius` take the same damage). Blast can't hurt Void (immune).
 *
 * Path A (Payload)
 * - A1 Bigger Warheads: `mul` the splash radius.
 * - A2 CLUSTER PAYLOAD (F4.2, sub-munitions): `set` `behaviors.main.projectile.onImpact` to a
 *   `Submunition` { count, spreadDeg, projectile }. On EACH direct hit the missile also releases
 *   `count` bomblets at the impact point, fanned over `spreadDeg` (360 = a ring, the first one
 *   straight ahead). Each bomblet is a full projectile spec (its own speed, damage, pierce,
 *   lifetime, optional splash) of the same tower: damage/pierce buffs are sampled when it
 *   spawns, pops are credited to the tower, and it starts with a copy of the missile's hit list
 *   (it never re-hits the unit the missile hit, or that unit's split-off children). Bomblets
 *   can't carry `onImpact` / `onExpire` themselves (one level deep). Later tiers change the
 *   bomblets with paths like `behaviors.main.projectile.onImpact.count` (`add`: integers) or
 *   `...onImpact.projectile.damage.amount`.
 *   For an AIRBURST at max range instead (no hit needed), use `onExpire` with the same shape:
 *   it fires where the lifetime runs out (src/data/examples/volley-patterns.ts shows one).
 * - A3 Swarm Missiles: `set` homing + a 3-shot fan.
 * - A4 Bunker Buster: `addAbility` with a `strike` on `area: 'strongest'`, `bossOnly: true` (the
 *   strongest boss inside the tower's range).
 *
 * Path B (Control)
 * - B1 Long Range: `add` range.
 * - B2 FRAGMENTATION ("adds kinetic shrapnel, so it hurts Void"): `set`
 *   `behaviors.main.projectile.damage.bypassImmunity: ['blast']`. This is the whole upgrade: the
 *   MAIN damage must be able to hurt Void, because the tower targets with it and the missile
 *   collides with it (an immune unit is passed through). With no `splash.damage` the splash uses
 *   the main damage, so it bypasses too. If you give the splash its own `damage`, set the same
 *   `bypassImmunity` on it. A kinetic `splash.damage` alone does NOT work: the missile would never
 *   land on a Void in the first place.
 * - B3 Stun Charge: `append` a boss-only stun to `behaviors.main.projectile.onHit` (the DIRECT
 *   hit only; with G2a F2 the children that hit spawns get it too, still boss-only).
 * - B4 SHOCKWAVE ("stuns everything in radius", F4.1): `append` a stun to
 *   `behaviors.main.projectile.splash.onHit`. `splash.onHit` statuses go to every unit the splash
 *   hit that survives (and the children that splash hit spawned). The directly hit unit gets
 *   `projectile.onHit`, not `splash.onHit`, so append the same stun there too, as below. Give it
 *   its own `stackKey` if it should coexist with Stun Charge's boss stun (same status + same key
 *   refresh each other instead of stacking).
 * Descriptions stay qualitative (no numbers in text).
 */
import { defineTower } from '../schemas';

export const exampleMissileBattery = defineTower({
  id: 'missile-example',
  name: 'Missile Example',
  flavor: 'Splash, cluster bomblets, shrapnel and shockwaves.',
  category: 'attack',
  cost: 600,
  footprint: 26,
  visualKey: 'tower-missile-example',
  base: {
    range: 180,
    targets: 'ground',
    behaviors: [
      {
        kind: 'projectile',
        id: 'main',
        interval: 1.4,
        projectile: {
          speed: 420,
          damage: { amount: 1, type: 'blast' },
          pierce: 1,
          lifetime: 1,
          radius: 6,
          splash: { radius: 40, pierce: 10 },
          visualKey: 'proj-missile',
        },
      },
    ],
  },
  paths: [
    {
      name: 'Payload',
      tiers: [
        {
          name: 'Bigger Warheads',
          description: 'Bigger blasts.',
          cost: 300,
          patch: { mul: { 'behaviors.main.projectile.splash.radius': 1.3 } },
        },
        {
          name: 'Cluster Payload',
          description: 'Each missile scatters a ring of bomblets where it lands.',
          cost: 500,
          patch: {
            set: {
              'behaviors.main.projectile.onImpact': {
                count: 6,
                spreadDeg: 360,
                projectile: {
                  speed: 260,
                  damage: { amount: 1, type: 'blast' },
                  pierce: 1,
                  lifetime: 0.25,
                  splash: { radius: 20, pierce: 4 },
                  visualKey: 'proj-bomblet',
                },
              },
            },
          },
        },
        {
          name: 'Swarm Missiles',
          description: 'Fires a homing salvo.',
          cost: 1200,
          patch: {
            set: {
              'behaviors.main.projectile.homing': true,
              'behaviors.main.count': 3,
              'behaviors.main.spreadDeg': 30,
            },
          },
        },
        {
          name: 'Bunker Buster',
          description: 'Ability: a massive hit on the strongest boss in range.',
          cost: 4000,
          patch: {
            addAbility: [
              {
                id: 'bunker-buster',
                name: 'Bunker Buster',
                description: 'A massive hit on the strongest boss in range.',
                cooldown: 45,
                iconKey: 'ability-bunker',
                effects: [
                  {
                    effect: 'strike',
                    area: { area: 'strongest', count: 1, bossOnly: true },
                    damage: { amount: 200, type: 'blast' },
                  },
                ],
              },
            ],
          },
        },
      ],
    },
    {
      name: 'Control',
      tiers: [
        {
          name: 'Long Range',
          description: 'Reaches further.',
          cost: 200,
          patch: { add: { range: 40 } },
        },
        {
          name: 'Fragmentation',
          description: 'Shrapnel lets missiles hurt Void units.',
          cost: 450,
          patch: { set: { 'behaviors.main.projectile.damage.bypassImmunity': ['blast'] } },
        },
        {
          name: 'Stun Charge',
          description: 'Direct hits stun bosses briefly.',
          cost: 1000,
          patch: {
            append: {
              'behaviors.main.projectile.onHit': [
                { status: 'stun', duration: 0.5, appliesTo: 'boss' },
              ],
            },
          },
        },
        {
          name: 'Shockwave',
          description: 'Every blast stuns everything it catches.',
          cost: 3500,
          patch: {
            append: {
              'behaviors.main.projectile.splash.onHit': [
                { status: 'stun', duration: 0.6, stackKey: 'shockwave' },
              ],
              'behaviors.main.projectile.onHit': [
                { status: 'stun', duration: 0.6, stackKey: 'shockwave' },
              ],
            },
          },
        },
      ],
    },
  ],
});
