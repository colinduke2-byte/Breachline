/** Settings panel layout constants (logical 1600x900 px). Presentation only. */
export const SETTINGS_UI = {
  panel: { w: 640, h: 840 },
  /** Panel is centred on the play area (1280 wide). */
  centerX: 640,
  centerY: 450,
  /** Rows under the Close button in the pause panel (P3-22): Restart + Quit, then Quit without saving. */
  extraRows: 2,
  depth: 1400,
  padX: 40,
  rowH: 64,
  /** Row index of "How to play" (Music, SFX, Graphics, Auto-start, Unlock all, Reduce motion first). */
  actionRowIndex: 6,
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

/** P5-30: the Graphics choices, left to right (Auto is the default, see AUTO_GRAPHICS). */
export const GRAPHICS_OPTIONS = ['auto', 'low', 'high'] as const;
export const GRAPHICS_LABELS: Record<(typeof GRAPHICS_OPTIONS)[number], string> = {
  auto: 'Auto',
  low: 'Low',
  high: 'High',
};

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SettingsButtonRects {
  /** Close (menu) / Resume (pause). */
  primary: Rect;
  /** Pause context only. */
  restart: Rect;
  quit: Rect;
  quitNoSave: Rect;
}

/**
 * Button geometry of the settings panel in logical px (P4-30). The panel builds from this and the
 * e2e specs press its centres, so a layout change cannot silently desync the tests.
 */
export function settingsButtonRects(context: 'pause' | 'menu'): SettingsButtonRects {
  const U = SETTINGS_UI;
  const cx = context === 'menu' ? 800 : U.centerX;
  const x0 = cx - U.panel.w / 2;
  const y0 = U.centerY - U.panel.h / 2;
  // Reduce motion + How to play rows, plus Replay tutorial in the menu (P5-53 added a row).
  const rows = context === 'menu' ? 8 : 7;
  const by = y0 + U.firstRowY + rows * U.rowH + 14 + (context === 'menu' ? 14 : 0);
  const bw = U.panel.w - U.padX * 2;
  const half = (bw - 12) / 2;
  const row2 = by + U.buttonH + 12;
  const row3 = row2 + U.minTouch + 12;
  const left = x0 + U.padX;
  return {
    primary: { x: left, y: by, w: bw, h: U.buttonH },
    restart: { x: left, y: row2, w: half, h: U.minTouch },
    quit: { x: left + half + 12, y: row2, w: half, h: U.minTouch },
    quitNoSave: { x: left, y: row3, w: bw, h: U.minTouch },
  };
}

/** Centre of a rect. */
export function rectCentre(r: Rect): { x: number; y: number } {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

/**
 * Centres of the action buttons in the settings panel rows (How to play; Replay tutorial in the
 * menu context). The e2e specs press these, so they never hard-code row coordinates.
 */
export function settingsActionRects(context: 'pause' | 'menu'): { howTo: Rect; replay: Rect } {
  const U = SETTINGS_UI;
  const cx = context === 'menu' ? 800 : U.centerX;
  const x = cx - U.panel.w / 2 + U.panel.w - U.padX - U.actionW;
  const y0 = U.centerY - U.panel.h / 2;
  const row = (i: number): Rect => ({
    x,
    y: y0 + U.firstRowY + i * U.rowH,
    w: U.actionW,
    h: U.minTouch,
  });
  return { howTo: row(U.actionRowIndex), replay: row(U.actionRowIndex + 1) };
}
