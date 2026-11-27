/**
 * REFERENCE EXAMPLE: units for the modifier runtime (P2-02). Copy the patterns for the roster.
 *
 * - `bastion`: a multi-HP shell (`hp` > 1) with `fortifiable: true`, so rounds may give it
 *   `fortified` (layer HP × 2 at spawn; children are NOT fortified). Bulwark-style.
 * - `warship`: a boss (`boss: true`, bosses must be `fortifiable`) that splits into two
 *   bastions. Rounds may never give a boss camo/regen/flying (validateAll). Boss hits emit
 *   `bossDamaged` with the current layer's hp/maxHp and `belowHp` (boss layers still inside).
 * Regen grows a unit back toward the type its round spawned it as, one layer per
 * `rules.regenInterval` s unhurt: a regen `bastion` popped to a striker grows back to a bastion
 * (striker → bastion), never past it.
 * RBE: bastion = 4 + 2 × 3 = 10, warship = 20 + 2 × 10 = 40.
 */
import { defineUnits } from '../schemas';

export const exampleModifierUnits = defineUnits([
  {
    id: 'bastion',
    name: 'Bastion',
    layerColor: '#b07a3c',
    speed: 0.9,
    size: 14,
    hp: 4,
    fortifiable: true,
    children: [{ unit: 'striker', count: 2 }],
    visualKey: 'unit-bastion',
  },
  {
    id: 'warship',
    name: 'Warship',
    layerColor: '#5a2a7a',
    speed: 0.4,
    size: 28,
    hp: 20,
    boss: true,
    fortifiable: true,
    children: [{ unit: 'bastion', count: 2 }],
    visualKey: 'unit-warship',
  },
]);
