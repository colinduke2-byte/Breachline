/**
 * Struct-of-arrays unit store.
 *
 * Index stability (G0 F2): during a tick a unit's INDEX (`UnitRef`) never changes.
 *  - Destroying a unit only MARKS it dead (`kill`); queries and loops skip dead slots.
 *  - A popped layer is transformed IN PLACE (same index, same id, new type), so a ref to it now
 *    points at its first child.
 *  - New units (extra children, round spawns) are APPENDED at the end and are visible to later
 *    code in the same tick.
 *  - The world calls `compact()` once per tick at a fixed point in the tick order (see
 *    src/sim/world.ts). Compaction is STABLE (survivors keep their relative order), and that order
 *    is part of determinism: "store order" = spawn/append order of the survivors.
 * Persistent references (lock-on, homing, hit-lists) use `id`, which is never reused in a match.
 * ID ORDER INVARIANT: ids are issued in increasing order and only ever appended, and neither pops
 * (in place) nor compaction (stable) reorder slots, so the store is always sorted by ascending
 * id. `indexOf` relies on it (binary search).
 * Grows by doubling (the only allocation); preallocate with a generous initial capacity.
 *
 * `prevX` / `prevY` are RENDER-ONLY (interpolation): the position at the end of the previous
 * tick (= the spawn position for a unit spawned this tick). They are not part of the snapshot;
 * restore sets them to the current position.
 */
export interface UnitStoreSnapshot {
  count: number;
  id: number[];
  type: number[];
  origin: number[];
  lane: number[];
  seg: number[];
  distance: number[];
  x: number[];
  y: number[];
  hp: number[];
  maxHp: number[];
  mods: number[];
  /** P2-02: seconds until the next regen growth (see `UnitStore.regen`). */
  regen: number[];
  /** G2a F6: regrown-layer watermark (see `UnitView.regrown`). */
  regrown: number[];
}

/**
 * Read-only view of the unit store, for behaviors (`ctx.units`) and the render layer
 * (`world.units`). Index with a `UnitRef`; skip slots where `alive[i] === 0`.
 */
export interface UnitView {
  /** Slots in use, INCLUDING units killed this tick (check `alive`). */
  readonly count: number;
  readonly id: ArrayLike<number>;
  readonly type: ArrayLike<number>;
  readonly origin: ArrayLike<number>;
  readonly lane: ArrayLike<number>;
  readonly seg: ArrayLike<number>;
  readonly distance: ArrayLike<number>;
  readonly x: ArrayLike<number>;
  readonly y: ArrayLike<number>;
  /** Position at the end of the previous tick (render interpolation only). */
  readonly prevX: ArrayLike<number>;
  readonly prevY: ArrayLike<number>;
  readonly hp: ArrayLike<number>;
  readonly maxHp: ArrayLike<number>;
  readonly mods: ArrayLike<number>;
  /**
   * P2-02. Seconds until a `regen` unit grows back one layer (it counts down in the round
   * phase while the unit is below its origin type, and restarts at `rules.regenInterval` on
   * every pop and every growth). Meaningless for units without MOD_REGEN.
   */
  readonly regen: ArrayLike<number>;
  /**
   * G2a F6. Regrown layers pay no pop cash (no regrow farm):
   *   n > 0  the top n layers of this unit were grown back by regen and have not been popped
   *          since; popping one pays $0 and the in-place child keeps n - 1
   *   0      every layer pays (the default)
   *   -1     this whole unit was created by popping a regrown layer (an extra child of it);
   *          none of its layers pay, and all its children inherit -1
   * A regen growth adds 1 (a -1 unit stays -1). Children of a paying pop start at 0.
   */
  readonly regrown: ArrayLike<number>;
  /** 1 = alive, 0 = killed this tick (removed at the next compaction). */
  readonly alive: ArrayLike<number>;
  isAlive(i: number): boolean;
  indexOf(id: number): number;
}

const FIELDS = [
  'id',
  'type',
  'origin',
  'lane',
  'seg',
  'distance',
  'x',
  'y',
  'hp',
  'maxHp',
  'mods',
  'regen', // P2-02
  'regrown', // G2a F6
] as const;

/** Columns moved by compaction and growth but not snapshotted. */
const RENDER_FIELDS = ['prevX', 'prevY'] as const;
const MOVED = [...FIELDS, ...RENDER_FIELDS] as const;
type Moved = (typeof MOVED)[number];
type Column = Int32Array | Float64Array | Uint8Array;

