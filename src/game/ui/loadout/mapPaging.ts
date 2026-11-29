/** P5-53: map card paging and text fitting for the MapSelect screen. Pure (no Phaser). */

export const MAP_PAGING = {
  /** Cards per page (one row). */
  perPage: 3,
  /** Pager buttons beside the title (each >= 44 px). */
  btn: { w: 84, h: 56, y: 22, margin: 30 },
} as const;

export function mapPageCount(total: number, perPage: number = MAP_PAGING.perPage): number {
  return Math.max(1, Math.ceil(total / perPage));
}

export function clampPage(page: number, pages: number): number {
  return Math.min(pages - 1, Math.max(0, Math.floor(Number.isFinite(page) ? page : 0)));
}

/** The page that shows item `index` (0 when it is not found). */
export function pageOfIndex(index: number, perPage: number = MAP_PAGING.perPage): number {
  return index < 0 ? 0 : Math.floor(index / perPage);
}

/** Slice of `items` on `page`. */
export function pageSlice<T>(items: readonly T[], page: number, perPage = MAP_PAGING.perPage): T[] {
  const p = clampPage(page, mapPageCount(items.length, perPage));
  return items.slice(p * perPage, (p + 1) * perPage);
}

/**
 * Horizontal scale (<= 1) that makes a text of `width` fit inside `maxWidth`. Measured after
 * layout, so a wider fallback font shrinks the text instead of overflowing its button.
 */
export function fitScale(width: number, maxWidth: number): number {
  if (!(width > 0) || width <= maxWidth) return 1;
  return Math.max(0.1, maxWidth / width);
}

/** Tier badge text for a map tier id (unknown ids are shown upper-cased). */
export function tierLabel(tier: string): string {
  return tier.toUpperCase();
}
