/**
 * The research tree (PLAN §1.7, Research 2.0 / P5-62): 40 active nodes (about 48 research points)
 * in the Kinetic, Ordnance, Tech and Logistics branches, plus nodes that appear once their Wave 5
 * tower exists (`TOWER_GATED`) and the Command branch (`COMMAND_NODES`, P5-58: live).
 * Player level 30 = 30 points, +1 per map with a gold medal (`researchBonus`), so players pick a
 * build and respec for free.
 *
 * Shapes follow the reference patterns for `ResearchNodeDefSchema` (src/data/schemas.ts):
 * `towerBuff` always uses scope `global`; every node has its OWN `stackKey` so research buffs
 * stack with each other and with auras; a percent buff is a `mul` (1.05 = +5%), a flat one an
 * `add`. Layout is derived from `requires` (src/game/ui/research/layout.ts).
 * Ranks: a multi-rank node is a chain of nodes named "X", "X II", "X III", each requiring the
 * previous rank (the UI groups them by name, see src/game/ui/research/ranks.ts). Old ids and
 * effects (`kinetic-1` ... `logistics-5`) are unchanged, so saved profiles and the balance
 * presets (tools/balance/loadouts.ts, 10-point builds) keep working as they were.
 * Each branch's capstone (`*-10`) requires nodes whose ancestors cost at least 8 points.
 * Numbers are first-pass; P5-60 owns the final ones.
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

/** P5-62 nodes for the existing towers (appended after the original 20). */
const extra = [
  // ── Kinetic ──────────────────────────────────────────────────────────────────────────────
  {
    id: 'kinetic-6',
    name: 'Rail Overcharge',
    description: 'Hotter capacitors let Rail Snipers cycle faster.',
    branch: 'kinetic',
    cost: 1,
    requires: ['kinetic-4'],
    effects: [buff('kinetic-6', ['rail-sniper'], { mul: { rate: 1.05 } })],
  },
  {
    id: 'kinetic-7',
    name: 'Rail Penetrators',
    description: 'Rail slugs carry through one more unit.',
    branch: 'kinetic',
    cost: 1,
    requires: ['kinetic-6'],
    effects: [buff('kinetic-7', ['rail-sniper'], { add: { pierce: 1 } })],
  },
  {
    id: 'kinetic-8',
    name: 'Quick Cycling II',
    description: 'Rank 2: Pulse Turret feeds get smoother still.',
    branch: 'kinetic',
    cost: 1,
    requires: ['kinetic-2'],
    effects: [buff('kinetic-8', ['pulse-turret'], { mul: { rate: 1.05 } })],
  },
  {
    id: 'kinetic-9',
    name: 'Quick Cycling III',
    description: 'Rank 3: a polished action for the fastest Pulse Turrets.',
    branch: 'kinetic',
    cost: 1,
    requires: ['kinetic-8', 'kinetic-5'],
    effects: [buff('kinetic-9', ['pulse-turret'], { mul: { rate: 1.05 } })],
  },
  {
    id: 'kinetic-10',
    name: 'Kinetic Mastery',
    description: 'Capstone: all kinetic towers settle into a faster rhythm.',
    branch: 'kinetic',
    cost: 2,
    requires: ['kinetic-7', 'kinetic-9'],
    effects: [
      buff('kinetic-10', ['pulse-turret', 'scatter-node', 'rail-sniper'], { mul: { rate: 1.06 } }),
    ],
  },
  // ── Ordnance ─────────────────────────────────────────────────────────────────────────────
  {
    id: 'ordnance-6',
    name: 'Fast Loaders II',
    description: 'Rank 2: more autoloader tuning for Missile Batteries.',
    branch: 'ordnance',
    cost: 1,
    requires: ['ordnance-1'],
    effects: [buff('ordnance-6', ['missile-battery'], { mul: { rate: 1.03 } })],
  },
  {
    id: 'ordnance-7',
    name: 'Fast Loaders III',
    description: 'Rank 3: Missile Batteries reload in a blur.',
    branch: 'ordnance',
    cost: 1,
    requires: ['ordnance-6', 'ordnance-5'],
    effects: [buff('ordnance-7', ['missile-battery'], { mul: { rate: 1.03 } })],
  },
  {
    id: 'ordnance-8',
    name: 'Swarm Protocol',
    description: 'Drones strike through one more unit.',
    branch: 'ordnance',
    cost: 1,
    requires: ['ordnance-4'],
    effects: [buff('ordnance-8', ['drone-bay'], { add: { pierce: 1 } })],
  },
  {
    id: 'ordnance-9',
    name: 'Armor-Piercing Tips',
    description: 'Every missile blast reaches one more unit.',
    branch: 'ordnance',
    cost: 1,
    requires: ['ordnance-5'],
    effects: [buff('ordnance-9', ['missile-battery'], { add: { pierce: 1 } })],
  },
  {
    id: 'ordnance-10',
    name: 'Ordnance Mastery',
    description: 'Capstone: missiles and drones fly and reload faster.',
    branch: 'ordnance',
    cost: 2,
    requires: ['ordnance-7', 'ordnance-8', 'ordnance-9'],
    effects: [buff('ordnance-10', ['missile-battery', 'drone-bay'], { mul: { rate: 1.06 } })],
  },
  // ── Tech ─────────────────────────────────────────────────────────────────────────────────
  {
    id: 'tech-6',
    name: 'Coil Tuning II',
    description: 'Rank 2: Arc Coils discharge a little more often.',
    branch: 'tech',
    cost: 1,
    requires: ['tech-2'],
    effects: [buff('tech-6', ['arc-coil'], { mul: { rate: 1.05 } })],
  },
  {
    id: 'tech-7',
    name: 'Coil Tuning III',
    description: 'Rank 3: Arc Coils run at the edge of their limits.',
    branch: 'tech',
    cost: 1,
    requires: ['tech-6', 'tech-5'],
    effects: [buff('tech-7', ['arc-coil'], { mul: { rate: 1.05 } })],
  },
  {
    id: 'tech-8',
    name: 'Lens Polish II',
    description: 'Rank 2: the Laser Lance beam carries even further.',
    branch: 'tech',
    cost: 1,
    requires: ['tech-3'],
    effects: [buff('tech-8', ['laser-lance'], { mul: { range: 1.05 } })],
  },
  {
    id: 'tech-9',
    name: 'Cryo Saturation',
    description: 'The Cryo Emitter cycles faster.',
    branch: 'tech',
    cost: 1,
    requires: ['tech-4'],
    effects: [buff('tech-9', ['cryo-emitter'], { mul: { rate: 1.05 } })],
  },
  {
    id: 'tech-10',
    name: 'Tech Mastery',
    description: 'Capstone: every energy tower reaches further.',
    branch: 'tech',
    cost: 2,
    requires: ['tech-7', 'tech-8', 'tech-9'],
    effects: [
      buff('tech-10', ['arc-coil', 'laser-lance', 'cryo-emitter'], { mul: { range: 1.06 } }),
    ],
  },
  // ── Logistics ────────────────────────────────────────────────────────────────────────────
  {
    id: 'logistics-6',
    name: 'Quartermaster',
    description: 'A seasoned quartermaster stretches the opening budget.',
    branch: 'logistics',
    cost: 1,
    requires: ['logistics-3'],
    effects: [{ effect: 'startCash', add: 40 }],
  },
  {
    id: 'logistics-7',
    name: 'Reinforced Bulkheads',
    description: 'Extra bulkheads give the Core more lives to begin with.',
    branch: 'logistics',
    cost: 1,
    requires: ['logistics-2'],
    effects: [{ effect: 'startLives', add: 5 }],
  },
  {
    id: 'logistics-8',
    name: 'Rich Veins',
    description: 'Ore Extractors dig and pay out faster.',
    branch: 'logistics',
    cost: 1,
    requires: ['logistics-1'],
    effects: [buff('logistics-8', ['ore-extractor'], { mul: { rate: 1.08 } })],
  },
  {
    id: 'logistics-9',
    name: 'Hazard Pay',
    description: 'Every cleared round pays a little extra.',
    branch: 'logistics',
    cost: 1,
    requires: ['logistics-6'],
    effects: [{ effect: 'roundBonus', add: 10 }],
  },
  {
    id: 'logistics-10',
    name: 'Strategic Reserve',
    description: 'Capstone: a deep reserve of cash and Core plating.',
    branch: 'logistics',
    cost: 2,
    requires: ['logistics-5', 'logistics-7', 'logistics-8', 'logistics-9'],
    effects: [
      { effect: 'startCash', add: 75 },
      { effect: 'startLives', add: 5 },
    ],
  },
] satisfies Raw[];

