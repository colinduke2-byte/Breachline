/**
 * P7-50 purchase juice: what buying, upgrading and selling a tower looks like.
 * - Place: the tower drops in (overlay copy of its art at 1.25 → 1 with a settle bounce, never
 *   below 1 so it always covers the real sprite), a dust ring + puffs in the map's ground colour
 *   and a light thump flash.
 * - Upgrade: accent sparks rising from the base, glowing motes and a quick white flash of the
 *   tower art (the tier pips and ring stay in views/Effects).
 * - T5: once per tower, a 0.6 s "ultimate": a brief full-screen accent flash, a gold shockwave,
 *   the upgrade name + "<tower> · TIER 5" banner on the HUD layer, and the aura ignites (gold
 *   flames and embers around the base, a gold flash of the art).
 * - Sell: the art shrinks and spins away while coins pop out.
 *
 * Overlays are a small fixed pool of Image sets (base, head, up to 4 mods) created up front.
 * Graphics Low: no dust puffs, no thump, fewer sparks, no screen flash. Reduce motion: no drop
 * bounce, no shrink spin, no screen or art flashes, the banner fades without its stamp.
 *
 * Fed by `CombatFx` (it owns the event subscriptions):
 *   juice.placed(towerId, type, x, y); juice.upgraded(towerId, path, tier); juice.sold(towerId);
 *   juice.update(nowMs);
 */
import type Phaser from 'phaser';
import { BLEND_ADD, BLEND_NORMAL, TINT_FILL, TINT_MULTIPLY } from './phaserConsts';
import type { World } from '@sim/world';
import { DEPTHS } from '../../config';
import { PLAY_AREA } from '../../layout';
import { resolveTowerLayers } from '../../input/placement';
import { motionPrefs } from '../../ui/transitions';
import { heroHeadKey } from '../../views/supportFxMath';
import { RENDER } from '../renderConfig';
import { towerAccent } from '../towerStyle';
import { bannerAlpha, bannerScale, dropScale, shrinkScale } from './fxCurves';
import { JUICE7 } from './fxTuning';
import type { FxParticles } from './FxParticles';
import { DEFAULT_DUST, MAP_DUST } from './towerFx';
import { screenFlashGate } from './screenFlash';

const ART = RENDER.tower.artSize;
const OV_NONE = 0;
const OV_DROP = 1;
const OV_FLASH = 2;
const OV_SELL = 3;
const OVERLAYS = 8;
const LAYERS = 6; // base, head, 4 mods
const HALF_PI = Math.PI / 2;

/** What the juice remembers about a tower (it is gone from the world when `towerSold` flushes). */
interface Known {
  type: string;
  x: number;
  y: number;
  aimX: number;
  aimY: number;
  tiers: number[];
}

interface Overlay {
  imgs: Phaser.GameObjects.Image[];
  used: number;
  kind: number;
  start: number;
  ms: number;
  color: number;
  alpha: number;
  angle: number;
}

