/**
 * Draft generator for standard rounds 11-80 -> src/data/rounds/standard-11-80.ts.
 *
 * Run: `npx tsx tools/round-gen.ts` (or `node tools/round-gen.ts` on Node >= 22.18).
 * Deterministic (no RNG). Rounds come from an RBE budget curve split across "slots" (unit +
 * modifiers + active round range + budget share), plus hand-placed boss rounds. The output file
 * is committed and is the source of truth; hand-tune milestone rounds by editing the tables
 * below and regenerating (or edit the output directly and stop using the generator).
 * Rounds 1-10 are hand-authored in src/data/rounds/standard.ts and are not touched here.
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

function budget(round: number): number {
  let seg = CURVE[0]!;
  for (const s of CURVE) if (round >= s[0]) seg = s;
  return seg[1] * Math.pow(seg[2], round - seg[0]);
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
const MAX_SPACING = 1.6;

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
}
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
  { unit: 'plated', from: 28, to: 80, share: 0.2, introMin: 4 },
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
  65: [
    { unit: 'dreadnought', count: 1, spacing: 1, delay: 6 },
    { unit: 'carrier', count: 2, spacing: 12, delay: 20 },
  ],
  70: [{ unit: 'dreadnought', count: 2, spacing: 20, delay: 6 }],
  74: [{ unit: 'dreadnought', count: 1, mods: ['fortified'], spacing: 1, delay: 6 }],
  78: [
    { unit: 'dreadnought', count: 2, spacing: 20, delay: 6 },
    { unit: 'carrier', count: 2, mods: ['fortified'], spacing: 10, delay: 30 },
  ],
  80: [{ unit: 'titan', count: 1, spacing: 1, delay: 8 }],
};

// ── Composition ──────────────────────────────────────────────────────────────────────────
interface OutGroup {
  unit: string;
  count: number;
  spacing: number;
  delay: number;
  modifiers: ModifierKey[];
  lane: 'auto' | 'air';
}
const r2 = (n: number): number => Math.round(n * 100) / 100;

function composeRound(round: number): OutGroup[] {
  const boss = BOSSES[round];
  let total = budget(round);
  if (boss) total *= BOSS_ESCORT_SHARE;
  const active = SLOTS.filter((s) => round >= s.from && round <= s.to);
  const shareSum = active.reduce((a, s) => a + s.share, 0);
  const win = windowSeconds(round);
  const out: OutGroup[] = [];
  active.forEach((s, k) => {
    const fortified = s.mods?.includes('fortified') ?? false;
    const per = rbeOf(s.unit, fortified);
    let count = Math.max(1, Math.round((total * s.share) / shareSum / per));
    if (round === s.from && s.introMin) count = Math.max(count, s.introMin);
    const delay = r2(Math.min(k * 0.07, 0.45) * win);
    const spacing = r2(Math.min(MAX_SPACING, Math.max(MIN_SPACING, (win * 0.85 - delay) / count)));
    out.push({
      unit: s.unit,
      count,
      spacing,
      delay,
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
