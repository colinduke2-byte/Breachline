/**
 * Tower Labs (P5-63, BTD5 "Specialty Buildings"): one Lab per tower type, five levels bought with
 * Shards. Every level is a small permanent buff to that tower type (about 3%); level 5 is the
 * Lab's perk, a stronger stat bundle (the existing buff primitives only: range, rate, damage and
 * pierce; there is no cost-discount or "extra shot" primitive, see docs/requests.md P5-63).
 *
 * How the buffs reach the sim (no sim changes): each Lab level is a research-shaped node
 * (`labNodes`, ids `lab-<towerId>-<n>`, a chain), appended to the match content by
 * `worldConfigFor` (src/game/matchContent.ts) and listed in `WorldConfig.research` by
 * `worldInputsFor` (src/meta/worldInputs.ts). Labs off = those ids are simply not listed, so the
 * content (and its hash) is the same either way. The nodes never enter the Research tree: the
 * Research scene reads `research` from src/data/research.ts, which does not include them.
 *
 * Numbers are first-pass; P5-60 owns the final ones. Shard calibration (`LAB_TUNING`): Shards per
 * match are about 25 (an early loss) to 220 (a Hard win); `avgShardsPerMatch` is the planning
 * figure, and tests/sim/p5-63-labs.test.ts pins "all Labs cost 30-40 matches" and "level 1 of a
 * Lab is affordable after 1-2 matches".
 */
import { z } from 'zod';
import { ResearchNodeDefSchema, type ResearchNodeDef } from './schemas';

/** Tuning shared by every Lab. */
export const LAB_TUNING = {
  maxLevel: 5,
  /** Shards for level 1..5 (the same ladder in every Lab). Sum 390; 12 Labs = 4,680. */
  levelCosts: [25, 45, 75, 105, 140] as const,
  /** Planning figure for a typical match's Shards (mix of difficulties and losses). */
  avgShardsPerMatch: 120,
  /** Which match modes apply Labs. Challenges (and so the Daily) force them off by default. */
  modes: { standard: true, challenge: false, sandbox: false } as const,
  /** Challenge ids that apply Labs even though `modes.challenge` is off (none yet). */
  challengeAllowList: [] as readonly string[],
};

type Stat = 'range' | 'rate' | 'damage' | 'pierce';
export interface LabBuff {
  add?: Partial<Record<Stat, number>>;
  mul?: Partial<Record<Stat, number>>;
}

export interface LabDef {
  /** The tower type this Lab belongs to (also the Lab id). */
  id: string;
  name: string;
  /** One line under the name. */
  blurb: string;
  /** Buff of level 1..4 (about 3% each). */
  steps: readonly [LabBuff, LabBuff, LabBuff, LabBuff];
  /** Level 5: the perk (a stronger bundle). */
  perk: { name: string; description: string; buff: LabBuff };
}

const r = (m: number): LabBuff => ({ mul: { range: m } });
const f = (m: number): LabBuff => ({ mul: { rate: m } });
const d = (m: number): LabBuff => ({ mul: { damage: m } });
const p = (n: number): LabBuff => ({ add: { pierce: n } });

