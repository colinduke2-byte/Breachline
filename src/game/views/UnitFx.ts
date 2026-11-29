/**
 * P5-58: Wave 5 unit tells, drawn into ONE Graphics per frame (cleared and refilled; Phaser
 * reuses its command buffer, so steady state does not allocate):
 *  - shield ring: an arc around every unit whose layer has a shield (`world.shieldMax(type)` > 0),
 *    its sweep = shield left / shield max, over a faint full circle (Aegis). Gameplay tell: kept
 *    on Graphics Low.
 *  - break flash: an expanding white ring on `unitShieldBreak` (off on Low; on Reduce motion it
 *    fades in place without growing).
 *  - heal pulse: a green ring out to the event radius on `unitHeal` with `healed > 0` (Mender;
 *    off on Low; static on Reduce motion).
 * Flashes and pulses live in a fixed ring of struct-of-arrays slots (`VIEWS.unitFx.pool`).
 */
import type Phaser from 'phaser';
import type { World } from '@sim/world';
import { VIEWS } from './viewsConfig';

const F = VIEWS.unitFx;
const K_NONE = 0;
const K_BREAK = 1;
const K_HEAL = 2;

/** Shield sweep in radians for `left` of `max` (0 when there is no shield). Pure. */
export function shieldSweep(left: number, max: number): number {
  if (!(max > 0) || !(left > 0)) return 0;
  return Math.PI * 2 * Math.min(1, left / max);
}

export class UnitFx {
  /** Null in headless test scenes without a Graphics factory (then nothing is drawn). */
  private readonly g: Phaser.GameObjects.Graphics | null;
  private readonly kind = new Uint8Array(F.pool);
  private readonly start = new Float64Array(F.pool);
  private readonly px = new Float64Array(F.pool);
  private readonly py = new Float64Array(F.pool);
  private readonly rad = new Float64Array(F.pool);
  private next = 0;
  private offs: (() => void)[] = [];
  private reduced = false;
  private reduceMotion = false;
  /** Per unit type: max shield HP (0 = none), refreshed every frame (HP scaling can change). */
  private shieldTypes: number[] = [];
  private anyShield = false;

  constructor(scene: Phaser.Scene) {
    this.g =
      typeof scene.add?.graphics === 'function' ? scene.add.graphics().setDepth(F.depth) : null;
  }

  setReducedEffects(low: boolean): void {
    this.reduced = low;
    if (low) this.kind.fill(K_NONE);
  }

  setReduceMotion(on: boolean): void {
    this.reduceMotion = on;
  }

  setWorld(world: World, now: () => number): void {
    for (const off of this.offs) off();
    this.kind.fill(K_NONE);
    this.shieldTypes = world.content.units.map((u) => (u.def.shield ? 1 : 0));
    this.anyShield = this.shieldTypes.some((v) => v > 0);
    const ev = world.events;
    this.offs = [
      ev.on('unitShieldBreak', (e) => {
        if (!this.reduced) this.add(K_BREAK, now(), e.x, e.y, 0);
      }),
      ev.on('unitHeal', (e) => {
        if (!this.reduced && e.healed > 0) this.add(K_HEAL, now(), e.x, e.y, e.radius);
      }),
    ];
  }

  private add(k: number, t: number, x: number, y: number, r: number): void {
    const i = this.next;
    this.next = (i + 1) % F.pool;
    this.kind[i] = k;
    this.start[i] = t;
    this.px[i] = x;
    this.py[i] = y;
    this.rad[i] = r;
  }

  /**
   * Redraw. `xs` / `ys` / `sizes`: the drawn (interpolated) position and display size of unit
   * slots 0..n-1 (UnitViews passes its own per-slot arrays). `nowMs`: the scene clock.
   */
  draw(
    world: World,
    xs: ArrayLike<number>,
    ys: ArrayLike<number>,
    sizes: ArrayLike<number>,
    n: number,
    nowMs: number,
  ): void {
    const g = this.g;
    if (!g) return;
    g.clear();
    if (this.anyShield) {
      const u = world.units;
      for (let i = 0; i < n; i++) {
        const type = u.type[i] as number;
        if (!this.shieldTypes[type]) continue;
        const max = world.shieldMax(type);
        const sweep = shieldSweep(u.shield[i] as number, max);
        if (sweep <= 0) continue;
        const r = (sizes[i] as number) * F.shieldRadiusFrac;
        const x = xs[i] as number;
        const y = ys[i] as number;
        g.lineStyle(F.shieldWidth, F.shieldColor, F.shieldBackAlpha);
        g.strokeCircle(x, y, r);
        g.lineStyle(F.shieldWidth, F.shieldColor, F.shieldAlpha);
        g.beginPath();
        g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + sweep, false);
        g.strokePath();
      }
    }
    for (let i = 0; i < F.pool; i++) {
      const k = this.kind[i] as number;
      if (k === K_NONE) continue;
      const ms = k === K_BREAK ? F.breakMs : F.healMs;
      const t = (nowMs - (this.start[i] as number)) / ms;
      if (t >= 1 || t < 0) {
        this.kind[i] = K_NONE;
        continue;
      }
      const grow = this.reduceMotion ? 1 : t;
      if (k === K_BREAK) {
        const r = F.breakRadius * (1 + (F.breakGrow - 1) * grow);
        g.lineStyle(3, F.breakColor, 1 - t);
        g.strokeCircle(this.px[i] as number, this.py[i] as number, r);
      } else {
        const r =
          (this.rad[i] as number) *
          (this.reduceMotion ? 1 : F.healStartFrac + (1 - F.healStartFrac) * grow);
        g.lineStyle(2, F.healColor, F.healAlpha * (1 - t));
        g.strokeCircle(this.px[i] as number, this.py[i] as number, r);
      }
    }
  }

  /** Flashes / pulses in flight (tests / debug). */
  get active(): number {
    let c = 0;
    for (let i = 0; i < F.pool; i++) if (this.kind[i] !== K_NONE) c++;
    return c;
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.offs = [];
    this.g?.destroy();
  }
}
