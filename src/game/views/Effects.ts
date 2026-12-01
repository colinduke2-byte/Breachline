/**
 * Event-driven juice (PLAN §1.11), all pooled:
 * - pop debris: on `layerPopped`, the popped layer's `<visualKey>-pop-0` frame, switching to
 *   `-pop-1` halfway, growing and fading over `FEEL.popMs`. A fixed ring of Images: when full,
 *   the oldest debris is recycled (so a mass pop never allocates).
 * - leak flash: on `unitLeaked`, a red pulse at the exit of the lane the unit leaked from
 *   (`lane` / `x`, `y` on the event; each exit pulses on its own timer).
 * - screen shake: only on `bossDamaged` (hit), rate-limited (P7-52 owns the boss-death shake). It scrolls the main camera
 *   by a decaying wobble; the HUD roots use scroll factor 0 so the side panel never moves.
 * - floating "+$N" (P2-14): from `cashChanged` of economy-type reasons at the earning tower, and
 *   from a boss dying (its summed pop cash). Lazily created pool of Text objects.
 * - muzzle flash (P2-14): on `projectileFired`, a short pooled flash (P4-02: two pooled, tinted
 *   dot Images per slot instead of Graphics circles).
 *
 * - combat FX (P5-50): one pooled particle system (`COMBAT_FX` in effectsConfig.ts) on a shared
 *   runtime sheet: per-damage-type hit sparks, layer-pop puffs tinted by the unit's colour,
 *   a directional muzzle streak, tower recoil (read via `recoilFor`), upgrade flash + tier pips,
 *   sell poof, placement dust, fortified clank and camo shimmer. All slots are created up
 *   front, a per-frame spawn budget caps the spammy sources, and Low keeps essentials only.
 *
 * P7-50: once the FX spec renderer runs (`setSpecFx(true)`, render/fx/CombatFx.ts), it draws the
 * muzzle flash, the hit sparks, the placement dust, the sell poof and the upgrade flash from the
 * per-tower spec, so those are skipped here. Recoil, pops, puffs, clank, camo shimmer, the upgrade
 * ring and tier pips, floats, leaks and shake stay here.
 *
 * `reducedEffects` (Graphics: Low) quarters the debris pool and disables shake
 * (`setReducedEffects` switches it live).
 * Event payloads are pooled by the sim: handlers copy the fields they need immediately.
 */
import { RENDER } from '../render/renderConfig'; // P7-00: tower art size
import type Phaser from 'phaser';
import type { World } from '@sim/world';
import { DEPTHS, FEEL } from '../config';
import { MOD_CAMO, MOD_FORTIFIED } from '@sim/masks';
import { DAMAGE_TYPES, type DamageType } from '@data/schemas';
import { ensureDotTexture, ensureFxSheet } from './fxTextures';
import { PLAY_AREA } from '../layout';
import { COMBAT_FX, FX_FRAME_ASPECT, JUICE, type EmitterSpec } from './effectsConfig';
import { hash01 } from './fxMath';
import {
  damageTypeOf,
  driftFactor,
  emitCount,
  hexToInt,
  particleAlpha,
  popScale,
  recoilOffset,
  floatAlpha,
  floatProgress,
  floatRise,
  formatFloatCash,
  shakeOffset,
  type Offset,
} from './effectsMath';

interface PopKeys {
  f0: string;
  f1: string;
  size: number;
  color: number;
}

/** What the FX layer remembers about a placed tower (position survives its sale). */
interface TowerInfo {
  x: number;
  y: number;
  /** Index into DAMAGE_TYPES, -1 = not looked up yet (reset on upgrade). */
  dmg: number;
  kickStart: number;
  kickX: number;
  kickY: number;
}

const DEFAULT_DMG = Math.max(0, DAMAGE_TYPES.indexOf(COMBAT_FX.defaultDamageType));

const LEAK_COLOR = 0xff3b3b;
const LEAK_RADIUS = 70;

