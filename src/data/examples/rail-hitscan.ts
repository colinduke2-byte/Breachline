/**
 * REFERENCE EXAMPLE (G2a F4.3 + F4.4): the Rail Sniper's full 2×4 tree, PLAN §1.4 tower 3. Copy
 * it for src/data/towers/sniper.ts. Every number is a placeholder; the SHAPES are what matter.
 *
 * ── HOW TO MAKE A HITSCAN ATTACK ────────────────────────────────────────────────────────────
 * A hitscan attack hits EXACTLY the unit the tower's targeting mode picked, instantly, at any
 * range. Build it as a `chain` behavior with `jumps: 0` and `jumpRadius: 0`:
 *     { kind: 'chain', id: 'main', interval, damage, jumps: 0, jumpRadius: 0, visualKey }
 * - Not a fast `projectile`: a projectile hits whatever it meets FIRST along its line, so with
 *   Strong / Last targeting (or a unit in front) it would not land on the chosen unit. (The old
 *   P1 hint "high speed + pierce" is superseded by this.)
 * - Range: the tower's `range` (or the behavior's `range` override). "Infinite range" = a range
 *   that covers the whole 1600×900 map (2000 is plenty).
 * - Damage goes through the normal pipeline: damage buffs, `vsBoss`, `bypassImmunity`,
 *   vulnerable bonuses all apply; `onHit` statuses go to the unit (and its split children).
 * - Pierce buffs ADD JUMPS (units hit per shot = buffedPierce(1 + jumps)). With `jumpRadius: 0`
 *   a jump needs a unit within 0 px (+ its size) of the one hit, so pierce buffs rarely do
 *   anything; give `jumpRadius` a value only if pierce buffs should chain the shot.
 * - The renderer gets one `towerFx` 'chain' segment per shot (tower → unit): draw a tracer.
 *
 * ── BURST FIRE (F4.3, `volley`) ─────────────────────────────────────────────────────────────
 * B2 `set`s `behaviors.main.volley: { shots, spacing }`: each interval fires `shots` shots,
 * `spacing` seconds apart (rate buffs scale both), each re-picking the target (so a kill on shot
 * 1 moves shot 2 to the next unit). Nothing is banked: no target = the rest of the volley is
 * dropped. `validateAll` requires (shots − 1) × spacing < interval at EVERY tier combination, so
 * check it against the fastest interval the tree reaches (here B1 × the A path). Later tiers may
 * `add` to `behaviors.main.volley.shots` (integer: add/set only) or `mul` `...volley.spacing`.
 * Burst Fire is a damage-over-time upgrade: the same number of volleys, more shots each.
 *
 * Path A (Ordnance): A1 Full Metal (2 dmg + `bypassImmunity: ['kinetic']` to hit Plated), A2
 * Thermal Scope (`camoDetection`), A3 Penetrator (`set` amount), A4 Deadeye (`set` amount +
 * `vsBoss`).
 * Path B (Support): B1 Quick Bolt (`mul` interval), B2 Burst Fire (`volley`), B3 Supply Drop
 * (`addAbility` with `grantCash`), B4 Overwatch (`addBehavior` aura: scope `global`, `towerIds`
 * = this tower's own id, `includeSelf: true`, so every sniper on the map fires faster; give it a
 * `priority` so a second Overwatch doesn't stack).
 * Descriptions stay qualitative (no numbers in text).
 */
import { defineTower } from '../schemas';

export const exampleRailHitscan = defineTower({
  id: 'rail-sniper-example',
  name: 'Rail Example',
  flavor: 'Hits exactly what it aims at, anywhere on the map.',
  category: 'attack',
  cost: 350,
  footprint: 22,
  visualKey: 'tower-rail-sniper-example',
  targetingModes: ['first', 'last', 'strong', 'close'],
  base: {
    range: 2000,
    targets: 'both',
    behaviors: [
      {
        kind: 'chain',
        id: 'main',
        interval: 1.6,
        damage: { amount: 1, type: 'kinetic' },
        jumps: 0,
        jumpRadius: 0,
        visualKey: 'fx-rail-tracer',
      },
    ],
  },
  paths: [
    {
      name: 'Ordnance',
      tiers: [
        {
          name: 'Full Metal',
          description: 'Heavier rounds that punch through Plated armor.',
          cost: 350,
          patch: {
            set: {
              'behaviors.main.damage.amount': 2,
              'behaviors.main.damage.bypassImmunity': ['kinetic'],
            },
          },
        },
        {
          name: 'Thermal Scope',
          description: 'Sees camo units.',
          cost: 300,
          patch: { set: { camoDetection: true } },
        },
        {
          name: 'Penetrator',
          description: 'Much heavier rounds.',
          cost: 2500,
          patch: { set: { 'behaviors.main.damage.amount': 7 } },
        },
        {
          name: 'Deadeye',
          description: 'Devastating rounds, extra strong against bosses.',
          cost: 6000,
          patch: {
            set: { 'behaviors.main.damage.amount': 18 },
            add: { 'behaviors.main.damage.vsBoss': 1 },
          },
        },
      ],
    },
    {
      name: 'Support',
      tiers: [
        {
          name: 'Quick Bolt',
          description: 'Reloads faster.',
          cost: 250,
          patch: { mul: { 'behaviors.main.interval': 0.7 } },
        },
        {
          name: 'Burst Fire',
          description: 'Fires a quick burst every reload.',
          cost: 450,
          patch: { set: { 'behaviors.main.volley': { shots: 3, spacing: 0.12 } } },
        },
        {
          name: 'Supply Drop',
          description: 'Ability: drops a cash crate.',
          cost: 2200,
          patch: {
            addAbility: [
              {
                id: 'supply-drop',
                name: 'Supply Drop',
                description: 'Drops a cash crate.',
                cooldown: 60,
                iconKey: 'ability-supply',
                effects: [{ effect: 'grantCash', amount: 250 }],
              },
            ],
          },
        },
        {
          name: 'Overwatch',
          description: 'Every sniper on the map fires faster.',
          cost: 5000,
          patch: {
            addBehavior: [
              {
                kind: 'aura',
                id: 'overwatch',
                selector: { scope: 'global', towerIds: ['rail-sniper-example'], includeSelf: true },
                buff: { stackKey: 'overwatch', priority: 4, mul: { rate: 1.3 } },
              },
            ],
          },
        },
      ],
    },
  ],
});
