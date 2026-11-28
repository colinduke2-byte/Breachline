/** Pure helpers for TowerFx (no Phaser, deterministic: no Math.random). */

/** Deterministic hash of an integer-ish seed to [0, 1). */
export function hash01(n: number): number {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Perpendicular offset (px) of lightning vertex `j` of `n` (vertices 0 and n stay on the line).
 * Deterministic in (seed, j).
 */
export function jagOffset(seed: number, j: number, n: number, amp: number): number {
  if (j <= 0 || j >= n) return 0;
  return (hash01(seed * 31 + j * 7.13) - 0.5) * 2 * amp;
}

/** Effect progress 0..1, or -1 when not started yet / finished. */
export function fxProgress(nowMs: number, startMs: number, lifeMs: number): number {
  const t = (nowMs - startMs) / lifeMs;
  return t >= 0 && t < 1 ? t : -1;
}

export const easeOut = (t: number): number => 1 - (1 - t) * (1 - t);

/** Linear interpolation. */
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Continuous beam thickness for a ramp value 0..1 (clamped). */
export function rampThickness(ramp: number, min: number, max: number): number {
  return lerp(min, max, Math.min(1, Math.max(0, ramp)));
}

/** Screen frost alpha: quick fade in (first 15%) then a slow fade out. */
export function frostAlpha(t: number, peak: number): number {
  return t < 0.15 ? peak * (t / 0.15) : peak * (1 - (t - 0.15) / 0.85);
}

/**
 * Index of the live ramp slot for (tower id, unit id), or -1. A multi-beam Laser (Split Beam,
 * Prism Array) emits one `ramp` event per locked beam per tick, so beams are keyed by both.
 */
export function findRampSlot(
  kinds: ArrayLike<number>,
  tids: ArrayLike<number>,
  uids: ArrayLike<number>,
  rampKind: number,
  tid: number,
  uid: number,
): number {
  for (let j = 0; j < kinds.length; j++) {
    if (kinds[j] === rampKind && tids[j] === tid && uids[j] === uid) return j;
  }
  return -1;
}
