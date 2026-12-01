/**
 * P8-01: cosmetic tuning of the map-side buff visuals (range rings, ghost icons, link lines,
 * recipient glows, the source highlight). Presentation only: no balance numbers live here.
 */
export const BUFF_VIZ = {
  /** Stroke / tag colour of a buffed range ring (the HUD shows buffed stats in green too). */
  buffTint: 0x7dffa0,
  /** Tag text colour (CSS) of "+N%" and the dark stroke behind it. */
  tagColor: '#7dffa0',
  tagStroke: '#0b1020',
  tagFontPx: 24,
  /** Extra stroke width of a buffed ring. */
  buffedExtraWidth: 1,
  /** Faint dashed ring at the unbuffed range. */
  baseRing: { color: 0xffffff, alpha: 0.55, width: 2, dash: 14, gap: 10 },
  /** Below this many px of difference the ring counts as unbuffed (no tag, no dashed ring). */
  minRangeDeltaPx: 0.5,
  /** Ghost: re-query the preview after moving this far (px) ... */
  requeryMovePx: 4,
  /** ... or once the pointer rested this long (ms) off the queried spot ... */
  requerySettleMs: 120,
  /** ... and at least this often while placing (hero levels, timed ability buffs). */
  requeryRefreshMs: 500,
  icons: {
    /** Badge size in logical px (texture is 2x for crispness). */
    size: 34,
    gap: 4,
    max: 5,
    /** Gap between the ghost art (or its reject label) and the row. */
    margin: 6,
    plateAlpha: 0.55,
    plateColor: 0x0b1020,
  },
  links: {
    alpha: 0.6,
    width: 4,
    /** Dark under-stroke (STYLE-v2 outline colour) so lines read on light maps; off on Low. */
    shadow: 0x141a2b,
    shadowAlpha: 0.3,
    shadowExtra: 3,
    dash: 12,
    gap: 9,
    /** Clear space kept around the tower art at each end of a line. */
    endPad: 30,
    /** Busy maps: never draw more lines than this. */
    max: 24,
  },
  glow: {
    /** Outline glow ring radius over the art radius. */
    pad: 3,
    outerWidth: 9,
    outerAlpha: 0.28,
    innerWidth: 3,
    innerAlpha: 0.9,
  },
  /**
   * G8 F6: neutral "in range" outline (a support tower with no aura yet: a T0 Radar ghost or a
   * placed one), deliberately unlike the solid "would buff" glow: thin, dashed, white, faint.
   */
  inRange: {
    color: 0xffffff,
    alpha: 0.85,
    width: 3,
    pad: 5,
    dash: 9,
    gap: 7,
    /** Dark under-stroke so the dashes read on sand / snow maps; off on Low. */
    shadow: 0x141a2b,
    shadowAlpha: 0.35,
    shadowExtra: 3,
  },
  highlight: {
    pad: 7,
    width: 4,
    /** Pulse: radius swing (px), rate (rad/s) and alpha range. */
    swing: 4,
    rate: 7,
    alphaMin: 0.45,
    alphaMax: 1,
  },
} as const;
