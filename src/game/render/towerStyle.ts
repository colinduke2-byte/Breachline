/**
 * P7-00 view-side tower style table: accent (glow / light) colour and idle motion per tower
 * `visualKey`. Presentation only. 7B builders add rows here when a tower gets new art or FX; a
 * tower without a row gets `DEFAULT_IDLE` and `FALLBACK_ACCENT`.
 *
 * Accents follow docs/art/STYLE-v2.md ("Accent colors (glow parts)"); G7 F10: the table itself
 * is render/accents.ts (shared with the HUD).
 */
import { accentForVisualKey, accentsByVisualKey } from './accents';

export const FALLBACK_ACCENT = 0xffd54a;

/**
 * Glow / light accent by base `visualKey` (towers and heroes). G7 F10: derived from the one
 * table in render/accents.ts (keyed by def id); do not add colours here.
 */
export const TOWER_ACCENT: Readonly<Record<string, number>> = Object.freeze(
  Object.fromEntries(accentsByVisualKey()),
);

export function towerAccent(visualKey: string | undefined): number {
  return (visualKey !== undefined ? accentForVisualKey(visualKey) : undefined) ?? FALLBACK_ACCENT;
}

/**
 * Idle motion of a tower head when it has not turned for `RENDER.tower.idleAfterMs`:
 * - `sweep`: the head scans ± `amp` rad around its last aim at `hz`.
 * - `breathe`: the head scales 1 ± `amp` at `hz` (for heads that never aim, e.g. emitters).
 * - `none`: still.
 * (The Radar's constant spin is `TIER_ART.idleSpin` in views/TowerViews.ts.)
 */
export interface IdleStyle {
  kind: 'sweep' | 'breathe' | 'none';
  amp: number;
  hz: number;
}

export const DEFAULT_IDLE: IdleStyle = { kind: 'sweep', amp: 0.32, hz: 0.11 };

export const TOWER_IDLE: Readonly<Record<string, IdleStyle>> = {
  'tower-cryo': { kind: 'breathe', amp: 0.035, hz: 0.45 },
  'tower-gravity': { kind: 'breathe', amp: 0.04, hz: 0.35 },
  'tower-ore': { kind: 'breathe', amp: 0.03, hz: 0.5 },
  'tower-drone': { kind: 'breathe', amp: 0.03, hz: 0.4 },
  'tower-sniper': { kind: 'sweep', amp: 0.18, hz: 0.07 },
  'tower-radar': { kind: 'none', amp: 0, hz: 0 },
};

export function idleStyleFor(visualKey: string | undefined): IdleStyle {
  return (visualKey !== undefined ? TOWER_IDLE[visualKey] : undefined) ?? DEFAULT_IDLE;
}

/**
 * The idle motion value at `tSec` for one tower: a sweep angle offset (rad) for `sweep`, a scale
 * offset (add to 1) for `breathe`, 0 for `none`. `phase` de-syncs towers (use the tower id).
 * `blend` (0..1) fades the motion in after the tower goes idle. Pure, allocation-free.
 */
export function idleMotion(style: IdleStyle, tSec: number, phase: number, blend: number): number {
  if (style.kind === 'none' || blend <= 0) return 0;
  const b = blend >= 1 ? 1 : blend;
  // smoothstep so the fade-in has no kink
  const s = b * b * (3 - 2 * b);
  return style.amp * s * Math.sin(2 * Math.PI * style.hz * tSec + phase * 2.399);
}

/** Idle fade-in (0..1) given ms since the head last turned. Pure. */
export function idleBlend(sinceTurnMs: number, idleAfterMs: number, blendMs: number): number {
  const t = sinceTurnMs - idleAfterMs;
  if (t <= 0) return 0;
  return t >= blendMs ? 1 : t / blendMs;
}
