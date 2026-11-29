/** Pure formatting helpers for the HUD. No Phaser, no DOM (unit-tested in tests/ui). */
import type {
  DamageTypeVM,
  HeroPanelVM,
  ShopItemVM,
  StatDeltaVM,
  TargetingModeVM,
  UpgradeSlotVM,
} from '../port';

/**
 * The mode after `current` in the tower's allowed `modes` (wrapping). A `current` that is not in
 * the list (or an empty list) yields the first allowed mode (or `current` when there is none).
 */
export function nextTargetingMode(
  modes: readonly TargetingModeVM[],
  current: TargetingModeVM,
): TargetingModeVM {
  if (modes.length === 0) return current;
  const i = modes.indexOf(current);
  return modes[(i + 1) % modes.length] as TargetingModeVM;
}

/** `1234` → `$1,234`. Negative and fractional values are clamped/floored (cash is whole dollars). */
export function formatCash(n: number): string {
  const v = Math.floor(Number.isFinite(n) ? n : 0);
  const sign = v < 0 ? '-' : '';
  return `${sign}$${groupThousands(Math.abs(v))}`;
}

/** Compact variant for tight spots (`$12.5K`, `$3.2M`); below 10,000 it matches `formatCash`. */
export function formatCashCompact(n: number): string {
  const v = Math.floor(Number.isFinite(n) ? n : 0);
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs < 10_000) return formatCash(v);
  if (abs < 1_000_000) return `${sign}$${trim(abs / 1000, 1)}K`;
  return `${sign}$${trim(abs / 1_000_000, 1)}M`;
}

export function formatCount(n: number): string {
  return groupThousands(Math.max(0, Math.floor(Number.isFinite(n) ? n : 0)));
}

