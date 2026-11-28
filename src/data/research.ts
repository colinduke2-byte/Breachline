/**
 * The research tree (PLAN §1.7): 20 nodes in 4 branches (Kinetic, Ordnance, Tech, Logistics),
 * 1 research point per player level (max level 10 = 10 points; the tree costs 24, so players
 * choose a build and can respec for free). Small permanent buffs applied at match start.
 *
 * Shapes follow the reference patterns for `ResearchNodeDefSchema` (src/data/schemas.ts):
 * `towerBuff` always uses scope `global`; every node has its OWN `stackKey` so research buffs
 * stack with each other and with auras; a percent buff is a `mul` (1.05 = +5%), a flat one an
 * `add`. Layout is derived from `requires` (src/game/ui/research/layout.ts), so each branch is a
 * small DAG: root -> two branches -> a capstone that needs both ends.
 * Numbers are first-pass; the Phase 4 balance runner owns the final ones.
 */
import type { z } from 'zod';
import { ResearchNodeDefSchema, type ResearchNodeDef } from './schemas';

type Raw = z.input<typeof ResearchNodeDefSchema>;

/** A global buff on named towers. */
function buff(
  id: string,
  towerIds: string[],
  b: {
    add?: { range?: number; rate?: number; damage?: number; pierce?: number };
    mul?: { range?: number; rate?: number; damage?: number; pierce?: number };
  },
): Raw['effects'][number] {
  return {
    effect: 'towerBuff',
    selector: { scope: 'global', towerIds },
    buff: { stackKey: `research-${id}`, ...b },
  };
}

