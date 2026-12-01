/**
 * Modifier / status / boss-damage overlays for UnitViews (P2-22). One lazily-created Image per
 * unit SLOT per overlay kind, so units without modifiers cost nothing. Nothing allocates per
 * frame: sprites are created the first time a slot needs a kind and are then only toggled.
 *
 * Kinds: camo (dashed ring), regen (pulsing pip), flying (thruster art + black drop shadow),
 * frozen / burn / stun (status), vulnerable (P2-31: purple silhouette behind the unit), and the boss damage stage (`unit-<boss>-dmg-0..2`).
 * Depth rule: overlays sit at the unit's depth + `depthOffset` (< 1) so a flying unit and its
 * overlays always draw above every ground unit and its overlays.
 *
 * P5-30 Graphics Low: only the boss damage stage is drawn (`LITE_MASK`); every other tell becomes
 * a tint on the unit sprite (`liteTint`, applied by UnitViews). Sprites of one kind are created
 * `POOLS.overlayChunk` slots at a time, so pool growth queues a display-list sort rarely.
 */
import type Phaser from 'phaser';
import { MOD_CAMO, MOD_FLYING, MOD_FORTIFIED, MOD_REGEN } from '@sim/masks';
import type { World } from '@sim/world';
import { DEPTHS, GRAPHICS_LOW, POOLS } from '../config';
import { STATUS_BIT, VIEWS } from './viewsConfig';
import { UNIT_FX } from './unitFxConfig'; // P7-53

const O = VIEWS.overlay;
const A = UNIT_FX.anim;
const TAU = Math.PI * 2;
type Img = Phaser.GameObjects.Image;

/** Overlay kinds (index into the per-kind pools). */
const K_CAMO = 0;
const K_REGEN = 1;
const K_THRUST = 2;
const K_SHADOW = 3;
const K_FROZEN = 4;
const K_BURN = 5;
const K_STUN = 6;
const K_DMG = 7;
const K_VULN = 8;
const KINDS = 9;
/** P5-30 Graphics Low: the only overlay kind still drawn (boss damage stage). */
export const LITE_MASK = 1 << K_DMG;
const FX_KEYS = ['fx-camo', 'fx-regen', 'fx-flying', '', 'fx-frozen', 'fx-burn', 'fx-stun', '', ''];

/** Boss damage stage for a HP fraction: -1 = none, else 0..thresholds.length-1. Pure. */
export function bossDamageStage(frac: number, thresholds: readonly number[]): number {
  let stage = -1;
  for (let k = 0; k < thresholds.length; k++) if (frac <= (thresholds[k] as number)) stage = k;
  return stage;
}

/** Which overlay kinds a unit wants, as a bitmask over the K_* indices. Pure. */
export function overlayMask(mods: number, status: number, dmgStage: number): number {
  let m = 0;
  if (mods & MOD_CAMO) m |= 1 << K_CAMO;
  if (mods & MOD_REGEN) m |= 1 << K_REGEN;
  if (mods & MOD_FLYING) m |= (1 << K_THRUST) | (1 << K_SHADOW);
  if (status & STATUS_BIT.frozen) m |= 1 << K_FROZEN;
  if (status & STATUS_BIT.burn) m |= 1 << K_BURN;
  if (status & STATUS_BIT.stun) m |= 1 << K_STUN;
  if (status & STATUS_BIT.vulnerable) m |= 1 << K_VULN;
  if (dmgStage >= 0) m |= 1 << K_DMG;
  return m;
}

/**
 * Depth of overlay kind `k` for a unit drawn at `unitDepth` (ground = DEPTHS.units, flying = +1).
 * The vulnerable silhouette sits behind the unit (above the flying-shadow layer). Pure.
 */
export function kindDepth(k: number, unitDepth: number): number {
  const d = unitDepth + O.depthOffset;
  switch (k) {
    case K_SHADOW:
      return O.shadowDepth;
    case K_REGEN:
      return d + 0.1;
    case K_THRUST:
      return d - 0.1;
    case K_FROZEN:
    case K_BURN:
    case K_STUN:
      return d + 0.2;
    case K_VULN:
      return unitDepth - 0.5;
    case K_DMG:
      return d + 0.05;
    default:
      return d;
  }
}

/**
 * P5-30 Graphics Low: the single tint a unit sprite gets in place of its overlays, or -1 for
 * none (clearTint). First match wins: frozen, stun, burn, vulnerable, fortified (slow-blended),
 * slow, regen. Camo stays an alpha and flying a size, so neither needs a tint. Pure.
 */
export function liteTint(mods: number, status: number): number {
  const L = GRAPHICS_LOW.tint;
  if (status & STATUS_BIT.frozen) return L.frozen;
  if (status & STATUS_BIT.stun) return L.stun;
  if (status & STATUS_BIT.burn) return L.burn;
  if (status & STATUS_BIT.vulnerable) return L.vulnerable;
  if (mods & MOD_FORTIFIED) return status & STATUS_BIT.slow ? O.slowFortifiedTint : O.fortifiedTint;
  if (status & STATUS_BIT.slow) return O.slowTint;
  if (mods & MOD_REGEN) return L.regen;
  return -1;
}

