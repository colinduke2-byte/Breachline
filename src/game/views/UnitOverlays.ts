/**
 * Modifier / status / boss-damage overlays for UnitViews (P2-22). One lazily-created Image per
 * unit SLOT per overlay kind, so units without modifiers cost nothing. Nothing allocates per
 * frame: sprites are created the first time a slot needs a kind and are then only toggled.
 *
 * Kinds: camo (dashed ring), regen (pulsing pip), flying (thruster art + black drop shadow),
 * frozen / burn / stun (status), vulnerable (P2-31: purple silhouette behind the unit), and the boss damage stage (`unit-<boss>-dmg-0..2`).
 * Depth rule: overlays sit at the unit's depth + `depthOffset` (< 1) so a flying unit and its
 * overlays always draw above every ground unit and its overlays.
 */
import type Phaser from 'phaser';
import { MOD_CAMO, MOD_FLYING, MOD_REGEN } from '@sim/masks';
import type { World } from '@sim/world';
import { DEPTHS } from '../config';
import { STATUS_BIT, VIEWS } from './viewsConfig';

const O = VIEWS.overlay;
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

export class UnitOverlays {
  private readonly pools: (Img | undefined)[][] = Array.from({ length: KINDS }, () => []);
  private shown = new Int32Array(64);
  private shadowKey: string[] = [];
  private vulnKey: string[] = [];
  private dmgStageShown = new Int8Array(64).fill(-1);
  /** Per unit type: damage overlay textures (null for non-boss or missing art). */
  private dmgKeys: (readonly string[] | null)[] = [];
  private fxOk: boolean[] = [];
  /** P4-02 Graphics Low: no flying drop shadows, no regen pulse animation. */
  private reduced = false;

  constructor(private readonly scene: Phaser.Scene) {}

  /** P4-02: Graphics Low drops the cosmetic-only overlays (the gameplay tells stay). */
  setReducedEffects(on: boolean): void {
    this.reduced = on;
    if (!on) return;
    const bit = 1 << K_SHADOW;
    for (let i = 0; i < this.shown.length; i++) {
      if ((this.shown[i] as number) & bit) {
        this.pools[K_SHADOW]![i]?.setVisible(false);
        this.shown[i] = (this.shown[i] as number) & ~bit;
      }
    }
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
    if (this.reduced) want &= ~(1 << K_SHADOW);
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
      let depth = unitDepth + O.depthOffset;
      if (k === K_SHADOW) {
        px += O.shadowDx;
        py += O.shadowDy;
        depth = O.shadowDepth;
        sz = size * 0.9;
      } else if (k === K_REGEN) {
        sz = Math.min(O.regenMaxPx, Math.max(O.regenMinPx, size * O.regenSizeFrac));
        const pulse = this.reduced
          ? 1
          : 1 + O.regenPulseAmp * Math.sin((nowMs / O.regenPulseMs) * Math.PI * 2);
        sz *= pulse;
        px += size * 0.36;
        py -= size * 0.36;
        depth += 0.1;
      } else if (k === K_THRUST) {
        sz = size * O.thrusterScale;
        depth -= 0.1;
      } else if (k >= K_FROZEN && k <= K_STUN) {
        sz = size * O.statusScale;
        depth += 0.2;
      } else if (k === K_VULN) {
        sz = size * O.vulnerableScale;
        depth = unitDepth - 0.5; // behind the unit (and above the flying shadow layer)
      } else if (k === K_DMG) {
        depth += 0.05;
      }
      s.setPosition(px, py);
      s.setDisplaySize(sz, sz);
      // P4-02: setDepth always queues a sort of the whole display list; only call it on change.
      if (s.depth !== depth) s.setDepth(depth);
      if (k === K_REGEN) {
        s.setRotation(0);
      } else if (k === K_SHADOW) {
        s.setRotation(angle).setFlipY(flip);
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
    let s = pool[i];
    if (!s) {
      const key =
        k === K_SHADOW || k === K_DMG || k === K_VULN ? '__MISSING' : (FX_KEYS[k] as string);
      s = this.scene.add.image(-100, -100, key).setVisible(false);
      s.setDepth(DEPTHS.units);
      if (k === K_SHADOW) s.setTint(0x000000).setAlpha(O.shadowAlpha);
      if (k === K_VULN) s.setTint(O.vulnerableTint).setAlpha(O.vulnerableAlpha);
      if (k >= K_FROZEN && k <= K_STUN) s.setAlpha(O.statusAlpha);
      pool[i] = s;
    }
    return s;
  }
}
