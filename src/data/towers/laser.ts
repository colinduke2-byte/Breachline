/**
 * Laser Lance (PLAN §1.4): locks onto one target; damage ramps up the longer it holds (resets when
 * the target changes). Boss killer, weak against swarms. 2 paths × 4 tiers.
 * Pattern copied from `../examples/laser-lance.ts` (runtime: src/sim/behaviors/ramp.ts).
 *
 * - Descriptions are QUALITATIVE: numbers live only in the patches (the UI derives deltas).
 * - Path A (Focus): ramp speed, ramp ceiling, boss melt, then the Solar Lance ability (`overdriveMul`
 *   is `set` in the same tier as the ability).
 * - Path B (Split): extra beams (each beam locks a different unit, so they add nothing against a
 *   lone boss), kill-jump, camo detection (B3), Prism Array cross-boost.
 * - Unlocks at player level 7 (PLAN §1.7) via `unlockLevel`.
 * - Tuning numbers are first-pass; the balance runner (Phase 4) owns the final values.
 */
import { defineTower } from '../schemas';

export const laserLance = defineTower({
  id: 'laser-lance',
  name: 'Laser Lance',
  flavor: 'Patience is a weapon. Hold the beam long enough and nothing stands.',
  category: 'attack',
  cost: 750,
  footprint: 26,
  unlockLevel: 7,
  visualKey: 'tower-laser',
  base: {
    range: 180,
    targets: 'both',
    behaviors: [
      {
        kind: 'rampBeam',
        id: 'main',
        interval: 0.2,
        damage: { amount: 1, type: 'energy' },
        rampTime: 3,
        maxScale: 8,
        visualKey: 'proj-laser-beam',
      },
    ],
  },
  paths: [
    {
      name: 'Focus',
      tiers: [
        {
          name: 'Focus Lens',
          description: 'The beam reaches full power faster.',
          cost: 300,
          patch: { mul: { 'behaviors.main.rampTime': 0.7 } },
        },
        {
          name: 'Overcharge',
          description: 'Raises the maximum beam power.',
          cost: 600,
          patch: { add: { 'behaviors.main.maxScale': 4 } },
        },
        {
          name: 'Melt',
          description: 'Devastating against bosses; burns through fortification.',
          cost: 1800,
          xpRequired: 250, // P5-56: live XP (PLAN §1.7)
          visualKey: 'tower-laser-a3',
          patch: {
            set: {
              'behaviors.main.damage.vsBoss': 3,
              'behaviors.main.damage.ignoreFortified': true,
            },
          },
        },
        {
          name: 'Solar Lance',
          description:
            'Gains an ability: instantly fully charges the beam and overcharges it for a while.',
          cost: 4500,
          xpRequired: 900,
          visualKey: 'tower-laser-a4',
          patch: {
            set: { 'behaviors.main.overdriveMul': 2 },
            addAbility: [
              {
                id: 'solar',
                name: 'Solar Lance',
                description: 'Instantly fully charges the beam and overcharges it for a while.',
                cooldown: 45,
                iconKey: 'ability-solar-lance',
                effects: [
                  { effect: 'signalBehavior', behaviorId: 'main', signal: 'fill-ramp', value: 10 },
                ],
              },
            ],
          },
        },
      ],
    },
    {
      name: 'Split',
      tiers: [
        {
          name: 'Split Beam',
          description: 'Fires a second beam at another target.',
          cost: 500,
          patch: { set: { 'behaviors.main.beams': 2 } },
        },
        {
          name: 'Refractor',
          description: 'On a kill the beam jumps to a new target and keeps part of its charge.',
          cost: 700,
          patch: { set: { 'behaviors.main.retainOnKill': 0.5 } },
        },
        {
          name: 'Thermal Optics',
          description: 'Detects camo units.',
          cost: 900,
          xpRequired: 250, // P5-56: live XP (PLAN §1.7)
          visualKey: 'tower-laser-b3',
          patch: { set: { camoDetection: true } },
        },
        {
          name: 'Prism Array',
          description: 'A fan of beams across many targets, each strengthening the others.',
          cost: 4000,
          xpRequired: 900,
          visualKey: 'tower-laser-b4',
          patch: { set: { 'behaviors.main.beams': 5, 'behaviors.main.crossBoost': 0.1 } },
        },
      ],
    },
  ],
});
