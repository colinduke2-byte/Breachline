/**
 * Ambient life (P5-57): a small pooled layer of drifting decoration under the units, themed per
 * map: dust motes and a dust devil (Dustfall), fireflies and swaying fronds (Verdant), light
 * snowfall and aurora shimmer (Rimeholm), plus a generic default for every other map id.
 *
 * Cheap by construction: one Image per particle, all taken from the P5-50 particle sheet (so they
 * batch with the other effects), at most `MAX_SPRITES` in total, positions are pure functions of
 * the scene clock (no per-frame allocation, no state beyond the preallocated Float32Arrays).
 * Graphics Low switches it off; Reduce motion keeps a few particles and slows them to a crawl.
 *
 * To theme a new map, add its id to `AMBIENT_MAP_THEME` (or define a new theme in `AMBIENT_THEMES`).
 * Pure view code: it reads the map geometry once and never touches the sim.
 */
import type Phaser from 'phaser';
import { effectiveReduceMotion, type SettingsStore } from '@meta/settings'; // P5-58
import { DEPTHS } from '../config';
import { ensureFxSheet } from './fxTextures';

/** Hard cap on live sprites, across all layers. */
/** Phaser.BlendModes.ADD (kept literal so this module loads without Phaser in unit tests). */
const BLEND_ADD = 1;

export const MAX_SPRITES = 60;

export type AmbientMode =
  /** Wraps around the play area, with a sine sway. */
  | 'drift'
  /** A swirling column of puffs around a slowly wandering centre. */
  | 'devil'
  /** Fixed spot off the path, rotating back and forth. */
  | 'sway';

export interface AmbientLayer {
  mode: AmbientMode;
  count: number;
  frame: 'dot' | 'puff' | 'streak';
  /** Tints, picked per particle. */
  tints: readonly number[];
  additive: boolean;
  /** Display size range, px. */
  size: readonly [number, number];
  /** Alpha range. */
  alpha: readonly [number, number];
  /** Velocity range, px per second (x then y, each [min, max]). */
  vx: readonly [number, number];
  vy: readonly [number, number];
  /** Sway amplitude px (drift) or radians (sway) and its frequency in Hz. */
  sway: number;
  swayHz: number;
  /** Alpha pulses at this rate in Hz (0 = steady). */
  twinkleHz: number;
  /** Sprite is above towers, under units (true) or on the ground under the towers (false). */
  air: boolean;
  /** Restrict drift particles to a band of the play area (fractions of its height). */
  band?: readonly [number, number];
}

export interface AmbientTheme {
  layers: readonly AmbientLayer[];
}

const none = [0, 0] as const;

export const AMBIENT_THEMES: Readonly<Record<string, AmbientTheme>> = {
  dust: {
    layers: [
      {
        mode: 'drift',
        count: 22,
        frame: 'dot',
        tints: [0xf5d9a0, 0xe0b878, 0xfff0cc],
        additive: false,
        size: [4, 9],
        alpha: [0.25, 0.5],
        vx: [26, 52],
        vy: [-4, 6],
        sway: 14,
        swayHz: 0.18,
        twinkleHz: 0,
        air: true,
      },
      {
        mode: 'devil',
        count: 14,
        frame: 'puff',
        tints: [0xe8c48a, 0xf2d6a4],
        additive: false,
        size: [26, 44],
        alpha: [0.14, 0.26],
        vx: none,
        vy: none,
        sway: 60,
        swayHz: 0.9,
        twinkleHz: 0,
        air: true,
      },
    ],
  },
  verdant: {
    layers: [
      {
        mode: 'drift',
        count: 18,
        frame: 'dot',
        tints: [0xe6ff7a, 0x8ff4ff, 0xffd0f6],
        additive: true,
        size: [7, 13],
        alpha: [0.5, 0.95],
        vx: [-6, 6],
        vy: [-9, 3],
        sway: 22,
        swayHz: 0.22,
        twinkleHz: 0.45,
        air: true,
      },
      {
        mode: 'sway',
        count: 10,
        frame: 'streak',
        tints: [0x2b8a5e, 0x3fb36b, 0x6e3f93],
        additive: false,
        size: [46, 70],
        alpha: [0.55, 0.8],
        vx: none,
        vy: none,
        sway: 0.28,
        swayHz: 0.3,
        twinkleHz: 0,
        air: false,
      },
    ],
  },
  rime: {
    layers: [
      {
        mode: 'drift',
        count: 22,
        frame: 'dot',
        tints: [0xffffff, 0xdff3ff],
        additive: false,
        size: [3, 7],
        alpha: [0.5, 0.9],
        vx: [-10, 8],
        vy: [28, 56],
        sway: 10,
        swayHz: 0.25,
        twinkleHz: 0,
        air: true,
      },
      {
        mode: 'drift',
        count: 5,
        frame: 'puff',
        tints: [0x7dffc8, 0xb48cff, 0x8fe0ff],
        additive: true,
        size: [260, 420],
        alpha: [0.05, 0.12],
        vx: [3, 8],
        vy: none,
        sway: 40,
        swayHz: 0.05,
        twinkleHz: 0.12,
        air: false,
        band: [0, 0.3],
      },
    ],
  },
  ember: {
    layers: [
      {
        mode: 'drift',
        count: 24,
        frame: 'dot',
        tints: [0xff9a3c, 0xffd93a, 0xff5a3c],
        additive: true,
        size: [4, 9],
        alpha: [0.45, 0.9],
        vx: [-8, 8],
        vy: [-48, -20],
        sway: 12,
        swayHz: 0.3,
        twinkleHz: 0.6,
        air: true,
      },
    ],
  },
  orbit: {
    layers: [
      {
        mode: 'drift',
        count: 24,
        frame: 'dot',
        tints: [0xffffff, 0xb8f1ff, 0xffe9a8],
        additive: true,
        size: [3, 8],
        alpha: [0.3, 0.9],
        vx: [-4, 4],
        vy: [-3, 3],
        sway: 8,
        swayHz: 0.1,
        twinkleHz: 0.5,
        air: true,
      },
    ],
  },
  crystal: {
    layers: [
      {
        mode: 'drift',
        count: 22,
        frame: 'dot',
        tints: [0x8fe0ff, 0xb48cff, 0xff9ae6],
        additive: true,
        size: [3, 8],
        alpha: [0.3, 0.85],
        vx: [-3, 3],
        vy: [-14, -4],
        sway: 8,
        swayHz: 0.15,
        twinkleHz: 0.8,
        air: true,
      },
    ],
  },
  // P5-22: sunny harbour, drifting gulls-of-light motes and a slow sea haze
  tide: {
    layers: [
      {
        mode: 'drift',
        count: 18,
        frame: 'dot',
        tints: [0xffffff, 0xfff1c2, 0xcdeeff],
        additive: false,
        size: [3, 7],
        alpha: [0.3, 0.7],
        vx: [8, 20],
        vy: [-4, 4],
        sway: 10,
        swayHz: 0.22,
        twinkleHz: 0.3,
        air: true,
      },
    ],
  },
  generic: {
    layers: [
      {
        mode: 'drift',
        count: 16,
        frame: 'dot',
        tints: [0xffffff, 0xeaf6ff],
        additive: false,
        size: [3, 7],
        alpha: [0.15, 0.35],
        vx: [10, 24],
        vy: [-6, 6],
        sway: 12,
        swayHz: 0.2,
        twinkleHz: 0,
        air: true,
      },
    ],
  },
};

