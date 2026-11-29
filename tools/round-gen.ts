/**
 * Draft generator for standard rounds 11-80 -> src/data/rounds/standard-11-80.ts.
 *
 * Run: `npx tsx tools/round-gen.ts` (or `node tools/round-gen.ts` on Node >= 22.18).
 * Deterministic (no RNG). Rounds come from an RBE budget curve split across "slots" (unit +
 * modifiers + active round range + budget share), plus hand-placed boss rounds. G2b-F3: each
 * round gets a THEME (rush / normal / spread / mixed / air / camo / regen) that sets the density
 * of every group (0.12 s packs to 2.4 s files) and how groups are staggered; milestone, boss and
 * "signature" rounds are hand-authored in HAND below and override the generator. The round after
 * a boss round is a breather (spread, 80% budget). The output file is committed and is the source
 * of truth; edit the tables below and regenerate.
 * Rounds 1-10 are hand-authored in src/data/rounds/standard.ts; rounds 11-14 are FROZEN below
 * (byte-identical to the original output).
 */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeRbe } from '../src/data/rbe.ts';
import { UnitDefSchema, type ModifierKey } from '../src/data/schemas.ts';
import { units } from '../src/data/units.ts';

const rbe = computeRbe(units.map((u) => UnitDefSchema.parse(u)));
const rbeOf = (id: string, fortified = false): number => {
  const base = rbe.get(id)!;
  if (!fortified) return base;
  return base + UnitDefSchema.parse(units.find((u) => u.id === id)!).hp;
};

// ── Budget curve (total RBE of non-boss content) ─────────────────────────────────────────
/** [fromRound, rbeAtFromRound, growthPerRound]; each segment runs until the next one starts. */
const CURVE: readonly (readonly [number, number, number])[] = [
  [10, 110, 1.07],
  [40, 820, 1.05],
  [60, 2300, 1.07],
];
/** Share of the curve left for escorts on a boss round (the boss itself fills the rest). */
const BOSS_ESCORT_SHARE = 0.6;

/** P4-21: slight RBE reduction from r50 (Hard is the only difficulty that reaches r61+). */
const LATE_EASE_FROM = 50;
const LATE_EASE_PER_ROUND = 0.011;
const LATE_EASE_FLOOR = 0.7;

function budget(round: number): number {
  let seg = CURVE[0]!;
  for (const s of CURVE) if (round >= s[0]) seg = s;
  const ease =
    round > LATE_EASE_FROM
      ? Math.max(LATE_EASE_FLOOR, 1 - LATE_EASE_PER_ROUND * (round - LATE_EASE_FROM))
      : 1;
  return seg[1] * Math.pow(seg[2], round - seg[0]) * ease;
}

/** Spawn window in seconds (PLAN §1.10: r1-10 ~15-25s, r40-60 ~60-90s of spawning + travel). */
const WINDOWS: readonly (readonly [number, number])[] = [
  [10, 20],
  [40, 52],
  [60, 70],
  [80, 80],
];
function windowSeconds(round: number): number {
  for (let i = 1; i < WINDOWS.length; i++) {
    const [r0, w0] = WINDOWS[i - 1]!;
    const [r1, w1] = WINDOWS[i]!;
    if (round <= r1) return w0 + ((w1 - w0) * (round - r0)) / (r1 - r0);
  }
  return WINDOWS[WINDOWS.length - 1]![1];
}
const MIN_SPACING = 0.1;
/** Upper bound for a spread-out group; density (not the window) decides where in the range. */
const MAX_SPACING = 2.4;
/** Share of the spawn window a group may occupy before its spacing is tightened to fit. */
const WINDOW_FILL = 0.88;

// ── Slots ────────────────────────────────────────────────────────────────────────────────
interface Slot {
  unit: string;
  from: number;
  to: number;
  share: number;
  mods?: ModifierKey[];
  lane?: 'auto' | 'air';
  /** Guaranteed count on the slot's first round (so milestone rounds are clearly visible). */
  introMin?: number;
  /**
   * P5-60: error diffusion instead of `max(1, round(x))`. A heavy unit with a small share (a Mender
   * is 95 RBE) would otherwise be rounded UP to one every round and push the round over budget; with
   * diffusion the fraction carries to the next generated round, so 0.3 per round is one every
   * three or four rounds and the slot's RBE matches its share over time. Deterministic (rounds are
   * composed in order by `emit`).
   */
  diffuse?: boolean;
}
/** Carried fraction per diffused slot (see `Slot.diffuse`); reset by `emit`. */
const carry = new Map<Slot, number>();
const camo: ModifierKey[] = ['camo'];
const regen: ModifierKey[] = ['regen'];
const flying: ModifierKey[] = ['flying'];

