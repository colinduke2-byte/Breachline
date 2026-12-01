/**
 * Draws sim units (read-only, PLAN §2.1). One pooled Image per unit SLOT, refreshed every frame
 * from `world.units` (zero-copy typed columns). Steady state: no allocations; the pool only grows
 * when more units are alive than ever before.
 *
 * Identity: slots compact when units die, so a sprite can move to a different unit between
 * frames. Each sprite remembers the unit id it drew last (`spriteId`); per-unit state (facing) is
 * reset when the id changes, so nothing leaks from one unit to another. Position needs no
 * per-id history: the sim's `prevX/prevY` columns give the interpolation start.
 *
 * Texture: `content.units[type].def.visualKey`, swapped in place when a layer pops (same id,
 * new type). Modifier tells (P2-22): camo = 50% alpha + dashed ring, regen = pulsing pip, flying =
 * larger + thrusters + shadow and drawn above ground units, fortified = tint; boss damage stages
 * and status overlays come from `UnitOverlays`, boss explosions from `BossExplosions`.
 *
 * P5-30 Graphics Low ("lite"): each unit is ONE sprite. Overlays are off (except a boss's damage
 * stage) and the tells become a tint (`liteTint`). The pool is presized (`POOLS.units`) and grows
 * in `POOLS.growChunk` steps, so adding sprites (a full display-list sort each) is rare.
 */
import type Phaser from 'phaser';
import { MOD_CAMO, MOD_FLYING } from '@sim/masks';
import type { World } from '@sim/world';
import { DEPTHS, FEEL, POOLS } from '../config';
import { BossExplosions } from './BossExplosions';
import { UnitOverlays, fullTint, liteTint, overlayMask } from './UnitOverlays';
import { SoftShadows } from './SoftShadows'; // P5-58
import { UnitFx } from './UnitFx'; // P5-58
import { VIEWS } from './viewsConfig';
import { RENDER } from '../render/renderConfig'; // P7-00

const HALF_PI = Math.PI / 2;
const CAMO_ALPHA = VIEWS.overlay.camoAlpha;
const FLYING_SCALE = VIEWS.overlay.flyingScale;
// P5-00: a phased unit (UnitDef `phase`) is drawn faint; presentation only
const PHASED_ALPHA = 0.3;
const PHASED_KEY = 1 << 20;
// end P5-00

export class UnitViews {
  private readonly sprites: Phaser.GameObjects.Image[] = [];
  private spriteType = new Int32Array(64).fill(-1);
  private spriteId = new Float64Array(64).fill(-1);
  private spriteAngle = new Float64Array(64);
  private spriteMods = new Int32Array(64).fill(-1);
  /** Tint last applied per slot (-1 = cleared, -2 = unknown). */
  private spriteTint = new Int32Array(64).fill(-2);
  /** P5-30 Graphics Low: one sprite per unit, tells as tints. */
  private lite = false;
  private visible = 0;
  /** Per unit type: texture key and display size. */
  private keys: string[] = [];
  private sizes: number[] = [];
  private bossType: boolean[] = [];
  private readonly overlays: UnitOverlays;
  private readonly explosions: BossExplosions;
  // P5-58: shield ring / break flash / heal pulse, soft ground shadows, drawn slot geometry
  private readonly fx: UnitFx;
  private readonly shadows: SoftShadows;
  private drawX = new Float64Array(64);
  private drawY = new Float64Array(64);
  private drawSize = new Float64Array(64);
  private drawAngle = new Float64Array(64); // P7-53: travel angle (speed trails)
  private squashed = new Uint8Array(64); // P7-53: slot currently carries a squash scale
  private reduceMotion = false;
  // end P5-58

  constructor(private readonly scene: Phaser.Scene) {
    this.overlays = new UnitOverlays(scene);
    this.explosions = new BossExplosions(scene);
    this.fx = new UnitFx(scene); // P5-58
    this.shadows = new SoftShadows(scene, VIEWS.shadow.unitDepth, RENDER.shadow.unit); // P7-00
    this.ensure(POOLS.units); // P5-30: presized, see the header
  }

