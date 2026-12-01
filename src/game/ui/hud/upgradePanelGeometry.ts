/**
 * Path-card geometry for the upgrade panel. Pure and data-free, so Playwright specs can import it
 * without pulling in content JSON (CI e2e loads spec imports in Node; see the G7 integration fix).
 */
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
