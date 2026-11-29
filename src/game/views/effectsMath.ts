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

// ── P5-50 combat FX helpers (pure) ─────────────────────────────────────────────────────

/** Minimal shape of a behavior, enough to find its damage type (any `BehaviorDef` fits). */
export interface DamageBearing {
  kind: string;
  damage?: { type: string };
  projectile?: { damage: { type: string } };
}

/** Damage type of the first behavior that deals damage, or null (support / economy towers). */
export function damageTypeOf(behaviors: readonly DamageBearing[]): string | null {
  for (let i = 0; i < behaviors.length; i++) {
    const b = behaviors[i] as DamageBearing;
    const t = b.projectile?.damage.type ?? b.damage?.type;
    if (t) return t;
  }
  return null;
}

/** `'#rrggbb'` to 0xrrggbb (white for anything malformed). */
export function hexToInt(hex: string): number {
  const n = /^#([0-9a-fA-F]{6})$/.exec(hex);
  return n ? parseInt(n[1] as string, 16) : 0xffffff;
}

/**
 * Distance factor of a velocity that decays exponentially (`drag` per second): the integral of
 * `exp(-drag * s)` over `[0, tSec]`. With no drag it is just `tSec`.
 */
export function driftFactor(tSec: number, drag: number): number {
  return drag > 0 ? (1 - Math.exp(-drag * tSec)) / drag : tSec;
}

/** Size multiplier with an overshoot: 0 at t=0, peaks above 1 around t=0.4, settles to 1. */
export function popScale(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const c1 = 2.2;
  const c3 = c1 + 1;
  const u = t - 1;
  return 1 + c3 * u * u * u + c1 * u * u; // easeOutBack
}

/** Particle alpha: full for the first 30% of its life, then a quadratic fade to 0. */
export function particleAlpha(t: number, a0: number): number {
  if (t <= 0.3) return a0;
  const u = (t - 0.3) / 0.7;
  return a0 * (1 - u * u);
}

/**
 * Tower recoil `elapsedMs` after a shot: the head moves back opposite the aim by `px`, decaying
 * quadratically to exactly 0 at `ms`. `dirX`/`dirY` is the aim; writes into `out` (no alloc).
 */
export function recoilOffset(
  elapsedMs: number,
  ms: number,
  px: number,
  dirX: number,
  dirY: number,
  out: Offset,
): Offset {
  if (!(elapsedMs >= 0 && elapsedMs < ms)) {
    out.x = 0;
    out.y = 0;
    return out;
  }
  const k = 1 - elapsedMs / ms;
  const d = px * k * k;
  out.x = -dirX * d;
  out.y = -dirY * d;
  return out;
}

/** Number of particles an emitter makes: `count`, or `low` in Graphics Low; never negative. */
export function emitCount(count: number, low: number, reduced: boolean): number {
  return Math.max(0, reduced ? Math.min(count, low) : count);
}