const SLOTS: readonly Slot[] = [
  // Basic swarm. r11-14 stay Spark..Swarmer only (any single tower type must be able to win).
  { unit: 'spark', from: 11, to: 14, share: 0.05 },
  { unit: 'drone', from: 11, to: 20, share: 0.15 },
  { unit: 'striker', from: 11, to: 30, share: 0.3 },
  { unit: 'racer', from: 11, to: 50, share: 0.3 },
  { unit: 'swarmer', from: 13, to: 60, share: 0.3 },
  // Flying (first r15). Children inherit flying.
  { unit: 'striker', from: 15, to: 29, share: 0.2, mods: flying, lane: 'air', introMin: 6 },
  { unit: 'racer', from: 20, to: 39, share: 0.15, mods: flying, lane: 'air' },
  { unit: 'swarmer', from: 30, to: 54, share: 0.15, mods: flying, lane: 'air' },
  { unit: 'hybrid', from: 45, to: 80, share: 0.12, mods: flying, lane: 'air' },
  { unit: 'prism', from: 56, to: 80, share: 0.12, mods: flying, lane: 'air' },
  // Camo (first r22).
  { unit: 'striker', from: 22, to: 34, share: 0.15, mods: camo, introMin: 8 },
  { unit: 'racer', from: 26, to: 44, share: 0.15, mods: camo },
  { unit: 'swarmer', from: 32, to: 55, share: 0.15, mods: camo },
  { unit: 'hybrid', from: 46, to: 70, share: 0.12, mods: camo },
  { unit: 'prism', from: 60, to: 80, share: 0.12, mods: camo },
  // Void (first r24), Cryo, Plated (first r28), Hybrid, Prism, Bulwark.
  { unit: 'void', from: 24, to: 40, share: 0.25, introMin: 6 },
  { unit: 'cryo', from: 27, to: 45, share: 0.2, introMin: 6 },
  { unit: 'plated', from: 28, to: 55, share: 0.2, introMin: 4 },
  // P4-21: Plated (kinetic-immune) is a smaller share of the late budget; r61/r63 were walls.
  { unit: 'plated', from: 56, to: 80, share: 0.13 },
  { unit: 'hybrid', from: 31, to: 60, share: 0.25, introMin: 4 },
  { unit: 'prism', from: 36, to: 80, share: 0.3, introMin: 3 },
  { unit: 'bulwark', from: 38, to: 80, share: 0.3, introMin: 2 },
  { unit: 'bulwark', from: 55, to: 80, share: 0.15, mods: ['fortified'] },
  // Regen (first r25).
  { unit: 'swarmer', from: 25, to: 49, share: 0.15, mods: regen, introMin: 10 },
  { unit: 'racer', from: 33, to: 50, share: 0.1, mods: regen },
  { unit: 'void', from: 41, to: 60, share: 0.12, mods: regen },
  { unit: 'hybrid', from: 50, to: 80, share: 0.12, mods: regen },
  { unit: 'plated', from: 56, to: 80, share: 0.1, mods: regen },
  { unit: 'prism', from: 62, to: 80, share: 0.12, mods: regen },
  // P5-60: Wave 5 units. Each takes a share of the same budget (RBE-neutral: adding a slot thins
  // the others), so the rounds get harder through the units' mechanics, not through more income.
  // Debuts: Aegis r30 (shield: burst and DPS), Phantom r34 (hand-placed below; blinks: coverage and
  // fire rate), Mender r39 (heals the crowd: focus it), Burrower r42 (underground stretches:
  // coverage along the lane). Hive Queen is a milestone boss at r50 and r70 (HAND / BOSSES).
  { unit: 'aegis', from: 30, to: 80, share: 0.12, introMin: 4, diffuse: true },
  { unit: 'phantom', from: 35, to: 80, share: 0.1, diffuse: true },
  { unit: 'phantom', from: 52, to: 80, share: 0.06, mods: camo, diffuse: true },
  { unit: 'mender', from: 39, to: 80, share: 0.07, introMin: 2, diffuse: true },
  { unit: 'burrower', from: 42, to: 80, share: 0.1, introMin: 3, diffuse: true },
  { unit: 'aegis', from: 64, to: 80, share: 0.08, mods: flying, lane: 'air', diffuse: true },
];

