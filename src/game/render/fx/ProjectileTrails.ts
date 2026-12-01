/**
 * P7-50 projectile trails from the FX spec (`projectile.trail`): ribbon trails (a tapering glow
 * strip of stretched `fx:ribbon` segments) and particle trails (puffs dropped every `length` px
 * into FxParticles). Reads `world.projectiles` after the frame's draws (`draw(world, alpha)`),
 * with the same interpolation as ProjectileViews, so the ribbon stays attached to the sprite.
 *
 * Pooled: a fixed set of trail records (ring of points each) and every ribbon segment Image
 * created up front. A projectile that dies leaves its ribbon to fade over `fadeMs`. When every
 * record is busy, new projectiles simply have no ribbon. Graphics Low: no trails at all, and
 * (G7-D2) no segment Images either: they are created the first time a trail draws on High.
 *
 *   const trails = new ProjectileTrails(scene, particles, low);
 *   trails.setWorld(world);
 *   trails.draw(world, alpha, nowMs);   // after ProjectileViews.draw, once per frame
 */
import type Phaser from 'phaser';
import { BLEND_ADD } from './phaserConsts';
import type { World } from '@sim/world';
import { DEPTHS } from '../../config';
import { ribbonTaper } from './fxCurves';
import { ensureFx7Sheet, FX7_SOFT } from './fxSheet';
import { FX_FRAMES, type FxFrame } from './fxSpec';
import { FX_TUNING, recipe } from './fxTuning';
import type { FxParticles } from './FxParticles';
import { fxForWorld, type TowerFxCache } from './resolveFx';

const FREE = 0;
const LIVE = 1;
const DYING = 2;
const KIND_RIBBON = 0;
const KIND_PARTICLE = 1;

export class ProjectileTrails {
  private readonly R = FX_TUNING.trails.ribbons;
  private readonly P = FX_TUNING.trails.points;
  private readonly state = new Uint8Array(this.R);
  private readonly recId = new Float64Array(this.R);
  private readonly seen = new Uint32Array(this.R);
  private readonly dieAt = new Float64Array(this.R);
  private readonly kind = new Uint8Array(this.R);
  private readonly color = new Int32Array(this.R);
  private readonly width = new Float32Array(this.R);
  private readonly len = new Float32Array(this.R);
  private readonly frameIx = new Uint8Array(this.R);
  /** Points ring per record: newest at `head`, `count` valid. */
  private readonly px: Float32Array;
  private readonly py: Float32Array;
  private readonly head = new Int32Array(this.R);
  private readonly count = new Int32Array(this.R);
  /** Particle trails: px travelled since the last puff. */
  private readonly acc = new Float32Array(this.R);
  private readonly byId = new Map<number, number>();
  private readonly segs: Phaser.GameObjects.Image[] = [];
  private segUsed = 0;
  private segShown = 0;
  private frame = 0;
  private freeHint = 0;
  private cache: TowerFxCache | null = null;
  /** Scratch recipe for puffs (mutated per puff, never allocated per frame). */
  private readonly puff = recipe({ frame: 'smoke', additive: false });

