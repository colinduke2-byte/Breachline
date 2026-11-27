/**
 * Uniform spatial grid over the play area, for range queries on units (targeting, splash,
 * projectile collision). World-internal: behaviors use `ctx.findTarget` / `ctx.queryRadius`,
 * which use this grid; nobody else touches it.
 *
 * Layout: a counting sort of unit indices by cell (`start[c] .. start[c+1]` in `items`), rebuilt
 * from scratch whenever it is stale. Rebuild is O(units + cells) and allocation-free once the
 * buffers have grown to the peak unit count (they grow by doubling, like the unit store).
 * Within a cell, indices are ascending (stable counting sort), but a query that spans several
 * cells visits them in cell order; callers that promise STORE ORDER (`queryRadius`) sort their
 * result with `sortIndices`.
 *
 * Staleness contract (see the world's tick order):
 *  - the grid covers unit indices [0, builtCount) at the positions they had when it was built;
 *  - units APPENDED since (round spawns, extra children from pops) have indices >= builtCount and
 *    callers scan them linearly ("the tail");
 *  - pops transform a unit in place WITHOUT moving it (the first child keeps the parent's
 *    distance), so in-place changes never invalidate the grid;
 *  - movement and compaction change positions/indices: the world calls `invalidate()` after both
 *    (and on restore), and the next query rebuilds.
 * Positions outside the play area are clamped into the edge cells, which keeps queries exact.
 */

export class SpatialGrid {
  readonly cell: number;
  readonly cols: number;
  readonly rows: number;
  /** start[c]..start[c+1] = the slice of `items` holding the units in cell c. */
  readonly start: Int32Array;
  /** Unit indices grouped by cell. */
  items: Int32Array;
  /** Unit slots [0, builtCount) are in the grid; later slots are the tail. */
  builtCount = 0;
  /** False when positions/indices changed since the last rebuild. */
  valid = false;
  private cellOf: Int32Array;
  private readonly cursor: Int32Array;

  constructor(width: number, height: number, cell: number, capacity = 2048) {
    this.cell = cell;
    this.cols = Math.max(1, Math.ceil(width / cell));
    this.rows = Math.max(1, Math.ceil(height / cell));
    const cells = this.cols * this.rows;
    this.start = new Int32Array(cells + 1);
    this.cursor = new Int32Array(cells);
    this.items = new Int32Array(capacity);
    this.cellOf = new Int32Array(capacity);
  }

  /** Column of x, clamped into the grid. */
  col(x: number): number {
    const c = Math.floor(x / this.cell);
    return c < 0 ? 0 : c >= this.cols ? this.cols - 1 : c;
  }

  /** Row of y, clamped into the grid. */
  row(y: number): number {
    const r = Math.floor(y / this.cell);
    return r < 0 ? 0 : r >= this.rows ? this.rows - 1 : r;
  }

  invalidate(): void {
    this.valid = false;
  }

  /** Rebuild from the unit columns. Dead slots (alive[i] !== 1) are left out. */
  rebuild(
    xs: ArrayLike<number>,
    ys: ArrayLike<number>,
    alive: ArrayLike<number>,
    count: number,
  ): void {
    if (count > this.items.length) {
      let cap = this.items.length;
      while (cap < count) cap *= 2;
      this.items = new Int32Array(cap);
      this.cellOf = new Int32Array(cap);
    }
    const start = this.start;
    const cells = this.cols * this.rows;
    start.fill(0);
    for (let i = 0; i < count; i++) {
      if (alive[i] !== 1) {
        this.cellOf[i] = -1;
        continue;
      }
      const c = this.row(ys[i] as number) * this.cols + this.col(xs[i] as number);
      this.cellOf[i] = c;
      start[c + 1] = (start[c + 1] as number) + 1;
    }
    for (let c = 0; c < cells; c++) {
      start[c + 1] = (start[c + 1] as number) + (start[c] as number);
      this.cursor[c] = start[c] as number;
    }
    for (let i = 0; i < count; i++) {
      const c = this.cellOf[i] as number;
      if (c < 0) continue;
      const k = this.cursor[c] as number;
      this.items[k] = i;
      this.cursor[c] = k + 1;
    }
    this.builtCount = count;
    this.valid = true;
  }
}

/** Sort `a[0..n)` ascending in place (heapsort: O(n log n), no recursion, no allocation). */
export function sortIndices(a: Int32Array, n: number): void {
  if (n < 2) return;
  if (n <= 16) {
    for (let i = 1; i < n; i++) {
      const v = a[i] as number;
      let j = i - 1;
      while (j >= 0 && (a[j] as number) > v) {
        a[j + 1] = a[j] as number;
        j--;
      }
      a[j + 1] = v;
    }
    return;
  }
  for (let i = (n >> 1) - 1; i >= 0; i--) siftDown(a, i, n);
  for (let end = n - 1; end > 0; end--) {
    const t = a[0] as number;
    a[0] = a[end] as number;
    a[end] = t;
    siftDown(a, 0, end);
  }
}

function siftDown(a: Int32Array, i: number, n: number): void {
  const v = a[i] as number;
  for (;;) {
    let c = 2 * i + 1;
    if (c >= n) break;
    if (c + 1 < n && (a[c + 1] as number) > (a[c] as number)) c++;
    if ((a[c] as number) <= v) break;
    a[i] = a[c] as number;
    i = c;
  }
  a[i] = v;
}
