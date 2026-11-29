/**
 * Full Swarm roster (PLAN §1.3). RBE is derived, never written here (computeRbe):
 * spark 1, drone 2, striker 3, racer 4, swarmer 5, void 11, cryo 11, hybrid 23, plated 23,
 * prism 47, bulwark 104 (10-HP shell), carrier 616, dreadnought 3164, titan 16656.
 * P5-14: mender 95, burrower 49, hive-queen 1428 (her Swarmer trail is outside the RBE).
 */
import { defineUnits } from './schemas';

export const units = defineUnits([
  {
    id: 'spark',
    name: 'Spark',
    layerColor: '#e8413c',
    speed: 1,
    size: 10,
    visualKey: 'unit-spark',
  },
  {
    id: 'drone',
    name: 'Drone',
    layerColor: '#2f7de1',
    speed: 1.4,
    size: 11,
    children: [{ unit: 'spark', count: 1 }],
    visualKey: 'unit-drone',
  },
  {
    id: 'striker',
    name: 'Striker',
    layerColor: '#38b34a',
    speed: 1.8,
    size: 12,
    children: [{ unit: 'drone', count: 1 }],
    visualKey: 'unit-striker',
  },
  {
    id: 'racer',
    name: 'Racer',
    layerColor: '#f2c230',
    speed: 3.2,
    size: 12,
    children: [{ unit: 'striker', count: 1 }],
    visualKey: 'unit-racer',
  },
  {
    id: 'swarmer',
    name: 'Swarmer',
    layerColor: '#ec6fb0',
    speed: 3.5,
    size: 12,
    children: [{ unit: 'racer', count: 1 }],
    visualKey: 'unit-swarmer',
  },
  {
    id: 'void',
    name: 'Void',
    layerColor: '#2a2233',
    speed: 1.8,
    immunities: ['blast'],
    size: 9,
    children: [{ unit: 'swarmer', count: 2 }],
    visualKey: 'unit-void',
  },
  {
    id: 'cryo',
    name: 'Cryo',
    layerColor: '#e6f4fb',
    speed: 2.0,
    immunities: ['cryo'],
    size: 13,
    children: [{ unit: 'swarmer', count: 2 }],
    visualKey: 'unit-cryo',
  },
  {
    id: 'hybrid',
    name: 'Hybrid',
    layerColor: '#8a7fa8',
    speed: 1.8,
    immunities: ['blast', 'cryo'],
    size: 14,
    children: [
      { unit: 'void', count: 1 },
      { unit: 'cryo', count: 1 },
    ],
    visualKey: 'unit-hybrid',
  },
  {
    id: 'plated',
    name: 'Plated',
    layerColor: '#7d8590',
    speed: 1.0,
    immunities: ['kinetic'],
    size: 15,
    children: [{ unit: 'void', count: 2 }],
    visualKey: 'unit-plated',
  },
  {
    id: 'prism',
    name: 'Prism',
    layerColor: '#b57cf0',
    speed: 2.2,
    size: 15,
    children: [{ unit: 'hybrid', count: 2 }],
    visualKey: 'unit-prism',
  },
  {
    id: 'bulwark',
    name: 'Bulwark',
    layerColor: '#b8793a',
    speed: 2.5,
    hp: 10,
    fortifiable: true,
    size: 17,
    children: [{ unit: 'prism', count: 2 }],
    visualKey: 'unit-bulwark',
  },
  {
    id: 'carrier',
    name: 'Carrier',
    layerColor: '#4f6b8f',
    speed: 1.0,
    hp: 200,
    boss: true,
    fortifiable: true,
    size: 30,
    children: [{ unit: 'bulwark', count: 4 }],
    visualKey: 'unit-carrier',
  },
  {
    id: 'dreadnought',
    name: 'Dreadnought',
    layerColor: '#8f3b4a',
    speed: 0.25,
    hp: 700,
    boss: true,
    fortifiable: true,
    size: 44,
    children: [{ unit: 'carrier', count: 4 }],
    visualKey: 'unit-dreadnought',
  },
  {
    id: 'titan',
    name: 'Titan',
    layerColor: '#3d2a5c',
    speed: 0.18,
    hp: 4000,
    boss: true,
    fortifiable: true,
    size: 64,
    children: [{ unit: 'dreadnought', count: 4 }],
    visualKey: 'unit-titan',
  },
  // P5-13: Wave 5 enemies I. Not in the standard rounds yet (P5-60 integrates them).
  {
    // Alien drone-guardian behind a hex shield. The shield (8 HP, restarts after 2 s untouched,
    // then refills 4 HP/s) shrugs off slow single shots; burst and DPS break it. RBE 1 + 4 + 2×23 = 51.
    id: 'aegis',
    name: 'Aegis',
    layerColor: '#1fc8b4',
    speed: 1.4,
    size: 14,
    shield: { hp: 8, rechargeDelay: 2, rechargeRate: 4 },
    children: [{ unit: 'plated', count: 2 }],
    visualKey: 'unit-aegis',
  },
  {
    // Wispy robot ghost: solid 1.7 s, then phased (untargetable) 0.8 s, repeating (2.5 s cycle).
    // Rewards wide coverage and fire rate. RBE 1 + 2×11 = 23.
    id: 'phantom',
    name: 'Phantom',
    layerColor: '#bff5d8',
    speed: 2.0,
    size: 12,
    phase: { mode: 'timed', on: 0.8, off: 1.7 },
    children: [{ unit: 'void', count: 2 }],
    visualKey: 'unit-phantom',
  },
  // end P5-13
  // P5-14: Enemies II (Mender, Burrower, Hive Queen). Append-only; P5-13 keeps its own block.
  {
    id: 'mender',
    name: 'Mender',
    layerColor: '#5fe08a',
    speed: 1.6,
    size: 13,
    // Restores 1 layer to every other damaged non-boss unit within 90 px every 1.5 s. The aura
    // has no "max targets" field (every unit in range heals); the card's "up to 4" is the
    // practical crowd size at this radius. Never heals bosses or itself (P5-00 rule).
    healAura: { radius: 90, interval: 1.5, layers: 1 },
    children: [{ unit: 'prism', count: 2 }],
    visualKey: 'unit-mender',
  },
  {
    id: 'burrower',
    name: 'Burrower',
    layerColor: '#c28b4a',
    speed: 1.2,
    hp: 3,
    size: 14,
    // Ground only (no `flying`). Underground (untargetable, undamageable) on three stretches of
    // the lane, about 15% each, so every tower gets a window and a gap.
    phase: {
      mode: 'segments',
      ranges: [
        [0.15, 0.3],
        [0.45, 0.6],
        [0.72, 0.87],
      ],
    },
    children: [{ unit: 'plated', count: 2 }],
    visualKey: 'unit-burrower',
  },
  {
    id: 'hive-queen',
    name: 'Hive Queen',
    layerColor: '#e0a21e',
    speed: 0.3,
    hp: 1200,
    boss: true,
    fortifiable: true,
    size: 52,
    // Lays 3 Swarmers every 2 s behind her, at most 12 of her brood alive at once. They are not
    // in her RBE and pay no pop cash (P5-00), so stalling her does not farm money.
    spawnTrail: { unit: 'swarmer', count: 3, interval: 2, maxAlive: 12 },
    children: [
      { unit: 'bulwark', count: 2 },
      { unit: 'swarmer', count: 4 },
    ],
    visualKey: 'unit-hive-queen',
  },
  // end P5-14
]);
