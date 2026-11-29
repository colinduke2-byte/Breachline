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
  /**
   * P5-00: the extension columns (`EXT_FIELDS`). OMITTED when every value is 0 (content without
   * shields, phasing, healers, spawners or pulls), so older snapshots and the golden replay keep
   * their exact shape; restore zero-fills them when absent.
   */
  ext?: { [K in ExtField]: number[] };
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
   *   -1     this whole unit was created by popping a regrown layer (an extra child of it),
   *          or (P5-00) by a spawner's `spawnTrail`; none of its layers pay, and all its
   *          children inherit -1
   * A regen growth adds 1 (a -1 unit stays -1). Children of a paying pop start at 0.
   */
  readonly regrown: ArrayLike<number>;
  // ── P5-00 (read API for views: shield ring, phased alpha) ──
  /** Shield HP left on the current layer (0 = none or broken). Max: `world.shieldMax(type)`. */
  readonly shield: ArrayLike<number>;
  /** Seconds until the shield starts recharging (counts down in round time). */
  readonly shieldWait: ArrayLike<number>;
  /** Round seconds since the layer appeared (timed phase cycle). */
  readonly phaseT: ArrayLike<number>;
  /** Round seconds since the last heal pulse (healAura units). */
  readonly healT: ArrayLike<number>;
  /** Round seconds since the last trail spawn (spawnTrail units). */
  readonly trailT: ArrayLike<number>;
  /** Id of the spawner whose trail spawned this unit, 0 = none. */
  readonly trailOwner: ArrayLike<number>;
  /** Seconds of pull immunity left (Gravity Well regrab cooldown). */
  readonly pullCd: ArrayLike<number>;
  /**
   * 1 = phased (untargetable, undamageable). Recomputed after movement each round tick, so it is
   * exact between ticks (snapshotted with the other extension columns).
   */
  readonly phased: ArrayLike<number>;
  /**
   * 1 = revealed by a `reveal` behavior (camo ignored by every query). Recomputed at tick step 4;
   * between ticks it holds the value step 1 of the next tick sees (so it is snapshotted).
   */
  readonly revealed: ArrayLike<number>;
  // ── end P5-00 ──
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

/** P5-00: extension columns, snapshotted only when any value is non-zero (see `ext`). */
const EXT_FIELDS = [
  'shield',
  'shieldWait',
  'phaseT',
  'healT',
  'trailT',
  'trailOwner',
  'pullCd',
  'phased',
  'revealed',
] as const;
export type ExtField = (typeof EXT_FIELDS)[number];

/** Columns moved by compaction and growth but not snapshotted. */
const RENDER_FIELDS = ['prevX', 'prevY'] as const;
const MOVED = [...FIELDS, ...EXT_FIELDS, ...RENDER_FIELDS] as const;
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
  // P5-00 (see UnitView)
  shield: Float64Array;
  shieldWait: Float64Array;
  phaseT: Float64Array;
  healT: Float64Array;
  trailT: Float64Array;
  trailOwner: Int32Array;
  pullCd: Float64Array;
  phased: Uint8Array;
  revealed: Uint8Array;
  // end P5-00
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
    // P5-00
    this.shield = new Float64Array(capacity);
    this.shieldWait = new Float64Array(capacity);
    this.phaseT = new Float64Array(capacity);
    this.healT = new Float64Array(capacity);
    this.trailT = new Float64Array(capacity);
    this.trailOwner = new Int32Array(capacity);
    this.pullCd = new Float64Array(capacity);
    this.phased = new Uint8Array(capacity);
    this.revealed = new Uint8Array(capacity);
    // end P5-00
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
    // P5-00: the world sets the extension columns of units that use them (initLayerExt)
    this.shield[i] = 0;
    this.shieldWait[i] = 0;
    this.phaseT[i] = 0;
    this.healT[i] = 0;
    this.trailT[i] = 0;
    this.trailOwner[i] = 0;
    this.pullCd[i] = 0;
    this.phased[i] = 0;
    this.revealed[i] = 0;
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
    // P5-00: only when some extension value is set (shape-stable for content that never uses it)
    let used = false;
    for (let k = 0; k < EXT_FIELDS.length && !used; k++) {
      const col = this[EXT_FIELDS[k] as ExtField];
      for (let i = 0; i < n; i++) {
        if (col[i] !== 0) {
          used = true;
          break;
        }
      }
    }
    if (used) {
      const ext = {} as { [K in ExtField]: number[] };
      for (const f of EXT_FIELDS) ext[f] = Array.from(this[f].subarray(0, n));
      out.ext = ext;
    }
    return out;
  }

  restore(s: UnitStoreSnapshot): void {
    while (this.capacity < s.count) this.grow();
    this.count = s.count;
    this.deadCount = 0;
    for (const f of FIELDS) this[f].set(s[f]);
    // P5-00: absent = all zero
    for (const f of EXT_FIELDS) {
      const col = this[f];
      col.fill(0, 0, s.count);
      const src = s.ext?.[f];
      if (src) col.set(src);
    }
    this.alive.fill(1, 0, s.count);
    this.savePrev();
  }
}
