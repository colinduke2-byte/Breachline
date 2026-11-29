/** Loadout screen layout and limits (logical 1600x900). Presentation only; every control >= 44 px. */
export const LOADOUT_UI = {
  title: { y: 50 },
  /** Hard cap on how many of ONE Support Drop can be brought (also capped by owned and maxPerMatch). */
  maxPerDrop: 3,
  heroCard: { w: 360, h: 330, gap: 28, y: 120, portrait: 150 },
  /** P5-53: the hero row shrinks its cards to fit this width (3+ heroes plus "No hero"). */
  heroRow: { maxW: 1500, minCardW: 200, minGap: 12 },
  dropRow: { x: 150, w: 1300, h: 92, gap: 12, firstY: 520, icon: 56 },
  stepBtn: { w: 64, h: 64 },
  back: { x: 150, y: 806, w: 240, h: 76 },
  start: { w: 380, h: 88, y: 800 },
  challengeList: { x: 110, y: 96, w: 1380, rowH: 118, gap: 14, maxRows: 5 },
} as const;
