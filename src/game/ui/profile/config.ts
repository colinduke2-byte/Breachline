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

/** P5-67: medal board layout and tier colours (palette.json: layers.bronze/grey/yellow, outline). */
export const MEDAL_BOARD_UI = {
  maps: {
    x: 50,
    y: 110,
    w: 920,
    h: 670,
    headY: 168,
    firstY: 200,
    maxRowH: 64,
    nameX: 74,
    slotsX: 430,
  },
  modes: { x: 990, y: 110, w: 560, h: 670, firstY: 160, cardH: 150 },
  slotW: 120,
  slotIcon: 48,
  modeIcon: 84,
  tierColor: { bronze: 0xb97a3b, silver: 0xc8d2de, gold: 0xf5c518, black: 0x0e1118 },
  toggle: { x: 310, y: 806, w: 240, h: 76 },
} as const;
