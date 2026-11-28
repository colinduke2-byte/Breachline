/** Profile scene layout (logical 1600x900). Presentation only; every control >= 44 px. */
export const PROFILE_UI = {
  title: { y: 50 },
  left: { x: 50, w: 440 },
  mid: { x: 510, w: 600, rowH: 62, firstY: 150 },
  right: { x: 1130, w: 420, rowH: 150, firstY: 150 },
  bar: { h: 26 },
  gateBar: { w: 120, h: 14 },
  buyBtn: { w: 110, h: 52 },
  back: { x: 50, y: 806, w: 240, h: 76 },
  iconSize: 48,
  minTouch: 44,
} as const;
