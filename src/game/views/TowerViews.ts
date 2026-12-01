/**
 * Draws towers: a static base (`def.visualKey`) and a turret head keyed by tier
 * (`towerHeadKey`: `tower-pulse-head`, then the T3/T4 `visualKey`s), rotated toward the sim's aim
 * vector (`state.aimX/aimY`, tweened at `FEEL.headTurnRate`). Also the selection ring and range
 * circle of the selected tower.
 *
 * P5-54: every upgrade changes the look. Layers, bottom to top: base (plated at >= 4 total
 * tiers), T4 glow ring, head (T3+ art), then up to 4 mod overlays (`<vk>-mod-<a|b|c><1|2>`, see
 * `resolveTowerLayers`) that rotate with the head. Missing art is skipped. A bought tier plays a
 * 150 ms scale pop.
 *
 * Towers change rarely: sprites are created on place, rebuilt on upgrade, destroyed on sell
 * (event-driven `dirty` flag), and otherwise only rotated each frame (no allocation in draw).
 *
 * P7-00: art is drawn at `RENDER.tower.artSize` (80 px, ~25% over the 64 px footprint-era size;
 * render only, picking / footprint / range keep `FEEL.towerDisplay` and the sim), with a soft
 * down-right drop shadow, STYLE-v2 accents (`towerAccent`) for the T4 glow, and an idle motion
 * hook (`idleStyleFor`: head sweep or breathing scale after `RENDER.tower.idleAfterMs` without a
 * turn; off on Graphics Low / Reduce motion).
 */
import type Phaser from 'phaser';
import type { World } from '@sim/world';
import { DEPTHS, FEEL } from '../config';
import { resolveTowerLayers } from '../input/placement';
import { heroHeadKey } from './supportFxMath';
import { isReduceMotion } from '../ui/settings/reduceMotion'; // P5-58
import { SoftShadows } from './SoftShadows'; // P5-58
import { VIEWS } from './viewsConfig'; // P5-58
import { RENDER } from '../render/renderConfig'; // P7-00
import { RangeRing } from './buffs/RangeRing'; // P8-01
import {
  idleBlend,
  idleMotion,
  idleStyleFor,
  towerAccent,
  type IdleStyle,
} from '../render/towerStyle'; // P7-00

/** P7-00: tower art render size (see the header). */
const ART = RENDER.tower.artSize;

interface TowerSprite {
  id: number;
  base: Phaser.GameObjects.Image;
  head: Phaser.GameObjects.Image;
  /** P5-54: tier attachments (<= 4), rebuilt on upgrade. */
  mods: Phaser.GameObjects.Image[];
  /** P5-54: T4 accent ring, one pooled sprite per T4 tower. */
  glow: Phaser.GameObjects.Image | null;
  glowColor: number;
  /** P5-54: false until the first tier sync, so loading/placing does not play the pop. */
  ready: boolean;
  /** P5-54: ms into the upgrade pop, or -1. */
  pop: number;
  tierA: number;
  tierB: number;
  /** P6-00: path C tier (0 for 2-path towers). */
  tierC: number;
  /** P3-32: hero level the head art was chosen for (0 = not a hero). */
  level: number;
  angle: number;
  seen: number;
  /** P5-58: idle head spin in rad/s (0 = the head follows the aim). */
  spin: number;
  // P7-00 idle motion
  idle: IdleStyle;
  /** Last sim aim angle seen, and the view clock (s) when it last changed. */
  aim: number;
  turnedAt: number;
  /** Head scale from the breathing idle (1 = none); the pop multiplies on top. */
  breathe: number;
}

const TWO_PI = Math.PI * 2;
const RANGE_FILL = 0xffffff;
const SELECT_RING = 0xffd84a;

/** P5-54 cosmetic tuning (art only, no balance values). */
const TIER_ART = {
  popMs: 150,
  popScale: 0.15,
  glowKey: 'tower-t4-glow',
  glowScale: 1.3,
  glowAlpha: 0.45,
  glowPulseAlpha: 0.25,
  glowPulseRate: 3,
  // P7-00: accents moved to render/towerStyle.ts (TOWER_ACCENT, STYLE-v2 colours)
  /**
   * P5-58 (P5-11 request): towers whose head never aims (no target) turn slowly instead, in
   * rad/s, by base `visualKey`. Static on Graphics Low / Reduce motion.
   */
  idleSpin: { 'tower-radar': 0.9 } as Readonly<Record<string, number>>,
} as const;

