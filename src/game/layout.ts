/** Logical layout (PLAN §1.12). Not balance data: presentation constants for the Phaser layer. */
export const GAME_WIDTH = 1600;
export const GAME_HEIGHT = 900;
export const PLAY_AREA = { x: 0, y: 0, w: 1280, h: 900 } as const;
export const SIDE_PANEL = { x: 1280, y: 0, w: 320, h: 900 } as const;
export const MIN_TOUCH_TARGET = 44;

export const COLORS = {
  background: 0x10141c,
  playArea: 0x1b2230,
  panel: 0x161c28,
  outline: 0x4fd6ff,
  accent: 0xff9a3c,
  text: '#e8eef7',
} as const;
