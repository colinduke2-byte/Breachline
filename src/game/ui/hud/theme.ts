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

/**
 * P7-54: glass panel tokens (`glassPlate` in widgets.ts): a drop shadow under the plate, an inner
 * 2 px border one tone lighter than the fill, and a soft highlight band along the top edge.
 */
export const GLASS = {
  /** Shadow under the plate: offset (px) and alpha. */
  shadowDy: 4,
  shadowAlpha: 0.35,
  /** Inner border colour (inset `innerInset` px) and alpha. */
  inner: 0x41608f,
  innerInset: 4,
  innerAlpha: 0.75,
  /** Top highlight: height as a fraction of the plate (capped), alpha of the two stacked bands. */
  highlightFrac: 0.34,
  highlightMaxH: 30,
  highlightAlpha: 0.1,
  /** A 2 px bright rim on the very top edge. */
  rimAlpha: 0.28,
} as const;

/** P7-54: round splash and cash pop-up tuning (presentation only). */
export const FX_UI = {
  splash: {
    /** Visible time (ms) incl. the fade-out, normal and boss. */
    ms: 800,
    bossMs: 1300,
    /** Centre-top y (logical px). */
    y: 150,
    fadeInMs: 120,
    fadeOutMs: 260,
    /** Stamp slam: starts this much bigger and settles. */
    slamScale: 1.9,
    slamMs: 160,
    fontSize: 64,
    bossFontSize: 84,
    bossColor: 0xff4a4a,
  },
  cash: {
    /** Pooled pop-up texts. */
    pool: 12,
    ms: 900,
    rise: 70,
    fontSize: 30,
    /** Colour of the amount text. */
    color: '#ffe066',
  },
} as const;
