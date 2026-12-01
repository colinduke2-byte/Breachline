/**
 * Tower FX (P2-31): renders the visual-only `towerFx` event (chain segments, instant beams, the
 * continuous ramp beam, burst / freeze rings) and the strikes of abilities (`abilityUsed`:
 * orbital column, ability rings, Tempest flash, Absolute Zero frost). Everything is pooled:
 * effects live in a fixed ring of struct-of-arrays slots, and drawing takes Images from per-texture
 * pools that only grow to the high-water mark (no per-frame allocation).
 *
 * Event payloads are pooled by the sim, so handlers copy what they keep. Timing uses the scene
 * clock handed to `update`, like Effects. Graphics Low (`reducedEffects`): fewer lightning
 * segments, no glow passes, no screen flash, half-strength frost.
 *
 * P7-50: chains, tracers, beams, ramps and burst rings take their colours, width and zig-zag
 * from the tower's FX spec (`beam` block of render/fx/towerFx.ts, resolved per tier); chains get
 * an edge-glow pass on High. Spec-less towers use DEFAULT_FX, the pre-7B look.
 */
import type Phaser from 'phaser';
import { BLEND_ADD } from '../render/fx/phaserConsts';
import type { World } from '@sim/world';
import { DEPTHS } from '../config';
import { PLAY_AREA } from '../layout';
import { TOWER_FX as C, type AbilityFxPart } from './fxConfig';
import {
  easeOut,
  findRampSlot,
  frostAlpha,
  fxProgress,
  jagOffset,
  lerp,
  rampThickness,
} from './fxMath';
import { HazardViews } from './HazardViews';
import { motionPrefs } from '../ui/transitions'; // P5-58
import { SupportFx } from './SupportFx';
import { fxForWorld, type TowerFxCache } from '../render/fx/resolveFx'; // P7-50
import { lighten } from '../render/fx/fxCurves'; // P7-50
import { screenFlashGate } from '../render/fx/screenFlash';

type Img = Phaser.GameObjects.Image;

const K_NONE = 0;
const K_CHAIN = 1;
const K_BEAM = 2;
const K_BURST = 3;
const K_RAMP = 4;
const K_COLUMN = 5;
const K_RING = 6;
const K_TRACER = 7;
// P5-58: Wave 5 tower FX
const K_PULL = 8;
const K_IMPLODE = 9;
const K_CONE = 10;
const K_FIRE_RING = 11;
const K_UNLOCK = 12; // P5-56 tier unlocked: a ring on each tower of the type

/** A lazily-grown pool of Images sharing one texture (and blend mode). */
class ImagePool {
  private readonly items: Img[] = [];
  private used = 0;
  private shown = 0;
  readonly ok: boolean;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly key: string,
    private readonly depth: number,
    private readonly additive: boolean,
    private readonly lineOrigin: boolean,
    /** P5-58: custom horizontal origin (cone art apex); NaN = centre / line origin. */
    private readonly originX = NaN,
  ) {
    this.ok = scene.textures.exists(key);
  }

  begin(): void {
    this.used = 0;
  }

  take(): Img | null {
    if (!this.ok) return null;
    let s = this.items[this.used];
    if (!s) {
      s = this.scene.add.image(-100, -100, this.key).setDepth(this.depth);
      if (this.additive) s.setBlendMode(BLEND_ADD);
      if (this.lineOrigin) s.setOrigin(0, 0.5);
      else if (!Number.isNaN(this.originX)) s.setOrigin(this.originX, 0.5); // P5-58
      this.items.push(s);
    }
    this.used++;
    if (!s.visible) s.setVisible(true);
    return s;
  }

  end(): void {
    for (let i = this.used; i < this.shown; i++) (this.items[i] as Img).setVisible(false);
    this.shown = this.used;
  }

  destroy(): void {
    for (const s of this.items) s.destroy();
    this.items.length = 0;
  }
}

