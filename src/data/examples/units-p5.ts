/**
 * REFERENCE EXAMPLE (P5-00): the four unit extensions. Copy these shapes for the Wave 5 roster
 * (`aegis`, `phantom`, `burrower`, `mender`, `hive-queen`). Numbers are placeholders; real tuning
 * goes in src/data/units.ts. Every field is OPTIONAL and has no default: a unit without it is
 * exactly as before. Runtime: src/sim/world.ts (`damageLayers` shield, `phasedNow` /
 * `refreshPhased`, `healPulse`, `trailSpawn`, `stepUnitExt`). Tests: tests/sim/p5-00-units.test.ts.
 *
 * - `ex-aegis`   `shield { hp, rechargeDelay, rechargeRate }`: a second HP pool in front of the
 *                layer. Hits drain it first (overflow carries into the layer and on into the
 *                children); any damage restarts the delay; then it refills at `rechargeRate`
 *                HP/s. Each new layer brings its own shield (the striker child here has none).
 *                RBE = 1 (layer) + round(6 × 0.5) = 3 (shield) + 2 (striker) = 6.
 * - `ex-phantom` `phase { mode: 'timed', on, off }`: blinks. Solid for `off` s, phased for `on`
 *                s, repeating from spawn. Phased = untargetable, undamageable, unstatusable,
 *                projectiles and AoE pass through it; it keeps moving.
 * - `ex-burrower` `phase { mode: 'segments', ranges }`: phased while its lane progress (0..1)
 *                is inside a range: underground from 20% to 45% and from 60% to 80% of the lane.
 *                Pair it with a map whose lane art shows the tunnels.
 * - `ex-mender`  `healAura { radius, interval, layers }`: every 3 s, every OTHER non-boss unit
 *                within 90 px gets 1 layer back (a damaged multi-HP layer refilled, else one layer
 *                regrown toward the type its round spawned it as, never past it; regrown layers
 *                pay no cash). Kill it first.
 * - `ex-hive`    a boss with `spawnTrail { unit, count, interval, maxAlive }`: every 4 s while
 *                alive it lays 2 drones behind itself, at most 6 of its spawns alive at once.
 *                Trail spawns are NOT in its RBE (they cost lives only if they leak) and pay no
 *                pop cash, so holding the boss doesn't farm money. The trail unit may not spawn
 *                trails itself (validateAll). Bosses must be `fortifiable`.
 * Shield + boss works too (`shield` on a boss layer: the boss bar shows `boss.shield`).
 */
import { defineUnits } from '../schemas';

export const exampleP5Units = defineUnits([
  {
    id: 'ex-aegis',
    name: 'Aegis Example',
    layerColor: '#3fb6ff',
    speed: 0.9,
    size: 12,
    shield: { hp: 6, rechargeDelay: 2, rechargeRate: 3 },
    children: [{ unit: 'striker', count: 1 }],
    visualKey: 'unit-ex-aegis',
  },
  {
    id: 'ex-phantom',
    name: 'Phantom Example',
    layerColor: '#9a8cff',
    speed: 1.2,
    size: 10,
    phase: { mode: 'timed', on: 1, off: 2 },
    children: [{ unit: 'drone', count: 1 }],
    visualKey: 'unit-ex-phantom',
  },
  {
    id: 'ex-burrower',
    name: 'Burrower Example',
    layerColor: '#8a6a3a',
    speed: 0.8,
    size: 12,
    hp: 3,
    phase: {
      mode: 'segments',
      ranges: [
        [0.2, 0.45],
        [0.6, 0.8],
      ],
    },
    children: [{ unit: 'striker', count: 1 }],
    visualKey: 'unit-ex-burrower',
  },
  {
    id: 'ex-mender',
    name: 'Mender Example',
    layerColor: '#5fe08a',
    speed: 0.8,
    size: 11,
    healAura: { radius: 90, interval: 3, layers: 1 },
    children: [{ unit: 'drone', count: 1 }],
    visualKey: 'unit-ex-mender',
  },
  {
    id: 'ex-hive',
    name: 'Hive Example',
    layerColor: '#c4a020',
    speed: 0.35,
    size: 28,
    hp: 40,
    boss: true,
    fortifiable: true,
    spawnTrail: { unit: 'drone', count: 2, interval: 4, maxAlive: 6 },
    children: [{ unit: 'ex-aegis', count: 2 }],
    visualKey: 'unit-ex-hive',
  },
]);