  private readonly sheet: string | null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly particles: FxParticles,
    private reduced: boolean,
  ) {
    this.px = new Float32Array(this.R * this.P);
    this.py = new Float32Array(this.R * this.P);
    this.sheet = ensureFx7Sheet(scene);
    if (!reduced) this.ensureSegs();
  }

  /** G7-D2: create every ribbon segment Image once, on the first High use. */
  private ensureSegs(): void {
    if (!this.sheet || this.segs.length > 0) return;
    const n = this.R * (this.P - 1);
    for (let i = 0; i < n; i++) {
      this.segs.push(
        this.scene.add
          .image(-200, -200, this.sheet, 'ribbon')
          .setOrigin(0, 0.5)
          .setBlendMode(BLEND_ADD)
          .setDepth(DEPTHS.projectiles - 0.5)
          .setVisible(false),
      );
    }
  }

  /** Segment Images created so far (tests / perf). */
  get created(): number {
    return this.segs.length;
  }

  setReducedEffects(reduced: boolean): void {
    this.reduced = reduced;
    if (reduced) this.clear();
    else this.ensureSegs();
  }

  setWorld(world: World): void {
    this.cache = fxForWorld(world);
    this.clear();
  }

  /** Live trail records (tests / debug). */
  get active(): number {
    let n = 0;
    for (let r = 0; r < this.R; r++) if (this.state[r] !== FREE) n++;
    return n;
  }

  /** Ribbon segments drawn last frame (tests / debug). */
  get segmentsDrawn(): number {
    return this.segShown;
  }

  draw(world: World, alpha: number, nowMs: number): void {
    this.segUsed = 0;
    if (this.reduced || !this.cache) {
      this.endSegs();
      return;
    }
    const f = ++this.frame;
    const p = world.projectiles;
    const T = FX_TUNING.trails;
    for (let i = 0; i < p.count; i++) {
      const trail = this.cache.forTower(p.tower[i]!).projectile.trail;
      if (!trail) continue;
      const id = p.id[i]!;
      let r = this.byId.get(id);
      if (r === undefined) {
        r = this.alloc(id);
        if (r < 0) continue;
        this.kind[r] = trail.kind === 'ribbon' ? KIND_RIBBON : KIND_PARTICLE;
        this.color[r] = trail.color;
        this.width[r] = trail.width;
        this.len[r] = trail.length;
        this.frameIx[r] = FX_FRAMES.indexOf(trail.frame ?? 'smoke');
      }
      this.seen[r] = f;
      const ppx = p.prevX[i]!;
      const ppy = p.prevY[i]!;
      const cx = ppx + (p.x[i]! - ppx) * alpha;
      const cy = ppy + (p.y[i]! - ppy) * alpha;
      this.push(r, cx, cy, T.minStepPx);
    }
    // Records not seen this frame: their projectile is gone, so they fade out.
    for (let r = 0; r < this.R; r++) {
      if (this.state[r] === LIVE && this.seen[r] !== f) {
        this.state[r] = DYING;
        this.dieAt[r] = nowMs;
      }
      if (this.state[r] === FREE) continue;
      let fade = 1;
      if (this.state[r] === DYING) {
        fade = 1 - (nowMs - this.dieAt[r]!) / T.fadeMs;
        if (fade <= 0 || this.kind[r] === KIND_PARTICLE) {
          this.release(r);
          continue;
        }
      }
      if (this.kind[r] === KIND_RIBBON) this.drawRibbon(r, fade * T.alpha);
    }
    this.endSegs();
  }

  private alloc(id: number): number {
    for (let k = 0; k < this.R; k++) {
      const r = (this.freeHint + k) % this.R;
      if (this.state[r] !== FREE) continue;
      this.freeHint = (r + 1) % this.R;
      this.state[r] = LIVE;
      this.recId[r] = id;
      this.count[r] = 0;
      this.head[r] = 0;
      this.acc[r] = 0;
      this.byId.set(id, r);
      return r;
    }
    return -1;
  }

  private release(r: number): void {
    this.state[r] = FREE;
    this.byId.delete(this.recId[r]!);
  }

  /** Add the current position: replaces the newest point when closer than `minStep`. */
  private push(r: number, x: number, y: number, minStep: number): void {
    const base = r * this.P;
    const n = this.count[r]!;
    if (n > 0) {
      const h = this.head[r]!;
      const dx = x - this.px[base + h]!;
      const dy = y - this.py[base + h]!;
      const d = Math.hypot(dx, dy);
      if (this.kind[r] === KIND_PARTICLE) this.puffs(r, x, y, dx, dy, d);
      if (d < minStep && n > 1) {
        this.px[base + h] = x;
        this.py[base + h] = y;
        return;
      }
    }
    const h = n === 0 ? 0 : (this.head[r]! + 1) % this.P;
    this.head[r] = h;
    this.px[base + h] = x;
    this.py[base + h] = y;
    if (n < this.P) this.count[r] = n + 1;
  }

  /** Particle trails: drop puffs every `len` px along the step just travelled. */
  private puffs(r: number, x: number, y: number, dx: number, dy: number, d: number): void {
    const spacing = this.len[r]!;
    let acc = this.acc[r]! + d;
    let made = 0;
    const TP = FX_TUNING.trailPuffs;
    const q = this.puff;
    q.frame = FX_FRAMES[this.frameIx[r]!] as FxFrame;
    q.size0 = this.width[r]!;
    q.size1 = this.width[r]! * (q.frame === 'smoke' ? 2.2 : 0.5);
    q.lifeMs = TP.lifeMs;
    q.alpha = TP.alpha;
    q.additive = q.frame !== 'smoke' && FX7_SOFT.has(q.frame); // solid frames: outlined, normal blend
    q.gravity = q.frame === 'flame' ? -90 : q.frame === 'smoke' ? -25 : 0;
    q.spinDegPerSec = q.frame === 'crystal' ? 200 : 0;
    while (acc >= spacing && made < TP.maxPerFrame) {
      acc -= spacing;
      const k = d > 0 ? acc / d : 0; // back along the step
      this.particles.burst(q, x - dx * k, y - dy * k, 0, this.color[r]!, 1, false);
      made++;
    }
    this.acc[r] = acc >= spacing ? 0 : acc;
  }

  private drawRibbon(r: number, alpha: number): void {
    const n = this.count[r]!;
    if (n < 2) return;
    const base = r * this.P;
    const maxLen = this.len[r]!;
    const w = this.width[r]!;
    const col = this.color[r]!;
    let h = this.head[r]!;
    let ax = this.px[base + h]!;
    let ay = this.py[base + h]!;
    let walked = 0;
    for (let k = 1; k < n && walked < maxLen; k++) {
      h = (h - 1 + this.P) % this.P;
      const bx = this.px[base + h]!;
      const by = this.py[base + h]!;
      const dx = bx - ax;
      const dy = by - ay;
      let d = Math.hypot(dx, dy);
      if (d < 0.01) continue;
      const room = maxLen - walked;
      const cut = d > room ? room / d : 1;
      const f0 = walked / maxLen;
      walked += d * cut;
      d *= cut;
      const img = this.segs[this.segUsed++];
      if (!img) return;
      const taper = ribbonTaper(f0);
      img
        .setPosition(ax, ay)
        .setRotation(Math.atan2(dy, dx))
        .setDisplaySize(d + 1, Math.max(1, w * taper))
        .setTint(col)
        .setAlpha(alpha * taper);
      if (!img.visible) img.setVisible(true);
      ax += dx * cut;
      ay += dy * cut;
    }
  }

  private endSegs(): void {
    for (let i = this.segUsed; i < this.segShown; i++) this.segs[i]!.setVisible(false);
    this.segShown = this.segUsed;
  }

  clear(): void {
    this.state.fill(FREE);
    this.byId.clear();
    this.segUsed = 0;
    this.endSegs();
  }

  destroy(): void {
    for (const s of this.segs) s.destroy();
    this.segs.length = 0;
  }
}
