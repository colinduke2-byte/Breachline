/** Presentation constants for the Labs scene (logical 1600x900). Not balance data. */
export const LABS_UI = {
  backBtn: { x: 30, y: 20, w: 190, h: 72 },
  /** The grid of Lab cards. */
  grid: { x: 40, y: 150, cols: 3, cardW: 336, cardH: 160, gap: 21 },
  /** Detail panel on the right. */
  detail: { x: 1120, y: 108, w: 450, h: 772 },
  buyBtn: { h: 76 },
  pipSize: 22,
  minTouch: 44,
} as const;
