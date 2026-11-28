/** HUD presentation constants (PLAN §1.11: bright cartoon sci-fi, thick dark outlines). */
import { SIDE_PANEL } from '../../layout';

export const PANEL = SIDE_PANEL;
export const PAD = 12;
export const INNER_W = PANEL.w - PAD * 2; // 296

export const FONT = 'system-ui, "Segoe UI", Roboto, sans-serif';
/** Minimum body text in logical px (readable on an iPhone 13 landscape at ~0.53 scale). */
export const FS_BODY = 22;
export const FS_SMALL = 22;
export const FS_BIG = 30;
export const FS_TITLE = 28;

export const C = {
  ink: 0x0b1020, // thick outlines
  panelFill: 0x1b2a44,
  panelDeep: 0x121c30,
  card: 0xf2fbff,
  cardDim: 0x6b7a90,
  cyan: 0x4fd6ff,
  cyanDark: 0x1d8fb8,
  orange: 0xff9a3c,
  orangeDark: 0xc4651a,
  green: 0x3ddc84,
  greenDark: 0x1f9a58,
  red: 0xff5d5d,
  yellow: 0xffd84a,
  white: 0xffffff,
  grey: 0x8a97ab,
} as const;

export const T = {
  white: '#ffffff',
  ink: '#0b1020',
  cyan: '#7fe6ff',
  orange: '#ffb15c',
  green: '#4dff88',
  red: '#ff6b6b',
  yellow: '#ffd84a',
  grey: '#a9b6c9',
} as const;

export const OUTLINE_W = 3;

/** Depths: the HUD sits above the play area. */
export const DEPTH = { panel: 1000, overlay: 1100, toast: 1200, result: 1300 } as const;

/** P3-33: how long the challenge banner stays big before it shrinks to a pill (ms). */
export const BANNER_MS = 4500;
/** P3-33: Support Drop button size (logical px; the abilities row is 76). */
export const DROP_SIZE = 64;
