/**
 * Radar Array (P5-11): the support tower with no attack. Its `reveal` behavior makes every camo
 * unit inside its radius targetable by EVERY tower, the third camo answer next to Arc Coil
 * and Commander Rook. Pattern copied from `../examples/radar-array.ts`
 * and `../examples/aura-patterns.ts`. 2 paths x 4 tiers; descriptions are QUALITATIVE.
 *
 * Stack keys (documented so auras never stack past a sane cap; same key = ONE applies):
 *   radar-painter     A2 +damage (towers in range)        radar-weakpoint  A3 x damage
 *   radar-signal      B1 x range                          radar-fire       B2 x rate
 *   radar-network     B3 small x range + x rate (own key; the "reduced strength" layer)
 *   satellite-uplink  B4 ability buff (x range + camo), 10 s
 * Several Radars never double up on a key (that is the cap: each tower gets at most one
 * application per key). The Network key is the only thing a second Radar adds, once. Worst case
 * with a Radar at B3 present: range x1.10 x1.05 = x1.155 and rate x1.12 x1.05 = x1.176, which
 * multiplies with Overcharge Grid's own key (arc-coil x1.15) to about x1.35. None of these keys
 * collide with `overcharge-grid` or `command-relay`, so Arc and Radar support still stack by
 * the frozen buff formula, but only once each. Auras only target `attack` towers, never other
 * support or economy towers.
 *
 * Interpretation notes (no new primitive allowed on this card, see docs/requests.md):
 * - A2 Target Painter ("units in radius take +1 damage") is a tower-side aura of +1 damage on
 *   attack towers in range, not a unit mark.
 * - A3 Weak-Point Scan ("x1.5 vs bosses") is a flat damage multiplier on attack towers in range,
 *   because aura buffs cannot carry `vsBoss` (only self-scope pathMods can).
 * - Deep Scan strips camo for good from every unit entering the radius (children included).
 * - Unlocks at player level 7 via `unlockLevel`. Tuning numbers are first-pass.
 * - P5-56: T3/T4 have `xpRequired: 0`. Tower XP comes only from a type's own pops and economy
 *   payouts, and the Radar has neither, so any gate would lock its T3/T4 forever. Gating it
 *   needs an "assist XP" source first (docs/requests.md).
 * - P6-13 (paths v2): T5 for both paths (A5 Oracle Eye + Targeting Lock, B5 Command Grid + Orbital Overdrive)
 *   and a third path C, Electronic Warfare (a separate `jam` burst: slow, damage, stun, expose, Blackout).
 *   Stack keys added: radar-oracle, radar-lock, radar-grid, radar-overdrive (+ unit statuses radar-jam/-scramble/-exposed, blackout).
 */
import { defineTower } from '../schemas';

