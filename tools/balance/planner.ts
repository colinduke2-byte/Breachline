/**
 * Placement planner shared by every bot (P4-01).
 *
 * Covers EVERY lane of the map: each ground lane (Rimeholm has two) and the air lane. For a tower
 * with range R and targets T it scores every grid spot by how much path it covers on each lane it
 * can shoot, divided by how well that lane is already covered:
 *
 *   score(spot) = Σ_lane  weight(lane) × cov(spot, lane) / best(lane) / (1 + covered(lane))
 *
 *   cov      path samples (10 px apart) within R of the spot on that lane
 *   best     the best cov any spot has on that lane at that range (so a lane counts as "one
 *            good tower" no matter how long it is)
 *   covered  Σ over towers already placed of min(1.5, their cov / their best) on that lane
 *   weight   ground lanes 1; the air lane AIR_WEIGHT, or AIR_PRIORITY_WEIGHT for air-priority
 *            towers (Drone Bay)
 *
 * so the second tower goes to the lane the first one left bare. Infinite-range towers (Rail Sniper)
 * and economy towers do not care where they stand: they take the spot that covers the LEAST path,
 * which keeps the good spots free.
 *
 * P5-60, support placement (`SUPPORT_PLACED`: Radar Array, Juno): their value is in the towers they
 * reach (range auras) as much as in the lane they cover (Radar's camo reveal, Juno's own shot), so
 *
 *   score(spot) = SUPPORT_TOWER_WEIGHT × reach(spot) + SUPPORT_LANE_WEIGHT × lane score above
 *   reach       Σ spent of the non-hero attack towers within range of the spot / Σ spent of all of
 *               them (0..1: "the share of the army this spot buffs")
 *
 * A bot should buy them after the towers they are meant to buff. Validity comes from `world.check` (the sim's own placement
 * rules, pad zones included); the planner never duplicates them.
 *
 * Seeded: each match draws a per-spot noise factor in [1 - NOISE, 1 + NOISE] from the run seed, so
 * different seeds produce different (still sensible) layouts. The sim itself is seed-insensitive
 * in standard mode, so this is where seed variance comes from.
 *
 * Not in the sim hot path; allocation is fine here (it runs a few times per build phase).
 */
import type { TowerDef, HeroDef } from '@data/schemas';
import type { Command } from '@sim/commands';
import { Rng } from '@sim/rng';
import type { World } from '@sim/world';

/** Grid step for candidate spots, px. */
export const GRID_STEP = 20;
/** Path sample spacing, px. */
export const SAMPLE_STEP = 10;
/** Weight of the air lane for towers that can hit air. */
export const AIR_WEIGHT = 0.5;
/** Weight of the air lane for air-priority towers. */
export const AIR_PRIORITY_WEIGHT = 2;
/** Ranges at or above this count as "anywhere on the map". */
export const GLOBAL_RANGE = 1200;
/** Per-spot score noise from the seed. */
export const NOISE = 0.12;
/** Most a single tower adds to a lane's `covered`. */
const MAX_CONTRIBUTION = 1.5;
/** Range used to measure how "central" a spot is for global/economy towers. */
const CENTRALITY_RANGE = 160;
/**
 * P5-60: towers and heroes placed for the towers they reach (see the header). Explicit, because
 * having an aura is not enough: Commander Rook has one but is placed for his attack, as before.
 */
export const SUPPORT_PLACED: ReadonlySet<string> = new Set(['radar', 'juno']);
/** Weight of "share of the army in reach" for support placement. */
export const SUPPORT_TOWER_WEIGHT = 2;
/** Weight of the usual lane score for support placement. */
export const SUPPORT_LANE_WEIGHT = 0.5;

interface LaneSamples {
  id: string;
  kind: 'ground' | 'air';
  xs: Float64Array;
  ys: Float64Array;
}

interface CoverageTable {
  /** cov[spot * lanes + lane] */
  cov: Float32Array;
  /** best[lane] */
  best: Float32Array;
}

/** Coverage tables are pure functions of (map, range): shared by every match in a process. */
const TABLES = new Map<string, CoverageTable>();

export interface Spot {
  x: number;
  y: number;
}

