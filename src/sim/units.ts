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
 * Grows by doubling (the only allocation); preallocate with a generous initial capacity.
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
  readonly hp: ArrayLike<number>;
  readonly maxHp: ArrayLike<number>;
  readonly mods: ArrayLike<number>;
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
] as const;
type Field = (typeof FIELDS)[number];
type Column = Int32Array | Float64Array | Uint8Array;

export class UnitStore implements UnitView {
  count = 0;
  /** Number of dead slots awaiting `compact()`. */
  deadCount = 0;
  /** Unique, never-reused unit id. */
  id: Int32Array;
  /** Index into `CompiledContent.units` (current layer). */
  type: Int32Array;
  /** Type the unit was spawned as by its round (regen grows back up to this). Children inherit it. */
  origin: Int32Array;
  /** Index into `CompiledContent.lanes`. */
  lane: Int32Array;
  /** Segment hint for `LanePath.locate`. */
  seg: Int32Array;
  /** Arc length travelled along the lane. */
  distance: Float64Array;
  x: Float64Array;
  y: Float64Array;
  /** Remaining HP of the current layer (may be fractional). */
  hp: Float64Array;
  /** Full HP of the current layer including every multiplier (fortified, rules, freeplay). */
  maxHp: Float64Array;
  /** Modifier bitmask (masks.ts). */
  mods: Int32Array;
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
    this.hp = new Float64Array(capacity);
    this.maxHp = new Float64Array(capacity);
    this.mods = new Int32Array(capacity);
    this.alive = new Uint8Array(capacity);
  }

  get capacity(): number {
    return this.id.length;
  }

  private grow(): void {
    const cap = this.capacity * 2;
    const cols = this as unknown as Record<Field | 'alive', Column>;
    for (const f of [...FIELDS, 'alive'] as const) {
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
    this.hp[i] = hp;
    this.maxHp[i] = maxHp;
    this.mods[i] = mods;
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
        for (let f = 0; f < FIELDS.length; f++) {
          const col = this[FIELDS[f] as Field];
          col[w] = col[r] as number;
        }
        this.alive[w] = 1;
      }
      w++;
    }
    this.count = w;
    this.deadCount = 0;
  }

  /** Index of a LIVE unit by id, or -1. Linear scan; fine for occasional lookups. */
  indexOf(id: number): number {
    for (let i = 0; i < this.count; i++) if (this.id[i] === id && this.alive[i] === 1) return i;
    return -1;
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
  }
}
