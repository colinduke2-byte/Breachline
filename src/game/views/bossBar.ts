/**
 * Boss-bar math (P2-22). A boss is a tree of boss layers (Titan -> 4 Dreadnoughts -> 4 Carriers
 * each); its total HP is the sum over the tree. The bar is segmented by GENERATION: one divider
 * where each generation of layers has been destroyed. Pure; unscaled def HP (freeplay / fortified
 * scaling multiplies every layer alike, so fractions are unchanged).
 */
export interface BossTreeUnit {
  readonly def: { readonly hp: number; readonly boss: boolean };
  readonly children: readonly { readonly type: number; readonly count: number }[];
}

/** Unscaled HP of every boss layer inside type `t` (not counting `t` itself). Memoized in `out`. */
export function bossBelowTable(units: readonly BossTreeUnit[]): Float64Array {
  const out = new Float64Array(units.length).fill(-1);
  const below = (t: number): number => {
    if ((out[t] as number) >= 0) return out[t] as number;
    let sum = 0;
    const u = units[t] as BossTreeUnit;
    for (const ch of u.children) {
      const cu = units[ch.type] as BossTreeUnit;
      sum += ch.count * ((cu.def.boss ? cu.def.hp : 0) + below(ch.type));
    }
    out[t] = sum;
    return sum;
  };
  for (let t = 0; t < units.length; t++) below(t);
  return out;
}

/**
 * Divider positions for a boss that started as type `root`, as fractions of its total HP LEFT
 * after each generation (except the last) is gone, descending, e.g. Titan 4000 / Dreadnoughts
 * 2800 / Carriers 3200 -> [0.6, 0.32]. Empty for a boss with no boss children.
 */
export function bossSegments(units: readonly BossTreeUnit[], root: number): number[] {
  const gens: number[] = [];
  let level = new Map<number, number>([[root, 1]]);
  while (level.size > 0) {
    let hp = 0;
    const nextLevel = new Map<number, number>();
    for (const [t, count] of level) {
      const u = units[t] as BossTreeUnit;
      hp += count * u.def.hp;
      for (const ch of u.children) {
        if (!(units[ch.type] as BossTreeUnit).def.boss) continue;
        nextLevel.set(ch.type, (nextLevel.get(ch.type) ?? 0) + count * ch.count);
      }
    }
    gens.push(hp);
    level = nextLevel;
  }
  const total = gens.reduce((a, b) => a + b, 0);
  const out: number[] = [];
  let left = total;
  for (let g = 0; g < gens.length - 1; g++) {
    left -= gens[g] as number;
    out.push(left / total);
  }
  return out;
}

// ------------------------------------------------------------------ P5-51 boss-bar juice math

/** The three numbers the trailing ghost bar needs each frame. */
export interface GhostState {
  /** Ghost fraction (>= the real fraction), eases down toward it. */
  ghost: number;
  /** ms since the last hit (the ghost holds while this is below `holdMs`). */
  sinceHitMs: number;
}

/**
 * One frame of the trailing ghost bar. A hit (`frac` below the previous ghost's target) restarts
 * the hold; after `holdMs` the ghost eases toward `frac` at `perSec` (fractions per second). The
 * ghost never goes below `frac`. `reduce` snaps it (Reduce motion). Pure; returns a new state.
 */
export function ghostStep(
  s: GhostState,
  frac: number,
  prevFrac: number,
  dtMs: number,
  holdMs: number,
  perSec: number,
  reduce: boolean,
): GhostState {
  if (reduce || frac >= s.ghost) return { ghost: frac, sinceHitMs: 0 };
  const hit = frac < prevFrac - 1e-9;
  const since = hit ? 0 : s.sinceHitMs + dtMs;
  if (since < holdMs) return { ghost: s.ghost, sinceHitMs: since };
  const g = Math.max(frac, s.ghost - (perSec * dtMs) / 1000);
  return { ghost: g, sinceHitMs: since };
}

/**
 * Phase thresholds (descending, e.g. [0.66, 0.33]) crossed when HP goes from `prev` to `cur`.
 * Returns the indices crossed, in order; empty when HP did not fall through any.
 */
export function phasesCrossed(prev: number, cur: number, phases: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < phases.length; i++) {
    const p = phases[i] as number;
    if (prev > p && cur <= p) out.push(i);
  }
  return out;
}

/** How many phase cracks are visible at `frac` (those with threshold >= frac). */
export function phasesShown(frac: number, phases: readonly number[]): number {
  let n = 0;
  for (const p of phases) if (frac <= p) n++;
  return n;
}

/** The slice of the bar lost in one frame as a falling chunk, or null when it is too small. */
export function chunkFor(
  prevFrac: number,
  frac: number,
  minFrac: number,
): { from: number; to: number } | null {
  return prevFrac - frac >= minFrac ? { from: frac, to: prevFrac } : null;
}

/** Chunk position at t in [0,1]: it falls with acceleration and fades out. */
export function chunkAt(t: number, fallPx: number): { dy: number; alpha: number } {
  const c = Math.min(1, Math.max(0, t));
  return { dy: fallPx * c * c, alpha: 1 - c };
}
