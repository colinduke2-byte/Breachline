/**
 * Commander Rook (support hero, available from the start; PLAN §1.5). Pattern copied from `../examples/hero-patterns.ts`.
 * All numbers are first-pass; the balance runner (Phase 4) owns the final values.
 */
import { defineHero } from '../schemas';

export const commanderRook = defineHero({
  id: 'commander-rook',
  name: 'Commander Rook',
  flavor:
    'Holds the line by making everyone else better. Never fires first, never leaves a flank uncovered.',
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
