/** Bestiary layout (logical 1600x900). Presentation only; every control >= 44 px. */
export const BESTIARY_UI = {
  title: { y: 50 },
  tabs: { x: 50, y: 110, w: 200, h: 56, gap: 14 },
  grid: { x: 50, y: 184, w: 760, h: 596, cols: 6, tile: 108, gap: 14, pad: 16 },
  pager: { y: 722, w: 120, h: 52 },
  detail: { x: 830, y: 110, w: 720, h: 670 },
  back: { x: 50, y: 806, w: 240, h: 76 },
  minTouch: 44,
} as const;

/** Tiles per page = cols x the 4 rows that fit above the pager (see the layout test). */
export const BESTIARY_PAGE_SIZE = 24;
