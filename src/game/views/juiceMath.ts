/** Pure helpers for the P5-51 round, leak and death-sequence juice (no Phaser, no randomness). */
import { JUICE } from './juiceConfig';

const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);

/** Every `milestoneEvery`-th round gets the flourish. */
export function isMilestoneRound(
  round: number,
  every: number = JUICE.round.milestoneEvery,
): boolean {
  return round > 0 && round % every === 0;
}

export function roundBannerText(round: number): string {
  return `ROUND ${round}`;
}

export function clearedBannerText(bonus: number): string {
  return bonus > 0
    ? `Round cleared  +$${Math.round(bonus).toLocaleString('en-US')}`
    : 'Round cleared';
}

/**
 * A banner's frame at progress t in [0,1]: slides in over the first 20% (`slidePx` above its rest
 * position), holds, fades over the last 25%. `reduce` removes the slide (fade only).
 */
export function bannerFrame(
  t: number,
  slidePx: number,
  reduce: boolean,
): { dy: number; alpha: number; scale: number } {
  const c = clamp01(t);
  const inK = clamp01(c / 0.2);
  const ease = 1 - (1 - inK) * (1 - inK);
  const alpha = Math.min(ease, c > 0.75 ? 1 - (c - 0.75) / 0.25 : 1);
  if (reduce) return { dy: 0, alpha, scale: 1 };
  return { dy: -slidePx * (1 - ease) + 0, alpha, scale: 1 + 0.12 * (1 - ease) };
}

/** Red vignette alpha at progress t for a leak that cost `lives` lives (fast attack, slow decay). */
export function vignetteAlpha(t: number, lives: number): number {
  const L = JUICE.leak;
  const peak = Math.min(L.maxAlpha, L.vignetteAlpha + Math.max(0, lives - 1) * L.perLifeAlpha);
  const c = clamp01(t);
  if (c >= 1) return 0;
  return c < 0.12 ? peak * (c / 0.12) : peak * (1 - (c - 0.12) / 0.88) ** 2;
}

/** Horizontal shake offset (px) of the life counter at `ms` since the leak; decays to 0. */
export function counterShakeX(ms: number): number {
  const L = JUICE.leak;
  if (ms < 0 || ms >= L.shakeMs) return 0;
  const k = 1 - ms / L.shakeMs;
  return Math.sin((ms / 1000) * L.shakeHz * Math.PI * 2) * L.shakePx * k;
}

/** Edge-pulse alpha of the boss warning at progress t (several pulses, fading overall). */
export function edgePulseAlpha(t: number): number {
  const W = JUICE.warning;
  const c = clamp01(t);
  const wave = 0.5 - 0.5 * Math.cos(c * W.edgePulses * Math.PI * 2);
  return W.edgeAlpha * wave * (1 - c * 0.4);
}

/** Siren: which banner colour (0/1) to show at `ms` since the warning started. */
export function sirenPhase(ms: number): 0 | 1 {
  return Math.floor(ms / JUICE.warning.sirenMs) % 2 === 0 ? 0 : 1;
}

/** Reticle radius at progress t: it converges from `reticleStart` to `reticleEnd`. */
export function reticleRadius(t: number): number {
  const W = JUICE.warning;
  const c = clamp01(t);
  const e = 1 - (1 - c) ** 3;
  return W.reticleStart + (W.reticleEnd - W.reticleStart) * e;
}

export type DeathStage = 'crack' | 'flash' | 'debris' | 'done';

export interface DeathFrame {
  stage: DeathStage;
  /** Crack growth 0..1 (cracks stay fully grown through the flash). */
  crack: number;
  /** White flash alpha. */
  flash: number;
  /** Debris progress 0..1, -1 before it starts. */
  debris: number;
}

/**
 * The death sequence at `ms` after the kill: cracks grow, a flash hides the break, then debris.
 * `low` (Graphics: Low) keeps the crack and a short fade but no flash or debris; `reduce`
 * (Reduce motion) drops only the flash (no flashing) and keeps the rest.
 */
export function deathFrame(ms: number, low: boolean, reduce: boolean): DeathFrame {
  const D = JUICE.death;
  if (ms < 0) return { stage: 'crack', crack: 0, flash: 0, debris: -1 };
  const crack = clamp01(ms / D.crackMs);
  let flash = 0;
  if (!low && !reduce && ms >= D.flashStartMs && ms < D.flashStartMs + D.flashMs) {
    const k = (ms - D.flashStartMs) / D.flashMs;
    flash = D.flashAlpha * (1 - k);
  }
  const debris = low || ms < D.debrisStartMs ? -1 : clamp01((ms - D.debrisStartMs) / D.debrisMs);
  const end = low ? D.crackMs + 240 : D.totalMs;
  const inFlash = !low && ms >= D.flashStartMs && ms < D.flashStartMs + D.flashMs;
  const stage: DeathStage =
    ms >= end ? 'done' : inFlash ? 'flash' : debris >= 0 ? 'debris' : 'crack';
  return { stage, crack, flash, debris };
}

/** Debris piece `i` of `n` at progress t: position offset from the death point, deterministic. */
export function debrisAt(
  i: number,
  n: number,
  t: number,
): { dx: number; dy: number; alpha: number } {
  const D = JUICE.death;
  const ang = (i / Math.max(1, n)) * Math.PI * 2 + (i % 3) * 0.37;
  const sp = D.debrisSpeed * (0.55 + ((i * 37) % 11) / 20);
  const sec = (t * D.debrisMs) / 1000;
  return {
    dx: Math.cos(ang) * sp * sec,
    dy: Math.sin(ang) * sp * sec - 90 * sec + 0.5 * D.debrisGravity * sec * sec,
    alpha: 1 - t * t,
  };
}

/** Crack segment `i` of `n`: its angle and length at growth `grow` (0..1). Deterministic jag. */
export function crackSegment(
  i: number,
  n: number,
  grow: number,
  maxLen: number,
): { ang: number; len: number } {
  const ang = (i / Math.max(1, n)) * Math.PI * 2 + ((i * 53) % 7) * 0.09;
  const len = maxLen * (0.6 + ((i * 29) % 5) / 12) * clamp01(grow);
  return { ang, len };
}