function groupThousands(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Round to `digits` decimals and drop trailing zeros (`0.80` → `0.8`, `3.00` → `3`). */
function trim(v: number, digits: number): string {
  return String(Number(v.toFixed(digits)));
}

export function formatRound(round: number, finalRound: number): string {
  // Hotfix 1.0.1 (F3): in Freeplay (past the final round) show just the round number.
  if (round > finalRound) return `${round}`;
  return `${round}/${finalRound}`;
}

/** Seconds keep 2 decimals (`0.95s`), pixels and counts are whole unless fractional. */
export function formatStatValue(value: number, unit: StatDeltaVM['unit']): string {
  switch (unit) {
    case 's':
      return `${Number(value.toFixed(2))}s`;
    case 'px':
      return `${Math.round(value)}`;
    // P2-02 (G1 F6): money and percentages
    case '$':
      return `$${Number.isInteger(value) ? value : Number(value.toFixed(2))}`;
    case '%':
      return `${Number(value.toFixed(1))}%`;
    default:
      return Number.isInteger(value) ? `${value}` : `${Number(value.toFixed(2))}`;
  }
}

/** `0.95s → 0.76s` */
export function formatDelta(d: StatDeltaVM): string {
  return `${formatStatValue(d.from, d.unit)} → ${formatStatValue(d.to, d.unit)}`;
}

export type DeltaTone = 'good' | 'bad' | 'neutral';

/** Green when the change is an improvement, red when it is a downgrade, neutral when unchanged. */
export function deltaTone(d: StatDeltaVM): DeltaTone {
  if (d.to === d.from) return 'neutral';
  const increased = d.to > d.from;
  return increased === d.higherIsBetter ? 'good' : 'bad';
}

export const TONE_COLORS: Record<DeltaTone, string> = {
  good: '#4dff88',
  bad: '#ff5d5d',
  neutral: '#e8eef7',
};

type NextUpgrade = NonNullable<UpgradeSlotVM['next']>;

/** Short text for an upgrade card's lock state, or null when purchasable. */
export function lockReasonText(next: NextUpgrade): string | null {
  switch (next.lockReason) {
    case null:
      return null;
    case 'pathCapped':
      return 'Path capped';
    case 'maxed':
      return 'Maxed';
    case 'needsXp':
      return next.lockDetail ?? 'Needs XP';
    case 'locked':
      return next.lockDetail ?? 'Locked';
  }
}

/** Pip fill states for a path column (always 4 entries). */
export function pipStates(owned: number, total = 4): boolean[] {
  const out: boolean[] = [];
  for (let i = 0; i < total; i++) out.push(i < owned);
  return out;
}

/** Next speed in the 1→2→3→1 cycle, for the Start/FF glyph. */
export function speedGlyph(speed: 1 | 2 | 3): string {
  return '▶'.repeat(speed);
}

export function formatPercent01(v: number): string {
  return `${Math.round(Math.min(1, Math.max(0, v)) * 100)}%`;
}

const DAMAGE_LABELS: Record<DamageTypeVM, string> = {
  kinetic: 'Kinetic',
  blast: 'Blast',
  cryo: 'Cryo',
  energy: 'Energy',
  none: 'Support',
};

export function damageTypeLabel(type: DamageTypeVM): string {
  return DAMAGE_LABELS[type];
}

/** Equal gap between badges so a row of widths fills `total` (never negative). */
export function spreadBadgeGap(widths: readonly number[], total: number): number {
  if (widths.length < 2) return 0;
  const used = widths.reduce((a, b) => a + b, 0);
  return Math.max(0, (total - used) / (widths.length - 1));
}

// ---------------------------------------------------------------- P3-33: hero, drops, challenge

/** Shop cards in display order: the hero card first (PLAN §1.12), the rest in port order. */
export function shopDisplayOrder(shop: readonly ShopItemVM[]): ShopItemVM[] {
  return [...shop.filter((s) => s.isHero), ...shop.filter((s) => !s.isHero)];
}

/** XP bar caption: "450 / 600 XP" inside a level, "MAX" at the top level. */
export function heroXpText(h: Pick<HeroPanelVM, 'xp' | 'nextLevelXp'>): string {
  return h.nextLevelXp === null ? 'MAX' : `${formatCount(h.xp)} / ${formatCount(h.nextLevelXp)} XP`;
}

/** Support Drop count badge: "x2". */
export function dropCountLabel(left: number): string {
  return `x${Math.max(0, Math.floor(left))}`;
}

/** Banner is big while `now` is inside `[shownAt, shownAt + ms)`. */
export function bannerExpanded(now: number, shownAt: number, ms: number): boolean {
  return now >= shownAt && now < shownAt + ms;
}

export interface ShopRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ShopGeometry {
  x: number;
  y: number;
  innerW: number;
  midBottom: number;
  cardW: number;
  cardH: number;
  gap: number;
  heroH: number;
}

/**
 * G3 F5: card rectangles for `order` (hero first). The hero card is a full-width row; the rest
 * sit in a 3-column grid below it. Rows shrink so the grid never passes `midBottom`.
 */
export function shopCardRects(order: readonly ShopItemVM[], g: ShopGeometry): ShopRect[] {
  const out: ShopRect[] = [];
  const heroes = order.filter((s) => s.isHero).length;
  const top = g.y + heroes * (g.heroH + g.gap);
  const rest = order.length - heroes;
  const rows = Math.max(1, Math.ceil(rest / 3));
  const fit = Math.floor((g.midBottom - top - (rows - 1) * g.gap) / rows);
  const h = Math.min(g.cardH, fit);
  let hi = 0;
  let ri = 0;
  for (const item of order) {
    if (item.isHero) {
      out.push({ x: g.x, y: g.y + hi * (g.heroH + g.gap), w: g.innerW, h: g.heroH });
      hi++;
    } else {
      out.push({
        x: g.x + (ri % 3) * (g.cardW + g.gap),
        y: top + Math.floor(ri / 3) * (h + g.gap),
        w: g.cardW,
        h,
      });
      ri++;
    }
  }
  return out;
}