/** The High-mode unit tint (fortified / slow only; the rest are overlays), -1 for none. Pure. */
export function fullTint(mods: number, status: number): number {
  const slow = status & STATUS_BIT.slow;
  if (mods & MOD_FORTIFIED) return slow ? O.slowFortifiedTint : O.fortifiedTint;
  return slow ? O.slowTint : -1;
}

export class UnitOverlays {
  private readonly pools: (Img | undefined)[][] = Array.from({ length: KINDS }, () => []);
  private shown = new Int32Array(64);
  private shadowKey: string[] = [];
  private vulnKey: string[] = [];
  private dmgStageShown = new Int8Array(64).fill(-1);
  /** Per unit type: damage overlay textures (null for non-boss or missing art). */
  private dmgKeys: (readonly string[] | null)[] = [];
  private fxOk: boolean[] = [];
  /** P5-30 Graphics Low: only the boss damage stage is drawn (`LITE_MASK`). */
  private reduced = false;
  /** P7-53: Reduce motion = overlays hold still (no spin, shimmer, flicker or pulse). */
  private still = false;

  constructor(private readonly scene: Phaser.Scene) {}

  /**
   * P5-30: Graphics Low hides every overlay but the boss damage stage (UnitViews tints the unit
   * instead). Switching back to High redraws the overlays on the next `update`.
   */
  setReducedEffects(on: boolean): void {
    this.reduced = on;
    if (!on) return;
    for (let i = 0; i < this.shown.length; i++) {
      const had = this.shown[i] as number;
      const drop = had & ~LITE_MASK;
      if (drop === 0) continue;
      for (let k = 0; k < KINDS; k++) if (drop & (1 << k)) this.pools[k]![i]?.setVisible(false);
      this.shown[i] = had & LITE_MASK;
    }
  }

  setReduceMotion(on: boolean): void {
    this.still = on;
  }

  setWorld(world: World): void {
    const tex = this.scene.textures;
    this.fxOk = FX_KEYS.map((k) => k === '' || tex.exists(k));
    this.dmgKeys = world.content.units.map((u) => {
      if (!u.def.boss) return null;
      const keys = [0, 1, 2].map((s) => `${u.def.visualKey}-dmg-${s}`);
      return keys.every((k) => tex.exists(k)) ? keys : null;
    });
    this.shown.fill(0);
    this.dmgStageShown.fill(-1);
    for (const pool of this.pools) for (const s of pool) s?.setVisible(false);
  }

  /** Damage stage for a unit of `type` at `frac` HP (-1 when the type has no damage art). */
  stageFor(type: number, frac: number): number {
    return this.dmgKeys[type] ? bossDamageStage(frac, VIEWS.boss.damageThresholds) : -1;
  }