// ── Boss rounds (hand-placed) ────────────────────────────────────────────────────────────
interface BossGroup {
  unit: string;
  count: number;
  mods?: ModifierKey[];
  spacing: number;
  delay: number;
}
const BOSSES: Readonly<Record<number, BossGroup[]>> = {
  40: [{ unit: 'carrier', count: 1, spacing: 1, delay: 4 }],
  44: [{ unit: 'carrier', count: 1, spacing: 1, delay: 4 }],
  48: [{ unit: 'carrier', count: 2, spacing: 10, delay: 4 }],
  52: [{ unit: 'carrier', count: 2, spacing: 10, delay: 4 }],
  55: [{ unit: 'carrier', count: 1, mods: ['fortified'], spacing: 1, delay: 4 }],
  58: [{ unit: 'carrier', count: 3, spacing: 8, delay: 4 }],
  60: [{ unit: 'dreadnought', count: 1, spacing: 1, delay: 6 }],
  // G6 (Colin: several big bosses on screen at once, so one single-target ramp is not enough):
  // the boss groups of r65-r78 keep their units and RBE but arrive together (tighter spacing).
  65: [
    { unit: 'dreadnought', count: 1, spacing: 1, delay: 6 },
    { unit: 'carrier', count: 2, spacing: 4, delay: 9 }, // G6: was 12 s apart from 20 s
  ],
  // P5-60: the Hive Queen joins the two Dreadnoughts (milestone), half-way through the window.
  70: [
    { unit: 'dreadnought', count: 2, spacing: 4, delay: 6 }, // G6: was 20 s apart
    { unit: 'hive-queen', count: 1, spacing: 1, delay: 12 }, // G6: was at 24 s
  ],
  74: [{ unit: 'dreadnought', count: 1, mods: ['fortified'], spacing: 1, delay: 6 }],
  // P5-60: graded boss checks up to the Titan (r70 7.8k, r74 3.9k, r76 5.3k, r78 12.7k boss RBE,
  // r80 16.7k), so a defence short of boss damage finds out with lives and rounds to spare.
  76: [{ unit: 'hive-queen', count: 2, mods: ['fortified'], spacing: 4, delay: 4 }], // G6: was 14
  // r78 is the Titan's core without its shell: four Dreadnoughts close together, the same burst of
  // Carriers the Titan releases when it cracks (the r80 deaths are that cascade leaking, not the
  // shell). A defence that is short loses lives here and still has r79 to spend its cash.
  78: [{ unit: 'dreadnought', count: 4, spacing: 3, delay: 6 }], // G6: was 4 s apart
  80: [{ unit: 'titan', count: 1, spacing: 1, delay: 8 }],
};

// ── Themes and density ───────────────────────────────────────────────────────────────────
type Theme = 'rush' | 'normal' | 'spread' | 'mixed' | 'air' | 'camo' | 'regen';
/** Generated-round theme by round % 10 (hand-authored rounds ignore it). */
const THEME_BY_DIGIT: readonly Theme[] = [
  'mixed', // 0
  'rush', // 1
  'camo', // 2
  'regen', // 3
  'air', // 4
  'mixed', // 5
  'camo', // 6
  'rush', // 7
  'spread', // 8
  'normal', // 9
];
/** Units that are slow/tanky: they get spread files (or, in mixed rounds, one tight pack). */
const TANKY = new Set([
  'void',
  'cryo',
  'hybrid',
  'plated',
  'prism',
  'bulwark',
  // P5-60
  'aegis',
  'mender',
  'burrower',
]);
/** Budget multiplier for the round after a boss round. */
const BREATHER_BUDGET = 0.8;
/** P4-21: budget multiplier for generated camo-theme rounds (r26 was a wall on Rimeholm Hard). */
const CAMO_ROUND_BUDGET = 0.88;
/** Share multiplier for the slots a themed round is about. */
const THEME_DAMP = 0.4;
/** Camo theme rounds use a much smaller boost: only 3 of 9 towers can see camo (G2b delta N1). */
const CAMO_THEME_BOOST = 1.7;
/** P4-21: air and regen theme rounds were walls (r54, r63, r64); gentler boosts and a flying cap. */
const AIR_THEME_BOOST = 2.2;
const REGEN_THEME_BOOST = 2;
const REGEN_SHARE_CAP_EARLY = 0.4;
const REGEN_SHARE_CAP_LATE = 0.36;
/** Cap on the flying share of a generated round's RBE (like camo): before r40, from r40 on. */
const FLYING_SHARE_CAP_EARLY = 0.35;
const FLYING_SHARE_CAP_LATE = 0.4;
/** Cap on the camo share of a generated round's RBE (N1): before r40, from r40 on. */
const CAMO_SHARE_CAP_EARLY = 0.27;
const CAMO_SHARE_CAP_LATE = 0.33;
const CAMO_CAP_ROUND = 40;

