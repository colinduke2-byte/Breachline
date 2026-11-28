/**
 * Render view of every drone in flight (P2-02): `world.drones`. Rebuilt by the world after the
 * tower behaviors run (tick step 5), from the `drone` behaviors' states, so it is always in step
 * with the sim. Read it between ticks, like `world.units`:
 *
 *   for (let i = 0; i < d.count; i++) {
 *     sprite = pool.get(d.key[i]);                       // stable while the drone exists
 *     sprite.x = d.prevX[i] + (d.x[i] - d.prevX[i]) * alpha;
 *     sprite.rotation = Math.atan2(d.dirY[i], d.dirX[i]); // heading (normalized)
 *     sprite.frame = world.droneVisualKeys[d.visual[i]];
 *   }
 *
 * `key` = towerId × 256 + behaviorSlot × 16 + droneIndex (MAX_DRONES = 16 per behavior), never
 * reused while the tower stands. A drone whose key disappears was removed (tower sold, or a
 * downgrade of `count`, which upgrades never do). Order: towers by ascending id, then behavior
 * slot, then drone index. Zero-copy typed arrays, valid until the next tick.
 */
export interface DroneView {
  readonly count: number;
  readonly key: ArrayLike<number>;
  readonly tower: ArrayLike<number>;
  readonly x: ArrayLike<number>;
  readonly y: ArrayLike<number>;
  /** Position at the end of the previous tick (render interpolation). */
  readonly prevX: ArrayLike<number>;
  readonly prevY: ArrayLike<number>;
  /** Heading, normalized. */
  readonly dirX: ArrayLike<number>;
  readonly dirY: ArrayLike<number>;
  /** Index into `world.droneVisualKeys`. */
  readonly visual: ArrayLike<number>;
}

/** Key of drone `k` of behavior slot `slot` on tower `towerId` (see `DroneView`). */
export const droneKey = (towerId: number, slot: number, k: number): number =>
  towerId * 256 + slot * 16 + k;

export class DroneStore implements DroneView {
  count = 0;
  key: Int32Array = new Int32Array(64);
  tower: Int32Array = new Int32Array(64);
  x: Float64Array = new Float64Array(64);
  y: Float64Array = new Float64Array(64);
  prevX: Float64Array = new Float64Array(64);
  prevY: Float64Array = new Float64Array(64);
  dirX: Float64Array = new Float64Array(64);
  dirY: Float64Array = new Float64Array(64);
  visual: Int32Array = new Int32Array(64);

  private grow(): void {
    const n = this.key.length * 2;
    const i32 = (a: Int32Array): Int32Array => {
      const b = new Int32Array(n);
      b.set(a);
      return b;
    };
    const f64 = (a: Float64Array): Float64Array => {
      const b = new Float64Array(n);
      b.set(a);
      return b;
    };
    this.key = i32(this.key);
    this.tower = i32(this.tower);
    this.visual = i32(this.visual);
    this.x = f64(this.x);
    this.y = f64(this.y);
    this.prevX = f64(this.prevX);
    this.prevY = f64(this.prevY);
    this.dirX = f64(this.dirX);
    this.dirY = f64(this.dirY);
  }

  /** Append one drone. Grows by doubling (amortized: no allocation in steady state). */
  push(
    key: number,
    tower: number,
    x: number,
    y: number,
    prevX: number,
    prevY: number,
    dirX: number,
    dirY: number,
    visual: number,
  ): void {
    if (this.count === this.key.length) this.grow();
    const i = this.count++;
    this.key[i] = key;
    this.tower[i] = tower;
    this.x[i] = x;
    this.y[i] = y;
    this.prevX[i] = prevX;
    this.prevY[i] = prevY;
    this.dirX[i] = dirX;
    this.dirY[i] = dirY;
    this.visual[i] = visual;
  }
}
