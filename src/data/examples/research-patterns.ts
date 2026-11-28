/**
 * REFERENCE EXAMPLE: research nodes (PLAN §1.7: ~20 nodes in 4 branches, 1 point per player
 * level). Copy the shapes to build the real tree in `src/data/research.ts`. Numbers are
 * placeholders. Runtime: `WorldConfig.research` (owned node ids; the meta layer checks points and
 * `requires`, the world just applies them) and `ResearchEffectSchema` in src/data/schemas.ts.
 *
 * Effect patterns (one or more per node; owned nodes add up):
 * - `towerBuff` for ONE tower family: scope `global` (required) + `towerIds`. The buff uses the
 *   same `Buff` shape as auras. Give each node its OWN `stackKey` so several research buffs
 *   stack with each other and with auras (`kinetic-1`).
 * - `towerBuff` for a whole category: `categories: ['attack']` (`tech-1`). Heroes never match a
 *   categories filter; name a hero id in `towerIds` to buff it.
 * - a percent buff is a `mul` (1.05 = +5%); a flat one an `add` (+1 pierce, +10 range).
 * - `startCash` (`logistics-1`), `startLives`, `livesPerRound` (Core regen, `logistics-2`),
 *   `roundBonus` (+$ on every end-of-round bonus).
 * - `requires`: ids of nodes needed first (a chain inside a branch). `cost` = research points.
 * - Zero Tolerance (`noLifeGain`) and `livesOverride` ignore the life effects.
 */
import { defineResearch } from '../schemas';

export const exampleResearch = defineResearch([
  {
    id: 'kinetic-1',
    name: 'Calibrated Barrels',
    description: 'Pulse Turrets get +5% range.',
    branch: 'kinetic',
    effects: [
      {
        effect: 'towerBuff',
        selector: { scope: 'global', towerIds: ['pulse-turret'] },
        buff: { stackKey: 'research-kinetic-1', mul: { range: 1.05 } },
      },
    ],
  },
  {
    id: 'kinetic-2',
    name: 'Penetrator Rounds',
    description: 'Pulse Turret shots pierce one more unit.',
    branch: 'kinetic',
    cost: 2,
    requires: ['kinetic-1'],
    effects: [
      {
        effect: 'towerBuff',
        selector: { scope: 'global', towerIds: ['pulse-turret'] },
        buff: { stackKey: 'research-kinetic-2', add: { pierce: 1 } },
      },
    ],
  },
  {
    id: 'ordnance-1',
    name: 'Fast Loaders',
    description: 'Pulse and Pattern turrets fire 4% faster.',
    branch: 'ordnance',
    effects: [
      {
        effect: 'towerBuff',
        selector: { scope: 'global', towerIds: ['pulse-turret', 'pattern-turret'] },
        buff: { stackKey: 'research-ordnance-1', mul: { rate: 1.04 } },
      },
    ],
  },
  {
    id: 'tech-1',
    name: 'Targeting Uplink',
    description: 'Every attack tower gets +10 range.',
    branch: 'tech',
    effects: [
      {
        effect: 'towerBuff',
        selector: { scope: 'global', categories: ['attack'] },
        buff: { stackKey: 'research-tech-1', add: { range: 10 } },
      },
    ],
  },
  {
    id: 'logistics-1',
    name: 'Forward Depot',
    description: 'Start every match with $50 more.',
    branch: 'logistics',
    effects: [{ effect: 'startCash', add: 50 }],
  },
  {
    id: 'logistics-2',
    name: 'Core Regenerator',
    description: 'The Core regains 1 life at the end of every round.',
    branch: 'logistics',
    requires: ['logistics-1'],
    effects: [{ effect: 'livesPerRound', add: 1 }],
  },
  {
    id: 'logistics-3',
    name: 'Reinforced Core',
    description: 'Start with 10 more lives and earn $10 more per round.',
    branch: 'logistics',
    cost: 2,
    requires: ['logistics-2'],
    effects: [
      { effect: 'startLives', add: 10 },
      { effect: 'roundBonus', add: 10 },
    ],
  },
]);