export class Effects {
  private readonly pops: Phaser.GameObjects.Image[] = [];
  private readonly popStart: Float64Array;
  private readonly popSize: Float64Array;
  private readonly popF1: string[];
  private readonly popActive: Uint8Array;
  private popNext = 0;
  private readonly fullCap: number;
  private cap: number;
  private keys = new Map<string, PopKeys>();
  /** One per lane: where its leak flash plays and when it last started. */
  private exits: { lane: string; x: number; y: number; start: number }[] = [];
  private readonly leakGfx: Phaser.GameObjects.Graphics;
  private leakDrawn = false;
  private lastShake = -Infinity;
  private shakeStart = -Infinity;
  private shakeMs = 0;
  private shakeAmp = 0;
  private shaking = false;
  private readonly shakeOut: Offset = { x: 0, y: 0 };
  private now = 0;
  private world: World | null = null;
  // floating cash text (lazy pool)
  private floats: Phaser.GameObjects.Text[] | null = null;
  private readonly floatStart = new Float64Array(JUICE.floatPool).fill(-Infinity);
  private readonly floatX = new Float64Array(JUICE.floatPool);
  private readonly floatY = new Float64Array(JUICE.floatPool);
  private floatNext = 0;
  // muzzle flash ring (lazy pools: outer glow + core per slot, P4-02)
  private muzzleOuter: Phaser.GameObjects.Image[] | null = null;
  private muzzleCore: Phaser.GameObjects.Image[] | null = null;
  private readonly muzzleStart = new Float64Array(JUICE.muzzlePool).fill(-Infinity);
  private readonly muzzleX = new Float64Array(JUICE.muzzlePool);
  private readonly muzzleY = new Float64Array(JUICE.muzzlePool);
  private muzzleNext = 0;
  private muzzleDrawn = false;
  // boss death tracking
  private bossId = -1;
  private bossCash = 0;
  private bossX = 0;
  private bossY = 0;
  private offs: (() => void)[] = [];
  // combat FX particles (struct of arrays over a fixed ring of Images)
  private pImgs: Phaser.GameObjects.Image[] | null = null;
  private pTried = false;
  private pCap: number;
  private pNext = 0;
  private budget = 0;
  private seed = 0;
  private readonly pActive = new Uint8Array(COMBAT_FX.pool.high);
  private readonly pStart = new Float64Array(COMBAT_FX.pool.high);
  private readonly pLife = new Float64Array(COMBAT_FX.pool.high);
  private readonly pX = new Float32Array(COMBAT_FX.pool.high);
  private readonly pY = new Float32Array(COMBAT_FX.pool.high);
  private readonly pVx = new Float32Array(COMBAT_FX.pool.high);
  private readonly pVy = new Float32Array(COMBAT_FX.pool.high);
  private readonly pDrag = new Float32Array(COMBAT_FX.pool.high);
  private readonly pS0 = new Float32Array(COMBAT_FX.pool.high);
  private readonly pS1 = new Float32Array(COMBAT_FX.pool.high);
  private readonly pAsp = new Float32Array(COMBAT_FX.pool.high);
  private readonly pAlpha = new Float32Array(COMBAT_FX.pool.high);
  private readonly pRot = new Float32Array(COMBAT_FX.pool.high);
  private readonly pSpin = new Float32Array(COMBAT_FX.pool.high);
  private readonly pPop = new Uint8Array(COMBAT_FX.pool.high);
  private towers = new Map<number, TowerInfo>();
  /** Unit ids whose current layer is fortified / camo (rare, so a Set is cheap). */
  private fortified = new Set<number>();
  private camo = new Set<number>();
  private readonly recoilOut: Offset = { x: 0, y: 0 };
  /** P7-50: CombatFx draws muzzles, hit sparks, place / sell / upgrade flashes (see header). */
  private specFx = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private reducedEffects: boolean,
  ) {
    this.fullCap = FEEL.popPool;
    this.cap = this.capFor(reducedEffects);
    this.pCap = this.poolFor(reducedEffects);
    this.popStart = new Float64Array(this.fullCap);
    this.popSize = new Float64Array(this.fullCap);
    this.popActive = new Uint8Array(this.fullCap);
    this.popF1 = new Array<string>(this.fullCap).fill('__MISSING');
    for (let i = 0; i < this.fullCap; i++) {
      this.pops.push(
        scene.add.image(-100, -100, '__MISSING').setDepth(DEPTHS.effects).setVisible(false),
      );
    }
    this.leakGfx = scene.add.graphics().setDepth(DEPTHS.effects + 1);
  }

  private capFor(reduced: boolean): number {
    return reduced
      ? Math.max(JUICE.reducedPopMin, Math.floor(FEEL.popPool / JUICE.reducedPopDivisor))
      : this.fullCap;
  }

  private poolFor(reduced: boolean): number {
    return reduced ? COMBAT_FX.pool.low : COMBAT_FX.pool.high;
  }

  /** Graphics Low/High, live: pop pool ÷4, small particle pool, no shake, no recoil when reduced. */
  setReducedEffects(reduced: boolean): void {
    if (reduced === this.reducedEffects) return;
    this.reducedEffects = reduced;
    this.cap = this.capFor(reduced);
    this.pCap = this.poolFor(reduced);
    this.pNext = 0;
    for (let i = this.pCap; i < COMBAT_FX.pool.high; i++) this.killParticle(i);
    this.popNext = 0;
    for (let i = this.cap; i < this.fullCap; i++) {
      this.popActive[i] = 0;
      (this.pops[i] as Phaser.GameObjects.Image).setVisible(false);
    }
    if (reduced) this.stopShake();
  }

  /** P7-50: hand the muzzle / hit / purchase flashes over to the FX spec renderer (CombatFx). */
  setSpecFx(on: boolean): void {
    this.specFx = on;
  }

  /** Subscribe to a (new) world's events and resolve its pop textures. */
  setWorld(world: World): void {
    for (const off of this.offs) off();
    const tex = this.scene.textures;
    this.keys = new Map();
    for (const u of world.content.units) {
      if (u.def.boss) continue; // P2-22: bosses get the 4-frame BossExplosions instead of debris
      const k = u.def.visualKey;
      const f0 = tex.exists(`${k}-pop-0`) ? `${k}-pop-0` : k;
      const f1 = tex.exists(`${k}-pop-1`) ? `${k}-pop-1` : f0;
      this.keys.set(u.def.id, {
        f0,
        f1,
        size: u.def.size * FEEL.unitDisplayPerSize,
        color: hexToInt(u.def.layerColor),
      });
    }
    this.exits = world.content.lanes.map((l) => ({
      lane: l.id,
      x: l.xs[l.xs.length - 1] as number,
      y: l.ys[l.ys.length - 1] as number,
      start: -Infinity,
    }));
    for (let i = 0; i < this.fullCap; i++) {
      this.popActive[i] = 0;
      (this.pops[i] as Phaser.GameObjects.Image).setVisible(false);
    }
    this.world = world;
    this.bossId = -1;
    this.bossCash = 0;
    this.floatStart.fill(-Infinity);
    this.muzzleStart.fill(-Infinity);
    for (let i = 0; i < COMBAT_FX.pool.high; i++) this.killParticle(i);
    this.towers = new Map();
    for (const t of world.towerList())
      this.towers.set(t.state.id, this.newInfo(t.state.x, t.state.y));
    this.fortified = new Set();
    this.camo = new Set();
    this.stopShake();
    const ev = world.events;
    this.offs = [
      ev.on('unitSpawned', (e) => {
        if (e.modifiers & MOD_FORTIFIED) this.fortified.add(e.unitId);
        if (e.modifiers & MOD_CAMO) this.camo.add(e.unitId);
      }),
      ev.on('towerPlaced', (e) => {
        this.towers.set(e.towerId, this.newInfo(e.x, e.y));
        if (!this.specFx)
          this.emitAll(COMBAT_FX.placeDust, e.x, e.y + RENDER.tower.artSize * 0.3, 0, 0, true);
      }),
      ev.on('towerUpgraded', (e) => this.onUpgrade(e.towerId, e.path, e.tier)),
      ev.on('towerSold', (e) => {
        const info = this.towers.get(e.towerId);
        if (!info) return;
        if (!this.specFx) this.emit(COMBAT_FX.sellPoof, info.x, info.y, 0, 0, 0xffffff, true);
        this.towers.delete(e.towerId);
      }),
      ev.on('layerPopped', (e) => {
        this.spawnPop(e.unitType, e.x, e.y);
        this.onPopFx(e.unitId, e.unitType, e.towerId, e.x, e.y);
        if (e.unitId === this.bossId) {
          this.bossCash += e.cash;
          this.bossX = e.x;
          this.bossY = e.y;
        }
      }),
      ev.on('unitLeaked', (e) => this.flashLeak(e.lane, e.x, e.y)),
      ev.on('bossDamaged', (e) => {
        if (e.unitId !== this.bossId) {
          this.bossId = e.unitId;
          this.bossCash = 0;
        }
        this.shake(JUICE.shakeMs, JUICE.shakeIntensity, JUICE.shakeCooldownMs);
      }),
      ev.on('unitRemoved', (e) => {
        this.fortified.delete(e.unitId);
        this.camo.delete(e.unitId);
        if (e.unitId !== this.bossId) return;
        if (e.reason === 'destroyed') {
          if (this.bossCash > 0) this.spawnFloat(this.bossX, this.bossY, this.bossCash);
          // P7-50 (P7-52): the boss-death shake is P7-52's (views/boss); only the hit shake is here
        }
        this.bossId = -1;
        this.bossCash = 0;
      }),
      ev.on('cashChanged', (e) => {
        if (e.delta <= 0 || e.towerId < 0) return;
        if (!(JUICE.floatReasons as readonly string[]).includes(e.reason)) return;
        const t = this.world?.getTower(e.towerId);
        if (t) this.spawnFloat(t.state.x, t.state.y - RENDER.tower.artSize / 2, e.delta);
      }),
      // P2-22: economy payouts / collects / withdrawals (positioned by the sim)
      // G7-D3: with the spec renderer on, Game.ts routes payouts to the HUD cash pop-up instead
      ev.on('towerCash', (e) => {
        if (e.amount > 0 && !this.specFx)
          this.spawnFloat(e.x, e.y - RENDER.tower.artSize / 2, e.amount);
      }),
      ev.on('projectileFired', (e) => {
        if (!this.specFx) this.spawnMuzzle(e.x, e.y, e.dirX, e.dirY);
        this.onFire(e.towerId, e.x, e.y, e.dirX, e.dirY);
      }),
    ];
  }

  /** Advance animations; `nowMs` is the scene clock. */
  update(nowMs: number): void {
    this.now = nowMs;
    this.budget = this.reducedEffects ? COMBAT_FX.budget.low : COMBAT_FX.budget.high;
    this.updateParticles(nowMs);
    const life = FEEL.popMs;
    for (let i = 0; i < this.fullCap; i++) {
      if (this.popActive[i] === 0) continue;
      const s = this.pops[i] as Phaser.GameObjects.Image;
      const t = (nowMs - (this.popStart[i] as number)) / life;
      if (t >= 1) {
        this.popActive[i] = 0;
        s.setVisible(false);
        continue;
      }
      if (t >= 0.5 && this.popActive[i] === 1) {
        this.popActive[i] = 2;
        s.setTexture(this.popF1[i] as string);
      }
      const size = (this.popSize[i] as number) * (0.9 + 0.6 * t);
      s.setDisplaySize(size, size);
      s.setAlpha(1 - t * t);
    }
    const g = this.leakGfx;
    let active = false;
    for (const p of this.exits) {
      const lt = (nowMs - p.start) / FEEL.leakMs;
      if (!(lt >= 0 && lt < 1)) continue;
      if (!active) g.clear();
      active = true;
      g.fillStyle(LEAK_COLOR, 0.45 * (1 - lt));
      g.fillCircle(p.x, p.y, LEAK_RADIUS * (0.6 + 0.4 * lt));
    }
    if (!active && this.leakDrawn) g.clear();
    this.leakDrawn = active;
    this.updateFloats(nowMs);
    this.updateMuzzle(nowMs);
    this.updateShake(nowMs);
  }

  private updateFloats(nowMs: number): void {
    const texts = this.floats;
    if (!texts) return;
    for (let i = 0; i < texts.length; i++) {
      const t = texts[i] as Phaser.GameObjects.Text;
      if (!t.visible) continue;
      const p = floatProgress(nowMs, this.floatStart[i] as number, JUICE.floatMs);
      if (p < 0) {
        t.setVisible(false);
        continue;
      }
      t.setY((this.floatY[i] as number) - floatRise(p, JUICE.floatRisePx));
      t.setAlpha(floatAlpha(p));
    }
  }

  private updateMuzzle(nowMs: number): void {
    const outer = this.muzzleOuter;
    const core = this.muzzleCore;
    if (!outer || !core) return;
    let active = false;
    for (let i = 0; i < JUICE.muzzlePool; i++) {
      const o = outer[i] as Phaser.GameObjects.Image;
      const c = core[i] as Phaser.GameObjects.Image;
      const t = (nowMs - (this.muzzleStart[i] as number)) / JUICE.muzzleMs;
      if (!(t >= 0 && t < 1)) {
        if (o.visible) {
          o.setVisible(false);
          c.setVisible(false);
        }
        continue;
      }
      active = true;
      const x = this.muzzleX[i] as number;
      const y = this.muzzleY[i] as number;
      const ro = JUICE.muzzleRadius * (1 - 0.5 * t);
      const rc = JUICE.muzzleRadius * 0.5 * (1 - t);
      o.setPosition(x, y)
        .setDisplaySize(ro * 2, ro * 2)
        .setAlpha(0.85 * (1 - t));
      c.setPosition(x, y)
        .setDisplaySize(rc * 2, rc * 2)
        .setAlpha(1 - t);
      if (!o.visible) {
        o.setVisible(true);
        c.setVisible(true);
      }
    }
    this.muzzleDrawn = active;
  }

  private updateShake(nowMs: number): void {
    if (!this.shaking) return;
    const cam = this.scene.cameras.main;
    const o = shakeOffset(
      nowMs - this.shakeStart,
      this.shakeMs,
      this.shakeAmp,
      JUICE.shakeFreqX,
      JUICE.shakeFreqY,
      this.shakeOut,
    );
    cam.scrollX = o.x;
    cam.scrollY = o.y;
    if (nowMs - this.shakeStart >= this.shakeMs) this.stopShake();
  }

  private stopShake(): void {
    if (!this.shaking) return;
    this.shaking = false;
    const cam = this.scene.cameras?.main; // 1.3.1: gone during scene SHUTDOWN
    if (!cam) return;
    cam.scrollX = 0;
    cam.scrollY = 0;
  }

  /** Start the leak pulse at the exit of `lane` (the event's own x/y if the lane is unknown). */
  private flashLeak(lane: string, x: number, y: number): void {
    let exit = this.exits.find((p) => p.lane === lane);
    if (!exit) {
      exit = { lane, x, y, start: -Infinity };
      this.exits.push(exit);
    }
    exit.start = this.now;
  }

  /** Active debris count (debug overlay). */
  get activePops(): number {
    let n = 0;
    for (let i = 0; i < this.cap; i++) if (this.popActive[i] !== 0) n++;
    return n;
  }

  destroy(): void {
    for (const off of this.offs) off();
    for (const s of this.pops) s.destroy();
    this.leakGfx.destroy();
    for (const im of this.muzzleOuter ?? []) im.destroy();
    for (const im of this.muzzleCore ?? []) im.destroy();
    for (const t of this.floats ?? []) t.destroy();
    this.stopShake();
  }

  // ── combat FX (P5-50) ────────────────────────────────────────────────────────────────

  /**
   * Where a tower's head is kicked to by its last shot: the offset (px) TowerViews adds to the
   * head. (0, 0) when idle, unknown, or in Graphics Low. Returns a reused object.
   */
  recoilFor(towerId: number, nowMs: number): Offset {
    const out = this.recoilOut;
    const info = this.towers.get(towerId);
    if (!info || this.reducedEffects) {
      out.x = 0;
      out.y = 0;
      return out;
    }
    return recoilOffset(
      nowMs - info.kickStart,
      COMBAT_FX.recoil.ms,
      COMBAT_FX.recoil.px,
      info.kickX,
      info.kickY,
      out,
    );
  }

  /** Live particle count (tests, debug). */
  get activeParticles(): number {
    let n = 0;
    for (let i = 0; i < this.pCap; i++) if (this.pActive[i] !== 0) n++;
    return n;
  }

  private newInfo(x: number, y: number): TowerInfo {
    return { x, y, dmg: -1, kickStart: -Infinity, kickX: 0, kickY: 0 };
  }

  /** Damage type index of a tower (cached; looked up again after an upgrade). */
  private dmgOf(towerId: number, info: TowerInfo): number {
    if (info.dmg >= 0) return info.dmg;
    const t = this.world?.getTower(towerId);
    const name = t ? damageTypeOf(t.loadout.behaviors) : null;
    const i = name === null ? -1 : DAMAGE_TYPES.indexOf(name as DamageType);
    info.dmg = i >= 0 ? i : DEFAULT_DMG;
    return info.dmg;
  }

  private onPopFx(unitId: number, unitType: string, towerId: number, x: number, y: number): void {
    const info = this.towers.get(towerId);
    if (info && !this.specFx) {
      const type = DAMAGE_TYPES[this.dmgOf(towerId, info)] as DamageType;
      this.emitAll(COMBAT_FX.hit[type], x, y, 0, 0, false);
    }
    const k = this.keys.get(unitType);
    if (k) this.emit(COMBAT_FX.popPuff, x, y, 0, 0, k.color, false);
    if (this.fortified.delete(unitId)) this.emitAll(COMBAT_FX.clank, x, y, 0, 0, true);
    if (this.camo.has(unitId)) this.emit(COMBAT_FX.camoShimmer, x, y, 0, 0, 0xffffff, false);
  }

  private onFire(towerId: number, x: number, y: number, dirX: number, dirY: number): void {
    const info = this.towers.get(towerId);
    if (!info) return;
    if (!this.reducedEffects) {
      info.kickStart = this.now;
      info.kickX = dirX;
      info.kickY = dirY;
    }
    if (this.specFx) return;
    const tint = COMBAT_FX.muzzleTint[DAMAGE_TYPES[this.dmgOf(towerId, info)] as DamageType];
    const f = COMBAT_FX.muzzleStreakForwardPx;
    this.emit(COMBAT_FX.muzzleStreak, x + dirX * f, y + dirY * f, dirX, dirY, tint, false);
  }

  private onUpgrade(towerId: number, path: number, tier: number): void {
    const info = this.towers.get(towerId);
    if (!info) return;
    info.dmg = -1;
    const U = COMBAT_FX.upgrade;
    const tint = U.pipColors[path] ?? 0xffffff;
    if (!this.specFx) this.emit(U.flash, info.x, info.y, 0, 0, tint, true);
    this.emit(U.ring, info.x, info.y, 0, 0, tint, true);
    const n = Math.max(1, Math.min(4, tier));
    const left = info.x - ((n - 1) * U.pipSpacingPx) / 2;
    for (let i = 0; i < n; i++) {
      const x = left + i * U.pipSpacingPx;
      const slot = this.emit(U.pip, x, info.y - U.pipRaisePx, 0, 0, tint, true);
      // Later pips start later (a negative age keeps a slot hidden), so they pop in turn.
      if (slot >= 0) this.pStart[slot] = this.now + i * U.pipStaggerMs;
    }
  }

  private emitAll(
    specs: readonly EmitterSpec[],
    x: number,
    y: number,
    dirX: number,
    dirY: number,
    force: boolean,
  ): void {
    for (let i = 0; i < specs.length; i++) {
      this.emit(specs[i] as EmitterSpec, x, y, dirX, dirY, 0xffffff, force);
    }
  }

  private ensureParticles(): Phaser.GameObjects.Image[] | null {
    if (this.pImgs) return this.pImgs;
    if (this.pTried) return null;
    this.pTried = true;
    const key = ensureFxSheet(this.scene);
    if (!key) return null;
    const imgs: Phaser.GameObjects.Image[] = [];
    for (let i = 0; i < COMBAT_FX.pool.high; i++) {
      imgs.push(
        this.scene.add
          .image(-100, -100, key, 'dot')
          .setDepth(DEPTHS.effects + COMBAT_FX.depthOffset)
          .setVisible(false),
      );
    }
    this.pImgs = imgs;
    return imgs;
  }

  /**
   * Emit one burst. `tint` replaces the spec colour when that is 'unit' or plain white.
   * `force` skips the per-frame budget (rare, important events). Returns the last slot used,
   * or -1 when nothing was spawned.
   */
  private emit(
    spec: EmitterSpec,
    x: number,
    y: number,
    dirX: number,
    dirY: number,
    tint: number,
    force: boolean,
  ): number {
    const n = emitCount(spec.count, spec.low, this.reducedEffects);
    if (n === 0) return -1;
    const imgs = this.ensureParticles();
    if (!imgs) return -1;
    const aspect = FX_FRAME_ASPECT[spec.frame];
    const baseAngle = dirX === 0 && dirY === 0 ? 0 : Math.atan2(dirY, dirX);
    const spread = (spec.spreadDeg * Math.PI) / 180;
    const color = spec.color === 'unit' || spec.color === 0xffffff ? tint : spec.color;
    let last = -1;
    for (let j = 0; j < n; j++) {
      if (!force) {
        if (this.budget <= 0) break;
        this.budget--;
      }
      const i = this.pNext;
      this.pNext = (i + 1) % this.pCap;
      const r1 = hash01(++this.seed + x * 0.37 + y * 0.71);
      const r2 = hash01(this.seed * 1.7 + y * 0.13);
      const ang = baseAngle + (r1 - 0.5) * spread;
      const speed = spec.speedMin + (spec.speedMax - spec.speedMin) * r2;
      const rot = spec.frame === 'streak' ? ang : r1 * Math.PI * 2;
      const im = imgs[i] as Phaser.GameObjects.Image;
      im.setFrame(spec.frame);
      im.setTint(color);
      im.setPosition(x, y);
      im.setDisplaySize(spec.size0, spec.size0 / aspect);
      im.setAlpha(spec.alpha);
      im.setRotation(rot);
      im.setVisible(true);
      this.pActive[i] = 1;
      this.pStart[i] = this.now;
      this.pLife[i] = spec.lifeMs;
      this.pX[i] = x;
      this.pY[i] = y;
      this.pVx[i] = Math.cos(ang) * speed;
      this.pVy[i] = Math.sin(ang) * speed;
      this.pDrag[i] = spec.drag;
      this.pS0[i] = spec.size0;
      this.pS1[i] = spec.size1;
      this.pAsp[i] = aspect;
      this.pAlpha[i] = spec.alpha;
      this.pRot[i] = rot;
      this.pSpin[i] = (spec.spinDegPerSec * Math.PI) / 180;
      this.pPop[i] = spec.curve === 'pop' ? 1 : 0;
      last = i;
    }
    return last;
  }

  private killParticle(i: number): void {
    if (this.pActive[i] === 0) return;
    this.pActive[i] = 0;
    this.pImgs?.[i]?.setVisible(false);
  }

  private updateParticles(nowMs: number): void {
    const imgs = this.pImgs;
    if (!imgs) return;
    for (let i = 0; i < this.pCap; i++) {
      if (this.pActive[i] === 0) continue;
      const age = nowMs - (this.pStart[i] as number);
      const im = imgs[i] as Phaser.GameObjects.Image;
      if (age < 0) {
        im.setVisible(false); // staggered: not started yet
        continue;
      }
      const t = age / (this.pLife[i] as number);
      if (t >= 1) {
        this.pActive[i] = 0;
        im.setVisible(false);
        continue;
      }
      if (!im.visible) im.setVisible(true);
      const sec = age / 1000;
      const d = driftFactor(sec, this.pDrag[i] as number);
      const s0 = this.pS0[i] as number;
      const s1 = this.pS1[i] as number;
      const size = this.pPop[i] === 1 ? s0 + (s1 - s0) * popScale(t) : s0 + (s1 - s0) * t;
      const asp = this.pAsp[i] as number;
      im.setPosition(
        (this.pX[i] as number) + (this.pVx[i] as number) * d,
        (this.pY[i] as number) + (this.pVy[i] as number) * d,
      )
        .setDisplaySize(size, size / asp)
        .setAlpha(particleAlpha(t, this.pAlpha[i] as number))
        .setRotation((this.pRot[i] as number) + (this.pSpin[i] as number) * sec);
    }
  }

  private spawnPop(unitType: string, x: number, y: number): void {
    const k = this.keys.get(unitType);
    if (!k) return;
    const i = this.popNext;
    this.popNext = (i + 1) % this.cap;
    const s = this.pops[i] as Phaser.GameObjects.Image;
    s.setTexture(k.f0);
    s.setPosition(x, y);
    s.setRotation(((x * 7 + y * 13) % 628) / 100); // cheap deterministic variety
    s.setDisplaySize(k.size, k.size);
    s.setAlpha(1);
    s.setVisible(true);
    this.popStart[i] = this.now;
    this.popSize[i] = k.size;
    this.popF1[i] = k.f1;
    this.popActive[i] = 1;
  }

  /**
   * Shake the play area only: the main camera scrolls, and every HUD root has scroll factor 0.
   * Off in Graphics Low. `cooldownMs` rate-limits repeated hits.
   */
  private shake(ms: number, intensity: number, cooldownMs: number): void {
    if (this.reducedEffects) return;
    if (this.now - this.lastShake < cooldownMs) return;
    this.lastShake = this.now;
    this.shakeStart = this.now;
    this.shakeMs = ms;
    this.shakeAmp = intensity * PLAY_AREA.w;
    this.shaking = true;
  }

  private spawnFloat(x: number, y: number, amount: number): void {
    if (!this.floats) {
      this.floats = [];
      for (let i = 0; i < JUICE.floatPool; i++) {
        this.floats.push(
          this.scene.add
            .text(0, 0, '', {
              fontFamily: 'system-ui, "Segoe UI", Roboto, sans-serif',
              fontSize: `${JUICE.floatFontPx}px`,
              fontStyle: 'bold',
              color: JUICE.floatColor,
              stroke: JUICE.floatStroke,
              strokeThickness: 5,
            })
            .setOrigin(0.5)
            .setDepth(DEPTHS.effects + 2)
            .setVisible(false),
        );
      }
    }
    const i = this.floatNext;
    this.floatNext = (i + 1) % JUICE.floatPool;
    const t = this.floats[i] as Phaser.GameObjects.Text;
    t.setText(formatFloatCash(amount));
    this.floatX[i] = x;
    this.floatY[i] = y;
    this.floatStart[i] = this.now;
    t.setPosition(x, y).setAlpha(1).setVisible(true);
  }

  private spawnMuzzle(x: number, y: number, dirX: number, dirY: number): void {
    if (!this.muzzleOuter || !this.muzzleCore) {
      const key = ensureDotTexture(this.scene);
      const mk = (tint: number): Phaser.GameObjects.Image =>
        this.scene.add
          .image(-100, -100, key)
          .setDepth(DEPTHS.effects + 1)
          .setTint(tint)
          .setVisible(false);
      this.muzzleOuter = [];
      this.muzzleCore = [];
      // Outer before core so the core draws on top (same depth, insertion order).
      for (let k = 0; k < JUICE.muzzlePool; k++) this.muzzleOuter.push(mk(JUICE.muzzleColor));
      for (let k = 0; k < JUICE.muzzlePool; k++) this.muzzleCore.push(mk(JUICE.muzzleCoreColor));
    }
    const i = this.muzzleNext;
    this.muzzleNext = (i + 1) % JUICE.muzzlePool;
    this.muzzleX[i] = x + dirX * JUICE.muzzleForwardPx;
    this.muzzleY[i] = y + dirY * JUICE.muzzleForwardPx;
    this.muzzleStart[i] = this.now;
  }
}
