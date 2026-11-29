/**
 * Missile Battery (PLAN §1.4): slow, ground-only blast artillery, 3 paths x 5 tiers (P6-11).
 * Patterns copied from `../examples/projectile-patterns.ts` (splash), `status-patterns.ts` (boss
 * stun) and `ability-patterns.ts` (Bunker Buster `strongest` strike). Numbers are first-pass; the
 * balance runner (Phase 4) owns the final values. Descriptions are QUALITATIVE: numbers live only
 * in the patches.
 *
 * - Blast damage: Void (blast-immune) takes nothing until B2 Fragmentation, which sets
 *   `bypassImmunity: ['blast']` on the direct hit AND the splash (so it also targets Void).
 * - Path A (Warheads): bigger blasts, Cluster Payload, Swarm Missiles, Bunker Buster (ability).
 * - Path B (Reach): range, Fragmentation, Stun Charge (direct hit stuns bosses), Shockwave.
 * - Splash damage is declared explicitly in the base so tiers can patch it.
 * - Unlocks at player level 2 (PLAN §1.7) via `unlockLevel`.
 * - A2 Cluster Payload: `projectile.onImpact` releases a ring of bomblets at each direct hit.
 *   Bomblets reuse `proj-missile` (no smaller key in the manifest yet).
 * - B4 Shockwave: stun appended to `splash.onHit` AND `projectile.onHit` (the directly hit unit
 *   gets `onHit`, not `splash.onHit`). Own `stackKey` so it coexists with Stun Charge's boss stun.
 * - Bunker Buster: 2000 blast every 45 s (about 44 dps vs a Titan, on a par with a base Laser's
 *   ramp), so A4 is a real boss answer (PLAN §1.3). It only reaches bosses inside the tower's own range (G2a notes).
 *
 * P6-11 (paths v2): T5 for A (Doomsday Salvo, 4-missile fan + screen carpet bomb) and B (Seismic
 *   Annihilator, huge quake blasts + screen stun), and path C "Napalm": burning blasts and a second
 *   `napalm` canister launcher (wide splash that applies a long energy burn: the closest
 *   expressible "burning ground", no ground-field primitive exists; see docs/requests.md).
 */
import { defineTower } from '../schemas';

