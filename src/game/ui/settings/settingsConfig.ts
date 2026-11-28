/** Settings panel layout constants (logical 1600x900 px). Presentation only. */
export const SETTINGS_UI = {
  panel: { w: 640, h: 800 },
  /** Panel is centred on the play area (1280 wide). */
  centerX: 640,
  centerY: 450,
  /** Rows under the Close button in the pause panel (P3-22): Restart + Quit, then Quit without saving. */
  extraRows: 2,
  depth: 1400,
  padX: 40,
  rowH: 64,
  firstRowY: 92,
  trackW: 250,
  trackH: 16,
  handleR: 18,
  /** Volume slider snap. */
  volumeStep: 0.05,
  /** Every control is at least this tall (PLAN §1.12: >= 44 px). */
  minTouch: 56,
  buttonH: 64,
  /** P4-25: width of the right-hand button in an action row (How to play, Replay tutorial). */
  actionW: 180,
  dimColor: 0x05070d,
  dimAlpha: 0.75,
} as const;
