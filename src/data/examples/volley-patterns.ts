/**
 * REFERENCE EXAMPLE (G2a F4.2 + F4.3): volleys on a `projectile` behavior and an `onExpire`
 * airburst. Numbers are placeholders. See ./rail-hitscan.ts for a volley on a hitscan `chain`
 * (Burst Fire) and ./missile-battery.ts for `onImpact` cluster bomblets.
 *
 * `main`: a projectile behavior with `volley { shots, spacing }`. Every interval fires `shots`
 * shots `spacing` s apart (shot 1 on the interval, the rest follow); each shot re-picks the
 * target and is a full `count` / `spreadDeg` fan. Rate buffs scale both timers.
 *   A1 `add` `behaviors.main.volley.shots` (integer: `add`/`set`, never a fractional `mul`)
 *   A2 `mul` `behaviors.main.volley.spacing` (a tighter burst)
 *   A3 `set` a 2-shot fan: every volley shot becomes two projectiles
 *   A4 `mul` the interval: keep (shots − 1) × spacing < interval at EVERY tier combination
 *      (`validateAll` rejects the tree otherwise)
 *
 * `flak`: a second projectile behavior whose shell bursts where its LIFETIME runs out
 * (`projectile.onExpire`, a `Submunition`: { count, spreadDeg, projectile }). It never needs to
 * hit anything: lifetime × speed is the burst distance. If it does hit before that (pierce used
 * up), it does NOT burst (`onExpire` is for the lifetime only; use `onImpact` for hits). Off the
 * map it does not burst either.
 *   B1 `add` `behaviors.flak.projectile.onExpire.count` (more fragments)
 *   B2 `set` `...onExpire.spreadDeg` to a forward cone (360 = full ring, default)
 *   B3 `append` a slow to the FRAGMENTS' `onHit` (`...onExpire.projectile.onHit`)
 *   B4 `set` a volley on `flak` too (any projectile behavior can have one)
 * Fragments are projectiles of the same tower: buffs are sampled when they spawn, pops are
 * credited to the tower, and they start with the shell's hit list.
 * Descriptions stay qualitative (no numbers in text).
 */
import { defineTower } from '../schemas';

export const exampleVolleyPatterns = defineTower({
  id: 'volley-example',
  name: 'Volley Example',
  flavor: 'Bursts of shots, and shells that burst on their own.',
  category: 'attack',
  cost: 450,
  footprint: 22,
  visualKey: 'tower-volley-example',
  base: {
    range: 160,
    targets: 'both',
    behaviors: [
      {
        kind: 'projectile',
        id: 'main',
        interval: 1,
        volley: { shots: 2, spacing: 0.1 },
        projectile: {
          speed: 650,
          damage: { amount: 1, type: 'kinetic' },
          pierce: 1,
          lifetime: 0.4,
          visualKey: 'proj-burst',
        },
      },
      {
        kind: 'projectile',
        id: 'flak',
        interval: 2,
        range: 220,
        projectile: {
          speed: 400,
          damage: { amount: 1, type: 'blast' },
          pierce: 1,
          lifetime: 0.45,
          visualKey: 'proj-flak-shell',
          onExpire: {
            count: 8,
            spreadDeg: 360,
            projectile: {
              speed: 300,
              damage: { amount: 1, type: 'kinetic' },
              pierce: 1,
              lifetime: 0.2,
              visualKey: 'proj-flak-fragment',
            },
          },
        },
      },
    ],
  },
  paths: [
    {
      name: 'Burst',
      tiers: [
        {
          name: 'Extra Round',
          description: 'One more shot per burst.',
          cost: 200,
          patch: { add: { 'behaviors.main.volley.shots': 1 } },
        },
        {
          name: 'Tight Burst',
          description: 'Bursts fire faster.',
          cost: 300,
          patch: { mul: { 'behaviors.main.volley.spacing': 0.5 } },
        },
        {
          name: 'Twin Feed',
          description: 'Every burst shot is doubled.',
          cost: 900,
          patch: { set: { 'behaviors.main.count': 2, 'behaviors.main.spreadDeg': 10 } },
        },
        {
          name: 'Hair Trigger',
          description: 'Bursts come much more often.',
          cost: 2400,
          patch: { mul: { 'behaviors.main.interval': 0.5 } },
        },
      ],
    },
    {
      name: 'Airburst',
      tiers: [
        {
          name: 'More Fragments',
          description: 'Shells burst into more fragments.',
          cost: 250,
          patch: { add: { 'behaviors.flak.projectile.onExpire.count': 4 } },
        },
        {
          name: 'Shaped Charge',
          description: 'Fragments fly forward in a cone.',
          cost: 300,
          patch: { set: { 'behaviors.flak.projectile.onExpire.spreadDeg': 90 } },
        },
        {
          name: 'Cryo Fragments',
          description: 'Fragments slow what they hit.',
          cost: 800,
          patch: {
            append: {
              'behaviors.flak.projectile.onExpire.projectile.onHit': [
                { status: 'slow', factor: 0.5, duration: 1 },
              ],
            },
          },
        },
        {
          name: 'Flak Curtain',
          description: 'Fires shells in bursts.',
          cost: 2200,
          patch: { set: { 'behaviors.flak.volley': { shots: 3, spacing: 0.2 } } },
        },
      ],
    },
  ],
});