export class UnitStore implements UnitView {
  count = 0;
  /** Number of dead slots awaiting `compact()`. */
  deadCount = 0;
  /** Unique, never-reused unit id. */
  id: Int32Array;
  /** Index into `CompiledContent.units` (current layer). */
  type: Int32Array;
  /**
   * Regen ceiling: the type regen grows back up to. A round spawn's own type; children inherit
   * it, except that a regen unit's split resets it to each child's own type (P4-03,
   * src/sim/modifiers.ts).
   */
  origin: Int32Array;
  /** Index into `CompiledContent.lanes`. */
  lane: Int32Array;
  /** Segment hint for `LanePath.locate`. */
  seg: Int32Array;
  /** Arc length travelled along the lane. */
  distance: Float64Array;
  x: Float64Array;
  y: Float64Array;
  prevX: Float64Array;
  prevY: Float64Array;
  /** Remaining HP of the current layer (may be fractional). */
  hp: Float64Array;
  /** Full HP of the current layer including every multiplier (fortified, rules, freeplay). */
  maxHp: Float64Array;
  /** Modifier bitmask (masks.ts). */
  mods: Int32Array;
  /** P2-02: regen countdown in seconds (see `UnitView.regen`). */
  regen: Float64Array;
  /** G2a F6: regrown-layer watermark (see `UnitView.regrown`). */
  regrown: Int32Array;
  alive: Uint8Array;

  constructor(capacity = 2048) {
    this.id = new Int32Array(capacity);
    this.type = new Int32Array(capacity);
    this.origin = new Int32Array(capacity);
    this.lane = new Int32Array(capacity);
    this.seg = new Int32Array(capacity);
    this.distance = new Float64Array(capacity);
    this.x = new Float64Array(capacity);
    this.y = new Float64Array(capacity);
    this.prevX = new Float64Array(capacity);
    this.prevY = new Float64Array(capacity);
    this.hp = new Float64Array(capacity);
    this.maxHp = new Float64Array(capacity);
    this.mods = new Int32Array(capacity);
    this.regen = new Float64Array(capacity);
    this.regrown = new Int32Array(capacity);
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
  }

  /** Append a live unit; returns its index. Position fields are set by the caller. */
  add(
    id: number,
    type: number,
    origin: number,
    lane: number,
    distance: number,
    hp: number,
    maxHp: number,
    mods: number,
  ): number {
    if (this.count === this.capacity) this.grow();
    const i = this.count++;
    this.id[i] = id;
    this.type[i] = type;
    this.origin[i] = origin;
    this.lane[i] = lane;
    this.seg[i] = 0;
    this.distance[i] = distance;
    this.x[i] = 0;
    this.y[i] = 0;
    this.prevX[i] = 0;
    this.prevY[i] = 0;
    this.hp[i] = hp;
    this.maxHp[i] = maxHp;
    this.mods[i] = mods;
    this.regen[i] = 0;
    this.regrown[i] = 0;
    this.alive[i] = 1;
    return i;
  }

  isAlive(i: number): boolean {
    return i >= 0 && i < this.count && this.alive[i] === 1;
  }

  /** Mark a unit dead. Its slot (and every other index) stays valid until `compact()`. */
  kill(i: number): void {
    if (this.alive[i] !== 1) return;
    this.alive[i] = 0;
    this.deadCount++;
  }

  /** Remove dead slots, keeping survivors in order. World-only, once per tick. No allocation. */
  compact(): void {
    if (this.deadCount === 0) return;
    let w = 0;
    for (let r = 0; r < this.count; r++) {
      if (this.alive[r] !== 1) continue;
      if (w !== r) {
        for (let f = 0; f < MOVED.length; f++) {
          const col = this[MOVED[f] as Moved];
          col[w] = col[r] as number;
        }
        this.alive[w] = 1;
      }
      w++;
    }
    this.count = w;
    this.deadCount = 0;
  }

  /** Index of a LIVE unit by id, or -1. Binary search (the store is sorted by id). */
  indexOf(id: number): number {
    let lo = 0;
    let hi = this.count - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const v = this.id[mid] as number;
      if (v < id) lo = mid + 1;
      else if (v > id) hi = mid - 1;
      else return this.alive[mid] === 1 ? mid : -1;
    }
    return -1;
  }

  /** Copy every position into prevX/prevY (start of a tick). No allocation. */
  savePrev(): void {
    for (let i = 0; i < this.count; i++) {
      this.prevX[i] = this.x[i] as number;
      this.prevY[i] = this.y[i] as number;
    }
  }

  /** Only legal between ticks (after compaction). */
  snapshot(): UnitStoreSnapshot {
    if (this.deadCount !== 0) throw new Error('unit store snapshot taken mid-tick');
    const n = this.count;
    const out = { count: n } as UnitStoreSnapshot;
    for (const f of FIELDS) out[f] = Array.from(this[f].subarray(0, n));
    return out;
  }

  restore(s: UnitStoreSnapshot): void {
    while (this.capacity < s.count) this.grow();
    this.count = s.count;
    this.deadCount = 0;
    for (const f of FIELDS) this[f].set(s[f]);
    this.alive.fill(1, 0, s.count);
    this.savePrev();
  }
}