interface OutGroup {
  unit: string;
  count: number;
  spacing: number;
  delay: number;
  modifiers: ModifierKey[];
  lane: 'auto' | 'air';
}
const r2 = (n: number): number => Math.round(n * 100) / 100;

const h = (
  unit: string,
  count: number,
  spacing: number,
  delay: number,
  mods: ModifierKey[] = [],
  lane: 'auto' | 'air' = 'auto',
): OutGroup => ({ unit, count, spacing, delay, modifiers: mods, lane });

// ── Frozen rounds 11-14 (must stay byte-identical) ───────────────────────────────────────
const FROZEN: Readonly<Record<number, OutGroup[]>> = {
  11: [
    h('spark', 7, 1.6, 0),
    h('drone', 11, 1.49, 1.47),
    h('striker', 15, 1, 2.95),
    h('racer', 11, 1.23, 4.42),
  ],
  12: [
    h('spark', 8, 1.6, 0),
    h('drone', 12, 1.44, 1.55),
    h('striker', 16, 0.98, 3.1),
    h('racer', 12, 1.18, 4.65),
  ],
  13: [
    h('spark', 6, 1.6, 0),
    h('drone', 9, 1.6, 1.62),
    h('striker', 12, 1.37, 3.25),
    h('racer', 9, 1.6, 4.87),
    h('swarmer', 7, 1.6, 6.5),
  ],
  14: [
    h('spark', 7, 1.6, 0),
    h('drone', 10, 1.6, 1.7),
    h('striker', 13, 1.33, 3.4),
    h('racer', 10, 1.55, 5.1),
    h('swarmer', 8, 1.6, 6.79),
  ],
};

