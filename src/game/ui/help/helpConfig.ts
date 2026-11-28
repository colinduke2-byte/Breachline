/** Help panel layout (logical 1600x900 px). Presentation only; all copy is in helpContent.ts. */
export const HELP_UI = {
  depth: 1450,
  dimColor: 0x05070d,
  dimAlpha: 0.8,
  panel: { x: 120, y: 40, w: 1360, h: 820 },
  padX: 48,
  /** Title row, page-title row and footer heights. */
  titleY: 40,
  pageTitleY: 108,
  contentTop: 150,
  footerH: 96,
  /** Every button is at least this tall (PLAN 1.12: >= 44 px). */
  buttonH: 68,
  navW: 220,
  closeW: 300,
  fontBody: 26,
  fontHeading: 30,
  fontSmall: 22,
  /** Each page keeps at least this fraction of the content area free; the panel scales it down to fit. */
  fitSlack: 0.1,
  minScale: 0.6,
  scaleStep: 0.05,
  blockGap: 16,
  itemGap: 8,
  bulletIndent: 30,
  card: { pad: 20, gap: 24 },
  table: { nameW: 260, rowH: 60, iconSize: 44, headH: 64 },
  /** Scroll: wheel pixels per notch (as reported) are used as-is; drag moves 1:1. */
  scrollBarW: 8,
} as const;
