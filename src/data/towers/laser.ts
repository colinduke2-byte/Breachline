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
 * - P6-13 (paths v2): T5 for both paths (A5 Star Piercer + Sunspear Volley, B5 Cathedral of Light) and a
 *   third path C, Scatter Optics (a separate `scatter` beam behavior; anti-swarm). 3 paths x 5 tiers.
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
        // P6-13
        {
          name: 'Star Piercer',
          description:
            'The beam reaches searing power and hits much harder. Gains an ability: a volley of sunspears that smites the strongest enemies in range.',
          cost: 11000,
          xpRequired: 1350,
          visualKey: 'tower-laser-a5',
          patch: {
            add: { 'behaviors.main.maxScale': 8, 'behaviors.main.damage.amount': 1 },
            mul: { 'behaviors.main.rampTime': 0.7 },
            addAbility: [
              {
                id: 'sunspear',
                name: 'Sunspear Volley',
                description: 'Calls down sunspears on the strongest enemies in range.',
                cooldown: 70,
                iconKey: 'ability-sunspear',
                effects: [
                  {
                    effect: 'strike',
                    area: { area: 'strongest', count: 6, bossOnly: false },
                    damage: { amount: 90, type: 'energy', vsBoss: 1 },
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
        // P6-13
        {
          name: 'Cathedral of Light',
          description:
            'A great crown of beams locks onto many enemies at once, each strengthening the others even more.',
          cost: 10000,
          xpRequired: 1350,
          visualKey: 'tower-laser-b5',
          patch: {
            // P6-60: was 9 beams / 0.15 (a lone Cathedral held Hard r71-73)
            set: { 'behaviors.main.beams': 7, 'behaviors.main.crossBoost': 0.12 },
            mul: { 'behaviors.main.interval': 0.8 },
          },
        },
        // end P6-13
      ],
    },
    // P6-13: path C, Scatter Optics. A second, separate instant beam that sweeps a line of units
    // (anti-swarm), covering the Laser Lance's one real weakness. All patches touch only the
    // `scatter` behavior (plus the tower's range), so every cross-path combination stays legal.
    {
      name: 'Scatter Optics',
      tiers: [
        {
          name: 'Diffuser Lens',
          description: 'Adds a second, wide beam that cuts through a line of enemies.',
          cost: 400,
          patch: {
            addBehavior: [
              {
                kind: 'beam',
                id: 'scatter',
                interval: 1.2,
                length: 200,
                width: 14,
                pierce: 4,
                damage: { amount: 1, type: 'energy' },
                visualKey: 'proj-laser-beam',
              },
            ],
          },
        },
        {
          name: 'Wide Aperture',
          description: 'The scatter beam is wider and strikes more enemies.',
          cost: 700,
          patch: {
            add: { 'behaviors.scatter.width': 10, 'behaviors.scatter.pierce': 4 },
          },
        },
        {
          name: 'Fan Emitter',
          description: 'The scatter beam fires much more often.',
          cost: 1700,
          xpRequired: 250,
          visualKey: 'tower-laser-c3',
          patch: {
            mul: { 'behaviors.scatter.interval': 0.55 },
            add: { 'behaviors.scatter.pierce': 4 },
          },
        },
        {
          name: 'Spectral Splitter',
          description:
            'Scatter hits are stronger and mark enemies to take extra damage from all sources.',
          cost: 4200,
          xpRequired: 900,
          visualKey: 'tower-laser-c4',
          patch: {
            add: { 'behaviors.scatter.damage.amount': 1 },
            append: {
              'behaviors.scatter.onHit': [
                { status: 'vulnerable', bonusDamage: 1, duration: 2, stackKey: 'prism-mark' },
              ],
            },
          },
        },
        {
          name: 'Spectrum Storm',
          description:
            'The scatter beam becomes a near-continuous curtain of light that slices through huge crowds.',
          cost: 10500,
          xpRequired: 1350,
          visualKey: 'tower-laser-c5',
          patch: {
            mul: { 'behaviors.scatter.interval': 0.4 },
            add: {
              'behaviors.scatter.damage.amount': 2,
              'behaviors.scatter.pierce': 30,
              'behaviors.scatter.width': 8,
            },
          },
        },
      ],
    },
    // end P6-13
  ],
});