// ── Hand-authored rounds: milestones (15 22 24 25 28 40 60 80) + signature rounds ────────
const FLY: ModifierKey[] = ['flying'];
const CAMO: ModifierKey[] = ['camo'];
const REGEN: ModifierKey[] = ['regen'];
const FORT: ModifierKey[] = ['fortified'];
const HAND: Readonly<Record<number, OutGroup[]>> = {
  // r15 flying debut: ground drip plus a mixed-lane air file.
  15: [
    h('drone', 8, 0.25, 0),
    h('striker', 10, 1, 2, FLY, 'air'),
    h('striker', 12, 0.6, 3),
    h('racer', 8, 1, 8),
    h('swarmer', 6, 1.4, 10),
  ],
  // r17 signature: air swarm, almost all flying, two lanes at once.
  17: [
    h('striker', 14, 0.3, 0, FLY, 'air'),
    h('racer', 12, 0.5, 6, FLY, 'air'),
    h('striker', 10, 0.2, 14),
    h('drone', 14, 0.9, 4),
    h('swarmer', 6, 1.2, 18),
  ],
  // r19 signature: swarmer rush, one tight pack of fast units (splash/chain bait).
  19: [
    h('swarmer', 14, 0.12, 0),
    h('racer', 12, 0.15, 12),
    h('striker', 12, 0.8, 4),
    h('drone', 22, 0.2, 24),
  ],
  // r22 camo debut.
  22: [
    h('striker', 10, 0.9, 0, CAMO),
    h('striker', 14, 0.2, 3),
    h('racer', 12, 0.5, 8),
    h('swarmer', 4, 1.8, 12, CAMO),
    h('racer', 8, 0.8, 3, FLY, 'air'),
    h('swarmer', 8, 1.2, 4),
    h('drone', 20, 0.15, 20),
  ],
  // r24 void debut: a slow Void file among fast rushes.
  24: [
    h('void', 6, 2.2, 0),
    h('swarmer', 20, 0.2, 4),
    h('racer', 15, 0.6, 8),
    h('striker', 8, 1, 12, CAMO),
    h('racer', 8, 0.7, 5, FLY, 'air'),
    h('drone', 10, 0.15, 22),
  ],
  // r25 regen debut.
  25: [
    h('swarmer', 12, 0.9, 0, REGEN),
    h('void', 4, 2, 3),
    h('striker', 15, 0.12, 8),
    h('racer', 14, 0.8, 12),
    h('swarmer', 10, 0.18, 19),
    h('striker', 15, 0.12, 20),
    h('striker', 8, 1, 2, FLY, 'air'),
  ],
  // r27 cryo debut (signature): Cryo in a tight pack, freeze-immune.
  27: [
    h('cryo', 8, 0.3, 0),
    h('swarmer', 20, 0.15, 10),
    h('racer', 16, 0.9, 3),
    h('void', 4, 1.6, 6),
    h('striker', 12, 1, 4, FLY, 'air'),
    h('striker', 24, 0.5, 16, CAMO),
  ],
  // r28 plated debut: kinetic-immune hulks, spread.
  28: [
    h('plated', 4, 2.5, 0),
    h('void', 6, 1.5, 6),
    h('swarmer', 24, 0.15, 16),
    h('racer', 20, 0.4, 4),
    h('cryo', 4, 1.8, 18),
    h('racer', 8, 0.8, 14, CAMO),
  ],
  // r31 hybrid debut (signature): the first Hybrids come in one spread file.
  31: [
    h('hybrid', 6, 2, 0),
    h('swarmer', 28, 0.14, 8),
    h('void', 8, 1.2, 4),
    h('racer', 14, 0.6, 14),
    h('racer', 10, 0.5, 6, FLY, 'air'),
    h('swarmer', 8, 0.9, 20, REGEN),
  ],
  // r34 signature: camo and regen theme, thin and sneaky.
  // P5-60: the Phantom debut (5, spread) replaces a third of the camo Strikers, a Plated and six
  // regen Swarmers (RBE +10%: Phantoms are worth more than their layers).
  34: [
    h('swarmer', 10, 0.7, 0, CAMO),
    h('racer', 14, 0.45, 5, REGEN),
    h('striker', 8, 0.9, 10, CAMO),
    h('phantom', 5, 1.8, 3),
    h('plated', 4, 2.2, 6),
    h('swarmer', 14, 0.2, 22, REGEN),
    h('hybrid', 6, 1.8, 14),
  ],
  // r36 prism debut (signature): few, very tanky, spaced.
  36: [
    h('prism', 3, 2.4, 0),
    h('hybrid', 7, 1.4, 6),
    h('void', 8, 1, 3),
    h('swarmer', 30, 0.13, 16),
    h('plated', 4, 2, 12),
    h('racer', 12, 0.6, 20, FLY, 'air'),
  ],
  // r38 bulwark debut (signature): armored shells with a prism escort.
  38: [
    h('bulwark', 3, 2.4, 0),
    h('prism', 3, 1.8, 8),
    h('hybrid', 6, 0.8, 4),
    h('void', 10, 0.25, 18),
    h('swarmer', 16, 0.3, 10, CAMO),
    h('racer', 14, 0.7, 14, FLY, 'air'),
  ],
  // r40 Carrier.
  40: [
    h('prism', 4, 2.4, 2),
    h('hybrid', 6, 1.6, 10),
    h('swarmer', 15, 0.15, 14),
    h('void', 6, 2.4, 20),
    h('swarmer', 15, 0.15, 44),
    h('carrier', 1, 1, 4),
  ],
  // r45 signature: breather after the r44 boss, camo-heavy but light.
  45: [
    h('swarmer', 20, 0.9, 0, CAMO),
    h('hybrid', 12, 1.6, 4),
    h('racer', 25, 1.2, 8, FLY, 'air'),
    h('plated', 8, 2.2, 10),
    h('void', 12, 1.5, 14, REGEN),
  ],
  // r50 signature: half-century rush, three tight packs.
  // P5-60: the Hive Queen debut leads the rush; the escort is trimmed (one Swarmer pack, the Bulwarks
  // and the regen Voids) so the round stays near its old RBE plus the Queen (her brood pays nothing).
  50: [
    h('swarmer', 30, 0.12, 0),
    h('hive-queen', 1, 1, 6),
    h('prism', 6, 0.35, 18),
    h('hybrid', 14, 0.25, 28),
    h('racer', 24, 0.8, 8, FLY, 'air'),
    h('aegis', 4, 1.5, 34),
    h('swarmer', 20, 0.12, 44),
  ],
  // r56 signature: flying Hybrid/Prism wave across both lanes.
  56: [
    h('hybrid', 14, 0.35, 0, FLY, 'air'),
    h('prism', 4, 2.4, 14, FLY, 'air'),
    h('swarmer', 25, 0.15, 6),
    h('bulwark', 4, 3, 20),
    h('plated', 7, 2.2, 8, REGEN),
    h('swarmer', 25, 0.15, 34),
    h('racer', 30, 0.4, 36, CAMO),
  ],
  // r60 Dreadnought. G6: a Hive Queen walks with it (two big bosses at once); the escort is trimmed
  // (Bulwarks 4 -> 2, Prisms 10 -> 6, Hybrids 14 -> 8, Swarmers 20 -> 10) to pay for part of her.
  60: [
    h('bulwark', 2, 3, 3),
    h('prism', 6, 1.6, 12),
    h('plated', 6, 2.4, 24),
    h('hybrid', 8, 0.2, 36),
    h('swarmer', 10, 0.12, 46),
    h('dreadnought', 1, 1, 6),
    h('hive-queen', 1, 1, 9),
  ],
  // r66 signature: breather after the r65 boss, regen theme, tanky and spaced.
  66: [
    h('plated', 9, 1.6, 0, REGEN),
    h('prism', 10, 1.8, 6, REGEN),
    h('bulwark', 6, 2.4, 12),
    h('hybrid', 14, 0.9, 18, CAMO),
    h('swarmer', 50, 0.4, 4, FLY, 'air'),
  ],
  // r72 signature: fortified Bulwark wall plus a dense camo rush.
  // P5-60: trimmed (Bulwarks 10 -> 8, camo Prisms 30 -> 25, Hybrids 50 -> 42) because the Hard ramp
  // now starts at r64 and r72 gets x1.12 HP / x1.07 speed; untrimmed it became the main Hard death
  // round (22 of 336 runs per loadout in the first p5-final pass).
  72: [
    h('bulwark', 8, 3, 0, FORT),
    h('prism', 25, 0.3, 22, CAMO),
    h('swarmer', 40, 0.12, 8),
    h('hybrid', 42, 0.2, 40),
    h('swarmer', 40, 0.12, 36),
    h('prism', 20, 0.8, 24, FLY, 'air'),
  ],
  // r80 Titan. G6: an escort Dreadnought walks with it (two big bosses at once, five once the
  // Titan cracks); the escort is trimmed (Bulwarks 16 -> 8, Prisms 30 -> 16 and 10 -> 6, Hybrids
  // 30 -> 18 and 20 -> 12, Plated 14 -> 8) to pay for most of it (r80 RBE +4%).
  80: [
    h('bulwark', 8, 2, 2),
    h('prism', 16, 0.3, 16),
    h('hybrid', 18, 0.2, 36),
    h('plated', 8, 1.8, 12),
    h('prism', 6, 1, 40, CAMO),
    h('hybrid', 12, 0.8, 28, FLY, 'air'),
    h('plated', 8, 2, 20, REGEN),
    h('titan', 1, 1, 8),
    h('dreadnought', 1, 1, 11),
  ],
};

