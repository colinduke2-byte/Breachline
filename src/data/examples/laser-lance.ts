/**
 * REFERENCE EXAMPLE: `rampBeam` (Laser Lance shape). Copy it for any lock-on beam whose damage
 * ramps while it holds one unit. Numbers are placeholders (PLAN §1.4: base 1 per tick interval →
 * 8× over 3 s). Runtime: src/sim/behaviors/ramp.ts (the formula is in its header and on
 * `RampBeamBehaviorSchema`).
 *
 * Patterns shown:
 * - `interval` = how often each locked beam deals `damage × scale` (rate buffs speed it up);
 *   `rampTime` = seconds on the same unit to reach `maxScale`. Pops keep the unit id, so the ramp
 *   carries through layers; a new target (or losing the lock) resets it.
 * - A1 Focus Lens: `mul` on `rampTime` (< 1 = faster ramp). A2: `add` on `maxScale`.
 * - A3 Melt: `set` `vsBoss` and `ignoreFortified` on the damage spec (the pipeline applies them).
 * - A4 Solar Lance: ability `signalBehavior` → `fill-ramp` with `value` = seconds of overdrive:
 *   full ramp now, and `overdriveMul` (set at A4) multiplies the max while it runs.
 * - B1 / B4: `set beams` (each beam locks a DIFFERENT unit, picked by the targeting mode).
 * - B2 Refractor: `set retainOnKill` (on a kill the beam jumps and keeps that share of its ramp).
 * - B3: `set camoDetection`. B4 Prism Array: `set crossBoost` (each beam's damage × (1 +
 *   crossBoost × the other beams' summed ramp)).
 */
import { defineTower } from '../schemas';

export const exampleLaserLance = defineTower({
  id: 'lance-example',
  name: 'Lance Example',
  flavor: 'Shows the ramping lock-on beam.',
  category: 'attack',
  cost: 750,
  footprint: 26,
  visualKey: 'tower-lance-example',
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
        visualKey: 'fx-lance-beam',
      },
    ],
  },
  paths: [
    {
      name: 'Focus',
      tiers: [
        {
          name: 'Focus Lens',
          description: 'Damage ramps up faster.',
          cost: 300,
          patch: { mul: { 'behaviors.main.rampTime': 0.7 } },
        },
        {
          name: 'Overcharge',
          description: 'Raises the maximum ramp.',
          cost: 600,
          patch: { add: { 'behaviors.main.maxScale': 4 } },
        },
        {
          name: 'Melt',
          description: 'Much stronger against bosses; ignores fortification.',
          cost: 1800,
          patch: {
            set: {
              'behaviors.main.damage.vsBoss': 3,
              'behaviors.main.damage.ignoreFortified': true,
            },
          },
        },
        {
          name: 'Solar Lance',
          description: 'Gains an ability: instant full ramp and a higher maximum for a while.',
          cost: 4500,
          patch: {
            set: { 'behaviors.main.overdriveMul': 2 },
            addAbility: [
              {
                id: 'solar',
                name: 'Solar Lance',
                description: 'Instantly fully charges the beam and overcharges it for a while.',
                cooldown: 45,
                iconKey: 'ability-solar',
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
          description: 'Fires a second beam.',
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
          patch: { set: { camoDetection: true } },
        },
        {
          name: 'Prism Array',
          description: 'Many beams that strengthen each other.',
          cost: 4000,
          patch: { set: { 'behaviors.main.beams': 5, 'behaviors.main.crossBoost': 0.1 } },
        },
      ],
    },
  ],
});