const nodes = [
  // ── Kinetic: Pulse, Scatter, Rail Sniper ────────────────────────────────────────────────
  {
    id: 'kinetic-1',
    name: 'Calibrated Barrels',
    description: 'Better-aligned barrels let Pulse Turrets reach a little further.',
    branch: 'kinetic',
    cost: 1,
    requires: [],
    effects: [buff('kinetic-1', ['pulse-turret'], { mul: { range: 1.05 } })],
  },
  {
    id: 'kinetic-2',
    name: 'Quick Cycling',
    description: 'Smoother feeds shave time off every Pulse Turret shot.',
    branch: 'kinetic',
    cost: 1,
    requires: ['kinetic-1'],
    effects: [buff('kinetic-2', ['pulse-turret'], { mul: { rate: 1.05 } })],
  },
  {
    id: 'kinetic-3',
    name: 'Wide Spread',
    description: 'Scatter Nodes recharge faster between volleys.',
    branch: 'kinetic',
    cost: 1,
    requires: ['kinetic-1'],
    effects: [buff('kinetic-3', ['scatter-node'], { mul: { rate: 1.04 } })],
  },
  {
    id: 'kinetic-4',
    name: 'Long Rail',
    description: 'Extended rails give Rail Snipers noticeably more reach.',
    branch: 'kinetic',
    cost: 1,
    requires: ['kinetic-2'],
    effects: [buff('kinetic-4', ['rail-sniper'], { mul: { range: 1.04 } })],
  },
  {
    id: 'kinetic-5',
    name: 'Hardened Slugs',
    description: 'Dense slugs punch through one more unit before stopping.',
    branch: 'kinetic',
    cost: 2,
    requires: ['kinetic-3', 'kinetic-4'],
    effects: [buff('kinetic-5', ['pulse-turret', 'scatter-node'], { add: { pierce: 1 } })],
  },
  // ── Ordnance: Missile Battery, Drone Bay ────────────────────────────────────────────────
  {
    id: 'ordnance-1',
    name: 'Fast Loaders',
    description: 'Autoloaders get Missile Batteries back in action sooner.',
    branch: 'ordnance',
    cost: 1,
    requires: [],
    effects: [buff('ordnance-1', ['missile-battery'], { mul: { rate: 1.03 } })],
  },
  {
    id: 'ordnance-2',
    name: 'Guidance Fins',
    description: 'Steadier flight lets Missile Batteries engage from further out.',
    branch: 'ordnance',
    cost: 1,
    requires: ['ordnance-1'],
    effects: [buff('ordnance-2', ['missile-battery'], { mul: { range: 1.06 } })],
  },
  {
    id: 'ordnance-3',
    name: 'Quick Bays',
    description: 'Drone Bays launch their craft faster.',
    branch: 'ordnance',
    cost: 1,
    requires: ['ordnance-1'],
    effects: [buff('ordnance-3', ['drone-bay'], { mul: { rate: 1.03 } })],
  },
  {
    id: 'ordnance-4',
    name: 'Long Tether',
    description: 'A longer control tether lets drones patrol a wider area.',
    branch: 'ordnance',
    cost: 1,
    requires: ['ordnance-2'],
    effects: [buff('ordnance-4', ['drone-bay'], { mul: { range: 1.04 } })],
  },
  {
    id: 'ordnance-5',
    name: 'Heavy Warheads',
    description: 'Bigger charges catch more targets in every missile blast.',
    branch: 'ordnance',
    cost: 2,
    requires: ['ordnance-3', 'ordnance-4'],
    // G4-fix-2: +10% blast pierce, rounded half up: one more unit per blast (splash 8 → 9,
    // Shockwave 14 → 15). `mul damage 1.1` did almost nothing on 1-damage missiles; research
    // cannot change blast radius (no pathMods in research), so pierce is the "bigger blast" lever.
    effects: [buff('ordnance-5', ['missile-battery'], { mul: { pierce: 1.1 } })],
  },
  // ── Tech: Arc Coil, Laser Lance, Cryo Emitter (+ every attack tower) ───────────────────────
  {
    id: 'tech-1',
    name: 'Targeting Uplink',
    description: 'A shared sensor net extends the reach of every attack tower.',
    branch: 'tech',
    cost: 1,
    requires: [],
    effects: [
      {
        effect: 'towerBuff',
        selector: { scope: 'global', categories: ['attack'] },
        buff: { stackKey: 'research-tech-1', add: { range: 5 } },
      },
    ],
  },
  {
    id: 'tech-2',
    name: 'Coil Tuning',
    description: 'Fine-tuned capacitors let Arc Coils discharge more often.',
    branch: 'tech',
    cost: 1,
    requires: ['tech-1'],
    effects: [buff('tech-2', ['arc-coil'], { mul: { rate: 1.05 } })],
  },
  {
    id: 'tech-3',
    name: 'Lens Polish',
    description: 'Cleaner optics stretch the Laser Lance beam further.',
    branch: 'tech',
    cost: 1,
    requires: ['tech-1'],
    effects: [buff('tech-3', ['laser-lance'], { mul: { range: 1.05 } })],
  },
  {
    id: 'tech-4',
    name: 'Deep Chill',
    description: 'Colder coolant carries the Cryo Emitter field further.',
    branch: 'tech',
    cost: 1,
    requires: ['tech-2'],
    effects: [buff('tech-4', ['cryo-emitter'], { mul: { range: 1.08 } })],
  },
  {
    id: 'tech-5',
    name: 'Overclock Grid',
    description: 'A shared power grid pushes all energy towers to cycle faster.',
    branch: 'tech',
    cost: 2,
    requires: ['tech-3', 'tech-4'],
    effects: [buff('tech-5', ['arc-coil', 'laser-lance', 'cryo-emitter'], { mul: { rate: 1.04 } })],
  },
  // ── Logistics: cash and the Core ─────────────────────────────────────────────────────────
  {
    id: 'logistics-1',
    name: 'Forward Depot',
    description: 'A pre-stocked depot gives you a little more to build with.',
    branch: 'logistics',
    cost: 1,
    requires: [],
    effects: [{ effect: 'startCash', add: 25 }],
  },
  {
    id: 'logistics-2',
    name: 'Core Regen',
    description: 'The Core patches itself up between rounds.',
    branch: 'logistics',
    cost: 1,
    requires: ['logistics-1'],
    effects: [{ effect: 'livesPerRound', add: 1 }],
  },
  {
    id: 'logistics-3',
    name: 'Supply Cache',
    description: 'A second cache means a much bigger opening budget.',
    branch: 'logistics',
    cost: 1,
    requires: ['logistics-1'],
    effects: [{ effect: 'startCash', add: 50 }],
  },
  {
    id: 'logistics-4',
    name: 'Field Drills',
    description: 'Drilled crews keep every attack tower firing a touch quicker.',
    branch: 'logistics',
    cost: 1,
    requires: ['logistics-2'],
    effects: [
      {
        effect: 'towerBuff',
        selector: { scope: 'global', categories: ['attack'] },
        buff: { stackKey: 'research-logistics-4', mul: { rate: 1.01 } },
      },
    ],
  },
  {
    id: 'logistics-5',
    name: 'Reinforced Core',
    description: 'Heavier plating lets the Core mend itself twice as fast.',
    branch: 'logistics',
    cost: 2,
    requires: ['logistics-3', 'logistics-4'],
    effects: [{ effect: 'livesPerRound', add: 1 }],
  },
] satisfies Raw[];

/** Parsed (not cast) so a malformed node fails loudly at import. */
export const research: ResearchNodeDef[] = nodes.map((n) => ResearchNodeDefSchema.parse(n));