export const labs: LabDef[] = [
  {
    id: 'pulse-turret',
    name: 'Pulse Foundry',
    blurb: 'Tuned barrels and faster cycling for the workhorse.',
    steps: [f(1.03), r(1.03), f(1.03), r(1.03)],
    perk: {
      name: 'Overclocked Barrels',
      description: 'Pulse Turrets fire faster and punch through one more unit.',
      buff: { mul: { rate: 1.06 }, add: { pierce: 1 } },
    },
  },
  {
    id: 'scatter-node',
    name: 'Scatter Works',
    blurb: 'Better chokes and quicker reloads.',
    steps: [f(1.03), r(1.03), f(1.03), p(1)],
    perk: {
      name: 'Wide Choke',
      description: 'Scatter Nodes reload faster and every pellet pierces one more unit.',
      buff: { mul: { rate: 1.05, range: 1.04 }, add: { pierce: 1 } },
    },
  },
  {
    id: 'rail-sniper',
    name: 'Rail Range',
    blurb: 'Longer rails, denser slugs.',
    steps: [r(1.03), d(1.03), r(1.03), f(1.03)],
    perk: {
      name: 'Long Barrel',
      description: 'Rail Snipers reach much further and hit harder.',
      buff: { mul: { range: 1.08, damage: 1.06 } },
    },
  },
  {
    id: 'missile-battery',
    name: 'Ordnance Bay',
    blurb: 'Faster autoloaders and wider blast patterns.',
    steps: [f(1.03), r(1.03), { mul: { pierce: 1.05 } }, f(1.03)],
    perk: {
      name: 'Cluster Charges',
      description: 'Missile blasts catch a good deal more units, and batteries reload faster.',
      buff: { mul: { pierce: 1.15, rate: 1.04 } },
    },
  },
  {
    id: 'cryo-emitter',
    name: 'Cryo Vault',
    blurb: 'Colder coils that reach a little further.',
    steps: [r(1.03), f(1.03), r(1.03), f(1.03)],
    perk: {
      name: 'Deep Freeze',
      description: 'Cryo Emitters chill from further out and pulse faster.',
      buff: { mul: { range: 1.06, rate: 1.04 } },
    },
  },
  {
    id: 'arc-coil',
    name: 'Arc Lab',
    blurb: 'Cleaner discharge, longer chains.',
    steps: [f(1.03), r(1.03), f(1.03), r(1.03)],
    perk: {
      name: 'Chain Lightning',
      description: 'Arc Coils discharge faster and chain through one more unit.',
      buff: { mul: { rate: 1.04 }, add: { pierce: 1 } },
    },
  },
  {
    id: 'drone-bay',
    name: 'Hangar Annex',
    blurb: 'Quicker launches and a longer tether.',
    steps: [f(1.03), r(1.03), f(1.03), r(1.03)],
    perk: {
      name: 'Swarm Link',
      description: 'Drone Bays launch faster and patrol a wider area.',
      buff: { mul: { rate: 1.05, range: 1.06 } },
    },
  },
  {
    id: 'ore-extractor',
    name: 'Assay Office',
    blurb: 'Better yields from every seam.',
    steps: [f(1.03), f(1.03), f(1.03), f(1.03)],
    perk: {
      name: 'Rich Seam',
      description: 'Ore Extractors cycle noticeably faster.',
      buff: { mul: { rate: 1.08 } },
    },
  },
  {
    id: 'laser-lance',
    name: 'Optics Bench',
    blurb: 'Sharper lenses and steadier power.',
    steps: [d(1.03), r(1.03), d(1.03), f(1.03)],
    perk: {
      name: 'Focused Lens',
      description: 'Laser Lances hit harder and reach further.',
      buff: { mul: { damage: 1.06, range: 1.04 } },
    },
  },
  {
    id: 'inferno',
    name: 'Furnace Annex',
    blurb: 'Hotter fuel mix and a longer cone.',
    steps: [f(1.03), r(1.03), f(1.03), r(1.03)],
    perk: {
      name: 'Blue Flame',
      description: 'Inferno Projectors burn faster and reach further.',
      buff: { mul: { rate: 1.06, range: 1.04 } },
    },
  },
  {
    id: 'radar',
    name: 'Signals Hall',
    blurb: 'Stronger antennas for the eyes of the line.',
    steps: [r(1.03), r(1.03), f(1.03), r(1.03)],
    perk: {
      name: 'Deep Scan',
      description: 'Radar Arrays see much further and sweep faster.',
      buff: { mul: { range: 1.08, rate: 1.04 } },
    },
  },
  {
    id: 'gravity-well',
    name: 'Mass Lab',
    blurb: 'Denser cores, wider wells.',
    steps: [r(1.03), f(1.03), r(1.03), f(1.03)],
    perk: {
      name: 'Heavy Core',
      description: 'Gravity Wells reach further and pulse faster.',
      buff: { mul: { range: 1.06, rate: 1.05 } },
    },
  },
];

/** Authoring check: five levels, buffs only on the four stats, ~3% steps (<= 5%) before the perk. */
const LabBuffSchema = z
  .object({
    add: z
      .object({ range: z.number(), rate: z.number(), damage: z.number(), pierce: z.number() })
      .partial()
      .strict()
      .optional(),
    mul: z
      .object({
        range: z.number().min(1).max(1.2),
        rate: z.number().min(1).max(1.2),
        damage: z.number().min(1).max(1.2),
        pierce: z.number().min(1).max(1.2),
      })
      .partial()
      .strict()
      .optional(),
  })
  .strict();
export const LabDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  blurb: z.string().min(1),
  steps: z.array(LabBuffSchema).length(4),
  perk: z.object({
    name: z.string().min(1),
    description: z.string().min(1),
    buff: LabBuffSchema,
  }),
});
for (const lab of labs) LabDefSchema.parse(lab);

/** Level `n` (1-based) of `lab`'s buff. */
export function labLevelBuff(lab: LabDef, n: number): LabBuff {
  return n >= LAB_TUNING.maxLevel ? lab.perk.buff : (lab.steps[n - 1] as LabBuff);
}

export const labNodeId = (labId: string, level: number): string => `lab-${labId}-${level}`;
export const LAB_NODE_PREFIX = 'lab-';
export const isLabNodeId = (id: string): boolean => id.startsWith(LAB_NODE_PREFIX);

/** Every Lab level as a research-shaped node (a chain per Lab). */
export const labNodes: ResearchNodeDef[] = labs.flatMap((lab) =>
  Array.from({ length: LAB_TUNING.maxLevel }, (_, i) => {
    const level = i + 1;
    const b = labLevelBuff(lab, level);
    return ResearchNodeDefSchema.parse({
      id: labNodeId(lab.id, level),
      name: level === LAB_TUNING.maxLevel ? lab.perk.name : `${lab.name} ${level}`,
      description: level === LAB_TUNING.maxLevel ? lab.perk.description : lab.blurb,
      branch: 'tech',
      cost: 1,
      requires: level > 1 ? [labNodeId(lab.id, level - 1)] : [],
      effects: [
        {
          effect: 'towerBuff',
          selector: { scope: 'global', towerIds: [lab.id] },
          buff: { stackKey: `lab-${lab.id}-${level}`, ...b },
        },
      ],
    });
  }),
);

/** Shards to buy `level` (1-based) of any Lab. */
export const labCost = (level: number): number =>
  LAB_TUNING.levelCosts[level - 1] ?? Number.POSITIVE_INFINITY;

/** Shards for a whole Lab / every Lab. */
export const labTotalCost = LAB_TUNING.levelCosts.reduce((s, c) => s + c, 0);