// ── Generated composition ────────────────────────────────────────────────────────────────
const bossRounds = (): Set<number> =>
  new Set(
    [
      ...Object.keys(BOSSES),
      ...Object.keys(HAND).filter((r) =>
        HAND[Number(r)]!.some((g) =>
          ['carrier', 'dreadnought', 'titan', 'hive-queen'].includes(g.unit),
        ),
      ),
    ].map(Number),
  );

function themeOf(round: number): Theme {
  if (bossRounds().has(round)) return 'mixed';
  if (bossRounds().has(round - 1)) return 'spread'; // breather
  return THEME_BY_DIGIT[round % 10]!;
}

/** Density (seconds between units) for slot k under a theme: the point of the whole rework. */
function densityOf(theme: Theme, s: Slot, k: number, round: number): number {
  const tanky = TANKY.has(s.unit) || (s.mods?.includes('fortified') ?? false);
  const flying = s.mods?.includes('flying') ?? false;
  switch (theme) {
    case 'rush':
      // P4-21: from r60 the late ease leaves too few units for 0.5 s files; keep one dense rush.
      if (tanky) return round >= 60 ? 0.3 + 0.07 * (k % 5) : 0.5 + 0.1 * (k % 5);
      return 0.12 + 0.04 * (k % 4);
    case 'spread':
      return tanky ? 1.8 + 0.2 * (k % 3) : 1 + 0.15 * (k % 3);
    case 'mixed':
      if (k % 2 === 0) return tanky ? 0.35 : 0.2;
      return tanky ? 1.7 : 0.9;
    case 'air':
      return flying ? 0.2 + 0.05 * (k % 3) : tanky ? 1.2 : 0.6;
    case 'camo':
    case 'regen':
      return tanky ? 1.3 : 0.4 + 0.1 * (k % 4);
    case 'normal':
      return tanky ? 1.1 : 0.5 + 0.1 * (k % 4);
  }
}

