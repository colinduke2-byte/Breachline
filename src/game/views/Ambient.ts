/**
 * Living maps (P5-57, extended by P7-51): a small pooled layer of decoration under the units,
 * themed per map. Each map has 3-6 layers (fireflies, lava flow, snow, searchlights, gulls...)
 * described as pure data in `ambient/themes.ts`; this file is the engine that animates them.
 *
 * Cheap by construction: one Image per particle, all taken from the P5-50 particle sheet (so they
 * batch with the other effects), at most `MAX_SPRITES` (120) per map, positions are pure
 * functions of the scene clock (no per-frame allocation, no state beyond the preallocated typed
 * arrays). Graphics Low keeps only the theme's single `lowKeep` layer (at most `LOW_MAX_SPRITES`
 * sprites); Reduce motion freezes the layers into a static scene with 40% of the sprites.
 *
 * To theme a new map, add its id to `AMBIENT_MAP_THEME` (or define a new theme in
 * `AMBIENT_THEMES`). Pure view code: it reads the map geometry once and never touches the sim.
 */
import { safely } from '../shutdownStep';
import type Phaser from 'phaser';
import { effectiveReduceMotion, type SettingsStore } from '@meta/settings'; // P5-58
import { DEPTHS } from '../config';
import { ensureFxSheet } from './fxTextures';
import {
  devilRoute,
  hash,
  mulberry,
  nearLane,
  polyCenter,
  randomInPoly,
  pointInPoly,
} from './ambient/placement';
import {
  AMBIENT_FALLBACK_THEME,
  AMBIENT_MAP_THEME,
  AMBIENT_THEMES,
  LOW_MAX_SPRITES,
  MAX_SPRITES,
} from './ambient/themes';
import type {
  AmbientLayer,
  AmbientMapGeometry,
  AmbientMode,
  AmbientTheme,
  Range,
} from './ambient/types';

export { AMBIENT_FALLBACK_THEME, AMBIENT_MAP_THEME, AMBIENT_THEMES, LOW_MAX_SPRITES, MAX_SPRITES };
export type { AmbientLayer, AmbientMapGeometry, AmbientMode, AmbientTheme };

/** Phaser.BlendModes.ADD (kept literal so this module loads without Phaser in unit tests). */
const BLEND_ADD = 1;
const TAU = Math.PI * 2;

/** Particles kept (fraction) under Reduce motion, where the layers are frozen (speed 0). */
export const REDUCED_MOTION = { keep: 0.4, speed: 0 } as const;

export function themeFor(mapId: string): AmbientTheme {
  return (
    AMBIENT_THEMES[AMBIENT_MAP_THEME[mapId] ?? AMBIENT_FALLBACK_THEME] ??
    (AMBIENT_THEMES[AMBIENT_FALLBACK_THEME] as AmbientTheme)
  );
}

/** Counts per layer after clamping the whole theme to `MAX_SPRITES` (earlier layers win). */
export function layerCounts(theme: AmbientTheme): number[] {
  let left = MAX_SPRITES;
  return theme.layers.map((l) => {
    const n = Math.min(l.count, left);
    left -= n;
    return n;
  });
}

/** `((v - lo) mod span) + lo`, without allocating. */
export function wrap(v: number, lo: number, span: number): number {
  const m = (v - lo) % span;
  return (m < 0 ? m + span : m) + lo;
}

function frac(v: number): number {
  return v - Math.floor(v);
}

