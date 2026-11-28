/**
 * REFERENCE EXAMPLE: every option of the `projectile` behavior (src/sim/behaviors/projectile.ts).
 * Copy the pattern you need; numbers are placeholders.
 *
 * Patterns shown:
 * - `count` + `spreadDeg`: a fan of 3 shots spread over 30° centred on the target. With
 *   `spreadDeg: 360` the shots form a full ring (Scatter Node style).
 * - a second behavior with its own `id` and a `range` override (outranges the tower), firing
 *   `homing` projectiles that steer toward the unit they were aimed at. Once a homing shot has
 *   hit that unit it flies straight on, so spare pierce hits whatever is behind it (G1 F3).
 * - A1 `set` creating `projectile.splash` (Missile style): on each hit the hit unit takes
 *   `damage`, and up to `splash.pierce` OTHER units within `splash.radius` take the splash
 *   damage (`splash.damage`, else `damage`). Splash honours immunities like any hit, and never
 *   hits the children the direct hit just spawned (G1 F2).
 * - A2 `append` of an `onHit` status (applied by the Phase 2 status engine; already legal).
 * - B1/B2: `bypassImmunity`, `vsFlying` and `vsBoss` multipliers on the damage spec.
 *   FRAGMENTATION (Missile B2, "hurts Void") is exactly this: `set`
 *   `behaviors.main.projectile.damage.bypassImmunity: ['blast']` on the MAIN damage (and on
 *   `splash.damage` if the splash has its own). A kinetic `splash.damage` alone is not enough:
 *   the tower targets and collides with the main damage, so it would never land on a Void.
 * G2a additions, each with its own reference example:
 * - `splash.onHit` (Shockwave), `onImpact` sub-munitions (Cluster Payload):
 *   ./missile-battery.ts
 * - `onExpire` airburst and `volley` (Burst Fire) on a projectile: ./volley-patterns.ts
 * - HITSCAN (an instant hit on the chosen unit at any range) is NOT a fast projectile: use a
 *   `chain` with `jumps: 0` (./rail-hitscan.ts).
 * Damage and pierce buffs are applied by the world when a shot is fired; never pre-multiply.
 * Projectiles ignore camo when colliding (camo only stops a tower from TARGETING a unit), and pass
 * through units they can't damage or can't reach (ground-only shots fly over flying units).
 */
import { defineTower } from '../schemas';

export const exampleProjectilePatterns = defineTower({
  id: 'flak-example',
  name: 'Flak Example',
  flavor: 'Shows every way a projectile can fly.',
  category: 'attack',
  cost: 400,
  footprint: 24,
  visualKey: 'tower-flak-example',
  base: {
    range: 140,
    targets: 'both',
    behaviors: [
      {
        kind: 'projectile',
        id: 'main',
        interval: 1,
        count: 3,
        spreadDeg: 30,
        projectile: {
          speed: 700,
          damage: { amount: 1, type: 'kinetic' },
          pierce: 1,
          lifetime: 0.4,
          visualKey: 'proj-flak',
        },
      },
      {
        kind: 'projectile',
        id: 'seeker',
        interval: 2,
        range: 220,
        projectile: {
          speed: 400,
          damage: { amount: 2, type: 'energy' },
          pierce: 1,
          lifetime: 1.5,
          homing: true,
          visualKey: 'proj-seeker',
        },
      },
    ],
  },
  paths: [
    {
      name: 'Payload',
      tiers: [
        {
          name: 'Burst Shells',
          description: 'Main shots burst on impact.',
          cost: 200,
          patch: {
            set: {
              'behaviors.main.projectile.splash': {
                radius: 30,
                pierce: 4,
                damage: { amount: 1, type: 'blast' },
              },
            },
          },
        },
        {
          name: 'Cryo Fill',
          description: 'Main shots slow what they hit.',
          cost: 300,
          patch: {
            append: {
              'behaviors.main.projectile.onHit': [{ status: 'slow', factor: 0.6, duration: 1 }],
            },
          },
        },
        {
          name: 'Wide Fan',
          description: 'Fires a full ring of shells.',
          cost: 900,
          patch: { set: { 'behaviors.main.count': 8, 'behaviors.main.spreadDeg': 360 } },
        },
        {
          name: 'Swarm Seekers',
          description: 'Seekers fire much faster.',
          cost: 2500,
          patch: { mul: { 'behaviors.seeker.interval': 0.25 } },
        },
      ],
    },
    {
      name: 'Tracking',
      tiers: [
        {
          name: 'Tungsten Tips',
          description: 'Main shots hit Plated units and air targets harder.',
          cost: 150,
          patch: {
            set: { 'behaviors.main.projectile.damage.bypassImmunity': ['kinetic'] },
            add: { 'behaviors.main.projectile.damage.vsFlying': 1 },
          },
        },
        {
          name: 'Ship Breakers',
          description: 'Seekers hit bosses harder.',
          cost: 300,
          patch: { add: { 'behaviors.seeker.projectile.damage.vsBoss': 2 } },
        },
        {
          name: 'Spotter Uplink',
          description: 'Sees camo.',
          cost: 700,
          patch: { set: { camoDetection: true } },
        },
        {
          name: 'Long Seekers',
          description: 'Seekers reach much further.',
          cost: 2000,
          patch: { mul: { 'behaviors.seeker.range': 1.5 } },
        },
      ],
    },
  ],
});
