/**
 * REFERENCE EXAMPLE: the two hero archetypes (PLAN §1.5). Copy these to build Commander Rook
 * (support) and Vega (damage) in `src/data/heroes/`. Numbers are placeholders; the shapes,
 * level layout and stat paths are the point. Runtime rules: src/sim/heroes.ts (placing, XP,
 * levels, selling); XP numbers: `rules.hero` in src/data/rules.ts.
 *
 * How a hero is built:
 * - `base` is a normal TowerLoadout (behaviors + abilities), the hero at LEVEL 1.
 * - `levels[i]` is level i + 2: reached at `xp` TOTAL (strictly ascending), and its `patch` uses
 *   the upgrade patch format as ONE cumulative path (src/data/patch.ts rules: a later `set`
 *   discards earlier levels' add/mul on that path). Max 9 entries = level 10.
 * - Abilities UNLOCK with `addAbility` in a level patch (Rally at 3, Airstrike at 7). Upgrade
 *   them later with `abilities.<id>.<field>` paths (cooldown, damage, duration).
 * - A new attack at some level = `addBehavior` (Focus Lens at 5); improve it with
 *   `behaviors.<id>.…` paths in later levels.
 * - `description` is the level-up text the hero panel shows ("Level 3: Rally").
 * - Heroes are buff TARGETS too (Overcharge auras, Rally from another hero can't exist: max 1),
 *   but never match a `categories` filter. Their own auras use the same `aura` behavior as
 *   towers (src/data/examples/aura-patterns.ts).
 * - Art keys (P3-10 manifest): base `hero-<name>`, head `hero-<name>-head` (the renderer swaps
 *   to `-l4` / `-l7` / `-l10`), `portraitKey` `hero-<name>-portrait`, ability icons
 *   `ability-rally`, `ability-airstrike`, `ability-overload-beam`, `ability-orbital-lance`.
 *
 * Patterns shown, support hero (Rook-style):
 *   L1  camo detection aura (`grantCamo`, scope `range`, `includeSelf`) + a light own attack
 *   L1  range and rate aura for nearby towers (scope `range`; categories filter: attack only)
 *   L2  `add range` grows both auras (scope `range` reads the loadout range)
 *   L3  `addAbility` Rally: buffTowers scope `range` + includeSelf, `mul rate` 1.5 for 8 s
 *   L4  `set` the aura buff (bigger rate bonus) + `priority` (beats a weaker same-key aura)
 *   L6  `mul` an ability cooldown
 *   L7  `addAbility` Airstrike: a point `strike` (pick-a-point in the HUD)
 *   L10 restate Airstrike (removeAbility + addAbility: effects are an array, not stat paths)
 * Damage hero (Vega-style):
 *   L1  twin pistols: `projectile` with `count: 2` and a small `spreadDeg`
 *   L3  `addAbility` Overload Beam: `strike` on area `line` toward a chosen point
 *   L5  `addBehavior` Focus Lens: a periodic `beam` behavior (piercing line attack)
 *   L7  `mul` vsBoss ×2 on BOTH attacks ("damage ×2 vs bosses")
 *   L10 `addAbility` Orbital Lance: a huge point `strike`
 */
import { defineHero } from '../schemas';

export const exampleSupportHero = defineHero({
  id: 'example-support-hero',
  name: 'Support Hero Example',
  flavor: 'Holds the line by making everyone else better.',
  cost: 550,
  footprint: 22,
  unlockLevel: 1,
  visualKey: 'hero-rook',
  portraitKey: 'hero-rook-portrait',
  targetingModes: ['first', 'last', 'strong', 'close'],
  defaultTargeting: 'first',
  base: {
    range: 150,
    targets: 'both',
    camoDetection: true,
    behaviors: [
      {
        kind: 'projectile',
        id: 'main',
        interval: 0.9,
        projectile: {
          speed: 800,
          damage: { amount: 1, type: 'kinetic' },
          pierce: 2,
          lifetime: 0.4,
          visualKey: 'proj-pulse',
        },
      },
      {
        kind: 'aura',
        id: 'spotter',
        selector: { scope: 'range', includeSelf: true },
        buff: { stackKey: 'hero-spotter', grantCamo: true },
      },
      {
        kind: 'aura',
        id: 'command',
        selector: { scope: 'range', categories: ['attack'] },
        buff: { stackKey: 'hero-command', priority: 1, add: { range: 10 }, mul: { rate: 1.1 } },
      },
    ],
  },
  levels: [
    {
      xp: 180,
      description: 'Wider command radius.',
      patch: { add: { range: 20 } },
    },
    {
      xp: 460,
      description: 'Rally: nearby towers fire 50% faster for 8 seconds.',
      patch: {
        addAbility: [
          {
            id: 'rally',
            name: 'Rally',
            description: 'Towers near the commander fire 50% faster for 8 seconds.',
            cooldown: 45,
            iconKey: 'ability-rally',
            effects: [
              {
                effect: 'buffTowers',
                selector: { scope: 'range', includeSelf: true },
                duration: 8,
                buff: { stackKey: 'rally', mul: { rate: 1.5 } },
              },
            ],
          },
        ],
      },
    },
    {
      xp: 900,
      description: 'Stronger command aura.',
      patch: {
        set: {
          'behaviors.command.buff.mul.rate': 1.2,
          'behaviors.command.buff.priority': 4,
        },
      },
    },
    {
      xp: 1500,
      description: 'Faster own attack.',
      patch: { mul: { 'behaviors.main.interval': 0.8 } },
    },
    {
      xp: 2300,
      description: 'Rally recharges faster.',
      patch: { mul: { 'abilities.rally.cooldown': 0.75 } },
    },
    {
      xp: 3300,
      description: 'Airstrike: call a strike on any spot.',
      patch: {
        addAbility: [
          {
            id: 'airstrike',
            name: 'Airstrike',
            description: 'Bombs a chosen spot.',
            cooldown: 50,
            targeting: 'point',
            iconKey: 'ability-airstrike',
            effects: [
              {
                effect: 'strike',
                area: { area: 'point', radius: 90 },
                damage: { amount: 6, type: 'blast' },
                pierce: 40,
              },
            ],
          },
        ],
      },
    },
    {
      xp: 4600,
      description: 'Even wider command radius.',
      patch: { add: { range: 30 } },
    },
    {
      xp: 6200,
      description: 'Heavier own rounds.',
      patch: { add: { 'behaviors.main.projectile.damage.amount': 1 } },
    },
    {
      xp: 8200,
      description: 'Airstrike hits harder and wider.',
      // Ability EFFECTS are an array (elements are not addressable by stat paths), so a stronger
      // strike RESTATES the ability: remove + add the same id in one patch. Its cooldown carries
      // over (matched by id). `abilities.airstrike.cooldown` style paths still work for fields.
      patch: {
        removeAbility: ['airstrike'],
        addAbility: [
          {
            id: 'airstrike',
            name: 'Airstrike',
            description: 'Carpet-bombs a chosen spot.',
            cooldown: 50,
            targeting: 'point',
            iconKey: 'ability-airstrike',
            effects: [
              {
                effect: 'strike',
                area: { area: 'point', radius: 120 },
                damage: { amount: 12, type: 'blast' },
                pierce: 80,
              },
            ],
          },
        ],
      },
    },
  ],
});

export const exampleDamageHero = defineHero({
  id: 'example-damage-hero',
  name: 'Damage Hero Example',
  flavor: 'Two pistols, one opinion.',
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
            visualKey: 'fx-rail-line',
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

export const exampleHeroes = [exampleSupportHero, exampleDamageHero];
