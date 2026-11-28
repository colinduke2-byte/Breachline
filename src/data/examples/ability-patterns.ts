/**
 * REFERENCE EXAMPLE: every ability effect the sim runs (src/sim/abilities.ts has the rules).
 * One tower with many base abilities so each pattern stands alone; real towers gain abilities
 * with `addAbility` at T4 (see ./pulse-turret.ts). Numbers are placeholders.
 *
 * Patterns shown (ability id → what it shows):
 * - `overdrive`  buffTowers, scope `self`, generic stat (`mul: { rate: 3 }`) for 10 s
 *                (Storm Gatling). Re-use while running refreshes the time, never doubles it.
 * - `rally`      buffTowers, scope `range` + `includeSelf` (every tower in this tower's range,
 *                itself too), `add: { range }` + `mul: { rate }` (Commander Rook's Rally).
 * - `hot-rounds` buffTowers, scope `self` with `pathMods` (this tower's OWN stat paths) for 8 s:
 *                the tower switches to a precomputed loadout variant while it lasts. Keep
 *                integer fields integral (use `add` on pierce, not a fractional `mul`).
 * - `maelstrom`  addBehavior: the tower gains a second behavior for 8 s (a 360° projectile
 *                ring). The id must not collide with the tower's own behaviors.
 * - `orbital`    strike on `area: 'point'` with `targeting: 'point'` (the player picks a spot;
 *                the HUD enters pick-a-point mode); `pierce` caps units hit.
 * - `bunker`     strike on `area: 'strongest'`, `bossOnly` (the strongest boss in range).
 * - `overload`   strike on `area: 'line'` with `targeting: 'point'`: a piercing line from the
 *                tower toward the chosen point (without 'point' it fires along the tower's aim).
 * - `shockwave`  applyStatus `stun` on `area: 'self'` (a circle around the tower); stun works
 *                on bosses too.
 * - `supply`     grantCash (Supply Drop).
 * - `solar`-style `signalBehavior` is in ./laser-lance.ts (A4).
 * - `trackHazard` (P3-02): a point-targeted track hazard; see ./support-drops.ts (Spike Strip)
 *   and src/sim/hazards.ts. A tower ability can lay one too (pops credited to the tower).
 */
import { defineTower } from '../schemas';

export const exampleAbilityPatterns = defineTower({
  id: 'ability-example',
  name: 'Ability Example',
  flavor: 'Shows every ability effect.',
  category: 'attack',
  cost: 500,
  footprint: 24,
  visualKey: 'tower-ability-example',
  base: {
    range: 160,
    targets: 'both',
    behaviors: [
      {
        kind: 'projectile',
        id: 'main',
        interval: 0.8,
        projectile: {
          speed: 900,
          damage: { amount: 1, type: 'kinetic' },
          pierce: 1,
          lifetime: 0.4,
          visualKey: 'proj-ability-example',
        },
      },
    ],
    abilities: [
      {
        id: 'overdrive',
        name: 'Overdrive',
        description: 'This tower fires much faster for a while.',
        cooldown: 45,
        iconKey: 'ability-overdrive',
        effects: [
          {
            effect: 'buffTowers',
            selector: { scope: 'self' },
            duration: 10,
            buff: { stackKey: 'overdrive', mul: { rate: 3 } },
          },
        ],
      },
      {
        id: 'rally',
        name: 'Rally',
        description: 'Towers in range shoot faster and further for a while.',
        cooldown: 60,
        iconKey: 'ability-rally',
        effects: [
          {
            effect: 'buffTowers',
            selector: { scope: 'range', includeSelf: true },
            duration: 8,
            buff: { stackKey: 'rally', add: { range: 20 }, mul: { rate: 1.5 } },
          },
        ],
      },
      {
        id: 'hot-rounds',
        name: 'Hot Rounds',
        description: 'Shots pierce more units for a while.',
        cooldown: 30,
        iconKey: 'ability-hot-rounds',
        effects: [
          {
            effect: 'buffTowers',
            selector: { scope: 'self' },
            duration: 8,
            buff: {
              stackKey: 'hot-rounds',
              pathMods: { add: { 'behaviors.main.projectile.pierce': 2 } },
            },
          },
        ],
      },
      {
        id: 'maelstrom',
        name: 'Maelstrom',
        description: 'Fires a storm of blades in every direction for a while.',
        cooldown: 50,
        iconKey: 'ability-maelstrom',
        effects: [
          {
            effect: 'addBehavior',
            duration: 8,
            behavior: {
              kind: 'projectile',
              id: 'storm',
              interval: 0.1,
              count: 8,
              spreadDeg: 360,
              projectile: {
                speed: 500,
                damage: { amount: 1, type: 'kinetic' },
                pierce: 3,
                lifetime: 0.5,
                visualKey: 'proj-blade',
              },
            },
          },
        ],
      },
      {
        id: 'orbital',
        name: 'Orbital Strike',
        description: 'Blasts a chosen spot.',
        cooldown: 40,
        targeting: 'point',
        iconKey: 'ability-orbital',
        effects: [
          {
            effect: 'strike',
            area: { area: 'point', radius: 80 },
            damage: { amount: 5, type: 'blast' },
            pierce: 40,
          },
        ],
      },
      {
        id: 'bunker',
        name: 'Bunker Buster',
        description: 'A huge hit on the strongest boss in range.',
        cooldown: 60,
        iconKey: 'ability-bunker',
        effects: [
          {
            effect: 'strike',
            area: { area: 'strongest', count: 1, bossOnly: true },
            damage: { amount: 200, type: 'blast' },
          },
        ],
      },
      {
        id: 'overload',
        name: 'Overload Beam',
        description: 'A piercing line toward a chosen point.',
        cooldown: 30,
        targeting: 'point',
        iconKey: 'ability-overload',
        effects: [
          {
            effect: 'strike',
            area: { area: 'line', width: 30, length: 900 },
            damage: { amount: 10, type: 'energy' },
          },
        ],
      },
      {
        id: 'shockwave',
        name: 'Shockwave',
        description: 'Stuns every unit around this tower.',
        cooldown: 35,
        iconKey: 'ability-shockwave',
        effects: [
          {
            effect: 'applyStatus',
            area: { area: 'self', radius: 150 },
            status: { status: 'stun', duration: 1.5 },
          },
        ],
      },
      {
        id: 'supply',
        name: 'Supply Drop',
        description: 'Drops a cash crate.',
        cooldown: 60,
        iconKey: 'ability-supply',
        effects: [{ effect: 'grantCash', amount: 300 }],
      },
    ],
  },
  paths: [
    {
      name: 'A',
      tiers: [
        { name: 'A1', description: 'Placeholder.', cost: 100, patch: {} },
        { name: 'A2', description: 'Placeholder.', cost: 100, patch: {} },
        { name: 'A3', description: 'Placeholder.', cost: 100, patch: {} },
        {
          name: 'A4',
          description: 'Overdrive recharges faster.',
          cost: 100,
          patch: { mul: { 'abilities.overdrive.cooldown': 0.5 } },
        },
      ],
    },
    {
      name: 'B',
      tiers: [
        { name: 'B1', description: 'Placeholder.', cost: 100, patch: {} },
        { name: 'B2', description: 'Placeholder.', cost: 100, patch: {} },
        { name: 'B3', description: 'Placeholder.', cost: 100, patch: {} },
        { name: 'B4', description: 'Placeholder.', cost: 100, patch: {} },
      ],
    },
  ],
});