export class PurchaseJuice {
  private world: World | null = null;
  private readonly known = new Map<number, Known>();
  private readonly t5Done = new Set<number>();
  private readonly overlays: Overlay[] = [];
  private nextOverlay = 0;
  private dust = DEFAULT_DUST;
  private now = 0;
  private screen: Phaser.GameObjects.Rectangle | null = null;
  private screenStart = -Infinity;
  private screenColor = 0xffffff;
  private title: Phaser.GameObjects.Text | null = null;
  private sub: Phaser.GameObjects.Text | null = null;
  private bannerStart = -Infinity;
  private bannerStamp = true;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly particles: FxParticles,
    private reduced: boolean,
  ) {
    if (!particles.ready) return; // headless doubles: particles only
    for (let o = 0; o < OVERLAYS; o++) {
      const imgs: Phaser.GameObjects.Image[] = [];
      for (let l = 0; l < LAYERS; l++)
        imgs.push(
          scene.add
            .image(-200, -200, '__MISSING')
            .setDepth(DEPTHS.towers + 0.8)
            .setVisible(false),
        );
      this.overlays.push({
        imgs,
        used: 0,
        kind: OV_NONE,
        start: 0,
        ms: 1,
        color: 0,
        alpha: 1,
        angle: 0,
      });
    }
  }

  setReducedEffects(reduced: boolean): void {
    this.reduced = reduced;
  }

  setWorld(world: World): void {
    this.world = world;
    this.known.clear();
    this.t5Done.clear();
    this.dust = MAP_DUST[world.content.map.id] ?? DEFAULT_DUST;
    for (const t of world.towerList()) {
      this.remember(t.state.id, t.state.type, t.state.x, t.state.y, t.state.tiers);
      if (t.state.tiers.some((x) => x >= 5)) this.t5Done.add(t.state.id); // loaded T5s: no replay
    }
    for (const o of this.overlays) this.stop(o);
    this.screen?.setVisible(false);
    this.title?.setVisible(false);
    this.sub?.setVisible(false);
    this.bannerStart = this.screenStart = -Infinity;
    screenFlashGate.reset(); // G7-D1: a new world starts with no flash history
  }

  /** Remember a shot direction so a sold tower shrinks facing where it last aimed. */
  aimed(towerId: number, dirX: number, dirY: number): void {
    const k = this.known.get(towerId);
    if (!k) return;
    k.aimX = dirX;
    k.aimY = dirY;
  }

  placed(towerId: number, type: string, x: number, y: number): void {
    const t = this.world?.getTower(towerId);
    this.remember(towerId, type, x, y, t?.state.tiers ?? []);
    const J = JUICE7.place;
    const reduce = motionPrefs().reduce;
    const feetY = y + ART * J.feet;
    const p = this.particles;
    p.burst(J.dustRing, x, feetY, 0, this.dust, 1, true);
    p.burst(J.dust, x, feetY, 0, this.dust, 1, true);
    p.burst(J.sparks, x, feetY, -HALF_PI, towerAccent(this.visualKeyOf(type)), 1, true);
    if (!reduce) {
      p.burst(J.thump, x, y, 0, 0xffffff, 1, true);
      this.startOverlay(towerId, OV_DROP, J.ms, 0xffffff, 1);
    }
  }

  upgraded(towerId: number, path: number, tier: number): void {
    const t = this.world?.getTower(towerId);
    if (!t) return;
    const k = this.remember(towerId, t.state.type, t.state.x, t.state.y, t.state.tiers);
    const U = JUICE7.upgrade;
    const accent = towerAccent(this.visualKeyOf(k.type));
    const reduce = motionPrefs().reduce;
    const p = this.particles;
    p.burst(U.sparks, k.x, k.y + U.baseDropPx, -HALF_PI, accent, 1, true);
    p.burst(U.motes, k.x, k.y + U.baseDropPx, -HALF_PI, accent, 1, true);
    if (!reduce) this.startOverlay(towerId, OV_FLASH, U.flashMs, 0xffffff, U.flashAlpha);
    if (tier >= 5 && !this.t5Done.has(towerId)) {
      this.t5Done.add(towerId);
      this.ultimate(towerId, k, path, accent, reduce);
    }
  }

  sold(towerId: number): void {
    const k = this.known.get(towerId);
    if (!k) return;
    const S = JUICE7.sell;
    const reduce = motionPrefs().reduce;
    this.startOverlay(towerId, OV_SELL, S.ms, 0xffffff, 1, k);
    if (!reduce) {
      this.particles.burst(S.coins, k.x, k.y, -HALF_PI, 0xffcf3a, 1, true);
      this.particles.burst(S.sparkle, k.x, k.y, 0, 0xfff4c8, 1, true);
    }
    this.known.delete(towerId);
  }

  /** Towers that already played their T5 moment (tests). */
  hasPlayedUltimate(towerId: number): boolean {
    return this.t5Done.has(towerId);
  }

  /** Live overlays (tests / debug). */
  get activeOverlays(): number {
    let n = 0;
    for (const o of this.overlays) if (o.kind !== OV_NONE) n++;
    return n;
  }

  private ultimate(towerId: number, k: Known, path: number, accent: number, reduce: boolean): void {
    const U = JUICE7.ultimate;
    const p = this.particles;
    p.burst(U.shockwave, k.x, k.y, 0, 0xffd54a, 1, true);
    p.burst(U.shockwave2, k.x, k.y, 0, accent, 1, true, 90);
    p.burst(U.core, k.x, k.y, 0, 0xfff4c8, 1, true);
    p.burst(U.aura, k.x, k.y + 10, -HALF_PI, 0xffd54a, 1, true);
    p.burst(U.embers, k.x, k.y, 0, 0xffd54a, 1, true);
    if (!reduce) this.startOverlay(towerId, OV_FLASH, U.ms, 0xffd54a, 0.9);
    // G7-D1: full-screen flashes share one ≥ 1 s gap (screenFlash.ts)
    if (!reduce && !this.reduced && screenFlashGate.request(this.now)) {
      this.ensureScreen();
      this.screenStart = this.now;
      this.screenColor = accent;
    }
    this.showBanner(k.type, path, !reduce);
  }

  private showBanner(type: string, path: number, stamp: boolean): void {
    const B = JUICE7.ultimate.banner;
    const w = this.world;
    const def = w?.content.towers.get(type)?.def;
    const name = def?.name ?? type;
    const upName = def?.paths[path]?.tiers[4]?.name ?? 'Tier 5';
    if (!this.title || !this.sub) {
      const mk = (px: number, color: string): Phaser.GameObjects.Text =>
        this.scene.add
          .text(0, 0, '', {
            fontFamily: 'system-ui, "Segoe UI", Roboto, sans-serif',
            fontSize: `${px}px`,
            fontStyle: 'bold',
            color,
            stroke: B.stroke,
            strokeThickness: Math.round(px / 6),
          })
          .setOrigin(0.5)
          .setScrollFactor(0)
          .setDepth(B.depth)
          .setVisible(false);
      this.title = mk(B.titlePx, '#ffffff');
      this.sub = mk(B.subPx, B.sub);
    }
    const cx = PLAY_AREA.x + PLAY_AREA.w * B.x;
    const cy = PLAY_AREA.y + PLAY_AREA.h * B.y;
    this.title.setText(upName.toUpperCase()).setPosition(cx, cy).setVisible(true).setAlpha(0);
    this.sub
      .setText(`${name} · TIER 5`)
      .setPosition(cx, cy + B.titlePx * 0.85)
      .setVisible(true)
      .setAlpha(0);
    this.bannerStart = this.now;
    this.bannerStamp = stamp;
  }

  private ensureScreen(): void {
    if (this.screen) return;
    this.screen = this.scene.add
      .rectangle(
        PLAY_AREA.x + PLAY_AREA.w / 2,
        PLAY_AREA.y + PLAY_AREA.h / 2,
        PLAY_AREA.w,
        PLAY_AREA.h,
        0xffffff,
      )
      .setScrollFactor(0)
      .setBlendMode(BLEND_ADD)
      .setDepth(DEPTHS.effects + 3.5)
      .setVisible(false);
  }

  private visualKeyOf(type: string): string | undefined {
    const c = this.world?.content;
    return c?.towers.get(type)?.def.visualKey ?? c?.heroes.get(type)?.visualKey;
  }

  private remember(
    id: number,
    type: string,
    x: number,
    y: number,
    tiers: readonly number[],
  ): Known {
    let k = this.known.get(id);
    if (!k) {
      k = { type, x, y, aimX: 0, aimY: -1, tiers: [] };
      this.known.set(id, k);
    }
    k.type = type;
    k.x = x;
    k.y = y;
    k.tiers.length = 0;
    for (const t of tiers) k.tiers.push(t);
    return k;
  }

  /** Point an overlay set at the tower's current art (base, head, mods) and start it. */
  private startOverlay(
    towerId: number,
    kind: number,
    ms: number,
    color: number,
    alpha: number,
    known?: Known,
  ): void {
    if (this.overlays.length === 0) return;
    const k = known ?? this.known.get(towerId);
    const w = this.world;
    if (!k || !w) return;
    const o = this.overlays[this.nextOverlay]!;
    this.nextOverlay = (this.nextOverlay + 1) % this.overlays.length;
    this.stop(o);
    const tex = this.scene.textures;
    const exists = (key: string): boolean => tex.exists(key);
    const def = w.content.towers.get(k.type)?.def;
    const hero = w.content.heroes.get(k.type);
    let used = 0;
    const set = (key: string): void => {
      if (!exists(key) || used >= LAYERS) return;
      o.imgs[used++]!.setTexture(key);
    };
    if (def) {
      const layers = resolveTowerLayers(def.visualKey, def.paths, k.tiers, exists);
      set(layers.base);
      set(exists(layers.head) ? layers.head : `${def.visualKey}-head`);
      for (const m of layers.mods) set(m);
    } else if (hero) {
      set(hero.visualKey);
      const lvl = w.getTower(towerId)?.state.hero?.level ?? 1;
      const hk = heroHeadKey(hero.visualKey, lvl);
      set(exists(hk) ? hk : `${hero.visualKey}-head`);
    }
    if (used === 0) return;
    const live = w.getTower(towerId)?.state;
    const ax = live ? live.aimX : k.aimX;
    const ay = live ? live.aimY : k.aimY;
    o.used = used;
    o.kind = kind;
    o.start = this.now;
    o.ms = ms;
    o.color = color;
    o.alpha = alpha;
    o.angle = Math.atan2(ay, ax);
    const flash = kind === OV_FLASH;
    for (let l = 0; l < used; l++) {
      const im = o.imgs[l]!;
      im.setPosition(k.x, k.y)
        .setRotation(l === 0 ? 0 : o.angle)
        .setAlpha(alpha)
        .setVisible(true);
      if (flash) im.setTint(color).setTintMode(TINT_FILL).setBlendMode(BLEND_ADD);
      else im.clearTint().setTintMode(TINT_MULTIPLY).setBlendMode(BLEND_NORMAL);
    }
    this.stepOverlay(o, this.now);
  }

  private stop(o: Overlay): void {
    for (let l = 0; l < o.used; l++) o.imgs[l]!.setVisible(false);
    o.used = 0;
    o.kind = OV_NONE;
  }

  private stepOverlay(o: Overlay, nowMs: number): void {
    const t = (nowMs - o.start) / o.ms;
    if (t >= 1) {
      this.stop(o);
      return;
    }
    const u = t < 0 ? 0 : t;
    const reduce = motionPrefs().reduce;
    let scale = 1;
    let alpha = o.alpha;
    let spin = 0;
    if (o.kind === OV_DROP) scale = dropScale(u, JUICE7.place.scale0, JUICE7.place.bounce);
    else if (o.kind === OV_FLASH) alpha = o.alpha * (1 - u) * (1 - u);
    else if (o.kind === OV_SELL) {
      if (reduce) alpha = 1 - u;
      else {
        scale = shrinkScale(u);
        spin = JUICE7.sell.spinRad * u * u;
      }
    }
    const size = ART * scale;
    for (let l = 0; l < o.used; l++) {
      o.imgs[l]!.setDisplaySize(size, size)
        .setAlpha(alpha)
        .setRotation((l === 0 ? 0 : o.angle) + spin);
    }
  }

  update(nowMs: number): void {
    this.now = nowMs;
    for (const o of this.overlays) if (o.kind !== OV_NONE) this.stepOverlay(o, nowMs);
    const s = this.screen;
    if (s) {
      const U = JUICE7.ultimate;
      const t = (nowMs - this.screenStart) / U.screenMs;
      if (t >= 0 && t < 1 && !this.reduced) {
        s.setFillStyle(this.screenColor, U.screenAlpha * (1 - t) * (1 - t)).setVisible(true);
      } else if (s.visible) s.setVisible(false);
    }
    if (this.title && this.sub && this.title.visible) {
      const B = JUICE7.ultimate.banner;
      const e = nowMs - this.bannerStart;
      const a = bannerAlpha(e, B.inMs, B.holdMs, B.outMs);
      if (a <= 0 && e > B.inMs) {
        this.title.setVisible(false);
        this.sub.setVisible(false);
      } else {
        const sc = this.bannerStamp ? bannerScale(e, B.inMs) : 1;
        this.title.setAlpha(a).setScale(sc);
        this.sub.setAlpha(a);
      }
    }
  }

  destroy(): void {
    for (const o of this.overlays) for (const im of o.imgs) im.destroy();
    this.overlays.length = 0;
    this.screen?.destroy();
    this.title?.destroy();
    this.sub?.destroy();
  }
}