/** Map id to theme name; unlisted ids use `AMBIENT_FALLBACK_THEME`. */
export const AMBIENT_MAP_THEME: Readonly<Record<string, string>> = {
  'dustfall-mine': 'dust',
  'verdant-hollow': 'verdant',
  'rimeholm-colony': 'rime',
  'cinder-rift': 'ember',
  'orbit-nine': 'orbit',
  'crystal-caverns': 'crystal',
  'tidewater-docks': 'tide', // P5-22
};
export const AMBIENT_FALLBACK_THEME = 'generic';

/** Particles kept (fraction) and clock speed under Reduce motion. */
export const REDUCED_MOTION = { keep: 0.4, speed: 0.25 } as const;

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

export function prefersReducedMotion(): boolean {
  try {
    return (
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

/** Minimal map geometry the layer needs (a `MapDef` satisfies it). */
export interface AmbientMapGeometry {
  id: string;
  size: { w: number; h: number };
  lanes: readonly { points: readonly (readonly [number, number])[]; halfWidth?: number }[];
}

export interface AmbientOptions {
  low: boolean;
  reduceMotion: boolean;
}

function mulberry(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

function distToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

type Img = Phaser.GameObjects.Image;

export class Ambient {
  private readonly imgs: Img[] = [];
  private readonly n: number;
  private readonly layerOf: Uint8Array;
  /** Rank of the sprite inside its layer (Reduce motion keeps the lowest ranks). */
  private readonly rank: Uint16Array;
  private readonly x0: Float32Array;
  private readonly y0: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly ph: Float32Array;
  private readonly al: Float32Array;
  private readonly layers: readonly AmbientLayer[];
  private readonly counts: number[];
  private readonly w: number;
  private readonly h: number;
  private low: boolean;
  private reduce: boolean;
  private shownUntil = 0;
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
    this.frameKey = ensureFxSheet(scene);
    if (!this.frameKey) {
      this.n = 0;
      return;
    }
    const sheet = this.frameKey;
    const rnd = mulberry(hash(map.id) ^ 0x5eed57);
    const range = (r: readonly [number, number]): number => r[0] + (r[1] - r[0]) * rnd();
    let idx = 0;
    this.layers.forEach((L, li) => {
      for (let k = 0; k < (this.counts[li] as number); k++, idx++) {
        this.layerOf[idx] = li;
        this.rank[idx] = k;
        const band = L.band ?? [0, 1];
        let x = rnd() * this.w;
        let y = (band[0] + (band[1] - band[0]) * rnd()) * this.h;
        if (L.mode === 'sway') {
          // fixed spots, kept clear of every lane (decoration, not a path obstruction)
          for (let tries = 0; tries < 24 && this.nearLane(map, x, y, 56); tries++) {
            x = rnd() * this.w;
            y = rnd() * this.h;
          }
        }
        this.x0[idx] = x;
        this.y0[idx] = y;
        this.vx[idx] = range(L.vx);
        this.vy[idx] = range(L.vy);
        this.ph[idx] = rnd() * Math.PI * 2;
        this.al[idx] = range(L.alpha);
        const img = scene.add
          .image(x, y, sheet, L.frame)
          .setDepth(L.air ? DEPTHS.units - 1 : DEPTHS.towers - 3)
          .setTint(L.tints[Math.floor(rnd() * L.tints.length) % L.tints.length] as number)
          .setAlpha(this.al[idx] as number)
          .setVisible(false);
        const s = range(L.size);
        if (L.frame === 'streak') img.setDisplaySize(s, s * 0.22).setOrigin(0, 0.5);
        else img.setDisplaySize(s, s);
        if (L.additive) img.setBlendMode(BLEND_ADD);
        this.imgs.push(img);
      }
    });
  }

  private nearLane(map: AmbientMapGeometry, x: number, y: number, pad: number): boolean {
    for (const l of map.lanes) {
      const r = (l.halfWidth ?? 24) + pad;
      for (let i = 0; i + 1 < l.points.length; i++) {
        const a = l.points[i] as readonly [number, number];
        const b = l.points[i + 1] as readonly [number, number];
        if (distToSeg(x, y, a[0], a[1], b[0], b[1]) < r) return true;
      }
    }
    return false;
  }

  /** Sprites that exist (0 when the sheet could not be built). */
  get spriteCount(): number {
    return this.n;
  }

  /** Sprites currently shown (0 on Graphics Low). */
  get activeCount(): number {
    if (this.low) return 0;
    let c = 0;
    for (let i = 0; i < this.n; i++) if (this.isOn(i)) c++;
    return c;
  }

  setLow(low: boolean): void {
    this.low = low;
    if (low) this.hideAll();
  }

  setReduceMotion(reduce: boolean): void {
    this.reduce = reduce;
  }

  private isOn(i: number): boolean {
    if (!this.reduce) return true;
    const count = this.counts[this.layerOf[i] as number] as number;
    return (this.rank[i] as number) < Math.max(1, Math.ceil(count * REDUCED_MOTION.keep));
  }

  private hideAll(): void {
    for (let i = 0; i < this.shownUntil; i++) (this.imgs[i] as Img).setVisible(false);
    this.shownUntil = 0;
  }

  /** Positions every particle for the scene clock `timeMs`. */
  update(timeMs: number): void {
    if (this.low || this.n === 0) return;
    const t = (timeMs / 1000) * (this.reduce ? REDUCED_MOTION.speed : 1);
    const TAU = Math.PI * 2;
    for (let i = 0; i < this.n; i++) {
      const img = this.imgs[i] as Img;
      if (!this.isOn(i)) {
        if (img.visible) img.setVisible(false);
        continue;
      }
      if (!img.visible) img.setVisible(true);
      const L = this.layers[this.layerOf[i] as number] as AmbientLayer;
      const ph = this.ph[i] as number;
      if (L.mode === 'drift') {
        const x = wrap((this.x0[i] as number) + (this.vx[i] as number) * t, -20, this.w + 40);
        const band = L.band ?? [0, 1];
        const y = wrap(
          (this.y0[i] as number) + (this.vy[i] as number) * t,
          band[0] * this.h - 20,
          (band[1] - band[0]) * this.h + 40,
        );
        img.setPosition(
          x + Math.sin(t * L.swayHz * TAU + ph) * L.sway,
          y + Math.cos(t * L.swayHz * TAU * 0.7 + ph) * L.sway * 0.4,
        );
        if (L.twinkleHz > 0)
          img.setAlpha(
            (this.al[i] as number) * (0.55 + 0.45 * Math.sin(t * L.twinkleHz * TAU + ph)),
          );
      } else if (L.mode === 'devil') {
        // column height 0..1 from the sprite's rank; centre wanders along the play area
        const hgt =
          (this.rank[i] as number) /
          Math.max(1, (this.counts[this.layerOf[i] as number] as number) - 1);
        const cx = this.w * (0.5 + 0.32 * Math.cos(t * 0.06 + 1.3));
        const cy = this.h * (0.62 + 0.18 * Math.sin(t * 0.045));
        const ang = t * L.swayHz * TAU + ph + hgt * 4;
        const rad = 8 + hgt * L.sway * 0.5;
        img.setPosition(cx + Math.cos(ang) * rad, cy - hgt * 150 + Math.sin(ang) * rad * 0.35);
        img.setAlpha((this.al[i] as number) * (1 - hgt * 0.5));
      } else {
        img.setRotation(-0.4 + Math.sin(t * L.swayHz * TAU + ph) * L.sway);
      }
    }
    this.shownUntil = this.n;
  }

  destroy(): void {
    for (const im of this.imgs) im.destroy();
    this.imgs.length = 0;
    this.shownUntil = 0;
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
    scene.events.off('update', onUpdate);
    off();
    amb.destroy();
  });
  return amb;
}