/**
 * Nodes for the Wave 5 towers: one each. They are ACTIVE only when the tower is in the content
 * bundle (`researchFor`), otherwise they are hidden, so validation never sees an unknown tower.
 */
const TOWER_GATED: { towerId: string; node: Raw }[] = [
  {
    towerId: 'gravity-well',
    node: {
      id: 'tech-11',
      name: 'Singularity Tuning',
      description: 'Gravity Wells reach further across the lane.',
      branch: 'tech',
      cost: 1,
      requires: ['tech-1'],
      effects: [buff('tech-11', ['gravity-well'], { mul: { range: 1.06 } })],
    },
  },
  {
    towerId: 'radar',
    node: {
      id: 'tech-12',
      name: 'Phased Arrays',
      description: 'Radar Arrays sweep a wider circle.',
      branch: 'tech',
      cost: 1,
      requires: ['tech-1'],
      effects: [buff('tech-12', ['radar'], { mul: { range: 1.08 } })],
    },
  },
  {
    towerId: 'inferno',
    node: {
      id: 'ordnance-11',
      name: 'Fuel Mix',
      description: 'A richer fuel mix lets Inferno Projectors burn faster.',
      branch: 'ordnance',
      cost: 1,
      requires: ['ordnance-1'],
      effects: [buff('ordnance-11', ['inferno'], { mul: { rate: 1.05 } })],
    },
  },
];

