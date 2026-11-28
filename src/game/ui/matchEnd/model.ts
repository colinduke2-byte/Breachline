/**
 * Match-end screen model (P3-20): pure functions turning a `MatchEndSummary` into the rows the
 * panel draws. No Phaser, so the text and the XP-bar animation plan are unit-tested.
 */
import { PROGRESSION, xpForLevel, type MatchEndSummary } from '../../../meta/progression';

/** One stretch of the XP bar inside a single level, fractions 0..1. */
export interface XpSegment {
  level: number;
  from: number;
  to: number;
  /** XP label shown while this segment plays, e.g. "120 / 300 XP" (end of the segment). */
  endLabel: string;
}

function fraction(xp: number, level: number): { f: number; into: number; span: number | null } {
  const base = xpForLevel(level, PROGRESSION);
  if (level >= PROGRESSION.maxLevel) return { f: 1, into: xp - base, span: null };
  const span = xpForLevel(level + 1, PROGRESSION) - base;
  return { f: span > 0 ? Math.min(1, Math.max(0, (xp - base) / span)) : 1, into: xp - base, span };
}

/**
 * The bar's animation plan from the old XP to the new: one segment per level touched. A level-up
 * fills a segment to 1, the next starts from 0. A max-level bar is full and has no span.
 */
export function xpBarSegments(sum: MatchEndSummary): XpSegment[] {
  const { before, after, levelBefore, levelAfter } = sum.xp;
  const out: XpSegment[] = [];
  for (let level = levelBefore; level <= levelAfter; level++) {
    const start = level === levelBefore ? fraction(before, level).f : 0;
    const end = fraction(level === levelAfter ? after : xpForLevel(level + 1, PROGRESSION), level);
    const last = level === levelAfter;
    const span = end.span;
    out.push({
      level,
      from: start,
      to: last ? end.f : 1,
      endLabel: span === null ? 'MAX' : last ? `${end.into} / ${span} XP` : `${span} / ${span} XP`,
    });
  }
  return out;
}

export function medalLabel(kind: string): string {
  return `${kind.charAt(0).toUpperCase()}${kind.slice(1)} medal`;
}

export function pathLetter(path: 0 | 1): string {
  return path === 0 ? 'A' : 'B';
}

export interface TierLine {
  tower: string;
  text: string;
}

/** "Pulse Turret: Path A T3 Overclock". One line per newly opened tier, content order. */
export function tierLines(sum: MatchEndSummary): TierLine[] {
  const out: TierLine[] = [];
  for (const t of sum.towers)
    for (const u of t.tiersUnlocked)
      out.push({
        tower: t.name,
        text: `${t.name}: Path ${pathLetter(u.path)} T${u.tier} ${u.name}`,
      });
  return out;
}

export interface MatchEndRows {
  /** False for Sandbox and for already-paid replays: only `notice` is shown. */
  awarded: boolean;
  /** P4-11: the final round was replayed from a save that outlived its award. */
  alreadyPaid: boolean;
  notice: string | null;
  xpGained: string;
  levelUp: string | null;
  research: string | null;
  shards: { main: string; sub: string | null; balance: string };
  medal: { icon: string; label: string; isNew: boolean } | null;
  unlocks: { kind: 'tower' | 'hero'; id: string; name: string; level: number }[];
  tiers: TierLine[];
}

export const ALREADY_PAID_NOTICE = 'Rewards already received';

export function matchEndRows(sum: MatchEndSummary): MatchEndRows {
  if (!sum.awarded) {
    return {
      awarded: false,
      alreadyPaid: sum.alreadyPaid === true,
      notice: sum.alreadyPaid === true ? ALREADY_PAID_NOTICE : 'Sandbox: no rewards',
      xpGained: '',
      levelUp: null,
      research: null,
      shards: { main: '', sub: null, balance: '' },
      medal: null,
      unlocks: [],
      tiers: [],
    };
  }
  const last = sum.levelUps[sum.levelUps.length - 1];
  return {
    awarded: true,
    alreadyPaid: false,
    notice: null,
    xpGained: `+${sum.xp.gained} XP`,
    levelUp: last === undefined ? null : `LEVEL UP! Level ${last}`,
    research:
      sum.researchPointsGained > 0
        ? `+${sum.researchPointsGained} research point${sum.researchPointsGained === 1 ? '' : 's'}`
        : null,
    shards: {
      main: `+${sum.shards.total} Shards`,
      sub: sum.shards.firstWinBonus > 0 ? `First-win bonus +${sum.shards.firstWinBonus}` : null,
      balance: `Balance ${sum.shards.balance}`,
    },
    medal: sum.medal
      ? {
          icon: `medal-${sum.medal.kind}`,
          label: medalLabel(sum.medal.kind),
          isNew: sum.medal.isNew,
        }
      : null,
    unlocks: sum.unlocks.map((u) => ({ kind: u.kind, id: u.id, name: u.name, level: u.level })),
    tiers: tierLines(sum),
  };
}

/** Where the bar is at overall progress t (0..1): segments share time equally. */
export function locate(segs: readonly XpSegment[], t: number): { seg: XpSegment; frac: number } {
  const n = segs.length;
  const clamped = Math.min(1, Math.max(0, t));
  const i = Math.min(n - 1, Math.floor(clamped * n));
  const seg = segs[i]!;
  const local = clamped >= 1 ? 1 : clamped * n - i;
  return { seg, frac: seg.from + (seg.to - seg.from) * local };
}

/** Layout in logical px (presentation only). Every button is >= 44 px tall. */
export const MATCH_END_LAYOUT = {
  panelW: 1040,
  pad: 36,
  buttonH: 68,
  tileH: 112,
  unlockW: 200,
  unlockH: 128,
  maxTierLines: 3,
  /** XP bar fill: base ms plus ms per level-up. */
  animBaseMs: 1100,
  animPerLevelMs: 500,
} as const;

/** P4-11: the "Replace your saved match?" dialog (pure text and sizes; drawn by ReplaceConfirm). */
export const REPLACE_CONFIRM = {
  title: 'Replace your saved match?',
  replace: 'Replace',
  cancel: 'Cancel',
  panelW: 760,
  panelH: 340,
  buttonW: 300,
  buttonH: 76,
} as const;

/** "Dustfall Mine, Round 7" from the save's label. */
export function replaceConfirmText(label: { mapName: string; round: number }): string {
  return `${label.mapName}, Round ${label.round}`;
}