function shareMultiplier(theme: Theme, s: Slot): number {
  const flying = s.mods?.includes('flying') ?? false;
  const camoMod = s.mods?.includes('camo') ?? false;
  const regenMod = s.mods?.includes('regen') ?? false;
  if (theme === 'air') return flying ? AIR_THEME_BOOST : THEME_DAMP;
  if (theme === 'camo') return camoMod ? CAMO_THEME_BOOST : THEME_DAMP;
  if (theme === 'regen') return regenMod ? REGEN_THEME_BOOST : THEME_DAMP;
  return 1;
}

function composeRound(round: number): OutGroup[] {
  const frozen = FROZEN[round];
  if (frozen) return frozen.map((g) => ({ ...g, modifiers: [...g.modifiers] }));
  const hand = HAND[round];
  if (hand) return [...hand].sort((a, b) => a.delay - b.delay);

  const boss = BOSSES[round];
  const theme = themeOf(round);
  let total = budget(round);
  if (boss) total *= BOSS_ESCORT_SHARE;
  else if (bossRounds().has(round - 1)) total *= BREATHER_BUDGET;
  else if (theme === 'camo') total *= CAMO_ROUND_BUDGET;
  const active = SLOTS.filter((s) => round >= s.from && round <= s.to);
  const mult = active.map((s) => shareMultiplier(theme, s));
  // A theme with no matching slot active degrades to a plain mixed round.
  const boosted = mult.some(
    (m) => m === AIR_THEME_BOOST || m === CAMO_THEME_BOOST || m === REGEN_THEME_BOOST,
  );
  const eff = boosted ? mult : active.map(() => 1);
  const shareSum = active.reduce((a, s, k) => a + s.share * eff[k]!, 0);
  const win = windowSeconds(round);
  const n = active.length;
  const out: OutGroup[] = [];
  const counts = active.map((s, k) => {
    const fortified = s.mods?.includes('fortified') ?? false;
    const per = rbeOf(s.unit, fortified);
    const exact = (total * s.share * eff[k]!) / shareSum / per;
    let count: number;
    if (s.diffuse) {
      const acc = (carry.get(s) ?? 0) + exact;
      count = Math.floor(acc + 0.5);
      carry.set(s, acc - count);
    } else count = Math.max(1, Math.round(exact));
    if (round === s.from && s.introMin) count = Math.max(count, s.introMin);
    return count;
  });
  // P5-60: a debut's `introMin` must not push a generated round over its budget (r39 was +35% with
  // three Menders on top): the RBE it adds is taken off the other groups. Every earlier debut is a
  // hand-authored round, so this only touches the Wave 5 debuts.
  const forced = active.map((s, k) => {
    if (round !== s.from || !s.introMin) return 0;
    const per = rbeOf(s.unit, s.mods?.includes('fortified') ?? false);
    const natural = Math.round((total * s.share * eff[k]!) / shareSum / per);
    return Math.max(0, counts[k]! - natural) * per;
  });
  const extra = forced.reduce((a, b) => a + b, 0);
  if (extra > 0) {
    const otherRbe = active.reduce(
      (a, s, k) =>
        a +
        (forced[k]! > 0 ? 0 : counts[k]! * rbeOf(s.unit, s.mods?.includes('fortified') ?? false)),
      0,
    );
    const scale = Math.max(0.5, 1 - extra / Math.max(1, otherRbe));
    active.forEach((_, k) => {
      if (forced[k]! === 0) counts[k] = Math.max(1, Math.round(counts[k]! * scale));
    });
  }
  // N1: cap the camo (and, P4-21, flying) share of RBE; the RBE taken off goes to the other groups.
  const rbeOfSlot = (s: Slot): number => rbeOf(s.unit, s.mods?.includes('fortified') ?? false);
  const sumRbe = (pick: (k: number) => boolean): number =>
    active.reduce((a, s, k) => a + (pick(k) ? counts[k]! * rbeOfSlot(s) : 0), 0);
  const capShare = (mod: ModifierKey, early: number, late: number): void => {
    const isMod = active.map((s) => s.mods?.includes(mod) ?? false);
    const cap = round < CAMO_CAP_ROUND ? early : late;
    const modRbe = sumRbe((k) => isMod[k]!);
    const allRbe = sumRbe(() => true);
    if (modRbe > cap * allRbe && modRbe < allRbe) {
      const modScale = (cap * allRbe) / modRbe;
      const otherScale = ((1 - cap) * allRbe) / (allRbe - modRbe);
      active.forEach((s, k) => {
        const floor = round === s.from && s.introMin ? s.introMin : 1;
        counts[k] = Math.max(floor, Math.round(counts[k]! * (isMod[k] ? modScale : otherScale)));
      });
    }
  };
  capShare('camo', CAMO_SHARE_CAP_EARLY, CAMO_SHARE_CAP_LATE);
  capShare('flying', FLYING_SHARE_CAP_EARLY, FLYING_SHARE_CAP_LATE);
  capShare('regen', REGEN_SHARE_CAP_EARLY, REGEN_SHARE_CAP_LATE);
  active.forEach((s, k) => {
    const count = counts[k]!;
    if (count <= 0) return; // a diffused slot with nothing due this round (P5-60)
    // Density decides the spacing; the window only ever tightens it (never stretches it).
    let spacing = Math.min(MAX_SPACING, Math.max(MIN_SPACING, densityOf(theme, s, k, round)));
    if (count > 1)
      spacing = Math.max(MIN_SPACING, Math.min(spacing, (win * WINDOW_FILL) / (count - 1)));
    const dur = (count - 1) * spacing;
    let delay: number;
    if (theme === 'rush') {
      // Two bursts: first half of the slots together at the start, the rest 55% into the window.
      const wave2 = k >= Math.ceil(n / 2);
      delay = wave2 ? win * 0.55 + (k - Math.ceil(n / 2)) * 0.8 : k * 0.8;
    } else {
      delay = n > 1 ? (k / (n - 1)) * Math.max(0, win * WINDOW_FILL - dur) : 0;
    }
    out.push({
      unit: s.unit,
      count,
      spacing: r2(spacing),
      delay: r2(delay),
      modifiers: s.mods ? [...s.mods] : [],
      lane: s.lane ?? 'auto',
    });
  });
  if (boss) {
    for (const b of boss) {
      out.push({
        unit: b.unit,
        count: b.count,
        spacing: b.spacing,
        delay: b.delay,
        modifiers: b.mods ? [...b.mods] : [],
        lane: 'auto',
      });
    }
  }
  // Order: bosses are appended last; groups sorted by delay for readability.
  return out.sort((a, b) => a.delay - b.delay);
}