  /** Resolve textures for a (new) world's unit types. */
  setWorld(world: World): void {
    const tex = this.scene.textures;
    this.keys = world.content.units.map((u) =>
      tex.exists(u.def.visualKey) ? u.def.visualKey : '__MISSING',
    );
    this.sizes = world.content.units.map((u) => u.def.size * FEEL.unitDisplayPerSize);
    this.bossType = world.content.units.map((u) => u.def.boss);
    this.spriteType.fill(-1);
    this.spriteId.fill(-1);
    this.spriteMods.fill(-1);
    this.spriteTint.fill(-2);
    this.overlays.setWorld(world);
    this.explosions.setWorld(world);
    this.fx.setWorld(world, () => this.scene.time.now); // P5-58
  }

  /** P5-30 Graphics Low: single-sprite units (overlays off, tells as tints). Live switch. */
  setReducedEffects(on: boolean): void {
    this.lite = on;
    this.overlays.setReducedEffects(on);
    this.spriteTint.fill(-2); // re-tint every slot on the next draw
    this.fx.setReducedEffects(on); // P5-58
    this.shadows.setEnabled(!on);
  }

  /** P5-58: Reduce motion (shield-break flash and heal pulse fade in place). */
  setReduceMotion(on: boolean): void {
    this.reduceMotion = on;
    this.fx.setReduceMotion(on);
    this.overlays.setReduceMotion(on); // P7-53
  }

  /** Number of visible overlay sprites (perf harness / tests). */
  get overlaysDrawn(): number {
    return this.overlays.visibleCount;
  }

  /** Number of unit sprites drawn last frame (debug overlay). */
  get drawn(): number {
    return this.visible;
  }

  draw(world: World, alpha: number): void {
    const u = world.units;
    const sm = world.statusMask;
    const n = u.count;
    const now = this.scene.time.now;
    this.ensure(n);
    const squashing = this.fx.squashing; // P7-53
    this.shadows.begin(); // P5-58
    for (let i = 0; i < n; i++) {
      const s = this.sprites[i] as Phaser.GameObjects.Image;
      const id = u.id[i] as number;
      const type = u.type[i] as number;
      const mods = u.mods[i] as number;
      const modsKey = (u.phased[i] as number) === 1 ? mods | PHASED_KEY : mods; // P5-00
      const status = sm[i] ?? 0;
      const x = u.x[i] as number;
      const y = u.y[i] as number;
      const px = u.prevX[i] as number;
      const py = u.prevY[i] as number;
      if (this.spriteId[i] !== id) {
        this.spriteId[i] = id;
        this.spriteAngle[i] = 0;
      }
      if (this.spriteType[i] !== type) {
        this.spriteType[i] = type;
        s.setTexture(this.keys[type] ?? '__MISSING');
        this.spriteMods[i] = -1; // force a size refresh
      }
      if (this.spriteMods[i] !== modsKey) {
        this.spriteMods[i] = modsKey; // P5-00: the key includes the phased flag
        const size = (this.sizes[type] ?? 32) * (mods & MOD_FLYING ? FLYING_SCALE : 1);
        s.setDisplaySize(size, size);
        s.setAlpha(
          (mods & MOD_CAMO ? CAMO_ALPHA : 1) * (modsKey & PHASED_KEY ? PHASED_ALPHA : 1), // P5-00
        );
        // G4 F4: setDepth always queues a full sort of the display list; only call it on change.
        const depth = mods & MOD_FLYING ? DEPTHS.units + 1 : DEPTHS.units;
        if (s.depth !== depth) s.setDepth(depth);
      }
      const tint = this.lite ? liteTint(mods, status) : fullTint(mods, status);
      if (this.spriteTint[i] !== tint) {
        this.spriteTint[i] = tint;
        if (tint < 0) s.clearTint();
        else s.setTint(tint);
      }
      const dx = x - px;
      const dy = y - py;
      if (dx * dx + dy * dy > 1e-6) this.spriteAngle[i] = Math.atan2(dy, dx);
      const a = this.spriteAngle[i] as number;
      s.setRotation(a);
      // Art faces +x; keep it upright when travelling left.
      s.setFlipY(a > HALF_PI || a < -HALF_PI);
      const cx = px + dx * alpha;
      const cy = py + dy * alpha;
      s.setPosition(cx, cy);
      if (!s.visible) s.setVisible(true);
      // P7-53: spawn / pop squash-and-stretch along the travel axis (volume kept)
      const base = (this.sizes[type] ?? 32) * (mods & MOD_FLYING ? FLYING_SCALE : 1);
      if (squashing || this.squashed[i]) {
        const w = squashing && !this.lite && !this.reduceMotion ? this.fx.squash(id, now) : 0;
        if (w !== 0) {
          s.setDisplaySize(base * (1 + w), base / (1 + w));
          this.squashed[i] = 1;
        } else if (this.squashed[i]) {
          s.setDisplaySize(base, base);
          this.squashed[i] = 0;
        }
      }
      this.drawAngle[i] = a;
      // P5-58: slot geometry for UnitFx; ground units get a soft shadow (flying ones have theirs)
      this.drawX[i] = cx;
      this.drawY[i] = cy;
      this.drawSize[i] = base;
      if (!(mods & MOD_FLYING)) this.shadows.place(cx, cy, base);
      const stage = this.bossType[type]
        ? this.overlays.stageFor(type, (u.hp[i] as number) / Math.max(1, u.maxHp[i] as number))
        : -1;
      const want = overlayMask(mods, status, stage);
      this.overlays.update(
        i,
        type,
        want,
        stage,
        cx,
        cy,
        a,
        a > HALF_PI || a < -HALF_PI,
        base,
        s.depth,
        this.keys[type] ?? '__MISSING',
        now,
      );
    }
    for (let i = n; i < this.visible; i++) {
      (this.sprites[i] as Phaser.GameObjects.Image).setVisible(false);
      this.spriteId[i] = -1;
    }
    this.overlays.hideRange(n, this.visible);
    this.visible = n;
    this.explosions.update(now);
    this.shadows.end(); // P5-58
    this.fx.draw(world, this.drawX, this.drawY, this.drawSize, n, now, this.drawAngle);
  }