  update(
    i: number,
    type: number,
    want: number,
    dmgStage: number,
    x: number,
    y: number,
    angle: number,
    flip: boolean,
    size: number,
    unitDepth: number,
    unitKey: string,
    nowMs: number,
  ): void {
    this.ensure(i);
    if (this.reduced) want &= LITE_MASK;
    const had = this.shown[i] as number;
    if (want === 0 && had === 0) return;
    for (let k = 0; k < KINDS; k++) {
      const bit = 1 << k;
      if (!(want & bit)) {
        if (had & bit) (this.pools[k]![i] as Img).setVisible(false);
        continue;
      }
      if (k !== K_DMG && k !== K_SHADOW && k !== K_VULN && !this.fxOk[k]) continue;
      const s = this.sprite(k, i);
      let texKey: string | null = null;
      if (k === K_SHADOW) {
        if (this.shadowKey[i] !== unitKey) texKey = unitKey;
        this.shadowKey[i] = unitKey;
      } else if (k === K_VULN) {
        if (this.vulnKey[i] !== unitKey) texKey = unitKey;
        this.vulnKey[i] = unitKey;
      } else if (k === K_DMG) {
        if (this.dmgStageShown[i] !== dmgStage) {
          texKey = (this.dmgKeys[type] as readonly string[])[dmgStage] as string;
          this.dmgStageShown[i] = dmgStage;
        }
      }
      if (texKey !== null) s.setTexture(texKey);
      let px = x;
      let py = y;
      let sz = size;
      const depth = kindDepth(k, unitDepth);
      if (k === K_SHADOW) {
        px += O.shadowDx;
        py += O.shadowDy;
        sz = size * 0.9;
      } else if (k === K_REGEN) {
        sz = Math.min(O.regenMaxPx, Math.max(O.regenMinPx, size * O.regenSizeFrac));
        const pulse =
          this.reduced || this.still
            ? 1
            : 1 + O.regenPulseAmp * Math.sin((nowMs / O.regenPulseMs + i * 0.37) * TAU);
        sz *= pulse;
        px += size * 0.36;
        py -= size * 0.36;
      } else if (k === K_THRUST) {
        sz = size * O.thrusterScale;
      } else if (k >= K_FROZEN && k <= K_STUN) {
        sz = size * O.statusScale;
      } else if (k === K_VULN) {
        sz = size * O.vulnerableScale;
      }
      // P7-53: pooled animation, all from the scene clock and the slot index (no allocation)
      let szY = sz;
      let rot = angle;
      let alpha = -1;
      if (k === K_CAMO) {
        rot = this.still ? 0 : ((nowMs / A.camoSpinMs + i * 0.13) % 1) * TAU;
        alpha = this.still
          ? 1
          : 1 -
            A.camoShimmerAmp * (0.5 + 0.5 * Math.sin((nowMs / A.camoShimmerMs + i * 0.21) * TAU));
      } else if (k === K_FROZEN) {
        rot = 0; // light stays top-left
        if (!this.still)
          sz = szY =
            sz * (1 + A.frozenGlintAmp * Math.sin((nowMs / A.frozenGlintMs + i * 0.17) * TAU));
      } else if (k === K_BURN) {
        rot = 0; // flames rise
        if (!this.still) {
          const f = Math.sin((nowMs / A.burnFlickerMs + i * 0.43) * TAU);
          szY = sz * (1 + A.burnFlickerAmp * f);
          sz *= 1 - A.burnFlickerAmp * 0.4 * f;
          py -= size * A.burnRiseFrac * (0.5 + 0.5 * f);
        }
      } else if (k === K_STUN) {
        rot = this.still ? 0 : ((nowMs / A.stunSpinMs + i * 0.29) % 1) * TAU;
      }
      s.setPosition(px, py);
      s.setDisplaySize(sz, szY);
      if (alpha >= 0) s.setAlpha(alpha);
      // P4-02: setDepth always queues a sort of the whole display list; only call it on change.
      if (s.depth !== depth) s.setDepth(depth);
      if (k === K_REGEN || k === K_FROZEN || k === K_BURN) {
        s.setRotation(0);
      } else if (k === K_CAMO || k === K_STUN) {
        s.setRotation(rot);
      } else {
        s.setRotation(angle).setFlipY(flip);
      }
      if (!s.visible) s.setVisible(true);
    }
    this.shown[i] = want;
    if (!(want & (1 << K_DMG))) this.dmgStageShown[i] = -1;
  }

  /** Hide the overlays of slots `[from, to)` (units that went away). */
  hideRange(from: number, to: number): void {
    const hi = Math.min(to, this.shown.length);
    for (let i = from; i < hi; i++) {
      const had = this.shown[i] as number;
      if (had === 0) continue;
      for (let k = 0; k < KINDS; k++) {
        if (had & (1 << k)) (this.pools[k]![i] as Img).setVisible(false);
      }
      this.shown[i] = 0;
      this.dmgStageShown[i] = -1;
    }
  }

  /** Number of visible overlay sprites (tests / debug). */
  get visibleCount(): number {
    let n = 0;
    for (const pool of this.pools) for (const s of pool) if (s?.visible) n++;
    return n;
  }

  destroy(): void {
    for (const pool of this.pools) {
      for (const s of pool) s?.destroy();
      pool.length = 0;
    }
  }

  private ensure(i: number): void {
    if (i < this.shown.length) return;
    let cap = this.shown.length;
    while (cap <= i) cap *= 2;
    const a = new Int32Array(cap);
    a.set(this.shown);
    this.shown = a;
    const b = new Int8Array(cap).fill(-1);
    b.set(this.dmgStageShown);
    this.dmgStageShown = b;
  }

  private sprite(k: number, i: number): Img {
    const pool = this.pools[k]!;
    const s = pool[i];
    if (s) return s;
    // P5-30: create the whole chunk around slot i in one go (one depth sort, not one per slot).
    const chunk = POOLS.overlayChunk;
    const end = (Math.floor(i / chunk) + 1) * chunk;
    const key =
      k === K_SHADOW || k === K_DMG || k === K_VULN ? '__MISSING' : (FX_KEYS[k] as string);
    for (let j = Math.floor(i / chunk) * chunk; j < end; j++) {
      if (pool[j]) continue;
      const im = this.scene.add.image(-100, -100, key).setVisible(false);
      // Thrusters only exist on flying units; every other kind is created at its ground depth.
      im.setDepth(kindDepth(k, k === K_THRUST ? DEPTHS.units + 1 : DEPTHS.units));
      if (k === K_SHADOW) im.setTint(0x000000).setAlpha(O.shadowAlpha);
      if (k === K_VULN) im.setTint(O.vulnerableTint).setAlpha(O.vulnerableAlpha);
      if (k >= K_FROZEN && k <= K_STUN) im.setAlpha(O.statusAlpha);
      pool[j] = im;
    }
    return pool[i] as Img;
  }
}
