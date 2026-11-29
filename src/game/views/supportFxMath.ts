/** Pure helpers for the P3-32 views (no Phaser, no randomness). */
import { SUPPORT_FX as S } from './supportFxConfig';

/** Head texture key of a hero at `level`: `<visualKey>-head`, then `-l4` / `-l7` / `-l10`. */
export function heroHeadKey(visualKey: string, level: number): string {
  let key = `${visualKey}-head`;
  for (const l of S.headLevels) if (level >= l) key = `${visualKey}-l${l}`;
  return key;
}

/** Strip alpha: 1 with every pop left, down to `minAlpha` when nearly spent. */
export function hazardAlpha(popsLeft: number, pops: number, minAlpha: number): number {
  if (pops <= 0) return minAlpha;
  const f = Math.min(1, Math.max(0, popsLeft / pops));
  return minAlpha + (1 - minAlpha) * f;
}

/** Sprite rotation (radians) for a lane direction. */
export function hazardRotation(dirX: number, dirY: number): number {
  return Math.atan2(dirY, dirX);
}

/**
 * The Core ring's lane-side anchor: x is the end of the first ground lane (the caller applies
 * `drop.coreOffsetX`); y is the midpoint of the topmost and lowest ground-lane exits, which is
 * where the exit art centres its ring (one exit: that exit; Rimeholm: between its two). Falls back
 * to the first lane, then null.
 */
export function coreSpot(
  lanes: readonly { kind: string; xs: ArrayLike<number>; ys: ArrayLike<number> }[],
): { x: number; y: number } | null {
  const ground = lanes.filter((l) => l.kind !== 'air' && l.xs.length > 0);
  const lane = ground[0] ?? lanes[0];
  if (!lane || lane.xs.length === 0) return null;
  let top = Infinity;
  let bot = -Infinity;
  for (const l of ground) {
    const y = l.ys[l.ys.length - 1] as number;
    if (y < top) top = y;
    if (y > bot) bot = y;
  }
  const y = ground.length > 0 ? (top + bot) / 2 : (lane.ys[lane.ys.length - 1] as number);
  return { x: lane.xs[lane.xs.length - 1] as number, y };
}

/** Crate height above its rest spot at progress t in 0..1 (accelerating fall, no bounce). */
export function crateFall(t: number, fallPx: number): number {
  const c = Math.min(1, Math.max(0, t));
  return fallPx * (1 - c * c);
}