function roundRbe(groups: OutGroup[]): number {
  return groups.reduce((a, g) => a + g.count * rbeOf(g.unit, g.modifiers.includes('fortified')), 0);
}

function emit(): string {
  carry.clear();
  const lines: string[] = [];
  const table: string[] = [];
  for (let r = 11; r <= 80; r++) {
    const groups = composeRound(r);
    table.push(`r${r} ${roundRbe(groups)}`);
    lines.push(`  {\n    round: ${r},\n    groups: [`);
    for (const g of groups) {
      const parts = [`unit: '${g.unit}'`, `count: ${g.count}`, `spacing: ${g.spacing}`];
      if (g.delay) parts.push(`delay: ${g.delay}`);
      if (g.modifiers.length)
        parts.push(`modifiers: [${g.modifiers.map((m) => `'${m}'`).join(', ')}]`);
      if (g.lane !== 'auto') parts.push(`lane: '${g.lane}'`);
      lines.push(`      { ${parts.join(', ')} },`);
    }
    lines.push('    ],\n  },');
  }
  return `/**
 * Standard rounds 11-80. GENERATED by tools/round-gen.ts (budget curve + slot tables + hand-placed
 * boss rounds); the committed output is the source of truth. Do not hand-edit without also
 * updating or abandoning the generator. Authored RBE per round (derived, see tests/sim/p2-10-*):
 * ${table.join(', ')}.
 */
import type { RoundDefInput } from '../schemas';

export const standardRounds11to80: RoundDefInput[] = [
${lines.join('\n')}
];
`;
}

const outPath = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../src/data/rounds/standard-11-80.ts',
);
writeFileSync(outPath, emit());