export class TowerViews {
  private readonly views = new Map<number, TowerSprite>();
  private readonly rangeGfx: Phaser.GameObjects.Graphics;
  /** P8-01: effective (buffed) range ring + "+N%" tag of the selection. */
  private readonly ring: RangeRing;
  private frame = 0;
  private dirty = true;
  private rangeKey = '';
  private glowClock = 0;
  private recoilFor: ((towerId: number, nowMs: number) => { x: number; y: number }) | null = null;
  /** Graphics: Low or Reduce motion: the T4 glow is static. */
  private staticGlow = isReduceMotion(); // P5-58: the setting (OS preference as the default)

  /** P5-58 (P5-57 request): soft drop shadows, off on Graphics Low. */
  private readonly shadows: SoftShadows;

  constructor(private readonly scene: Phaser.Scene) {
    this.shadows = new SoftShadows(scene, VIEWS.shadow.towerDepth, RENDER.shadow.tower); // P7-00
    this.rangeGfx = scene.add.graphics().setDepth(DEPTHS.rangeUnder);
    this.ring = new RangeRing(scene, DEPTHS.towers + 4); // P8-01
    this.makeGlowTexture();
  }

  /**
   * P5-50 hook: head kick offset in px (`Effects.recoilFor`), applied to the head and mods along
   * the aim vector. Skipped on Low / Reduce motion. TODO(P5-54): Game.ts must call this, see
   * docs/requests.md.
   */
  setRecoilSource(fn: ((towerId: number, nowMs: number) => { x: number; y: number }) | null): void {
    this.recoilFor = fn;
  }

  /** P5-54: Graphics Low keeps the T4 glow static. TODO(P5-54): Game.ts should call this, see docs/requests.md. */
  setReducedEffects(low: boolean): void {
    this.staticGlow = low || isReduceMotion(); // P5-58: Low never re-enables motion
    this.shadows.setEnabled(!low); // P5-58
  }

  private makeGlowTexture(): void {
    if (this.scene.textures.exists(TIER_ART.glowKey)) return;
    const g = this.scene.make.graphics({}, false);
    g.lineStyle(5, 0xffffff, 0.9);
    g.strokeCircle(48, 48, 40);
    g.lineStyle(7, 0xffffff, 0.35);
    g.strokeCircle(48, 48, 35);
    g.lineStyle(4, 0xffffff, 0.15);
    g.strokeCircle(48, 48, 30);
    g.generateTexture(TIER_ART.glowKey, 96, 96);
    g.destroy();
  }

  private destroyView(v: TowerSprite): void {
    v.base.destroy();
    v.head.destroy();
    for (let i = 0; i < v.mods.length; i++) v.mods[i]!.destroy();
    v.glow?.destroy();
  }

  private applyTiers(
    world: World,
    v: TowerSprite,
    type: string,
    tiers: readonly number[], // P6-00: 2 or 3 paths
  ): void {
    const def = world.content.towers.get(type)?.def;
    if (!def) return;
    const size = ART; // P7-00
    const exists = (k: string): boolean => this.scene.textures.exists(k);
    const layers = resolveTowerLayers(def.visualKey, def.paths, tiers, exists);
    v.base.setTexture(this.tex(layers.base));
    v.head.setTexture(this.tex(layers.head, `${def.visualKey}-head`));
    v.base.setDisplaySize(size, size);
    v.head.setDisplaySize(size, size);
    for (let i = 0; i < v.mods.length; i++) v.mods[i]!.destroy();
    v.mods.length = 0;
    for (let i = 0; i < layers.mods.length; i++) {
      const m = this.scene.add
        .image(v.head.x, v.head.y, layers.mods[i]!)
        .setDisplaySize(size, size)
        .setDepth(DEPTHS.towers + 1.1 + i * 0.01)
        .setRotation(v.angle);
      v.mods.push(m);
    }
    const t4 = tiers.some((t) => t >= 4); // P6-00: any path at T4+
    if (t4 && !v.glow && exists(TIER_ART.glowKey)) {
      v.glowColor = towerAccent(def.visualKey); // P7-00
      v.glow = this.scene.add
        .image(v.head.x, v.head.y, TIER_ART.glowKey)
        .setTint(v.glowColor)
        .setBlendMode(1) // ADD
        .setDepth(DEPTHS.towers + 0.5);
      v.glow.setDisplaySize(size * TIER_ART.glowScale, size * TIER_ART.glowScale);
    } else if (!t4 && v.glow) {
      v.glow.destroy();
      v.glow = null;
    }
    if (v.ready) v.pop = 0;
    v.ready = true;
  }

  /** Scale pop (1 -> 1+popScale -> 1) over popMs, applied to every layer; allocation-free. */
  private stepPop(v: TowerSprite, frameMs: number): void {
    if (v.pop < 0) return;
    v.pop += frameMs;
    const k = v.pop >= TIER_ART.popMs ? 0 : Math.sin((Math.PI * v.pop) / TIER_ART.popMs);
    const size = ART * (1 + TIER_ART.popScale * k); // P7-00
    v.base.setDisplaySize(size, size);
    const head = size * v.breathe;
    v.head.setDisplaySize(head, head);
    for (let i = 0; i < v.mods.length; i++) v.mods[i]!.setDisplaySize(head, head);
    if (v.pop >= TIER_ART.popMs) v.pop = -1;
  }

