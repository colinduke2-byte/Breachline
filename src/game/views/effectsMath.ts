/** Pure helpers for Effects (no Phaser): shake offsets and floating-text curves. */
export interface Offset {
  x: number;
  y: number;
}

/**
 * Camera shake offset `elapsedMs` after the shake started. The amplitude decays linearly to 0 at
 * `durationMs`; outside [0, duration) the offset is exactly (0, 0). Writes into `out` (no alloc).
 */
export function shakeOffset(
  elapsedMs: number,
  durationMs: number,
  amplitudePx: number,
  freqX: number,
  freqY: number,
  out: Offset,
): Offset {
  if (!(elapsedMs >= 0 && elapsedMs < durationMs)) {
    out.x = 0;
    out.y = 0;
    return out;
  }
  const amp = amplitudePx * (1 - elapsedMs / durationMs);
  out.x = Math.sin(elapsedMs * freqX) * amp;
  out.y = Math.cos(elapsedMs * freqY) * amp;
  return out;
}

/** Floating text progress: 0..1 over `lifeMs`, or -1 when finished / not started. */
export function floatProgress(nowMs: number, startMs: number, lifeMs: number): number {
  const t = (nowMs - startMs) / lifeMs;
  return t >= 0 && t < 1 ? t : -1;
}

/** Ease-out rise (px) at progress t. */
export function floatRise(t: number, risePx: number): number {
  return risePx * (1 - (1 - t) * (1 - t));
}

/** Fade: fully opaque for the first 40%, then linear to 0. */
export function floatAlpha(t: number): number {
  return t < 0.4 ? 1 : 1 - (t - 0.4) / 0.6;
}

export function formatFloatCash(delta: number): string {
  return `+$${Math.floor(delta).toLocaleString('en-US')}`;
}