/** Anything placeable: a tower def or a hero def. */
interface Placeable {
  id: string;
  base: { range: number; targets: 'ground' | 'air' | 'both' };
}

export function sampleLanes(world: World): LaneSamples[] {
  return world.content.map.lanes.map((l) => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i + 1 < l.points.length; i++) {
      const [ax, ay] = l.points[i]!;
      const [bx, by] = l.points[i + 1]!;
      const n = Math.max(1, Math.floor(Math.hypot(bx - ax, by - ay) / SAMPLE_STEP));
      for (let k = 0; k < n; k++) {
        xs.push(ax + ((bx - ax) * k) / n);
        ys.push(ay + ((by - ay) * k) / n);
      }
    }
    const last = l.points[l.points.length - 1]!;
    xs.push(last[0]);
    ys.push(last[1]);
    return { id: l.id, kind: l.kind, xs: Float64Array.from(xs), ys: Float64Array.from(ys) };
  });
}

export class Planner {
  readonly lanes: LaneSamples[];
  readonly spots: Spot[];
  private readonly noise: Float32Array;
  /** covered[lane] (see header). */
  readonly covered: Float64Array;

  constructor(
    private readonly world: World,
    seed: number,
  ) {
    this.lanes = sampleLanes(world);
    const { w, h } = world.content.map.size;
    this.spots = [];
    for (let y = GRID_STEP; y < h; y += GRID_STEP)
      for (let x = GRID_STEP; x < w; x += GRID_STEP) this.spots.push({ x, y });
    const rng = new Rng(seed ^ 0x5eed);
    this.noise = new Float32Array(this.spots.length);
    for (let i = 0; i < this.noise.length; i++) this.noise[i] = 1 + NOISE * (2 * rng.next() - 1);
    this.covered = new Float64Array(this.lanes.length);
  }

  /** Coverage of every spot on every lane at range r (cached per range). */
  private table(r: number): CoverageTable {
    const key = `${this.world.content.map.id}:${this.world.content.contentHash}:${r}`;
    let t = TABLES.get(key);
    if (t) return t;
    const L = this.lanes.length;
    const cov = new Float32Array(this.spots.length * L);
    const best = new Float32Array(L);
    const r2 = r * r;
    for (let s = 0; s < this.spots.length; s++) {
      const { x, y } = this.spots[s]!;
      for (let l = 0; l < L; l++) {
        const lane = this.lanes[l]!;
        let c = 0;
        for (let k = 0; k < lane.xs.length; k++) {
          const dx = lane.xs[k]! - x;
          const dy = lane.ys[k]! - y;
          if (dx * dx + dy * dy <= r2) c++;
        }
        cov[s * L + l] = c;
        if (c > best[l]!) best[l] = c;
      }
    }
    t = { cov, best };
    TABLES.set(key, t);
    return t;
  }

  /** Lane weights for a placeable (0 = it cannot shoot that lane). */
  weights(p: Placeable, airPriority: boolean): number[] {
    return this.lanes.map((l) => {
      if (l.kind === 'ground') return p.base.targets === 'air' ? 0 : 1;
      if (p.base.targets === 'ground') return 0;
      return airPriority ? AIR_PRIORITY_WEIGHT : AIR_WEIGHT;
    });
  }

  /**
   * P5-60: per spot, the share of the attack army's value (Σ spent of non-hero attack towers)
   * within `range` of it. All zeros when there is no attack tower yet.
   */
  reach(range: number): Float64Array {
    const out = new Float64Array(this.spots.length);
    const army: { x: number; y: number; w: number }[] = [];
    let total = 0;
    for (const t of this.world.towerList()) {
      if (t.state.hero) continue;
      const def = this.world.content.towers.get(t.state.type)?.def;
      if (!def || def.category !== 'attack') continue;
      army.push({ x: t.state.x, y: t.state.y, w: t.state.spent });
      total += t.state.spent;
    }
    if (total <= 0) return out;
    const r2 = range * range;
    for (let s = 0; s < this.spots.length; s++) {
      const { x, y } = this.spots[s]!;
      let c = 0;
      for (const a of army) {
        const dx = a.x - x;
        const dy = a.y - y;
        if (dx * dx + dy * dy <= r2) c += a.w;
      }
      out[s] = c / total;
    }
    return out;
  }