export class TowerFx {
  private readonly n = C.pool;
  private readonly kind = new Uint8Array(this.n);
  private readonly start = new Float64Array(this.n);
  private readonly life = new Float64Array(this.n);
  private readonly x0 = new Float64Array(this.n);
  private readonly y0 = new Float64Array(this.n);
  private readonly x1 = new Float64Array(this.n);
  private readonly y1 = new Float64Array(this.n);
  private readonly val = new Float64Array(this.n);
  private readonly tid = new Int32Array(this.n);
  private readonly uid = new Int32Array(this.n);
  private readonly seed = new Float64Array(this.n);
  private readonly color = new Int32Array(this.n);
  // P7-50: FX spec beam look per slot (edge glow colour, width ×, zig-zag px)
  private readonly edge = new Int32Array(this.n);
  private readonly wmul = new Float32Array(this.n).fill(1);
  private readonly jit = new Float32Array(this.n);
  private fx: TowerFxCache | null = null;
  private next = 0;
  private now = 0;
  private seedCounter = 1;
  private offs: (() => void)[] = [];
  private world: World | null = null;
  /** tower id -> whether its chain draws as a straight tracer (filled lazily, cleared per world). */
  private readonly tracerOf = new Map<number, boolean>();
  private readonly arcs: ImagePool;
  private readonly streaks: ImagePool;
  private readonly beams: ImagePool;
  private readonly beamGlow: ImagePool;
  private readonly rings: ImagePool;
  // P5-58: Gravity Well pulse / Singularity implosion, Inferno cone / Phoenix Furnace ring
  private readonly pulls: ImagePool;
  private readonly implosions: ImagePool;
  private readonly cones: ImagePool;
  private readonly fireRings: ImagePool;
  /** tower id -> its `burst` draws the implosion (filled lazily, cleared per world). */
  private readonly implodeOf = new Map<number, boolean>();
  // end P5-58
  private readonly screen: Phaser.GameObjects.Rectangle;
  /** P3-32: Spike Strips on the track and hero / Support Drop FX; driven by this class's lifecycle. */
  readonly hazards: HazardViews;
  readonly support: SupportFx;
  private flashStart = -Infinity;
  private flashMs = 1;
  private flashColor = 0xffffff;
  private flashAlpha = 0;
  private frostStart = -Infinity;
  private frostMs = 1;
  private frostColor = 0xffffff;
  private frostPeak = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private reducedEffects: boolean,
  ) {
    const d = C.depth;
    this.hazards = new HazardViews(scene);
    this.support = new SupportFx(scene, reducedEffects);
    this.arcs = new ImagePool(scene, 'proj-arc', d, true, true);
    this.streaks = new ImagePool(scene, 'proj-sniper', d, false, true);
    this.beams = new ImagePool(scene, 'proj-laser-beam', d + 0.2, false, true);
    this.beamGlow = new ImagePool(scene, 'proj-laser-beam', d + 0.1, true, true);
    this.rings = new ImagePool(scene, 'proj-cryo', d, false, false);
    // P5-58
    this.pulls = new ImagePool(scene, C.pull.key, d - 0.2, false, false);
    this.implosions = new ImagePool(scene, C.implosion.key, d, false, false);
    this.cones = new ImagePool(scene, C.cone.key, d - 0.1, true, false, C.cone.apexX);
    this.fireRings = new ImagePool(scene, C.cone.ringKey, d - 0.1, true, false);
    this.screen = scene.add
      .rectangle(
        PLAY_AREA.x + PLAY_AREA.w / 2,
        PLAY_AREA.y + PLAY_AREA.h / 2,
        PLAY_AREA.w,
        PLAY_AREA.h,
        0xffffff,
      )
      .setDepth(DEPTHS.effects + 3)
      .setScrollFactor(0)
      .setVisible(false);
  }

  setReducedEffects(reduced: boolean): void {
    this.reducedEffects = reduced;
    this.support.setReducedEffects(reduced);
  }

  /** Subscribe to a (new) world's events and drop running effects. */
  setWorld(world: World): void {
    for (const off of this.offs) off();
    this.kind.fill(K_NONE);
    this.world = world;
    this.fx = fxForWorld(world); // P7-50
    this.tracerOf.clear();
    this.implodeOf.clear(); // P5-58
    this.flashStart = this.frostStart = -Infinity;
    screenFlashGate.reset(); // G7-D1
    this.hazards.setWorld(world);
    this.support.setWorld(world);
    const ev = world.events;
    this.offs = [
      ev.on('towerFx', (e) => {
        switch (e.fx) {
          case 'chain':
            if (this.isTracer(e.towerId, e.behaviorId)) {
              this.add(
                K_TRACER,
                C.tracer.ms,
                e.x0,
                e.y0,
                e.x1,
                e.y1,
                e.value,
                e.towerId,
                C.tracer.color,
                e.value * C.chain.staggerMs,
              );
              break;
            }
            this.add(
              K_CHAIN,
              C.chain.ms,
              e.x0,
              e.y0,
              e.x1,
              e.y1,
              e.value,
              e.towerId,
              C.chain.color,
              e.value * C.chain.staggerMs,
            );
            break;
          case 'beam':
            this.add(
              K_BEAM,
              C.beam.ms,
              e.x0,
              e.y0,
              e.x1,
              e.y1,
              e.value,
              e.towerId,
              C.beam.color,
              0,
            );
            break;
          case 'burst':
            // P5-58: the Singularity's burst is an implosion
            if (this.isImplosion(e.towerId)) {
              this.add(
                K_IMPLODE,
                this.fxLife(C.implosion.ms),
                e.x0,
                e.y0,
                e.x0,
                e.y0,
                e.value,
                e.towerId,
                0xffffff,
                0,
              );
              break;
            }
            this.add(
              K_BURST,
              C.burst.ms,
              e.x0,
              e.y0,
              e.x0,
              e.y0,
              e.value,
              e.towerId,
              C.burst.color,
              0,
            );
            break;
          case 'ramp':
            this.ramp(e.towerId, e.unitId, e.x0, e.y0, e.x1, e.y1, e.value);
            break;
          // P5-58
          case 'pull':
            this.add(
              K_PULL,
              this.fxLife(C.pull.ms),
              e.x0,
              e.y0,
              e.x0,
              e.y0,
              e.value,
              e.towerId,
              0xffffff,
              0,
            );
            break;
          case 'cone':
            if (e.value >= C.cone.ringAngle)
              this.add(
                K_FIRE_RING,
                this.fxLife(C.cone.ringMs),
                e.x0,
                e.y0,
                e.x1,
                e.y1,
                e.value,
                e.towerId,
                0xffffff,
                0,
              );
            else
              this.add(
                K_CONE,
                this.fxLife(C.cone.ms),
                e.x0,
                e.y0,
                e.x1,
                e.y1,
                e.value,
                e.towerId,
                0xffffff,
                0,
              );
            break;
          // end P5-58
        }
      }),
      ev.on('abilityUsed', (e) => {
        const parts = C.abilities[e.abilityId];
        if (parts) for (const p of parts) this.ability(p, e.x, e.y);
      }),
      // P5-58 (P5-56): a tier unlocked mid-match: a ring on every tower of that type (not on Low)
      ev.on('towerUpgradeUnlocked', (e) => {
        if (this.reducedEffects || !this.world) return;
        const u = C.unlockRing;
        for (const t of this.world.towerList())
          if (t.state.type === e.towerType)
            this.add(
              K_UNLOCK,
              u.ms,
              t.state.x,
              t.state.y,
              t.state.x,
              t.state.y,
              u.radius,
              t.state.id,
              u.color,
              0,
            );
      }),
      // P3-32: point drops reuse the strike parts (the orbital column)
      ev.on('supportDropUsed', (e) => {
        const parts = C.drops[e.dropId];
        if (parts && e.hasPoint) for (const p of parts) this.ability(p, e.x, e.y);
      }),
    ];
  }

  /** Active effect slots (tests / debug). */
  get active(): number {
    let c = 0;
    for (let i = 0; i < this.n; i++) if (this.kind[i] !== K_NONE) c++;
    return c;
  }

  /**
   * Live effect slots per kind index (none, chain, beam, burst, ramp, column, ring, tracer; P5-58:
   * pull, implosion, cone, fire ring); debug / screenshots.
   */
  activeByKind(): number[] {
    const out = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < this.n; i++) out[this.kind[i] as number]!++;
    return out;
  }

  /** P5-58: effect life, shortened on Graphics Low. */
  private fxLife(ms: number): number {
    return this.reducedEffects ? ms * C.lowLifeScale : ms;
  }

  /** P5-58: is this tower one whose `burst` is drawn as an implosion (Singularity)? Cached. */
  private isImplosion(towerId: number): boolean {
    let r = this.implodeOf.get(towerId);
    if (r === undefined) {
      const type = this.world?.getTower(towerId)?.state.type;
      r = type !== undefined && C.implosion.towers.includes(type);
      this.implodeOf.set(towerId, r);
    }
    return r;
  }

  /** Does this tower's chain behavior carry a tracer visual key (Rail Sniper)? Cached per tower. */
  private isTracer(towerId: number, behaviorId: string): boolean {
    let r = this.tracerOf.get(towerId);
    if (r === undefined) {
      r = false;
      const t = this.world?.getTower(towerId);
      const def = t ? this.world?.content.towers.get(t.state.type)?.def : undefined;
      const b = def?.base.behaviors.find((x) => x.id === behaviorId);
      if (b && 'visualKey' in b && typeof b.visualKey === 'string')
        r = (C.tracer.keys as readonly string[]).includes(b.visualKey);
      this.tracerOf.set(towerId, r);
    }
    return r;
  }

  private add(
    k: number,
    ms: number,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    v: number,
    tid: number,
    color: number,
    delayMs: number,
  ): number {
    const i = this.next;
    this.next = (i + 1) % this.n;
    this.kind[i] = k;
    this.start[i] = this.now + delayMs;
    this.life[i] = ms;
    this.x0[i] = x0;
    this.y0[i] = y0;
    this.x1[i] = x1;
    this.y1[i] = y1;
    this.val[i] = v;
    this.tid[i] = tid;
    this.uid[i] = -1;
    this.color[i] = color;
    this.seed[i] = this.seedCounter++;
    // P7-50: spec beam look (core replaces the colour of beam kinds; burst rings use the edge)
    const b = tid >= 0 && this.fx ? this.fx.forTower(tid).beam : null;
    this.edge[i] = b ? b.edge : color;
    this.wmul[i] = b ? b.width : 1;
    this.jit[i] = b ? b.jitter : C.chain.jagPx;
    if (b && (k === K_CHAIN || k === K_TRACER || k === K_BEAM || k === K_RAMP))
      this.color[i] = b.core;
    else if (b && k === K_BURST) this.color[i] = lighten(b.edge, 0.55);
    return i;
  }

  /** One slot per locked beam (tower id + unit id); every event refreshes it, it lingers `graceMs`. */
  private ramp(
    tid: number,
    uid: number,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    v: number,
  ): void {
    let i = findRampSlot(this.kind, this.tid, this.uid, K_RAMP, tid, uid);
    if (i < 0) {
      i = this.add(K_RAMP, C.ramp.graceMs, x0, y0, x1, y1, v, tid, C.ramp.color, 0);
      this.uid[i] = uid;
    }
    this.start[i] = this.now;
    this.x0[i] = x0;
    this.y0[i] = y0;
    this.x1[i] = x1;
    this.y1[i] = y1;
    this.val[i] = v;
  }

  private ability(p: AbilityFxPart, x: number, y: number): void {
    switch (p.kind) {
      case 'column':
        this.add(K_COLUMN, p.ms, x, y, x, y, p.width, -1, p.color, 0);
        break;
      case 'ring':
        this.add(K_RING, p.ms, x, y, x, y, p.radius, -1, p.color, 0);
        break;
      case 'flash':
        // G7-D1: full-screen flashes share one ≥ 1 s gap (render/fx/screenFlash.ts)
        if (this.reducedEffects || !screenFlashGate.request(this.now)) break;
        this.flashStart = this.now;
        this.flashMs = p.ms;
        this.flashColor = p.color;
        this.flashAlpha = p.alpha;
        break;
      case 'frost':
        this.frostStart = this.now;
        this.frostMs = p.ms;
        this.frostColor = p.color;
        this.frostPeak = p.alpha * (this.reducedEffects ? C.reducedFrostScale : 1);
        break;
    }
  }

  /** Draw every live effect. `nowMs` is the scene clock. */
  update(nowMs: number): void {
    this.now = nowMs;
    this.hazards.update(nowMs);
    this.support.update(nowMs);
    this.arcs.begin();
    this.streaks.begin();
    this.beams.begin();
    this.beamGlow.begin();
    this.rings.begin();
    this.pulls.begin(); // P5-58
    this.implosions.begin();
    this.cones.begin();
    this.fireRings.begin();
    for (let i = 0; i < this.n; i++) {
      const k = this.kind[i] as number;
      if (k === K_NONE) continue;
      const s0 = this.start[i] as number;
      const life = this.life[i] as number;
      if (nowMs >= s0 + life) {
        this.kind[i] = K_NONE;
        continue;
      }
      const t = fxProgress(nowMs, s0, life);
      if (t < 0) continue; // delayed (chain stagger)
      const x0 = this.x0[i] as number;
      const y0 = this.y0[i] as number;
      const x1 = this.x1[i] as number;
      const y1 = this.y1[i] as number;
      const v = this.val[i] as number;
      const col = this.color[i] as number;
      switch (k) {
        case K_CHAIN:
          this.drawChain(i, t, nowMs - s0, x0, y0, x1, y1, col);
          break;
        case K_BEAM: {
          const w =
            Math.max(C.beam.minThickness, v * C.beam.widthScale) * (1 - 0.5 * t) * this.wmul[i]!;
          if (!this.reducedEffects)
            this.seg(
              this.beamGlow,
              x0,
              y0,
              x1,
              y1,
              w * C.beam.glowScale,
              C.beam.glowAlpha * (1 - t),
              this.edge[i]!, // P7-50
            );
          this.seg(this.streaks, x0, y0, x1, y1, w, 1 - t * t, col);
          break;
        }
        case K_TRACER: {
          const w = C.tracer.thickness * (1 - 0.5 * t) * this.wmul[i]!;
          if (!this.reducedEffects)
            this.seg(
              this.beamGlow,
              x0,
              y0,
              x1,
              y1,
              w * C.tracer.glowScale,
              C.tracer.glowAlpha * (1 - t),
              this.edge[i]!, // P7-50
            );
          this.seg(this.streaks, x0, y0, x1, y1, w, 1 - t * t, col);
          break;
        }
        case K_BURST:
          this.drawRing(x0, y0, v, C.burst.startFrac, t, C.burst.alpha, col);
          break;
        case K_RING:
          this.drawRing(x0, y0, v, 0.1, t, 0.9, col);
          break;
        case K_UNLOCK: // P5-58: Reduce motion fades it in place (start fraction 1 = no growth)
          this.drawRing(x0, y0, v, motionPrefs().reduce ? 1 : 0.4, t, C.unlockRing.alpha, col);
          break;
        case K_RAMP: {
          const th = rampThickness(v, C.ramp.thicknessMin, C.ramp.thicknessMax) * this.wmul[i]!;
          this.seg(this.beams, x0, y0, x1, y1, th, 1 - t, col);
          if (!this.reducedEffects) {
            const a = lerp(C.ramp.glowAlphaMin, C.ramp.glowAlphaMax, Math.min(1, Math.max(0, v)));
            this.seg(
              this.beamGlow,
              x0,
              y0,
              x1,
              y1,
              th * C.ramp.glowScale,
              a * (1 - t),
              this.edge[i]!, // P7-50 (spec edge; DEFAULT keeps C.ramp.glowColor's role)
            );
          }
          break;
        }
        // P5-58
        case K_PULL:
          this.drawSpin(this.pulls, x0, y0, v, C.pull, t);
          break;
        case K_IMPLODE:
          this.drawSpin(this.implosions, x0, y0, v, C.implosion, t);
          break;
        case K_CONE:
          this.drawCone(x0, y0, x1, y1, v, t);
          break;
        case K_FIRE_RING: {
          const img = this.fireRings.take();
          if (!img) break;
          const r = Math.hypot(x1 - x0, y1 - y0);
          const d = r * 2 * lerp(0.6, 1, easeOut(t));
          img
            .setPosition(x0, y0)
            .setDisplaySize(d, d)
            .setAlpha(C.cone.alpha * (1 - t) * (this.reducedEffects ? C.lowAlpha : 1));
          break;
        }
        // end P5-58
        case K_COLUMN: {
          const w = v * (1 - t);
          this.seg(this.streaks, x0, y0 - C.columnHeight, x0, y0, w, 1 - t * t, col);
          if (!this.reducedEffects)
            this.seg(this.streaks, x0, y0 - C.columnHeight, x0, y0, w * 0.4, 1 - t, 0xffffff);
          break;
        }
      }
    }
    this.arcs.end();
    this.streaks.end();
    this.beams.end();
    this.beamGlow.end();
    this.rings.end();
    this.pulls.end(); // P5-58
    this.implosions.end();
    this.cones.end();
    this.fireRings.end();
    this.updateScreen(nowMs);
  }

  private updateScreen(nowMs: number): void {
    const s = this.screen;
    const ft = fxProgress(nowMs, this.flashStart, this.flashMs);
    if (ft >= 0) {
      s.setFillStyle(this.flashColor, this.flashAlpha * (1 - ft) * (1 - ft)).setVisible(true);
      return;
    }
    const rt = fxProgress(nowMs, this.frostStart, this.frostMs);
    if (rt >= 0) {
      s.setFillStyle(this.frostColor, frostAlpha(rt, this.frostPeak)).setVisible(true);
      return;
    }
    if (s.visible) s.setVisible(false);
  }

  /** One lightning segment: a jagged polyline of arc-art pieces that re-rolls every flickerMs. */
  private drawChain(
    i: number,
    t: number,
    elapsed: number,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    col: number,
  ): void {
    const n = this.reducedEffects ? C.chain.segmentsReduced : C.chain.segments;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const seed = (this.seed[i] as number) * 17 + Math.floor(elapsed / C.chain.flickerMs);
    const jag = this.jit[i]!; // P7-50: spec zig-zag
    const th = C.chain.thickness * (1 - 0.4 * t) * this.wmul[i]!;
    const glow = !this.reducedEffects; // P7-50: edge glow pass on High
    let px = x0;
    let py = y0;
    for (let j = 1; j <= n; j++) {
      const f = j / n;
      const off = jagOffset(seed, j, n, jag);
      const qx = x0 + dx * f + nx * off;
      const qy = y0 + dy * f + ny * off;
      if (glow) this.seg(this.beamGlow, px, py, qx, qy, th * 2.2, 0.35 * (1 - t), this.edge[i]!);
      this.seg(this.arcs, px, py, qx, qy, th, 1 - t * t, col);
      px = qx;
      py = qy;
    }
  }

  private drawRing(
    x: number,
    y: number,
    radius: number,
    startFrac: number,
    t: number,
    alpha: number,
    col: number,
  ): void {
    const img = this.rings.take();
    if (!img) return;
    const d = radius * 2 * lerp(startFrac, 1, easeOut(t));
    img
      .setPosition(x, y)
      .setDisplaySize(d, d)
      .setAlpha(alpha * (1 - t))
      .setTint(col);
  }

  /**
   * P5-58: a radial art (pulse / implosion) shrinking from `startFrac` to `endFrac` of `radius`
   * while it fades (and spins, except on Low).
   */
  private drawSpin(
    pool: ImagePool,
    x: number,
    y: number,
    radius: number,
    p: { startFrac: number; endFrac: number; alpha: number; spinRad: number },
    t: number,
  ): void {
    const img = pool.take();
    if (!img) return;
    const d = radius * 2 * lerp(p.startFrac, p.endFrac, easeOut(t));
    img
      .setPosition(x, y)
      .setDisplaySize(d, d)
      .setRotation(this.reducedEffects ? 0 : p.spinRad * t)
      .setAlpha(p.alpha * (1 - t * t) * (this.reducedEffects ? C.lowAlpha : 1));
  }

  /** P5-58: the Inferno cone art from the apex (x0, y0) to the tip (x1, y1), `angleDeg` wide. */
  private drawCone(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    angleDeg: number,
    t: number,
  ): void {
    const img = this.cones.take();
    if (!img) return;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    const w = Math.max(C.cone.minWidth, 2 * len * Math.tan(((angleDeg / 2) * Math.PI) / 180));
    img
      .setPosition(x0, y0)
      .setRotation(Math.atan2(dy, dx))
      .setDisplaySize(len, w)
      .setAlpha(C.cone.alpha * (1 - t) * (this.reducedEffects ? C.lowAlpha : 1));
  }

  /** Stretch a line-origin image from (x0, y0) to (x1, y1). */
  private seg(
    pool: ImagePool,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    thick: number,
    alpha: number,
    col: number,
  ): void {
    const img = pool.take();
    if (!img) return;
    const dx = x1 - x0;
    const dy = y1 - y0;
    img
      .setPosition(x0, y0)
      .setRotation(Math.atan2(dy, dx))
      .setDisplaySize(Math.hypot(dx, dy) + 2, thick)
      .setAlpha(alpha)
      .setTint(col);
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.offs = [];
    this.arcs.destroy();
    this.streaks.destroy();
    this.beams.destroy();
    this.beamGlow.destroy();
    this.rings.destroy();
    this.pulls.destroy(); // P5-58
    this.implosions.destroy();
    this.cones.destroy();
    this.fireRings.destroy();
    this.screen.destroy();
    this.hazards.destroy();
    this.support.destroy();
  }
}
