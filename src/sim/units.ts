/**
 * Struct-of-arrays unit store. Dense: indices 0..count-1 are alive; removal swaps the last unit
 * into the hole, so a unit's INDEX (`UnitRef`) is only valid within the current tick. Persistent
 * references (lock-on, homing, hit-lists) use `id`, which is never reused in a match.
 * Grows by doubling (the only allocation); preallocate with a generous initial capacity.
 */
export interface UnitStoreSnapshot {
  count: number;
  id: number[];
  type: number[];
  lane: number[];
  seg: number[];
  distance: number[];
  x: number[];
  y: number[];
  hp: number[];
  mods: number[];
}

const FIELDS = ['id', 'type', 'lane', 'seg', 'distance', 'x', 'y', 'hp', 'mods'] as const;
type Field = (typeof FIELDS)[number];

export class UnitStore {
  count = 0;
  /** Unique, never-reused unit id. */
  id: Int32Array;
  /** Index into `CompiledContent.units`. */
  type: Int32Array;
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
  /** Modifier bitmask (masks.ts). */
  mods: Int32Array;

  constructor(capacity = 2048) {
    this.id = new Int32Array(capacity);
    this.type = new Int32Array(capacity);
    this.lane = new Int32Array(capacity);
    this.seg = new Int32Array(capacity);
    this.distance = new Float64Array(capacity);
    this.x = new Float64Array(capacity);
    this.y = new Float64Array(capacity);
    this.hp = new Float64Array(capacity);
    this.mods = new Int32Array(capacity);
  }

  get capacity(): number {
    return this.id.length;
  }

  private grow(): void {
    const cap = this.capacity * 2;
    for (const f of FIELDS) {
      const old = this[f];
      const next = old instanceof Float64Array ? new Float64Array(cap) : new Int32Array(cap);
      next.set(old);
      (this as Record<Field, Int32Array | Float64Array>)[f] = next;
    }
  }

  /** Append a unit; returns its index. Position fields are set by the caller. */
  add(id: number, type: number, lane: number, distance: number, hp: number, mods: number): number {
    if (this.count === this.capacity) this.grow();
    const i = this.count++;
    this.id[i] = id;
    this.type[i] = type;
    this.lane[i] = lane;
    this.seg[i] = 0;
    this.distance[i] = distance;
    this.x[i] = 0;
    this.y[i] = 0;
    this.hp[i] = hp;
    this.mods[i] = mods;
    return i;
  }

  /** Swap-remove. Iterate backwards when removing during a loop. */
  removeAt(i: number): void {
    const last = --this.count;
    if (i === last) return;
    for (const f of FIELDS) this[f][i] = this[f][last] as number;
  }

  /** Linear scan; fine for occasional lookups. The world keeps a faster id → index path if needed. */
  indexOf(id: number): number {
    for (let i = 0; i < this.count; i++) if (this.id[i] === id) return i;
    return -1;
  }

  snapshot(): UnitStoreSnapshot {
    const n = this.count;
    const out = { count: n } as UnitStoreSnapshot;
    for (const f of FIELDS) out[f] = Array.from(this[f].subarray(0, n));
    return out;
  }

  restore(s: UnitStoreSnapshot): void {
    while (this.capacity < s.count) this.grow();
    this.count = s.count;
    for (const f of FIELDS) this[f].set(s[f]);
  }
}
