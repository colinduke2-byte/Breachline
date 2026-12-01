/**
 * P7-52 HP-driven damage states. UnitOverlays swaps in the `-dmg-0/1/2` frames at 75 / 50 / 25 %
 * of a boss layer's HP; this adds what makes the swap READ:
 * - a spark burst (white / gold / orange streaks, additive) at each stage transition, sized by
 *   the boss, plus a white flash on that boss's HP bar row (BossBars.flash);
 * - a smoke trail (dark puffs from its rear that rise, swell and fade, under the unit sprites so
 *   the boss art stays readable) while the boss is at or below 25 %.
 * Two fixed pools (sparks, smoke) drawn by two Graphics; the oldest entry is recycled when full.
 * Graphics Low: fewer sparks, sparser smoke. Reduce motion keeps both (no flashing or shake).
 */
import type Phaser from 'phaser';
import type { World } from '@sim/world';
import { FEEL } from '../../config';
import { BOSS_FX } from './bossFxConfig';
import { sparkAt } from './bossFxMath';
import type { BossTracker } from './BossTracker';

const D = BOSS_FX.damage;

export class BossDamageFx {
  private readonly sparkG: Phaser.GameObjects.Graphics;
  private readonly smokeG: Phaser.GameObjects.Graphics;
  // sparks: one entry per burst streak
  private readonly sx = new Float64Array(D.sparkPool);
  private readonly sy = new Float64Array(D.sparkPool);
  private readonly sStart = new Float64Array(D.sparkPool).fill(-Infinity);
  private readonly sK = new Int32Array(D.sparkPool);
  private readonly sN = new Int32Array(D.sparkPool);
  private readonly sSeed = new Int32Array(D.sparkPool);
  private readonly sScale = new Float64Array(D.sparkPool);
  private sNext = 0;
  // smoke puffs
  private readonly mx = new Float64Array(D.smokePool);
  private readonly my = new Float64Array(D.smokePool);
  private readonly mStart = new Float64Array(D.smokePool).fill(-Infinity);
  private readonly mSize = new Float64Array(D.smokePool);
  private mNext = 0;
  /** Per tracker slot: when it last puffed. */
  private readonly lastPuff = new Float64Array(D.trackMax).fill(-Infinity);
  private readonly tmp = { dx: 0, dy: 0, ux: 0, uy: 0 };
  private bursts = 0;
  private drawn = false;

  constructor(scene: Phaser.Scene) {
    this.sparkG = scene.add.graphics().setDepth(D.sparkDepth).setBlendMode('ADD');
    this.smokeG = scene.add.graphics().setDepth(D.smokeDepth);
  }

  /** Spark bursts started since the last reset (tests / e2e). */
  get burstCount(): number {
    return this.bursts;
  }

  /** Smoke puffs alive at `now` (tests / e2e). */
  smokeAlive(now: number): number {
    let n = 0;
    for (let i = 0; i < D.smokePool; i++) if (now - (this.mStart[i] as number) < D.smokeMs) n++;
    return n;
  }

  reset(): void {
    this.sStart.fill(-Infinity);
    this.mStart.fill(-Infinity);
    this.lastPuff.fill(-Infinity);
    this.sparkG.clear();
    this.smokeG.clear();
    this.bursts = 0;
    this.drawn = false;
  }

  /** Spark burst of `n` streaks at (x, y) for a boss of hitbox `size`. */
  burst(x: number, y: number, size: number, n: number, now: number): void {
    this.bursts++;
    const seed = (x * 13 + y * 7 + now) | 0;
    for (let k = 0; k < n; k++) {
      const i = this.sNext;
      this.sNext = (i + 1) % D.sparkPool;
      this.sx[i] = x;
      this.sy[i] = y;
      this.sStart[i] = now;
      this.sK[i] = k;
      this.sN[i] = n;
      this.sSeed[i] = seed;
      this.sScale[i] = 0.7 + size / 60;
    }
  }

  /**
   * Follow the tracker: bursts on stage changes (`onStage(slot)` lets the bars flash), smoke for
   * bosses at or below `smokeHpFrac`, then draw.
   */
  update(
    world: World,
    t: BossTracker,
    now: number,
    low: boolean,
    onStage: (slot: number) => void,
  ): void {
    const u = world.units;
    const every = low ? D.smokeLowEveryMs : D.smokeEveryMs;
    for (let r = 0; r < t.count; r++) {
      const s = t.order[r] as number;
      const i = t.unit[s] as number;
      const type = t.type[s] as number;
      const size = (t.sizes[type] as number) * FEEL.unitDisplayPerSize;
      const x = u.x[i] as number;
      const y = u.y[i] as number;
      if (t.stageChanged[s] === 1) {
        this.burst(x, y, size, low ? D.sparkLowCount : D.sparkCount, now);
        onStage(s);
      }
      if (t.fresh[s] === 1) this.lastPuff[s] = -Infinity;
      if (
        (t.ownFrac[s] as number) <= D.smokeHpFrac &&
        now - (this.lastPuff[s] as number) >= every
      ) {
        this.lastPuff[s] = now;
        // behind the boss: opposite its heading, jittered
        const hx = x - (u.prevX[i] as number);
        const hy = y - (u.prevY[i] as number);
        const hl = Math.hypot(hx, hy) || 1;
        const j = ((now * 0.37) % 1) - 0.5;
        const m = this.mNext;
        this.mNext = (m + 1) % D.smokePool;
        this.mx[m] = x - (hx / hl) * size * 0.45 + j * size * 0.3;
        this.my[m] = y - (hy / hl) * size * 0.45 - j * size * 0.2;
        this.mStart[m] = now;
        this.mSize[m] = size;
      }
    }
    this.draw(now);
  }

  private draw(now: number): void {
    let any = false;
    const sg = this.sparkG;
    const mg = this.smokeG;
    if (this.drawn) {
      sg.clear();
      mg.clear();
    }
    for (let i = 0; i < D.smokePool; i++) {
      const age = now - (this.mStart[i] as number);
      if (!(age >= 0 && age < D.smokeMs)) continue;
      any = true;
      const k = age / D.smokeMs;
      const sz = this.mSize[i] as number;
      const rad = sz * (D.smokeR0 + (D.smokeR1 - D.smokeR0) * Math.sqrt(k));
      mg.fillStyle(D.smokeColor, D.smokeAlpha * (1 - k) * (k < 0.1 ? k / 0.1 : 1));
      mg.fillCircle(this.mx[i] as number, (this.my[i] as number) - D.smokeRise * k, rad);
    }
    const o = this.tmp;
    for (let i = 0; i < D.sparkPool; i++) {
      const age = now - (this.sStart[i] as number);
      if (!(age >= 0 && age < D.sparkMs)) continue;
      any = true;
      const k = age / D.sparkMs;
      const sc = this.sScale[i] as number;
      sparkAt(
        this.sK[i] as number,
        this.sN[i] as number,
        this.sSeed[i] as number,
        age / 1000,
        D.sparkSpeed * sc,
        D.sparkDrag,
        o,
      );
      const x = (this.sx[i] as number) + o.dx;
      const y = (this.sy[i] as number) + o.dy;
      const len = D.sparkLen * sc * (1 - k);
      const col = D.sparkColors[(this.sK[i] as number) % D.sparkColors.length] as number;
      sg.lineStyle(3, col, 1 - k * k);
      sg.lineBetween(x - o.ux * len, y - o.uy * len, x, y);
    }
    this.drawn = any;
  }

  destroy(): void {
    this.sparkG.destroy();
    this.smokeG.destroy();
  }
}
