/**
 * P7-52 pure math for the boss events (no Phaser): entrance timeline, camera nudge, name-card
 * stack, stacked bar layout and ordering, the in-place ghost bar, damage-stage transitions, the
 * death timeline and shards, shake by size and the visual slow-mo curve. Everything that runs per
 * frame writes into caller-owned objects / arrays (no allocation).
 *
 * Example (a view's frame):
 *   const f = entranceFrame(now - start, prefs.reduce, prefs.low, ENTRANCE_OUT);
 *   banner.setX(f.bannerDx).setAlpha(f.bannerAlpha);
 *   darken.setAlpha(f.darkenAlpha);
 */
import { BOSS_FX } from './bossFxConfig';

const E = BOSS_FX.entrance;
const BARS = BOSS_FX.bars;
const D = BOSS_FX.death;

const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);

/** Ease-out-back (overshoots a little, then settles at 1). */
export function easeOutBack(t: number): number {
  const c = clamp01(t);
  const s = 1.70158;
  const u = c - 1;
  return 1 + (s + 1) * u * u * u + s * u * u;
}

/** Smooth ease in-out (0..1 -> 0..1). */
export function easeInOut(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

// ───────────────────────────────────────────────────────────────── entrance

/** Total length of the entrance banner (slide in + hold + slide out). */
export const ENTRANCE_MS = E.slideInMs + E.holdMs + E.slideOutMs;

/** One frame of the entrance. Fields are written by `entranceFrame`. */
export interface EntranceFrame {
  /** Banner x offset from its rest position (negative = still left of it). */
  bannerDx: number;
  bannerAlpha: number;
  /** Siren colour phase: 0 = fillA, 1 = fillB. */
  siren: 0 | 1;
  /** Red screen-edge alpha. */
  edgeAlpha: number;
  /** Black darken alpha over the play area. */
  darkenAlpha: number;
  /** Camera nudge amount, 0..1 (multiply by the direction × nudgePx). */
  nudge: number;
  /** True once the whole entrance is over. */
  done: boolean;
}

export function newEntranceFrame(): EntranceFrame {
  return {
    bannerDx: 0,
    bannerAlpha: 0,
    siren: 0,
    edgeAlpha: 0,
    darkenAlpha: 0,
    nudge: 0,
    done: true,
  };
}

/**
 * Entrance at `ms` since it started. Reduce motion: the banner fades (no slide), no siren
 * flashing, a steady soft edge, no nudge. Low: no darken.
 */
export function entranceFrame(
  ms: number,
  reduce: boolean,
  low: boolean,
  out: EntranceFrame,
): EntranceFrame {
  out.done = ms >= ENTRANCE_MS || ms < 0;
  if (out.done) {
    out.bannerDx = 0;
    out.bannerAlpha = 0;
    out.siren = 0;
    out.edgeAlpha = 0;
    out.darkenAlpha = 0;
    out.nudge = 0;
    return out;
  }
  const outStart = E.slideInMs + E.holdMs;
  const slideW = 1280;
  if (ms < E.slideInMs) {
    const k = ms / E.slideInMs;
    out.bannerDx = reduce ? 0 : -slideW * (1 - easeOutBack(k));
    out.bannerAlpha = reduce ? k : 1;
  } else if (ms < outStart) {
    out.bannerDx = 0;
    out.bannerAlpha = 1;
  } else {
    const k = (ms - outStart) / E.slideOutMs;
    out.bannerDx = reduce ? 0 : slideW * k * k;
    out.bannerAlpha = reduce ? 1 - k : 1;
  }
  out.siren = reduce ? 0 : sirenPhaseAt(ms);
  out.edgeAlpha = reduce
    ? ms < E.edgeMs
      ? E.edgeAlpha * 0.4 * (1 - ms / E.edgeMs)
      : 0
    : edgePulse(ms);
  out.darkenAlpha = low || reduce ? 0 : darkenAlpha(ms);
  out.nudge = reduce ? 0 : nudgeAmount(ms);
  return out;
}

/** Siren colour phase at `ms`. */
export function sirenPhaseAt(ms: number): 0 | 1 {
  return Math.floor(ms / E.sirenMs) % 2 === 0 ? 0 : 1;
}

/** `edgePulses` soft pulses over `edgeMs` (sin² humps), 0 after. */
export function edgePulse(ms: number): number {
  if (ms < 0 || ms >= E.edgeMs) return 0;
  const t = ms / E.edgeMs;
  const s = Math.sin(t * Math.PI * E.edgePulses);
  return E.edgeAlpha * s * s * (1 - t * 0.5);
}

/** The 0.4 s darken: 25% in, 35% hold, 40% out. */
export function darkenAlpha(ms: number): number {
  if (ms < 0 || ms >= E.darkenMs) return 0;
  const t = ms / E.darkenMs;
  if (t < 0.25) return E.darkenAlpha * (t / 0.25);
  if (t < 0.6) return E.darkenAlpha;
  return E.darkenAlpha * (1 - (t - 0.6) / 0.4);
}

/** Camera nudge 0 → 1 → 0 over `nudgeMs` (out in the first 40%, back over the rest). */
export function nudgeAmount(ms: number): number {
  if (ms < 0 || ms >= E.nudgeMs) return 0;
  const t = ms / E.nudgeMs;
  return t < 0.4 ? easeInOut(t / 0.4) : 1 - easeInOut((t - 0.4) / 0.6);
}

/**
 * Unit direction from the play-area centre toward (x, y), written into `out` ({0,0} at the
 * centre). Multiply by `nudge × nudgePx` for the camera scroll offset.
 */
export function nudgeDir(
  x: number,
  y: number,
  cx: number,
  cy: number,
  out: { x: number; y: number },
): { x: number; y: number } {
  const dx = x - cx;
  const dy = y - cy;
  const len = Math.hypot(dx, dy);
  out.x = len > 1e-6 ? dx / len : 0;
  out.y = len > 1e-6 ? dy / len : 0;
  return out;
}

/** Reticle radius at t in [0,1]: converges from `reticleStart` to `reticleEnd`. */
export function reticleRadiusAt(t: number): number {
  const e = 1 - (1 - clamp01(t)) ** 3;
  return E.reticleStart + (E.reticleEnd - E.reticleStart) * e;
}

/** Top-left y of name card `index` (0 = first, right under the banner). */
export function cardY(index: number): number {
  return E.bannerY + E.bannerH + E.card.top + index * (E.card.h + E.card.gap);
}

/**
 * One name card at `sinceAdd` ms after it was added and `sinceLast` ms after the newest card
 * was added: slide down + fade in, hold, then all cards fade together. Returns alpha and a y
 * offset; alpha 0 and `done` once over.
 */
export function cardFrame(
  sinceAdd: number,
  sinceLast: number,
  reduce: boolean,
  out: { alpha: number; dy: number; done: boolean },
): { alpha: number; dy: number; done: boolean } {
  const C = E.card;
  if (sinceLast >= C.holdMs + C.fadeMs || sinceAdd < 0) {
    out.alpha = 0;
    out.dy = 0;
    out.done = true;
    return out;
  }
  out.done = false;
  const k = clamp01(sinceAdd / C.slideMs);
  out.dy = reduce ? 0 : -24 * (1 - easeOutBack(k));
  const fade = sinceLast > C.holdMs ? 1 - (sinceLast - C.holdMs) / C.fadeMs : 1;
  out.alpha = Math.min(k, fade);
  return out;
}

/** "4,000" style thousands grouping, locale independent. */
export function formatHp(n: number): string {
  const v = Math.max(0, Math.round(n));
  const s = String(v);
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 === 0) out += ',';
    out += s[i];
  }
  return out;
}

