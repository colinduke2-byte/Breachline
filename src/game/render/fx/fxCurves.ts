/**
 * P7-50 pure helpers for the FX renderers (no Phaser, no allocation, deterministic): colour
 * mixing, particle curves, the placement drop bounce, the ribbon taper and the T5 banner fade.
 */
import type { RecipeColor } from './fxTuning';

/** Mix 0xRRGGBB toward white by `k` (0 = unchanged, 1 = white). */
export function lighten(c: number, k: number): number {
  const r = (c >> 16) & 0xff;
  const g = (c >> 8) & 0xff;
  const b = c & 0xff;
  return (
    (Math.round(r + (255 - r) * k) << 16) |
    (Math.round(g + (255 - g) * k) << 8) |
    Math.round(b + (255 - b) * k)
  );
}

/** Scale 0xRRGGBB by `k` (0 = black, 1 = unchanged). */
export function darken(c: number, k: number): number {
  const r = (c >> 16) & 0xff;
  const g = (c >> 8) & 0xff;
  const b = c & 0xff;
  return (Math.round(r * k) << 16) | (Math.round(g * k) << 8) | Math.round(b * k);
}

/** The tint a recipe draws with, given the colour handed in. */
export function recipeTint(mode: RecipeColor, spec: number): number {
  if (typeof mode === 'number') return mode;
  if (mode === 'light') return lighten(spec, 0.5);
  if (mode === 'dark') return darken(spec, 0.45);
  return spec;
}

/** Size factor 0..1 along a particle's life for a curve ('pop' overshoots, see popScaleFx). */
export function curveSize(curve: 'linear' | 'pop' | 'flash', t: number): number {
  if (curve === 'pop') return popScaleFx(t);
  if (curve === 'flash') return 1 - (1 - t) * (1 - t) * (1 - t); // fast out
  return t;
}

/** Alpha multiplier 0..1 along a particle's life. */
export function curveAlpha(curve: 'linear' | 'pop' | 'flash', t: number): number {
  if (curve === 'flash') return (1 - t) * (1 - t);
  if (t <= 0.35) return 1;
  const u = (t - 0.35) / 0.65;
  return 1 - u * u;
}

/** easeOutBack overshoot: 0 at 0, about 1.1 near 0.45, exactly 1 at 1. */
export function popScaleFx(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const c1 = 1.9;
  const c3 = c1 + 1;
  const u = t - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
}

/**
 * Distance travelled along one axis after `sec` with exponential `drag` and constant
 * acceleration `acc` (gravity): v0 · (1 − e^(−drag·t)) / drag + ½ · acc · t².
 */
export function travel(v0: number, sec: number, drag: number, acc: number): number {
  const d = drag > 0 ? (1 - Math.exp(-drag * sec)) / drag : sec;
  return v0 * d + 0.5 * acc * sec * sec;
}

/**
 * Placement drop-in scale at progress t (0..1): `scale0` at 0, 1 at a third, a small `bounce`
 * hump at two thirds, exactly 1 at the end. Never below 1, so an overlay copy at this scale
 * always covers the real tower drawn under it.
 */
export function dropScale(t: number, scale0: number, bounce: number): number {
  if (t <= 0) return scale0;
  if (t >= 1) return 1;
  if (t < 1 / 3) {
    const u = t * 3; // 0..1
    return scale0 + (1 - scale0) * (1 - (1 - u) * (1 - u)); // ease-out to 1
  }
  const u = (t - 1 / 3) * 1.5; // 0..1
  return 1 + bounce * Math.sin(Math.PI * u);
}

/** Sell shrink scale at progress t: 1 → 0 with an ease-in. */
export function shrinkScale(t: number): number {
  if (t <= 0) return 1;
  if (t >= 1) return 0;
  return 1 - t * t;
}

/** Ribbon taper at position f (0 = head, 1 = tail): width and alpha both fall off toward the tail. */
export function ribbonTaper(f: number): number {
  const u = f < 0 ? 0 : f > 1 ? 1 : f;
  return 1 - u * u * 0.85 - u * 0.1;
}

/** Banner alpha: fade in over `inMs`, hold, fade out over `outMs`; 0 outside. */
export function bannerAlpha(
  elapsedMs: number,
  inMs: number,
  holdMs: number,
  outMs: number,
): number {
  if (elapsedMs < 0) return 0;
  if (elapsedMs < inMs) return elapsedMs / inMs;
  if (elapsedMs < inMs + holdMs) return 1;
  const o = elapsedMs - inMs - holdMs;
  return o < outMs ? 1 - o / outMs : 0;
}

/** Banner scale: a stamp from 1.35 to 1 over the fade-in, then 1. */
export function bannerScale(elapsedMs: number, inMs: number): number {
  if (elapsedMs >= inMs) return 1;
  const u = elapsedMs <= 0 ? 0 : elapsedMs / inMs;
  return 1.35 - 0.35 * (1 - (1 - u) * (1 - u));
}

/** Count of a recipe on this graphics level (Low uses `low`, never more than `count`). */
export function recipeCount(count: number, low: number, reduced: boolean): number {
  return Math.max(0, reduced ? Math.min(count, low) : count);
}
