/**
 * Phase 1 roster: Spark ← Drone ← Striker (PLAN §1.3). Popping a Striker yields a Drone, popping a
 * Drone yields a Spark. RBE is derived, never written here: spark 1, drone 2, striker 3.
 * The rest of the roster (Racer … Titan) is Phase 2.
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
]);