export const radarArray = defineTower({
  id: 'radar',
  name: 'Radar Array',
  flavor: 'Nothing hides from a dish the size of a dinner table.',
  category: 'support',
  cost: 450,
  footprint: 24,
  unlockLevel: 7,
  visualKey: 'tower-radar',
  targetingModes: [],
  base: {
    range: 130,
    targets: 'both',
    behaviors: [{ kind: 'reveal', id: 'scan' }],
  },
  paths: [
    {
      name: 'Intel',
      tiers: [
        {
          name: 'Long Sweep',
          description: 'Scans a much wider area.',
          cost: 250,
          patch: { add: { range: 40 } },
        },
        {
          name: 'Target Painter',
          description: 'Nearby attack towers hit harder.',
          cost: 500,
          patch: {
            addBehavior: [
              {
                kind: 'aura',
                id: 'painter',
                selector: { scope: 'range', categories: ['attack'] },
                buff: { stackKey: 'radar-painter', priority: 2, add: { damage: 1 } },
              },
            ],
          },
        },
        {
          name: 'Weak-Point Scan',
          description: 'Nearby attack towers deal extra damage to everything, bosses included.',
          cost: 1400,
          xpRequired: 0, // P5-56: ungated, Radar never pops or pays (no XP source)
          visualKey: 'tower-radar-a3',
          patch: {
            addBehavior: [
              {
                kind: 'aura',
                id: 'weakpoint',
                selector: { scope: 'range', categories: ['attack'] },
                buff: { stackKey: 'radar-weakpoint', priority: 3, mul: { damage: 1.2 } },
              },
            ],
            add: { range: 20 },
          },
        },
        {
          name: 'Deep Scan',
          description: 'Camo units that pass through the scan lose their camo for good.',
          cost: 3400,
          xpRequired: 0, // P5-56: ungated (see header)
          visualKey: 'tower-radar-a4',
          patch: { set: { 'behaviors.scan.strip': true }, add: { range: 30 } },
        },
        // P6-13
        {
          name: 'Oracle Eye',
          description:
            'A vast all-seeing dish: attack towers across a wide area hit much harder, and the scan reaches far. Gains an ability: a targeting lock that sharply boosts every attack tower on the map for a while.',
          cost: 16000,
          xpRequired: 0, // ungated like T3/T4 (no XP source on paths A/B)
          visualKey: 'tower-radar-a5',
          patch: {
            addBehavior: [
              {
                kind: 'aura',
                id: 'oracle',
                selector: { scope: 'radius', radius: 320, categories: ['attack'] },
                buff: { stackKey: 'radar-oracle', priority: 5, mul: { damage: 1.25 } },
              },
            ],
            add: { range: 50 },
            addAbility: [
              {
                id: 'targeting-lock',
                name: 'Targeting Lock',
                description: 'Every attack tower on the map deals much more damage for a while.',
                cooldown: 70,
                iconKey: 'ability-targeting-lock',
                effects: [
                  {
                    effect: 'buffTowers',
                    selector: { scope: 'global', categories: ['attack'] },
                    buff: { stackKey: 'radar-lock', priority: 6, mul: { damage: 1.75 } },
                    duration: 8,
                  },
                ],
              },
            ],
          },
        },
        // end P6-13
      ],
    },
    {
      name: 'Uplink',
      tiers: [
        {
          name: 'Signal Boost',
          description: 'Nearby attack towers gain range.',
          cost: 300,
          patch: {
            addBehavior: [
              {
                kind: 'aura',
                id: 'signal',
                selector: { scope: 'range', categories: ['attack'] },
                buff: { stackKey: 'radar-signal', priority: 1, mul: { range: 1.1 } },
              },
            ],
          },
        },
        {
          name: 'Fire Control',
          description: 'Nearby attack towers fire faster.',
          cost: 550,
          patch: {
            addBehavior: [
              {
                kind: 'aura',
                id: 'fire',
                selector: { scope: 'range', categories: ['attack'] },
                buff: { stackKey: 'radar-fire', priority: 2, mul: { rate: 1.12 } },
              },
            ],
          },
        },
        {
          name: 'Network',
          description:
            'Links into a wider grid: a small extra range and rate boost, once per tower.',
          cost: 1300,
          xpRequired: 0, // P5-56: ungated, Radar never pops or pays (no XP source)
          visualKey: 'tower-radar-b3',
          patch: {
            addBehavior: [
              {
                kind: 'aura',
                id: 'network',
                selector: { scope: 'radius', radius: 220, categories: ['attack'] },
                buff: {
                  stackKey: 'radar-network',
                  priority: 3,
                  mul: { range: 1.05, rate: 1.05 },
                },
              },
            ],
          },
        },
        {
          name: 'Satellite Uplink',
          description:
            'Gains an ability: every attack tower on the map gains a big range boost for a while.',
          cost: 3000,
          xpRequired: 0, // P5-56: ungated (see header)
          visualKey: 'tower-radar-b4',
          patch: {
            addAbility: [
              {
                id: 'satellite-uplink',
                name: 'Satellite Uplink',
                description: 'Every attack tower gains a big range boost for a while.', // Colin: no global camo
                cooldown: 60,
                iconKey: 'ability-satellite-uplink',
                effects: [
                  {
                    effect: 'buffTowers',
                    selector: { scope: 'global', categories: ['attack'] },
                    buff: {
                      stackKey: 'satellite-uplink',
                      priority: 4,
                      mul: { range: 1.4 }, // Colin 2026-11-29: range only (was ×1.25 + global camo)
                    },
                    duration: 12,
                  },
                ],
              },
            ],
          },
        },
        // P6-13
        {
          name: 'Command Grid',
          description:
            'Every attack tower on the map is linked to the grid for a lasting range and fire-rate boost. Gains an ability: an orbital overdrive that makes every attack tower fire far faster for a while.',
          cost: 15000,
          xpRequired: 0, // ungated like T3/T4 (no XP source on paths A/B)
          visualKey: 'tower-radar-b5',
          patch: {
            addBehavior: [
              {
                kind: 'aura',
                id: 'grid',
                selector: { scope: 'global', categories: ['attack'] },
                buff: { stackKey: 'radar-grid', priority: 5, mul: { range: 1.08, rate: 1.08 } },
              },
            ],
            addAbility: [
              {
                id: 'orbital-overdrive',
                name: 'Orbital Overdrive',
                description: 'Every attack tower on the map fires much faster for a while.',
                cooldown: 75,
                iconKey: 'ability-orbital-overdrive',
                effects: [
                  {
                    effect: 'buffTowers',
                    selector: { scope: 'global', categories: ['attack'] },
                    buff: { stackKey: 'radar-overdrive', priority: 6, mul: { rate: 1.6 } },
                    duration: 8,
                  },
                ],
              },
            ],
          },
        },
        // end P6-13
      ],
    },
    // P6-13: path C, Electronic Warfare. A second behavior (`jam`, an instant pulse) that hits every
    // unit in the scan radius: slows, then stuns, then strips defences. There is no shield-strip
    // primitive, so "strips shields" is the closest expressible version: energy damage that
    // is amplified by a vulnerable mark (shields absorb damage first and every hit restarts their
    // recharge delay, so a steady jam keeps them down). Request filed in docs/requests.md.
    // Only touches the `jam` behavior, so it never collides with Intel/Uplink.
    {
      name: 'Electronic Warfare',
      tiers: [
        {
          name: 'Signal Jammer',
          description: 'Adds a pulse that slows every unit in the scan.',
          cost: 300,
          patch: {
            addBehavior: [
              {
                kind: 'burst',
                id: 'jam',
                interval: 4,
                status: { status: 'slow', factor: 0.8, duration: 3, stackKey: 'radar-jam' },
                visualKey: 'fx-radar-jam',
              },
            ],
          },
        },
        {
          name: 'Static Burst',
          description: 'The jam hurts units and comes faster.',
          cost: 600,
          patch: {
            set: { 'behaviors.jam.damage': { amount: 1, type: 'energy' } },
            mul: { 'behaviors.jam.interval': 0.8 },
          },
        },
        {
          name: 'Signal Scrambler',
          description: 'Briefly stuns ordinary units caught in the jam.',
          cost: 1500,
          xpRequired: 0, // ungated (Radar XP_GATES 0/0)
          visualKey: 'tower-radar-c3',
          patch: {
            append: {
              'behaviors.jam.statuses': [
                { status: 'stun', duration: 0.6, appliesTo: 'nonBoss', stackKey: 'radar-scramble' },
              ],
            },
          },
        },
        {
          name: 'Shield Breaker',
          description:
            'The jam tears through shields and leaves units exposed to extra damage from every tower.',
          cost: 3600,
          xpRequired: 0,
          visualKey: 'tower-radar-c4',
          patch: {
            add: { 'behaviors.jam.damage.amount': 2 },
            mul: { 'behaviors.jam.interval': 0.75 },
            append: {
              'behaviors.jam.statuses': [
                { status: 'vulnerable', bonusDamage: 1, duration: 4, stackKey: 'radar-exposed' },
              ],
            },
          },
        },
        {
          name: 'Blackout Field',
          description:
            'Constant crushing interference. Gains an ability: a total blackout that freezes ordinary units in place and cripples bosses.',
          cost: 16000,
          xpRequired: 0,
          visualKey: 'tower-radar-c5',
          patch: {
            add: { 'behaviors.jam.damage.amount': 2, range: 40 }, // P6-60: was +4, x0.6
            mul: { 'behaviors.jam.interval': 0.75 },
            addAbility: [
              {
                id: 'blackout',
                name: 'Blackout',
                description:
                  'Every ordinary unit on the map is stopped in place for a few seconds; bosses are slowed hard and exposed.',
                cooldown: 80,
                iconKey: 'ability-blackout',
                effects: [
                  {
                    effect: 'applyStatus',
                    area: { area: 'screen' },
                    status: {
                      status: 'stun',
                      duration: 3,
                      appliesTo: 'nonBoss',
                      stackKey: 'blackout',
                    },
                  },
                  {
                    effect: 'applyStatus',
                    area: { area: 'screen' },
                    status: {
                      status: 'slow',
                      factor: 0.4,
                      duration: 5,
                      appliesTo: 'boss',
                      stackKey: 'blackout',
                    },
                  },
                  {
                    effect: 'applyStatus',
                    area: { area: 'screen' },
                    status: {
                      status: 'vulnerable',
                      bonusDamage: 2,
                      duration: 5,
                      stackKey: 'blackout',
                    },
                  },
                ],
              },
            ],
          },
        },
      ],
    },
    // end P6-13
  ],
});