export const missileBattery = defineTower({
  id: 'missile-battery',
  name: 'Missile Battery',
  flavor: 'Slow to reload, impossible to ignore. Heavy ordnance for crowded corridors.',
  category: 'attack',
  cost: 600,
  footprint: 26,
  unlockLevel: 2,
  visualKey: 'tower-missile',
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
          lifetime: 1.5,
          radius: 6,
          homing: true,
          splash: {
            radius: 45,
            pierce: 8,
            damage: { amount: 1, type: 'blast' },
          },
          visualKey: 'proj-missile',
        },
      },
    ],
  },
  paths: [
    {
      name: 'Warheads',
      tiers: [
        {
          name: 'Bigger Warheads',
          description: 'Explosions cover a wider area.',
          cost: 250,
          patch: { add: { 'behaviors.main.projectile.splash.radius': 15 } },
        },
        {
          name: 'Cluster Payload',
          description: 'Each missile scatters a ring of bomblets where it lands.',
          cost: 450,
          patch: {
            set: {
              'behaviors.main.projectile.onImpact': {
                count: 8,
                spreadDeg: 360,
                projectile: {
                  speed: 260,
                  damage: { amount: 1, type: 'blast' },
                  pierce: 1,
                  lifetime: 0.35,
                  radius: 5,
                  splash: { radius: 22, pierce: 4 },
                  visualKey: 'proj-bomblet',
                },
              },
            },
          },
        },
        {
          name: 'Swarm Missiles',
          description: 'Fires a pair of missiles in rapid succession.',
          cost: 1600,
          xpRequired: 250, // P5-56: live XP (PLAN §1.7)
          visualKey: 'tower-missile-a3',
          patch: {
            set: { 'behaviors.main.count': 2, 'behaviors.main.spreadDeg': 12 },
            mul: { 'behaviors.main.interval': 0.85 },
          },
        },
        {
          name: 'Bunker Buster',
          description:
            'Reloads faster. Gains an ability: a huge hit on the strongest boss in range.',
          cost: 5500,
          xpRequired: 900,
          visualKey: 'tower-missile-a4',
          patch: {
            mul: { 'behaviors.main.interval': 0.8 },
            addAbility: [
              {
                id: 'bunker',
                name: 'Bunker Buster',
                description: 'A huge hit on the strongest boss in range.',
                cooldown: 45,
                iconKey: 'ability-bunker-buster',
                effects: [
                  {
                    effect: 'strike',
                    area: { area: 'strongest', count: 1, bossOnly: true },
                    damage: { amount: 2000, type: 'blast' },
                  },
                ],
              },
            ],
          },
        },
        {
          name: 'Doomsday Salvo',
          description:
            'Fires a fan of missiles with huge blasts. Gains an ability: carpet-bomb everything on screen.',
          cost: 22000,
          xpRequired: 1800,
          visualKey: 'tower-missile-a5',
          patch: {
            set: { 'behaviors.main.count': 4, 'behaviors.main.spreadDeg': 30 },
            add: { 'behaviors.main.projectile.splash.radius': 25 },
            mul: { 'behaviors.main.interval': 0.7 },
            addAbility: [
              {
                id: 'carpet-bomb',
                name: 'Carpet Bomb',
                description: 'Blasts every unit on screen.',
                cooldown: 60,
                iconKey: 'ability-bunker-buster',
                effects: [
                  {
                    effect: 'strike',
                    area: { area: 'screen' },
                    damage: { amount: 30, type: 'blast' },
                    pierce: 40,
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
          name: 'Long Range',
          description: 'Increases range.',
          cost: 200,
          patch: { add: { range: 50 } },
        },
        {
          name: 'Fragmentation',
          description: 'Adds shrapnel to every blast, so it can hurt Void units.',
          cost: 500,
          patch: {
            set: {
              'behaviors.main.projectile.damage.bypassImmunity': ['blast'],
              'behaviors.main.projectile.splash.damage.bypassImmunity': ['blast'],
              // A2 + B2: the Cluster bomblets (their splash uses their own `damage`) get it too.
              'behaviors.main.projectile.onImpact.projectile.damage.bypassImmunity': ['blast'],
            },
            optional: ['behaviors.main.projectile.onImpact.projectile.damage.bypassImmunity'],
          },
        },
        {
          name: 'Stun Charge',
          description: 'Direct hits briefly stun bosses.',
          cost: 1500,
          xpRequired: 250, // P5-56: live XP (PLAN §1.7)
          visualKey: 'tower-missile-b3',
          patch: {
            append: {
              'behaviors.main.projectile.onHit': [
                { status: 'stun', duration: 0.8, appliesTo: 'boss' },
              ],
            },
          },
        },
        {
          name: 'Shockwave',
          description: 'Massive blasts that engulf a huge area and stun everything they catch.',
          cost: 4800,
          xpRequired: 900,
          visualKey: 'tower-missile-b4',
          patch: {
            add: {
              'behaviors.main.projectile.splash.radius': 30,
              'behaviors.main.projectile.splash.pierce': 6,
            },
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
        {
          name: 'Seismic Annihilator',
          description:
            'Colossal quake-blasts crush huge crowds. Gains an ability: a screen-wide stun.',
          cost: 20000,
          xpRequired: 1800,
          visualKey: 'tower-missile-b5',
          patch: {
            add: {
              range: 60,
              'behaviors.main.projectile.damage.amount': 5,
              'behaviors.main.projectile.splash.radius': 35,
              'behaviors.main.projectile.splash.pierce': 14,
            },
            set: { 'behaviors.main.projectile.splash.damage.amount': 4 },
            addAbility: [
              {
                id: 'quake',
                name: 'Seismic Quake',
                description: 'Stuns everything on screen for a moment.',
                cooldown: 60,
                iconKey: 'ability-bunker-buster',
                effects: [
                  {
                    effect: 'applyStatus',
                    area: { area: 'screen' },
                    status: { status: 'stun', duration: 2.5, stackKey: 'quake' },
                  },
                ],
              },
            ],
          },
        },
      ],
    },
    {
      name: 'Napalm',
      tiers: [
        {
          name: 'Incendiary Warheads',
          description: 'Blasts leave burning units behind.',
          cost: 300,
          patch: {
            append: {
              'behaviors.main.projectile.splash.onHit': [
                {
                  status: 'burn',
                  stackKey: 'napalm-splash',
                  duration: 3,
                  tickInterval: 0.5,
                  damage: { amount: 1, type: 'energy' },
                },
              ],
            },
          },
        },
        {
          name: 'Thermite Mix',
          description: 'Direct hits burn hotter and longer.',
          cost: 550,
          patch: {
            append: {
              'behaviors.main.projectile.onHit': [
                {
                  status: 'burn',
                  stackKey: 'napalm-direct',
                  duration: 4,
                  tickInterval: 0.5,
                  damage: { amount: 2, type: 'energy' },
                },
              ],
            },
          },
        },
        {
          name: 'Napalm Canisters',
          description: 'Also lobs slow canisters that drench a wide area in clinging fire.',
          cost: 1800,
          xpRequired: 250,
          visualKey: 'tower-missile-c3',
          patch: {
            addBehavior: [
              {
                kind: 'projectile',
                id: 'napalm',
                interval: 2.6,
                projectile: {
                  speed: 300,
                  damage: { amount: 1, type: 'energy' },
                  pierce: 1,
                  lifetime: 1.6,
                  radius: 6,
                  homing: true,
                  splash: {
                    radius: 70,
                    pierce: 24,
                    onHit: [
                      {
                        status: 'burn',
                        stackKey: 'napalm-canister',
                        duration: 5,
                        tickInterval: 0.5,
                        damage: { amount: 2, type: 'energy' },
                      },
                    ],
                  },
                  onHit: [
                    {
                      status: 'burn',
                      stackKey: 'napalm-canister',
                      duration: 5,
                      tickInterval: 0.5,
                      damage: { amount: 2, type: 'energy' },
                    },
                  ],
                  visualKey: 'proj-missile',
                },
              },
            ],
          },
        },
        {
          name: 'Scorched Earth',
          description: 'Canisters fly more often and burn over a bigger area.',
          cost: 5600,
          xpRequired: 900,
          visualKey: 'tower-missile-c4',
          patch: {
            mul: { 'behaviors.napalm.interval': 0.55 },
            add: { 'behaviors.napalm.projectile.splash.radius': 30 },
            append: {
              'behaviors.napalm.projectile.splash.onHit': [
                {
                  status: 'burn',
                  stackKey: 'scorched-earth',
                  duration: 5,
                  tickInterval: 0.5,
                  damage: { amount: 2, type: 'energy' },
                },
              ],
            },
          },
        },
        {
          name: 'Hellfire Rain',
          description:
            'Canisters rain in fans of three. Gains an ability: set every unit on screen aflame.',
          cost: 20000,
          xpRequired: 1800,
          visualKey: 'tower-missile-c5',
          patch: {
            set: { 'behaviors.napalm.count': 3, 'behaviors.napalm.spreadDeg': 40 },
            addAbility: [
              {
                id: 'firestorm',
                name: 'Firestorm',
                description: 'Sets every unit on screen aflame.',
                cooldown: 55,
                iconKey: 'ability-bunker-buster',
                effects: [
                  {
                    effect: 'applyStatus',
                    area: { area: 'screen' },
                    status: {
                      status: 'burn',
                      stackKey: 'firestorm',
                      duration: 8,
                      tickInterval: 0.5,
                      damage: { amount: 3, type: 'energy' },
                    },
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
