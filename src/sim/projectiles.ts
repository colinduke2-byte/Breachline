/**
 * Struct-of-arrays projectile pool (PLAN §2.4). World-owned: behaviors create projectiles only
 * through `ctx.fireProjectile`; the world moves them, collides them and kills them (tick step 6).
 *
 * Same lifetime rules as the unit store (src/sim/units.ts): an expired/spent projectile is only
 * MARKED dead during the tick and removed by a STABLE `compact()` at tick step 8, so between
 * ticks every slot in [0, count) is live and in fire order (ascending id).
 *
 * Values that buffs affect are RESOLVED AT FIRE TIME and stored here (G0-delta D1): `damage`
 * (buffed amount), `pierce` (buffed, decremented per hit), `splashDamage`, `splashPierce`. The rest
 * of the projectile's behaviour (speed, radius, homing, damage type, onHit, splash radius) is read
 * from its interned `ProjectileSpec` (`spec` = index into `CompiledContent.projectileSpecs`).
 *
 * Hit list (PLAN §2.4, G0 F7, G1 F4): each projectile remembers the ids of the units it hit (and
 * of the extra children those hits spawned) in a fixed ring of `hitCap` ids, so pierce never
 * hits the same unit (or a sibling it just split off) twice. The world passes
 * `CompiledContent.hitListCap` (sized from the content's largest pierce and fan-out, bounded by
 * HIT_LIST_MIN/MAX in constants.ts). Past the cap the oldest id is forgotten.
 *
 * `prevX` / `prevY` are render-only (interpolation) and not snapshotted.
 */
import { HIT_LIST_MIN } from './constants';

export interface ProjectileStoreSnapshot {
  count: number;
  id: number[];
  tower: number[];
  spec: number[];
  visual: number[];
  x: number[];
  y: number[];
  dirX: number[];
  dirY: number[];
  life: number[];
  pierce: number[];
  damage: number[];
  splashDamage: number[];
  splashPierce: number[];
  homing: number[];
  targets: number[];
  hitCount: number[];
  /** Per projectile: its ring entries [0, min(hitCount, hitCap)). */
  hits: number[][];
}

/**
 * Read-only view for the render layer (`world.projectiles`). Between ticks every slot in
 * [0, count) is a live projectile; index with i, key sprites by `id`.
 */
export interface ProjectileView {
  readonly count: number;
  /** Unique, never reused. */
  readonly id: ArrayLike<number>;
  /** Id of the tower that fired it (the tower may have been sold since). */
  readonly tower: ArrayLike<number>;
  /** Index into `world.projectileVisualKeys`. */
  readonly visual: ArrayLike<number>;
  readonly x: ArrayLike<number>;
  readonly y: ArrayLike<number>;
  /** Position at the end of the previous tick (= the muzzle for one fired this tick). */
  readonly prevX: ArrayLike<number>;
  readonly prevY: ArrayLike<number>;
  /** Normalized travel direction (rotate the sprite with Math.atan2(dirY, dirX)). */
  readonly dirX: ArrayLike<number>;
  readonly dirY: ArrayLike<number>;
}

/** Bits of `targets`: which unit domains the projectile can collide with. */
export const HIT_GROUND = 1;
export const HIT_AIR = 2;

const FIELDS = [
  'id',
  'tower',
  'spec',
  'visual',
  'x',
  'y',
  'dirX',
  'dirY',
  'life',
  'pierce',
  'damage',
  'splashDamage',
  'splashPierce',
  'homing',
  'targets',
  'hitCount',
] as const;

const MOVED = [...FIELDS, 'prevX', 'prevY'] as const;
type Moved = (typeof MOVED)[number];
type Column = Int32Array | Float64Array | Uint8Array;

export class ProjectileStore implements ProjectileView {
  count = 0;
  deadCount = 0;
  id: Int32Array;
  tower: Int32Array;
  spec: Int32Array;
  visual: Int32Array;
  x: Float64Array;
  y: Float64Array;
  prevX: Float64Array;
  prevY: Float64Array;
  dirX: Float64Array;
  dirY: Float64Array;
  /** Seconds left before it expires. */
  life: Float64Array;
  /** Hits left. */
  pierce: Int32Array;
  /** Resolved (buffed) damage amount per hit. */
  damage: Float64Array;
  splashDamage: Float64Array;
  splashPierce: Int32Array;
  /** Unit id it steers toward, -1 for none. */
  homing: Int32Array;
  /** HIT_GROUND | HIT_AIR. */
  targets: Uint8Array;
  /** Total hits recorded (the ring position is hitCount % hitCap). */
  hitCount: Int32Array;
  /** Ring of unit ids, `hitCap` per projectile. */
  hits: Int32Array;
  alive: Uint8Array;
  /** Ring size per projectile (ids). Fixed for the store's lifetime. */
  readonly hitCap: number;