/**
 * Tower ids present in `standardContent` (src/data/standard.ts). TODO(P5-60): add 'gravity',
 * 'radar' and 'inferno' here when those towers are merged; tests/sim/p5-62-research.test.ts fails
 * loudly if a tower is in the bundle but its research node is still hidden.
 * (Not derived from standard.ts: that file imports this one.)
 */
export const RESEARCH_AVAILABLE_TOWERS: readonly string[] = [
  'pulse-turret',
  'scatter-node',
  'rail-sniper',
  'missile-battery',
  'cryo-emitter',
  'arc-coil',
  'drone-bay',
  'ore-extractor',
  'laser-lance',
  // Wave 5 towers (add each id once the tower is in standard.ts)
  'inferno',
  'radar',
  'gravity-well',
];

/**
 * Command branch (heroes and abilities). P5-58: live. Hero stat buffs (`towerBuff` on the hero
 * ids, which research may name like towers) plus the three Command effect kinds
 * (src/data/schemas.ts `ResearchEffectSchema`): `heroXpMul`, `abilityCooldownMul` and
 * `supportDropPowerMul`. No saved profile owned a Command node before this (the branch was
 * staged), so the ids were free to lay out; the capstone is `command-10` like every branch.
 */
const HEROES = ['commander-rook', 'vega', 'juno'];
type HeroBuff = { mul: { range?: number; rate?: number; damage?: number } };
const cmd = (
  id: string,
  name: string,
  description: string,
  cost: number,
  requires: string[],
  effect: HeroBuff | Raw['effects'][number],
): Raw => ({
  id,
  name,
  description,
  branch: 'command',
  cost,
  requires,
  effects: ['effect' in effect ? effect : buff(id, HEROES, effect)],
});
export const COMMAND_NODES: ResearchNodeDef[] = [
  cmd('command-1', 'Field Commission', 'Heroes fire a little faster.', 1, [], {
    mul: { rate: 1.04 },
  }),
  cmd('command-2', 'Tactical Briefing', 'Heroes see further.', 1, ['command-1'], {
    mul: { range: 1.05 },
  }),
  cmd('command-3', 'Hero Conditioning', 'Heroes hit harder.', 1, ['command-1'], {
    mul: { damage: 1.05 },
  }),
  cmd('command-4', 'Hardened Veterans', 'Heroes fire faster still.', 1, ['command-2'], {
    mul: { rate: 1.04 },
  }),
  cmd('command-5', 'Combined Arms', 'Heroes reach further again.', 2, ['command-3'], {
    mul: { range: 1.05 },
  }),
  cmd('command-6', 'Command Tempo', 'Heroes keep a relentless tempo.', 2, ['command-4'], {
    mul: { rate: 1.04 },
  }),
  cmd(
    'command-7',
    'Quick Study',
    'Heroes learn faster from every round and every purchase.',
    1,
    ['command-1'],
    { effect: 'heroXpMul', mul: 1.1 },
  ),
  cmd(
    'command-8',
    'Rapid Recharge',
    'Tower and hero abilities recharge faster.',
    2,
    ['command-7'],
    { effect: 'abilityCooldownMul', mul: 0.92 },
  ),
  cmd(
    'command-9',
    'Payload Calibration',
    'Support Drops hit harder: more strike damage and more spikes.',
    1,
    ['command-3'],
    { effect: 'supportDropPowerMul', mul: 1.1 },
  ),
  cmd(
    'command-10',
    'Supreme Command',
    'Capstone: heroes fire and strike at their peak.',
    2,
    ['command-5', 'command-6'],
    { mul: { rate: 1.06, damage: 1.05 } },
  ),
].map((n) => ResearchNodeDefSchema.parse(n));

/** The tree for a bundle containing these tower ids: base nodes plus the gated ones present. */
export function researchFor(towerIds: Iterable<string>): ResearchNodeDef[] {
  const have = new Set(towerIds);
  const raw: Raw[] = [
    ...nodes,
    ...extra,
    ...TOWER_GATED.filter((g) => have.has(g.towerId)).map((g) => g.node),
  ];
  // P5-58: the Command branch is live (its hero ids are always in the bundle)
  return [...raw.map((n) => ResearchNodeDefSchema.parse(n)), ...COMMAND_NODES];
}

/** Every gated node with the tower it needs (tests, tooling). */
export const RESEARCH_TOWER_GATES: readonly { towerId: string; nodeId: string }[] = TOWER_GATED.map(
  (g) => ({ towerId: g.towerId, nodeId: g.node.id }),
);

/** Parsed (not cast) so a malformed node fails loudly at import. */
export const research: ResearchNodeDef[] = researchFor(RESEARCH_AVAILABLE_TOWERS);