  /** Spot indices, best first, for this placeable given what is already covered. */
  rank(
    p: Placeable,
    opts: { airPriority: boolean; anywhere: boolean; support?: boolean },
  ): number[] {
    const L = this.lanes.length;
    const scores = new Float64Array(this.spots.length);
    if (opts.anywhere) {
      // Global range / economy: least central spot first (leave the good spots for others).
      const t = this.table(CENTRALITY_RANGE);
      for (let s = 0; s < this.spots.length; s++) {
        let c = 0;
        for (let l = 0; l < L; l++) c += t.cov[s * L + l]! / Math.max(1, t.best[l]!);
        scores[s] = -c * this.noise[s]!;
      }
    } else {
      const t = this.table(p.base.range);
      const w = this.weights(p, opts.airPriority);
      for (let s = 0; s < this.spots.length; s++) {
        let c = 0;
        for (let l = 0; l < L; l++) {
          if (w[l] === 0 || t.best[l] === 0) continue;
          c += (w[l]! * t.cov[s * L + l]!) / t.best[l]! / (1 + this.covered[l]!);
        }
        scores[s] = c * this.noise[s]!;
      }
      if (opts.support) {
        const reach = this.reach(p.base.range);
        for (let s = 0; s < this.spots.length; s++)
          scores[s] =
            SUPPORT_LANE_WEIGHT * scores[s]! + SUPPORT_TOWER_WEIGHT * reach[s]! * this.noise[s]!;
      }
    }
    const idx = Array.from({ length: this.spots.length }, (_, i) => i);
    // Stable tie-break on index keeps the order deterministic.
    idx.sort((a, b) => scores[b]! - scores[a]! || a - b);
    return idx;
  }

  /**
   * Best valid spot for `cmdFor(x, y)` (a placeTower or placeHero command), or null if none.
   * `world.check` decides validity; `insufficientCash` counts as a valid spot (cash is the
   * policy's job).
   */
  pick(
    p: Placeable,
    opts: { airPriority: boolean; anywhere: boolean; support?: boolean },
    cmdFor: (x: number, y: number) => Command,
  ): Spot | null {
    for (const s of this.rank(p, opts)) {
      const spot = this.spots[s]!;
      const res = this.world.check(cmdFor(spot.x, spot.y));
      if (res.ok || res.reason === 'insufficientCash') return spot;
      if (res.reason !== 'invalidPlacement') return null; // locked / unknown: no spot will do
    }
    return null;
  }

  /** Record a placed tower so later picks favour the lanes it does not cover. */
  record(p: Placeable, at: Spot, opts: { airPriority: boolean; anywhere: boolean }): void {
    if (opts.anywhere) {
      // Global towers cover every lane they can target about as well as one good tower.
      const w = this.weights(p, opts.airPriority);
      for (let l = 0; l < this.lanes.length; l++) if (w[l]! > 0) this.covered[l]! += 1;
      return;
    }
    const s = this.spotIndex(at);
    if (s < 0) return;
    const t = this.table(p.base.range);
    const w = this.weights(p, opts.airPriority);
    const L = this.lanes.length;
    for (let l = 0; l < L; l++) {
      if (w[l] === 0 || t.best[l] === 0) continue;
      this.covered[l]! += Math.min(MAX_CONTRIBUTION, t.cov[s * L + l]! / t.best[l]!);
    }
  }

  private spotIndex(at: Spot): number {
    return this.spots.findIndex((q) => q.x === at.x && q.y === at.y);
  }
}

/** How the planner should treat a tower or hero. */
export function placementOpts(
  def: TowerDef | HeroDef,
  isTower: boolean,
): {
  airPriority: boolean;
  anywhere: boolean;
  support: boolean;
} {
  const airPriority = def.base.behaviors.some(
    (b) => b.kind === 'drone' && (b as { airPriority?: boolean }).airPriority === true,
  );
  const economy = isTower && (def as TowerDef).category === 'economy';
  return {
    airPriority,
    anywhere: economy || def.base.range >= GLOBAL_RANGE,
    support: SUPPORT_PLACED.has(def.id),
  };
}
