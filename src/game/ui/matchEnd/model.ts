/**
 * Match-end screen model (P3-20): pure functions turning a `MatchEndSummary` into the rows the
 * panel draws. No Phaser, so the text and the XP-bar animation plan are unit-tested.
 */
import { GAME_HEIGHT, PLAY_AREA } from '../../layout';
import { PROGRESSION, xpForLevel, type MatchEndSummary } from '../../../meta/progression';
import type { WithAchievements } from '../../../meta/achievements'; // P5-66
import { unlockLine } from '../achievements/view'; // P5-66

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

export function pathLetter(path: 0 | 1 | 2): string {
  return path === 0 ? 'A' : path === 1 ? 'B' : 'C'; // P6-00: path C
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
  /** P5-66: "Achievement unlocked: <name>" lines (all of them; the plan caps what is drawn). */
  achievements: string[];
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
      achievements: [],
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
    achievements: ((sum as MatchEndSummary & WithAchievements).achievements ?? []).map((a) =>
      unlockLine(a.name),
    ),
  };
}

/** P5-66: achievement lines drawn on the panel before "+N more". */
export const MAX_ACHIEVEMENT_LINES = 2;
export const achievementRowsShown = (n: number): number =>
  Math.min(n, MAX_ACHIEVEMENT_LINES) + (n > MAX_ACHIEVEMENT_LINES ? 1 : 0);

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
  /** Tier lines shown before "+N more" (two columns share the row with the unlocks). */
  maxTierLines: 2,
  /** Smallest unlock card width and the gaps/columns of the unlock + tier row. */
  unlockMinW: 110,
  unlockGap: 14,
  colGap: 24,
  unlockColW: 440,
  /** Screen margin kept free around the panel and the scale floor. */
  margin: 12,
  minScale: 0.6,
  /** XP bar fill: base ms plus ms per level-up. */
  animBaseMs: 1100,
  animPerLevelMs: 500,
} as const;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MatchEndPlan {
  /** Scale applied to the whole body around (cx, viewH / 2); 1 when the content fits. */
  k: number;
  /** Nominal (unscaled) panel top and height; the panel is centered on (cx, viewH / 2). */
  top: number;
  h: number;
  sideBySide: boolean;
  /** Unlock cards drawn and their width (the rest is a "+N more" note). */
  unlockShown: number;
  unlockW: number;
  unlockCols: number;
  /** P5-66: height of the unlock/tier row (the achievement lines start below it) and of the lines. */
  bottomH: number;
  achH: number;
  /** Final on-screen rects (scale applied). */
  panel: Rect;
  buttons: Rect[];
  /** Nominal button rects (the panel draws these inside the scaled body). */
  buttonsNominal: Rect[];
}

/** How many unlock cards fit a column of width `colW`, and their width (>= unlockMinW). */
export function unlockFit(count: number, colW: number): { shown: number; cw: number } {
  const L = MATCH_END_LAYOUT;
  const maxShown = Math.max(1, Math.floor((colW + L.unlockGap) / (L.unlockMinW + L.unlockGap)));
  const shown = Math.min(count, maxShown);
  const cw = Math.min(
    L.unlockW,
    Math.max(L.unlockMinW, Math.floor((colW - L.unlockGap * (shown - 1)) / Math.max(1, shown))),
  );
  return { shown, cw };
}

/**
 * Sizes the match-end panel for `rows` (pure, so the worst case is unit-tested): unlocks and tier
 * lines share one row of two columns, tier lines are capped, and if the content still exceeds the
 * viewport the whole body scales down (floor `minScale`). The button row is pinned to the panel
 * bottom, so it can never be pushed off.
 */
export function planMatchEnd(
  rows: MatchEndRows | null,
  buttonCount: number,
  cx = PLAY_AREA.w / 2,
  viewH = GAME_HEIGHT,
): MatchEndPlan {
  const L = MATCH_END_LAYOUT;
  const showTiles = rows?.awarded === true;
  const nUnlocks = rows?.unlocks.length ?? 0;
  const nTiers = rows?.tiers.length ?? 0;
  const tierRows = Math.min(nTiers, L.maxTierLines) + (nTiers > L.maxTierLines ? 1 : 0);
  const sideBySide = nUnlocks > 0 && tierRows > 0;
  const inner = L.panelW - L.pad * 2;
  const unlockColW = sideBySide ? L.unlockColW : inner;
  const fit = unlockFit(nUnlocks, unlockColW);
  const unlocksH = nUnlocks > 0 ? 34 + L.unlockH + 16 : 0;
  const tiersH = tierRows > 0 ? 40 + tierRows * 34 : 0;
  const bottomH = sideBySide ? Math.max(unlocksH, tiersH) : unlocksH + tiersH;
  const achRows = showTiles ? achievementRowsShown(rows?.achievements.length ?? 0) : 0;
  const achH = achRows > 0 ? 12 + achRows * 34 : 0;
  const noticeH = rows && !rows.awarded ? 70 : 0;
  const h =
    L.pad +
    128 +
    50 +
    noticeH +
    (showTiles ? 132 + L.tileH + 20 : 0) +
    bottomH +
    achH +
    (L.buttonH + 24) +
    L.pad -
    8;
  const top = viewH / 2 - h / 2;
  const k = Math.min(1, Math.max(L.minScale, (viewH - L.margin * 2) / h));
  const cy = viewH / 2;
  const fin = (r: Rect): Rect => ({
    x: cx + (r.x - cx) * k,
    y: cy + (r.y - cy) * k,
    w: r.w * k,
    h: r.h * k,
  });
  const bw = buttonCount === 3 ? 310 : 300;
  const gap = 14;
  const total = buttonCount * bw + (buttonCount - 1) * gap;
  const by = top + h - L.pad - L.buttonH + 8;
  const buttonsNominal: Rect[] = Array.from({ length: buttonCount }, (_, i) => ({
    x: cx - total / 2 + i * (bw + gap),
    y: by,
    w: bw,
    h: L.buttonH,
  }));
  return {
    k,
    top,
    h,
    sideBySide,
    unlockShown: fit.shown,
    unlockW: fit.cw,
    unlockCols: unlockColW,
    bottomH,
    achH,
    panel: fin({ x: cx - L.panelW / 2, y: top, w: L.panelW, h }),
    buttons: buttonsNominal.map(fin),
    buttonsNominal,
  };
}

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