  /**
   * P7-00 idle motion: returns the sweep offset (rad) to add to the aim and updates the breathing
   * scale of the head (and mods). Allocation-free; 0 / unscaled when motion is off.
   */
  private stepIdle(v: TowerSprite, target: number, id: number): number {
    const d = Math.abs(target - v.aim);
    if (d > 1e-3) {
      v.aim = target;
      v.turnedAt = this.glowClock;
    }
    if (this.staticGlow || v.idle.kind === 'none') {
      if (v.breathe !== 1) this.setBreathe(v, 1);
      return 0;
    }
    const blend = idleBlend(
      (this.glowClock - v.turnedAt) * 1000,
      RENDER.tower.idleAfterMs,
      RENDER.tower.idleBlendMs,
    );
    const m = idleMotion(v.idle, this.glowClock, id, blend);
    if (v.idle.kind === 'breathe') {
      this.setBreathe(v, 1 + m);
      return 0;
    }
    return m;
  }

  private setBreathe(v: TowerSprite, k: number): void {
    v.breathe = k;
    if (v.pop >= 0) return; // the pop applies it
    const size = ART * k;
    v.head.setDisplaySize(size, size);
    for (let i = 0; i < v.mods.length; i++) v.mods[i]!.setDisplaySize(size, size);
  }

  /** Kick the head and mods along the aim vector (base and glow stay put); allocation-free. */
  private stepRecoil(v: TowerSprite): void {
    const off = this.recoilFor!(v.id, this.scene.time.now);
    const x = v.base.x + off.x;
    const y = v.base.y + off.y;
    v.head.setPosition(x, y);
    for (let i = 0; i < v.mods.length; i++) v.mods[i]!.setPosition(x, y);
  }

  private stepGlow(v: TowerSprite): void {
    const gl = v.glow;
    if (!gl) return;
    gl.setAlpha(
      this.staticGlow
        ? TIER_ART.glowAlpha
        : TIER_ART.glowAlpha +
            TIER_ART.glowPulseAlpha * Math.sin(this.glowClock * TIER_ART.glowPulseRate),
    );
  }

  /** Call when towers were placed, sold or upgraded (from sim events). */
  markDirty(): void {
    this.dirty = true;
  }

  /** Drop every sprite (new world). */
  reset(): void {
    for (const v of this.views.values()) this.destroyView(v);
    this.views.clear();
    this.rangeGfx.clear();
    this.ring.hide(); // P8-01
    this.rangeKey = '';
    this.dirty = true;
  }

  /**
   * `selRange` (P8-01): the selection's [base, effective] range from the port
   * (`SelectedTowerVM.stats.range`); absent = the loadout range, unbuffed.
   */
  draw(
    world: World,
    frameMs: number,
    selectedId: number | null,
    selRange?: readonly [number, number] | null,
  ): void {
    const list = world.towerList();
    this.frame++;
    const sync = this.dirty || list.length !== this.views.size;
    const maxTurn = (FEEL.headTurnRate * frameMs) / 1000;
    this.glowClock += frameMs / 1000;
    this.shadows.begin(); // P5-58
    for (let i = 0; i < list.length; i++) {
      const t = list[i]!;
      const st = t.state;
      let v = this.views.get(st.id);
      if (!v) v = this.create(world, st.id, st.type, st.x, st.y, st.hero?.level ?? 0);
      v.seen = this.frame;
      if (st.hero) {
        // P3-32: hero head swaps at L4 / L7 / L10.
        if (v.level !== st.hero.level) {
          v.level = st.hero.level;
          const hd = world.content.heroes.get(st.type);
          if (hd) {
            v.head.setTexture(this.tex(heroHeadKey(hd.visualKey, v.level), `${hd.visualKey}-head`));
            v.head.setDisplaySize(ART, ART); // P7-00
          }
        }
      } else if (
        !v.ready ||
        v.tierA !== st.tiers[0] ||
        v.tierB !== st.tiers[1] ||
        v.tierC !== (st.tiers[2] ?? 0) // P6-00
      ) {
        v.tierA = st.tiers[0] as number;
        v.tierB = st.tiers[1] as number;
        v.tierC = st.tiers[2] ?? 0;
        this.applyTiers(world, v, st.type, st.tiers); // P6-00: every path
      }
      this.stepPop(v, frameMs);
      this.stepGlow(v);
      this.shadows.place(st.x, st.y, ART); // P5-58, P7-00: art-sized, down-right
      if (v.spin !== 0) {
        // P5-58: idle spin (Radar), static on Low / Reduce motion
        if (!this.staticGlow) v.angle = (v.angle + (v.spin * frameMs) / 1000) % TWO_PI;
      } else {
        // Tween toward the sim facing. (0, -1) before the first shot = pointing up.
        // P7-00: plus the idle sweep once the head has been still for a while.
        const aim = Math.atan2(st.aimY, st.aimX);
        const target = aim + this.stepIdle(v, aim, st.id);
        let d = target - v.angle;
        d -= Math.round(d / TWO_PI) * TWO_PI;
        v.angle += d > maxTurn ? maxTurn : d < -maxTurn ? -maxTurn : d;
      }
      v.head.setRotation(v.angle);
      for (let m = 0; m < v.mods.length; m++) v.mods[m]!.setRotation(v.angle);
      if (this.recoilFor && !this.staticGlow) this.stepRecoil(v);
    }
    this.shadows.end(); // P5-58
    if (sync) {
      for (const [id, v] of this.views) {
        if (v.seen !== this.frame) {
          this.destroyView(v);
          this.views.delete(id);
        }
      }
      this.dirty = false;
    }
    this.drawRange(world, selectedId, selRange ?? null);
  }