/** Banner text for a boss type name, or the multi-boss text when `types` > 1. */
export function bannerText(name: string, types: number): string {
  return types > 1 ? `${types} BOSSES INBOUND` : `${name.toUpperCase()} INBOUND`;
}

// ───────────────────────────────────────────────────────────────── stacked bars

/** Geometry of one bar row. */
export interface BarRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Rect of bar row `index` (0 = the big first row at the HUD's boss-bar rect). Writes `out`. */
export function barRect(index: number, out: BarRect): BarRect {
  if (index <= 0) {
    out.w = BARS.w;
    out.h = BARS.h;
    out.y = BARS.y;
  } else {
    out.w = BARS.smallW;
    out.h = BARS.smallH;
    out.y = BARS.y + BARS.h + BARS.gap + (index - 1) * (BARS.smallH + BARS.gap);
  }
  out.x = BARS.cx - out.w / 2;
  return out;
}

/**
 * Bottom y of the bar stack showing `rows` rows (0 = no bars: the top of the play area). The HUD
 * can place its banner / toasts below this (docs/requests.md, P7-52).
 */
export function bossStackBottom(rows: number): number {
  const n = Math.min(Math.max(0, rows), BARS.max);
  if (n === 0) return 0;
  return BARS.y + BARS.h + (n - 1) * (BARS.smallH + BARS.gap);
}

/**
 * Sort `idx[0..n)` in place by `key[idx[i]]` DESCENDING (furthest along the lane first). Stable
 * insertion sort: n is tiny (live bosses) and nothing is allocated.
 */
export function sortByProgressDesc(idx: Int32Array, key: Float64Array, n: number): void {
  for (let i = 1; i < n; i++) {
    const v = idx[i] as number;
    const kv = key[v] as number;
    let j = i - 1;
    while (j >= 0 && (key[idx[j] as number] as number) < kv) {
      idx[j + 1] = idx[j] as number;
      j--;
    }
    idx[j + 1] = v;
  }
}

/**
 * In-place trailing ghost bar (same rule as bossBar.ts `ghostStep`, without allocating): a hit
 * restarts the hold, after `holdMs` the ghost eases toward `frac` at `perSec`; never below
 * `frac`; `reduce` snaps. `s` is a 2-slot array [ghost, sinceHitMs] at `at`.
 */
export function ghostStepInPlace(
  s: Float64Array,
  at: number,
  frac: number,
  prevFrac: number,
  dtMs: number,
  reduce: boolean,
): void {
  const ghost = s[at] as number;
  if (reduce || frac >= ghost) {
    s[at] = frac;
    s[at + 1] = 0;
    return;
  }
  const since = frac < prevFrac - 1e-9 ? 0 : (s[at + 1] as number) + dtMs;
  s[at + 1] = since;
  if (since < BARS.ghostHoldMs) return;
  s[at] = Math.max(frac, ghost - (BARS.ghostPerSec * dtMs) / 1000);
}

/** Danger pulse (0..1) for a boss past `dangerProgress` of its lane, else 0. */
export function dangerPulse(progress: number, ms: number, reduce: boolean): number {
  if (progress < BARS.dangerProgress) return 0;
  if (reduce) return 1;
  const s = Math.sin((ms / BARS.dangerPulseMs) * Math.PI);
  return s * s;
}

// ───────────────────────────────────────────────────────────────── damage states

/**
 * Damage stage for an HP fraction against descending thresholds ([0.75, 0.5, 0.25]): -1 above
 * the first, else the index of the lowest threshold reached. Same rule as UnitOverlays'
 * `bossDamageStage`, so sparks fire exactly when the dmg frame swaps.
 */
export function damageStage(frac: number, thresholds: readonly number[]): number {
  let s = -1;
  for (let i = 0; i < thresholds.length; i++) if (frac <= (thresholds[i] as number)) s = i;
  return s;
}

/** Spark k of n at age t (0..1): direction, distance (with drag) and alpha. Writes `out`. */
export function sparkAt(
  k: number,
  n: number,
  seed: number,
  tSec: number,
  speed: number,
  drag: number,
  out: { dx: number; dy: number; ux: number; uy: number },
): void {
  const ang = (k / Math.max(1, n)) * Math.PI * 2 + hash01(seed * 31 + k) * 0.9;
  const sp = speed * (0.55 + 0.6 * hash01(seed * 17 + k * 7));
  // v(t) = sp·e^(−drag·t)  →  x(t) = sp·(1 − e^(−drag·t)) / drag
  const dist = (sp * (1 - Math.exp(-drag * tSec))) / drag;
  out.ux = Math.cos(ang);
  out.uy = Math.sin(ang);
  out.dx = out.ux * dist;
  out.dy = out.uy * dist;
}

/** Deterministic hash of an integer to [0,1). */
export function hash01(n: number): number {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

// ───────────────────────────────────────────────────────────────── death

/** Stage values of a death at `ms`, written by `deathStages`. -1 = stage not running. */
export interface DeathStages {
  /** Flash 0..1 (1 = brightest). */
  flash: number;
  /** Fireball progress 0..1. */
  fireball: number;
  /** Debris progress 0..1 (-1 on Low). */
  debris: number;
  /** Shockwave ring progress 0..1. */
  ring: number;
  /** Smoke progress 0..1 (-1 on Low). */
  smoke: number;
  done: boolean;
}

export function newDeathStages(): DeathStages {
  return { flash: -1, fireball: -1, debris: -1, ring: -1, smoke: -1, done: true };
}

const stage = (ms: number, start: number, len: number): number =>
  ms < start || ms >= start + len ? -1 : (ms - start) / len;

/**
 * The five overlapping stages of a boss death: flash → fireball → debris → ring → smoke. Low
 * keeps flash + fireball + ring ("simpler explosion").
 */
export function deathStages(ms: number, low: boolean, out: DeathStages): DeathStages {
  out.done = ms < 0 || ms >= (low ? D.ringStartMs + D.ringMs : D.totalMs);
  const f = stage(ms, 0, D.flashMs);
  out.flash = f < 0 ? -1 : 1 - f;
  out.fireball = stage(ms, D.fireballStartMs, D.fireballMs);
  out.ring = stage(ms, D.ringStartMs, D.ringMs);
  out.debris = low ? -1 : stage(ms, D.debrisStartMs, D.debrisMs);
  out.smoke = low ? -1 : stage(ms, D.smokeStartMs, D.smokeMs);
  return out;
}

/**
 * Debris shard k of n at progress t: ballistic flight with gravity, spin, fading at the end.
 * `size` = the boss hitbox size (px). Writes `out`.
 */
export function shardAt(
  k: number,
  n: number,
  seed: number,
  t: number,
  size: number,
  out: { dx: number; dy: number; rot: number; alpha: number; scale: number },
): void {
  const ang = (k / Math.max(1, n)) * Math.PI * 2 + hash01(seed + k * 13) * 0.6;
  const sp = D.debrisSpeed * (0.5 + 0.7 * hash01(seed * 3 + k)) * (0.6 + size / 80);
  const sec = (t * D.debrisMs) / 1000;
  out.dx = Math.cos(ang) * sp * sec;
  out.dy = Math.sin(ang) * sp * sec - sp * 0.35 * sec + 0.5 * D.debrisGravity * sec * sec;
  out.rot = (hash01(seed + k) - 0.5) * 14 * sec + ang;
  out.alpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
  out.scale = 0.7 + 0.6 * hash01(seed * 5 + k * 11);
}

/** Camera shake for a boss of hitbox `size`: bigger bosses shake harder, the last kill longer. */
export function shakeFor(size: number, final: boolean): { ms: number; intensity: number } {
  const i = Math.min(D.shakeMax, size * D.shakePerSize * (final ? 1.4 : 1));
  return { ms: final ? D.finalShakeMs : D.shakeMs, intensity: i };
}

/**
 * Visual slow-mo pacing factor `ms` after a final kill: `slowMoScale` for most of `slowMoMs`,
 * easing back to 1 over the last third. 1 outside.
 */
export function slowMoFactor(ms: number): number {
  if (!(ms >= 0) || ms >= D.slowMoMs) return 1;
  const t = ms / D.slowMoMs;
  if (t < 2 / 3) return D.slowMoScale;
  const k = (t - 2 / 3) * 3;
  return D.slowMoScale + (1 - D.slowMoScale) * easeInOut(k);
}

/** Lighten (k > 0) or darken (k < 0) an 0xRRGGBB colour by |k| (0..1). */
export function shade(color: number, k: number): number {
  const ch = (v: number): number => Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k)) & 0xff;
  return (ch((color >> 16) & 0xff) << 16) | (ch((color >> 8) & 0xff) << 8) | ch(color & 0xff);
}