  constructor(capacity = 512, hitCap = HIT_LIST_MIN) {
    if (!(hitCap >= 1) || hitCap !== (hitCap | 0)) throw new Error(`bad hit-list cap ${hitCap}`);
    this.hitCap = hitCap;
    this.id = new Int32Array(capacity);
    this.tower = new Int32Array(capacity);
    this.spec = new Int32Array(capacity);
    this.visual = new Int32Array(capacity);
    this.x = new Float64Array(capacity);
    this.y = new Float64Array(capacity);
    this.prevX = new Float64Array(capacity);
    this.prevY = new Float64Array(capacity);
    this.dirX = new Float64Array(capacity);
    this.dirY = new Float64Array(capacity);
    this.life = new Float64Array(capacity);
    this.pierce = new Int32Array(capacity);
    this.damage = new Float64Array(capacity);
    this.splashDamage = new Float64Array(capacity);
    this.splashPierce = new Int32Array(capacity);
    this.homing = new Int32Array(capacity);
    this.targets = new Uint8Array(capacity);
    this.hitCount = new Int32Array(capacity);
    this.hits = new Int32Array(capacity * hitCap);
    this.alive = new Uint8Array(capacity);
  }

  get capacity(): number {
    return this.id.length;
  }

  private grow(): void {
    const cap = this.capacity * 2;
    const cols = this as unknown as Record<Moved | 'alive', Column>;
    for (const f of [...MOVED, 'alive'] as const) {
      const old = cols[f];
      const next =
        old instanceof Float64Array
          ? new Float64Array(cap)
          : old instanceof Uint8Array
            ? new Uint8Array(cap)
            : new Int32Array(cap);
      next.set(old);
      cols[f] = next;
    }
    const hits = new Int32Array(cap * this.hitCap);
    hits.set(this.hits);
    this.hits = hits;
  }

  /** Append a live projectile; returns its index. The caller sets every field it needs. */
  add(id: number): number {
    if (this.count === this.capacity) this.grow();
    const i = this.count++;
    this.id[i] = id;
    this.hitCount[i] = 0;
    this.homing[i] = -1;
    this.alive[i] = 1;
    return i;
  }

  kill(i: number): void {
    if (this.alive[i] !== 1) return;
    this.alive[i] = 0;
    this.deadCount++;
  }

  /** True if unit `unitId` is in projectile i's hit list. */
  hasHit(i: number, unitId: number): boolean {
    const n = this.hitCount[i] as number;
    const cap = this.hitCap;
    const m = n < cap ? n : cap;
    const base = i * cap;
    for (let k = 0; k < m; k++) if (this.hits[base + k] === unitId) return true;
    return false;
  }

  /** Record a hit (overwrites the oldest entry when the ring is full). */
  addHit(i: number, unitId: number): void {
    const n = this.hitCount[i] as number;
    const cap = this.hitCap;
    this.hits[i * cap + (n % cap)] = unitId;
    this.hitCount[i] = n + 1;
  }

  /**
   * G2a F4.2: projectile `to` (just added) starts with a copy of projectile `from`'s hit list
   * (sub-munitions never hit what their parent already hit). No allocation.
   */
  copyHits(from: number, to: number): void {
    const n = this.hitCount[from] as number;
    const cap = this.hitCap;
    const used = n < cap ? n : cap;
    if (used > 0) this.hits.copyWithin(to * cap, from * cap, from * cap + used);
    this.hitCount[to] = n;
  }

  /** Remove dead slots, keeping survivors in order. World-only, once per tick. No allocation. */
  compact(): void {
    if (this.deadCount === 0) return;
    const cap = this.hitCap;
    let w = 0;
    for (let r = 0; r < this.count; r++) {
      if (this.alive[r] !== 1) continue;
      if (w !== r) {
        for (let f = 0; f < MOVED.length; f++) {
          const col = this[MOVED[f] as Moved];
          col[w] = col[r] as number;
        }
        // only the used entries matter (hasHit never reads past min(hitCount, cap))
        const n = this.hitCount[w] as number;
        const used = n < cap ? n : cap;
        if (used > 0) this.hits.copyWithin(w * cap, r * cap, r * cap + used);
        this.alive[w] = 1;
      }
      w++;
    }
    this.count = w;
    this.deadCount = 0;
  }

  /** Only legal between ticks (after compaction). */
  snapshot(): ProjectileStoreSnapshot {
    if (this.deadCount !== 0) throw new Error('projectile snapshot taken mid-tick');
    const n = this.count;
    const out = { count: n } as ProjectileStoreSnapshot;
    for (const f of FIELDS) out[f] = Array.from(this[f].subarray(0, n));
    out.hits = [];
    for (let i = 0; i < n; i++) {
      const cap = this.hitCap;
      const m = Math.min(this.hitCount[i] as number, cap);
      out.hits.push(Array.from(this.hits.subarray(i * cap, i * cap + m)));
    }
    return out;
  }

  restore(s: ProjectileStoreSnapshot): void {
    while (this.capacity < s.count) this.grow();
    this.count = s.count;
    this.deadCount = 0;
    for (const f of FIELDS) (this[f] as Column).set(s[f] as number[]);
    for (let i = 0; i < s.count; i++) {
      const h = s.hits[i] ?? [];
      if (h.length > this.hitCap) throw new Error('projectile snapshot hit list exceeds the cap');
      this.hits.set(h, i * this.hitCap);
      this.prevX[i] = this.x[i] as number;
      this.prevY[i] = this.y[i] as number;
    }
    this.alive.fill(1, 0, s.count);
  }
}