  /** P8-01: the effective range drawn last (0 = none); the e2e hook reads it. */
  ringRadius = 0;

  /** P8-01: "+N%" tag text of the selection ring ('' = unbuffed). */
  get ringTag(): string {
    return this.ring.tagText;
  }

  private drawRange(
    world: World,
    selectedId: number | null,
    selRange: readonly [number, number] | null,
  ): void {
    const t = selectedId === null ? undefined : world.getTower(selectedId);
    // P8-01: the port's [base, effective] range; the loadout range when it has none
    const base = selRange ? selRange[0] : (t?.loadout.range ?? 0);
    const eff = selRange ? selRange[1] : base;
    const key = t ? `${t.state.id}:${base}:${eff}` : '';
    if (key === this.rangeKey) return;
    this.rangeKey = key;
    const g = this.rangeGfx;
    g.clear();
    if (!t) {
      this.ring.hide();
      this.ringRadius = 0;
      return;
    }
    const { x, y } = t.state;
    this.ring.draw(g, x, y, base, eff, {
      fill: RANGE_FILL,
      fillAlpha: 0.14,
      stroke: RANGE_FILL,
      strokeAlpha: 0.75,
      strokeWidth: 3,
    });
    this.ringRadius = eff;
    g.lineStyle(4, SELECT_RING, 1);
    g.strokeCircle(x, y, ART / 2 + 2); // P7-00: around the drawn art
  }

  private create(
    world: World,
    id: number,
    type: string,
    x: number,
    y: number,
    level: number,
  ): TowerSprite {
    // P3-32: a hero has no tower def; its art comes from the HeroDef.
    const def = world.content.towers.get(type)?.def ?? world.content.heroes.get(type);
    const baseKey = def ? this.tex(def.visualKey) : '__MISSING';
    const headKey = def
      ? this.tex(
          level > 0 ? heroHeadKey(def.visualKey, level) : `${def.visualKey}-head`,
          `${def.visualKey}-head`,
        )
      : '__MISSING';
    const size = ART; // P7-00
    const base = this.scene.add.image(x, y, baseKey).setDisplaySize(size, size);
    base.setDepth(DEPTHS.towers);
    const head = this.scene.add.image(x, y, headKey).setDisplaySize(size, size);
    head.setDepth(DEPTHS.towers + 1);
    const v: TowerSprite = {
      id,
      base,
      head,
      mods: [],
      glow: null,
      glowColor: towerAccent(undefined),
      ready: level > 0, // heroes never run the tier sync
      pop: -1,
      tierA: 0,
      tierB: 0,
      tierC: 0, // P6-00
      level,
      angle: -Math.PI / 2,
      seen: 0,
      spin: (def && TIER_ART.idleSpin[def.visualKey]) ?? 0, // P5-58
      idle: idleStyleFor(def?.visualKey), // P7-00
      aim: -Math.PI / 2,
      turnedAt: this.glowClock,
      breathe: 1,
    };
    head.setRotation(v.angle);
    this.views.set(id, v);
    return v;
  }

  private tex(key: string, fallback = '__MISSING'): string {
    const t = this.scene.textures;
    return t.exists(key) ? key : t.exists(fallback) ? fallback : '__MISSING';
  }

  destroy(): void {
    this.reset();
    this.rangeGfx.destroy();
    this.ring.destroy(); // P8-01
    this.shadows.destroy(); // P5-58
  }
}
