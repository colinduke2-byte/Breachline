/**
 * P7-00: the pure core of the light pool (no Phaser, allocation-free after construction), so the
 * recycling, budget and envelope rules are unit-tested (tests/ui/p7-00-render.test.ts).
 *
 * Lights live in a fixed ring of `capacity` slots (struct of arrays). `spawn` writes the next
 * ring slot, so when every slot is busy the OLDEST light is recycled (lights have similar
 * lives). `limit` shrinks the ring at runtime (Graphics Low) without reallocating. A per-frame
 * `budget` caps how many lights can start in one frame (a mass pop must not flood the pool);
 * `force` bypasses it for rare, important lights (explosions).
 *
 *   const slots = new LightSlots(96);
 *   slots.beginFrame(24);                      // once per frame: the frame's spawn budget
 *   slots.spawn(now, x, y, r, 0x4fd8ff, 120, 0.7);
 *   for (let i = 0; i < slots.capacity; i++)   // draw: sample every live slot
 *     if (slots.sample(i, now, out)) draw(slots.x[i], slots.y[i], out.radius, out.alpha, slots.color[i]);
 */
export interface LightSample {
  alpha: number;
  radius: number;
}

/**
 * Light envelope at normalised age `t` (0..1): a linear ramp over `attack`, then a quadratic
 * fade to 0. Pure; 0 outside [0, 1).
 */
export function lightEnvelope(t: number, attack: number): number {
  if (!(t >= 0) || t >= 1) return 0;
  if (t < attack) return attack > 0 ? t / attack : 1;
  const k = 1 - (t - attack) / (1 - attack);
  return k * k;
}

export class LightSlots {
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly radius: Float64Array;
  readonly color: Int32Array;
  readonly start: Float64Array;
  readonly life: Float64Array;
  readonly peak: Float64Array;
  readonly live: Uint8Array;
  private next = 0;
  private limitN: number;
  private budget = Infinity;

  constructor(
    readonly capacity: number,
    private readonly attack = 0.15,
    private readonly grow = 0.35,
  ) {
    this.x = new Float64Array(capacity);
    this.y = new Float64Array(capacity);
    this.radius = new Float64Array(capacity);
    this.color = new Int32Array(capacity);
    this.start = new Float64Array(capacity);
    this.life = new Float64Array(capacity);
    this.peak = new Float64Array(capacity);
    this.live = new Uint8Array(capacity);
    this.limitN = capacity;
  }

  /** Slots in use (≤ capacity). Lights in slots above a new limit are dropped. */
  get limit(): number {
    return this.limitN;
  }

  setLimit(n: number): void {
    const lim = Math.max(0, Math.min(this.capacity, Math.floor(n)));
    for (let i = lim; i < this.capacity; i++) this.live[i] = 0;
    this.limitN = lim;
    if (this.next >= lim) this.next = 0;
  }

  /** Start a frame: at most `budget` non-forced spawns until the next call. */
  beginFrame(budget: number): void {
    this.budget = budget;
  }

  /** Remaining spawn budget this frame. */
  get budgetLeft(): number {
    return this.budget;
  }

  /**
   * Start a light; returns its slot, or -1 when the limit is 0 or the frame budget is spent
   * (unless `force`).
   */
  spawn(
    now: number,
    x: number,
    y: number,
    radius: number,
    color: number,
    lifeMs: number,
    peak: number,
    force = false,
  ): number {
    if (this.limitN === 0) return -1;
    if (!force) {
      if (this.budget <= 0) return -1;
      this.budget--;
    }
    const i = this.next;
    this.next = i + 1 >= this.limitN ? 0 : i + 1;
    this.x[i] = x;
    this.y[i] = y;
    this.radius[i] = radius;
    this.color[i] = color;
    this.start[i] = now;
    this.life[i] = lifeMs > 0 ? lifeMs : 1;
    this.peak[i] = peak;
    this.live[i] = 1;
    return i;
  }

  /**
   * Alpha and radius of slot `i` at `now` into `out`; false (and the slot freed) once it has
   * expired or when it is empty. `growOn` false keeps the radius fixed (Reduce motion).
   */
  sample(i: number, now: number, out: LightSample, growOn = true): boolean {
    if (this.live[i] === 0) return false;
    const t = (now - (this.start[i] as number)) / (this.life[i] as number);
    if (t >= 1 || t < 0) {
      this.live[i] = 0;
      return false;
    }
    out.alpha = (this.peak[i] as number) * lightEnvelope(t, this.attack);
    out.radius = (this.radius[i] as number) * (growOn ? 1 + this.grow * t : 1);
    return true;
  }

  /** Live lights (O(capacity); tests / debug overlay). */
  countLive(): number {
    let n = 0;
    for (let i = 0; i < this.limitN; i++) n += this.live[i] as number;
    return n;
  }

  clear(): void {
    this.live.fill(0);
    this.next = 0;
  }
}