  destroy(): void {
    this.overlays.destroy();
    this.explosions.destroy();
    this.fx.destroy(); // P5-58
    this.shadows.destroy();
    for (const s of this.sprites) s.destroy();
    this.sprites.length = 0;
  }

  private ensure(n: number): void {
    if (n <= this.sprites.length) return;
    const target = Math.max(n, this.sprites.length + POOLS.growChunk);
    if (target > this.spriteType.length) {
      let cap = this.spriteType.length;
      while (cap < target) cap *= 2;
      this.spriteType = growI32(this.spriteType, cap, -1);
      this.spriteMods = growI32(this.spriteMods, cap, -1);
      this.spriteTint = growI32(this.spriteTint, cap, -2);
      this.spriteId = growF64(this.spriteId, cap, -1);
      this.spriteAngle = growF64(this.spriteAngle, cap, 0);
      this.drawX = growF64(this.drawX, cap, 0); // P5-58
      this.drawY = growF64(this.drawY, cap, 0);
      this.drawSize = growF64(this.drawSize, cap, 0);
      this.drawAngle = growF64(this.drawAngle, cap, 0); // P7-53
      this.squashed = growU8(this.squashed, cap);
    }
    // P5-30: grow in chunks (each add queues a depth sort of the whole display list).
    const want = Math.max(n, this.sprites.length + POOLS.growChunk);
    while (this.sprites.length < want) {
      const s = this.scene.add.image(-100, -100, '__MISSING');
      s.setDepth(DEPTHS.units).setVisible(false);
      this.sprites.push(s);
    }
  }
}

function growI32(a: Int32Array, cap: number, fill: number): Int32Array<ArrayBuffer> {
  const b = new Int32Array(cap).fill(fill);
  b.set(a);
  return b;
}

function growU8(a: Uint8Array, cap: number): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(cap);
  b.set(a);
  return b;
}

function growF64(a: Float64Array, cap: number, fill: number): Float64Array<ArrayBuffer> {
  const b = new Float64Array(cap).fill(fill);
  b.set(a);
  return b;
}