export function prefersReducedMotion(): boolean {
  try {
    return (
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

export interface AmbientOptions {
  low: boolean;
  reduceMotion: boolean;
}

type Img = Phaser.GameObjects.Image;

export class Ambient {
  private readonly imgs: Img[] = [];
  private readonly n: number;
  private readonly layerOf: Uint8Array;
  /** Rank of the sprite inside its layer (Reduce motion and Low keep the lowest ranks). */
  private readonly rank: Uint16Array;
  private readonly x0: Float32Array;
  private readonly y0: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly ph: Float32Array;
  private readonly al: Float32Array;
  /** Base display size of each sprite. */
  private readonly sz: Float32Array;
  /** Cycle length of each sprite, seconds. */
  private readonly per: Float32Array;
  private readonly layers: readonly AmbientLayer[];
  private readonly counts: number[];
  private readonly w: number;
  private readonly h: number;
  /** Dust-devil waypoints (flat x,y list, walked there and back); empty without a devil layer. */
  private readonly route: number[] = [];
  private low: boolean;
  private reduce: boolean;
  /** Reduce motion: the frozen scene has been drawn already. */
  private frozenDrawn = false;
  private frameKey: string | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    map: AmbientMapGeometry,
    opts: AmbientOptions,
  ) {
    this.low = opts.low;
    this.reduce = opts.reduceMotion;
    this.w = map.size.w;
    this.h = map.size.h;
    const theme = themeFor(map.id);
    this.layers = theme.layers;
    this.counts = layerCounts(theme);
    let total = 0;
    for (const c of this.counts) total += c;
    this.n = total;
    this.layerOf = new Uint8Array(total);
    this.rank = new Uint16Array(total);
    this.x0 = new Float32Array(total);
    this.y0 = new Float32Array(total);
    this.vx = new Float32Array(total);
    this.vy = new Float32Array(total);
    this.ph = new Float32Array(total);
    this.al = new Float32Array(total);
    this.sz = new Float32Array(total);
    this.per = new Float32Array(total);
    this.frameKey = ensureFxSheet(scene);
    if (!this.frameKey) {
      this.n = 0;
      return;
    }
    const sheet = this.frameKey;
    const rnd = mulberry(hash(map.id) ^ 0x5eed57);
    const range = (r: Range): number => r[0] + (r[1] - r[0]) * rnd();
    if (this.layers.some((l) => l.mode === 'devil')) this.route = devilRoute(map, rnd);
    let idx = 0;
    this.layers.forEach((L, li) => {
      for (let k = 0; k < (this.counts[li] as number); k++, idx++) {
        this.layerOf[idx] = li;
        this.rank[idx] = k;
        const band = L.band ?? [0, 1];
        let x = rnd() * this.w;
        let y = (band[0] + (band[1] - band[0]) * rnd()) * this.h;
        this.vx[idx] = range(L.vx);
        this.vy[idx] = range(L.vy);
        this.per[idx] = L.period ? range(L.period) : 4;
        if (L.anchors && L.anchors.length > 0) {
          const a = L.anchors[k % L.anchors.length] as readonly [number, number];
          const j = L.jitter ?? 0;
          x = a[0] + (rnd() - 0.5) * 2 * j;
          y = a[1] + (rnd() - 0.5) * 2 * j;
        } else if (L.region && map.blocked) {
          const pi = L.region.poly[k % L.region.poly.length] as number;
          const poly = map.blocked[pi];
          if (poly) {
            if (L.region.at === 'center') [x, y] = polyCenter(poly);
            else {
              // keep a moving sprite's whole trip inside the polygon
              const dx = (this.vx[idx] as number) * (this.per[idx] as number);
              for (let tries = 0; tries < 12; tries++) {
                [x, y] = randomInPoly(poly, rnd);
                if (pointInPoly(x + dx, y - (L.rise ?? 0), poly)) break;
              }
            }
          }
        } else if (L.mode === 'sway') {
          // fixed spots, kept clear of every lane (decoration, not a path obstruction)
          for (let tries = 0; tries < 24 && nearLane(map, x, y, 56); tries++) {
            x = rnd() * this.w;
            y = rnd() * this.h;
          }
        }
        this.x0[idx] = x;
        this.y0[idx] = y;
        this.ph[idx] = rnd() * TAU;
        this.al[idx] = range(L.alpha);
        this.sz[idx] = range(L.size);
        const img = scene.add
          .image(x, y, sheet, L.frame)
          .setDepth(L.air ? DEPTHS.units - 1 : DEPTHS.towers - 3)
          .setTint(L.tints[Math.floor(rnd() * L.tints.length) % L.tints.length] as number)
          .setAlpha(this.al[idx] as number)
          .setVisible(false);
        this.fit(img, L, this.sz[idx] as number, 1);
        if (L.frame === 'streak' || L.mode === 'sweep') img.setOrigin(0, 0.5);
        if (L.additive) img.setBlendMode(BLEND_ADD);
        this.imgs.push(img);
      }
    });
  }

  /** Display size of a sprite: `s` long, thickness by the layer's aspect, times `hk` (flap). */
  private fit(img: Img, L: AmbientLayer, s: number, hk: number): void {
    const aspect = L.aspect ?? (L.frame === 'streak' ? 0.22 : 1);
    img.setDisplaySize(s, s * aspect * hk);
  }

  /** Sprites that exist (0 when the sheet could not be built). */
  get spriteCount(): number {
    return this.n;
  }

  /** Sprites currently allowed to show (Low and Reduce motion thin them out). */
  get activeCount(): number {
    let c = 0;
    for (let i = 0; i < this.n; i++) if (this.isOn(i)) c++;
    return c;
  }

  setLow(low: boolean): void {
    this.low = low;
    if (low)
      for (let i = 0; i < this.n; i++) if (!this.isOn(i)) (this.imgs[i] as Img).setVisible(false);
    this.frozenDrawn = false;
  }

  setReduceMotion(reduce: boolean): void {
    this.reduce = reduce;
    this.frozenDrawn = false;
  }

  private isOn(i: number): boolean {
    const li = this.layerOf[i] as number;
    const L = this.layers[li] as AmbientLayer;
    const rank = this.rank[i] as number;
    let count = this.counts[li] as number;
    if (this.low) {
      if (!L.lowKeep) return false;
      count = Math.min(count, LOW_MAX_SPRITES);
      if (rank >= count) return false;
    }
    if (!this.reduce) return true;
    return rank < Math.max(1, Math.ceil(count * REDUCED_MOTION.keep));
  }

  /** Positions every particle for the scene clock `timeMs` (frozen under Reduce motion). */
  update(timeMs: number): void {
    if (this.n === 0) return;
    if (this.reduce) {
      if (this.frozenDrawn) return;
      this.frozenDrawn = true;
    }
    const t = this.reduce ? 0 : timeMs / 1000;
    for (let i = 0; i < this.n; i++) {
      const img = this.imgs[i] as Img;
      if (!this.isOn(i)) {
        if (img.visible) img.setVisible(false);
        continue;
      }
      const L = this.layers[this.layerOf[i] as number] as AmbientLayer;
      const show = this.place(img, L, i, t);
      if (show !== img.visible) img.setVisible(show);
    }
  }

  /** Poses sprite `i` for clock `t` seconds; returns false when it should be hidden this frame. */
  private place(img: Img, L: AmbientLayer, i: number, t: number): boolean {
    const ph = this.ph[i] as number;
    const al = this.al[i] as number;
    const x0 = this.x0[i] as number;
    const y0 = this.y0[i] as number;
    const s0 = this.sz[i] as number;
    const per = this.per[i] as number;
    switch (L.mode) {
      case 'drift': {
        const x = wrap(x0 + (this.vx[i] as number) * t, -20, this.w + 40);
        const band = L.band ?? [0, 1];
        const y = wrap(
          y0 + (this.vy[i] as number) * t,
          band[0] * this.h - 20,
          (band[1] - band[0]) * this.h + 40,
        );
        img.setPosition(
          x + Math.sin(t * L.swayHz * TAU + ph) * L.sway,
          y + Math.cos(t * L.swayHz * TAU * 0.7 + ph) * L.sway * 0.4,
        );
        if (L.twinkleHz > 0)
          img.setAlpha(al * (0.55 + 0.45 * Math.sin(t * L.twinkleHz * TAU + ph)));
        return true;
      }
      case 'devil': {
        // column height 0..1 from the sprite's rank; centre walks the off-lane route
        const hgt =
          (this.rank[i] as number) /
          Math.max(1, (this.counts[this.layerOf[i] as number] as number) - 1);
        const legs = this.route.length / 2 - 1;
        const total = legs * 2; // there and back
        const u = (t / 16) % total;
        const leg = Math.floor(u);
        const k = leg < legs ? leg : total - 1 - leg;
        const f0 = u - leg;
        const f = f0 * f0 * (3 - 2 * f0);
        const a = leg < legs ? k : k + 1;
        const b = leg < legs ? k + 1 : k;
        const r = this.route;
        const cx = (r[a * 2] as number) + ((r[b * 2] as number) - (r[a * 2] as number)) * f;
        const cy =
          (r[a * 2 + 1] as number) + ((r[b * 2 + 1] as number) - (r[a * 2 + 1] as number)) * f;
        const ang = t * L.swayHz * TAU + ph + hgt * 4;
        const rad = 8 + hgt * L.sway * 0.5;
        img.setPosition(cx + Math.cos(ang) * rad, cy - hgt * 150 + Math.sin(ang) * rad * 0.35);
        img.setAlpha(al * (1 - hgt * 0.5));
        return true;
      }
      case 'sway':
        img.setRotation(-0.4 + Math.sin(t * L.swayHz * TAU + ph) * L.sway);
        return true;
      case 'rise': {
        const u = frac(t / per + ph / TAU);
        const v = Math.min(u / 0.2, (1 - u) / 0.8);
        img.setPosition(
          x0 + (this.vx[i] as number) * u * per + Math.sin(u * TAU * L.swayHz + ph) * L.sway,
          y0 - (L.rise ?? 0) * u,
        );
        img.setAlpha(al * v);
        if (L.grow) this.fit(img, L, s0 * (1 + L.grow * u), 1);
        return true;
      }
      case 'pulse': {
        const a = t * L.twinkleHz * TAU + ph;
        const v = L.flicker
          ? 0.62 + 0.2 * Math.sin(a) + 0.18 * Math.sin(a * 2.7 + 1.3)
          : 0.55 + 0.45 * Math.sin(a);
        img.setPosition(x0, y0);
        img.setAlpha(al * v);
        this.fit(img, L, s0 * (0.92 + 0.16 * v), 1);
        return true;
      }
      case 'blink': {
        const phase = frac(t * L.twinkleHz + ph / TAU);
        const duty = L.duty ?? 0.35;
        const v = phase < duty ? Math.sin((Math.PI * phase) / duty) : 0;
        img.setPosition(x0, y0);
        img.setAlpha(al * (0.06 + 0.94 * v));
        return true;
      }
      case 'sweep': {
        img.setPosition(x0, y0);
        img.setRotation((this.vx[i] as number) + Math.sin(t * L.swayHz * TAU + ph) * L.sway);
        img.setAlpha(al * (0.75 + 0.25 * Math.sin(t * 0.7 + ph)));
        return true;
      }
      case 'cross': {
        const duty = L.duty ?? 0.3;
        const u = frac(t / per + ph / TAU);
        if (u >= duty) return false;
        const v = u / duty;
        const span = L.span ?? [-60, this.w + 60];
        const dir = (this.vx[i] as number) >= 0 ? 1 : -1;
        const x = dir > 0 ? span[0] + (span[1] - span[0]) * v : span[1] - (span[1] - span[0]) * v;
        const wob = Math.sin(v * TAU * L.swayHz + ph);
        const y = y0 + (L.hop ? -Math.abs(wob) : wob * 0.5) * L.sway;
        img.setPosition(x, y);
        img.setAlpha(al * Math.min(1, v * 8, (1 - v) * 8));
        img.setRotation(L.frame === 'shard' && dir < 0 ? Math.PI : v * TAU * 3 * (L.hop ? 1 : 0));
        if (L.flap) this.fit(img, L, s0, 0.35 + 0.65 * Math.abs(Math.sin(v * Math.PI * L.flap)));
        return true;
      }
      case 'bob': {
        const a = t * L.swayHz * TAU + ph;
        img.setPosition(x0 + Math.cos(a * 0.7) * L.sway * 0.6, y0 + Math.sin(a) * L.sway);
        img.setRotation(Math.sin(a) * 0.12);
        return true;
      }
      case 'swirl': {
        const u = frac(t / per + ph / TAU);
        const ang = t * L.swayHz * TAU + ph;
        const r = L.sway * (1 - u) + 4;
        img.setPosition(x0 + Math.cos(ang) * r, y0 + Math.sin(ang) * r * 0.6);
        img.setAlpha(al * Math.sin(Math.PI * u));
        this.fit(img, L, s0 * (1 - 0.4 * u), 1);
        return true;
      }
    }
  }

  destroy(): void {
    for (const im of this.imgs) im.destroy();
    this.imgs.length = 0;
  }
}

/**
 * One-line hookup for the Game scene: builds the layer for `map`, drives it from the scene's
 * UPDATE event, follows the Graphics setting live and cleans itself up on SHUTDOWN.
 */
export function installAmbient(
  scene: Phaser.Scene,
  map: AmbientMapGeometry,
  settings: SettingsStore,
): Ambient {
  const amb = new Ambient(scene, map, {
    low: settings.get().graphics === 'low',
    reduceMotion: effectiveReduceMotion(settings.get(), prefersReducedMotion()), // P5-58
  });
  const onUpdate = (time: number): void => amb.update(time);
  scene.events.on('update', onUpdate);
  const off = settings.subscribe((st, changed) => {
    amb.setLow(st.graphics === 'low');
    // P5-58: the Reduce-motion setting follows live
    if (changed.includes('reduceMotion'))
      amb.setReduceMotion(effectiveReduceMotion(st, prefersReducedMotion()));
  });
  scene.events.once('shutdown', () => {
    // 1.3.1: isolated steps (see Game.shutdown)
    safely('ambient.update', () => scene.events.off('update', onUpdate));
    safely('ambient.settings', off);
    safely('ambient.destroy', () => amb.destroy());
  });
  return amb;
}
