/**
 * P6-00: layout of the selection panel's upgrade path cards for 2 or 3 paths × 4 or 5 tiers.
 * Pure math + text helpers (no Phaser), used by `Hud.renderPath` (fenced `// P6-00` blocks) and
 * meant to be kept by P5-53's HUD rework: call `pathCardRects` for the card boxes, `pipLayout`
 * for the tier pips, `pathCardContent` for what fits, `pathLockText` for the lock label.
 *
 * The side panel is 320 px wide (296 inner), so the paths stay STACKED full-width cards (side by
 * side columns would be ~95 px, too narrow for 22 px text); with 3 paths each card is compact:
 * pips + buy button (44 px tall: a full touch target), the tier name and one stat delta line,
 * no description.
 */
import type { UpgradeSlotVM } from '../port';
import { lockReasonText } from './format';
import { C } from './theme';

/** Accent per path: A cyan, B orange, C violet. */
export const PATH_ACCENTS: readonly number[] = [C.cyan, C.orange, 0xc77dff];

/** Height of the card's top row (pips + buy button); ≥ 44 (MIN_TOUCH_TARGET). */
export const CARD_TOP_H = 44;

export interface PathCardRect {
  path: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** 3 paths: name + one delta line, no description. */
  compact: boolean;
}

/** Stacked card boxes for `n` paths between `top` and `bottom` (gap between cards). */
export function pathCardRects(
  n: number,
  x: number,
  top: number,
  bottom: number,
  w: number,
  gap: number,
): PathCardRect[] {
  const count = Math.max(1, n);
  const h = Math.floor((bottom - top - gap * (count - 1)) / count);
  const out: PathCardRect[] = [];
  for (let i = 0; i < count; i++) {
    out.push({ path: i, x, y: top + i * (h + gap), w, h, compact: count >= 3 });
  }
  return out;
}

/**
 * Pip centres (x offsets from the card's left edge) and radius for `count` tiers, kept left of
 * the buy button (`btnW` + 8 px margin from the right). 4 pips: the pre-P6 27 px spacing, r 9.
 */
export function pipLayout(
  count: number,
  cardW: number,
  btnW: number,
): { xs: number[]; radius: number } {
  const radius = count >= 5 ? 8 : 9;
  const left = 20;
  const room = cardW - btnW - 8 - 6 - radius - left; // last pip must clear the button
  const spacing = Math.min(27, Math.floor(room / Math.max(1, count - 1)));
  const xs: number[] = [];
  for (let i = 0; i < count; i++) xs.push(left + i * spacing);
  return { xs, radius };
}

/** What a card shows: the description only when not compact; delta rows that fit. */
export function pathCardContent(
  slot: UpgradeSlotVM,
  rect: Pick<PathCardRect, 'h' | 'compact'>,
  rowH: number,
): { showDescription: boolean; maxDeltas: number } {
  const deltas = slot.next?.deltas.length ?? 0;
  if (!rect.compact) {
    // G5 F6: a short card (the XP widget costs 56 px) drops the description, then delta rows,
    // instead of letting the stat line sit on the card's border.
    const room = rect.h - 8 - CARD_TOP_H - 4 - rowH - 8 - 2;
    const descMin = rowH - 4;
    if (room - deltas * rowH >= descMin) return { showDescription: true, maxDeltas: deltas };
    return {
      showDescription: false,
      maxDeltas: Math.max(0, Math.min(deltas, Math.floor(room / rowH))),
    };
  }
  // top row + name line + padding; the rest holds delta rows
  const room = rect.h - 8 - CARD_TOP_H - 4 - rowH - 8;
  return {
    showDescription: false,
    maxDeltas: Math.max(0, Math.min(deltas, Math.floor(room / rowH))),
  };
}

/** Lock label for the card's button area (null = buyable). Distinguishes closed vs capped. */
export function pathLockText(slot: UpgradeSlotVM): string | null {
  const next = slot.next;
  if (!next) return null;
  if (next.lockReason === 'pathCapped') {
    return slot.crosspath === 'closed' ? 'Path closed' : 'Capped at T2';
  }
  return lockReasonText(next);
}

/** Pip count of a slot (4 for pre-P6 view models). */
export const slotPipCount = (slot: UpgradeSlotVM): number =>
  slot.maxTier && slot.maxTier > 0 ? slot.maxTier : 4;

/** G5 F6: a card shorter than this shows a one-line tier name (two lines only when roomy). */
export const TWO_LINE_NAME_MIN_H = 190;
export const pathNameLines = (h: number, compact: boolean): 1 | 2 =>
  compact || h < TWO_LINE_NAME_MIN_H ? 1 : 2;
