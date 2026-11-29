/** Stats scene layout (logical 1600x900). Presentation only; every control >= 44 px. */
export const STATS_UI = {
  title: { y: 50 },
  left: { x: 50, w: 440, y: 110, h: 670, rowH: 40, firstY: 176 },
  mid: { x: 510, w: 540, rowH: 52, firstY: 170, maxRows: 10, bar: { x: 250, w: 250, h: 18 } },
  right: { x: 1070, w: 480, firstY: 200, rowH: 88, colW: 96, nameW: 150 },
  crateBtn: { x: 74, y: 700, w: 392, h: 64 },
  back: { x: 50, y: 806, w: 240, h: 76 },
  iconSize: 40,
  minTouch: 44,
} as const;
