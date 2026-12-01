/**
 * P7-50 runtime FX sheet: the `fx:<frame>` sprites of the FX spec (FX_FRAMES in fxSpec.ts),
 * drawn once into ONE canvas texture so every pooled FX image shares a GPU texture and batches.
 * Frames are white (tinted at draw time) with soft edges, in 64 px cells; directional frames
 * point along +x like the projectile art.
 *
 *   const key = ensureFx7Sheet(scene);          // null in headless test doubles
 *   const t = fxTexture(scene, 'fx:burst');     // { key, frame } for setTexture(key, frame)
 *   const t2 = fxTexture(scene, 'proj-missile'); // any loaded key passes through (frame undefined)
 *
 * No SVG / atlas entry is needed, so 7B FX cards never touch the asset manifest. A real SVG
 * sprite can still be used anywhere a sprite key is accepted, once it is in the manifest.
 */
import type Phaser from 'phaser';
import { FX_FRAMES, type FxFrame } from './fxSpec';

export const FX7_SHEET_KEY = '__fx7-sheet';
export const FX7_CELL = 64;

/** Draw-time aspect (width / height) of each frame: long frames are drawn stretched. */
export const FX7_ASPECT: Readonly<Record<FxFrame, number>> = {
  glow: 1,
  flash: 1,
  burst: 1,
  fan: 1.4,
  ring: 1,
  spark: 4,
  shard: 1.6,
  crystal: 1,
  flame: 0.7,
  bolt: 3,
  droplet: 1,
  smoke: 1,
  coin: 1,
  ribbon: 4,
};

/** Soft light frames (no outline): drawn on the ADD layer. The rest are solid, ink-outlined. */
export const FX7_SOFT: ReadonlySet<string> = new Set<FxFrame>([
  'glow',
  'fan',
  'ring',
  'smoke',
  'ribbon',
]);

type Ctx = CanvasRenderingContext2D;

/** STYLE-v2 outline colour: baked into the solid frames so a tinted sprite keeps a dark edge. */
const INK = 'rgba(20,26,43,0.95)';

function radial(ctx: Ctx, cx: number, cy: number, r: number, stops: [number, number][]): void {
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  for (const [at, a] of stops) g.addColorStop(at, `rgba(255,255,255,${a})`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
}

function starPath(
  ctx: Ctx,
  cx: number,
  cy: number,
  points: number,
  outer: number,
  inner: number,
): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i * Math.PI) / points - Math.PI / 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** Fill the current path white and stroke it with the ink outline. */
function inked(ctx: Ctx, width: number): void {
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/** Stroke the current path: ink underneath, white on top (bolts, crystal arms). */
function inkedLine(ctx: Ctx, white: number): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = white + 5;
  ctx.stroke();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = white;
  ctx.stroke();
}

/**
 * Painters, one per frame, drawing into the cell at (ox, 0). Soft frames (glow, ring, smoke,
 * ribbon, fan) are pure white light for the ADD layer; solid frames carry the ink outline so they
 * read on bright maps too (normal blend), and lose it gracefully on the ADD layer (black adds 0).
 */
const PAINT: Readonly<Record<FxFrame, (ctx: Ctx, ox: number) => void>> = {
  glow: (ctx, ox) =>
    radial(ctx, ox + 32, 32, 31, [
      [0, 1],
      [0.25, 0.9],
      [0.6, 0.3],
      [1, 0],
    ]),
  flash: (ctx, ox) => {
    starPath(ctx, ox + 32, 32, 4, 29, 8);
    inked(ctx, 3.5);
  },
  burst: (ctx, ox) => {
    starPath(ctx, ox + 32, 32, 8, 29, 15);
    inked(ctx, 4);
  },
  fan: (ctx, ox) => {
    // a wedge opening toward +x with a bright apex at x 6
    const g = ctx.createLinearGradient(ox + 4, 0, ox + 62, 0);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.7)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(ox + 4, 32);
    ctx.lineTo(ox + 62, 6);
    ctx.quadraticCurveTo(ox + 52, 32, ox + 62, 58);
    ctx.closePath();
    ctx.fill();
    radial(ctx, ox + 12, 32, 12, [
      [0, 1],
      [1, 0],
    ]);
  },
  ring: (ctx, ox) => {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(ox + 32, 32, 25, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(ox + 32, 32, 27, 0, Math.PI * 2);
    ctx.stroke();
  },
  spark: (ctx, ox) => {
    ctx.beginPath();
    ctx.moveTo(ox + 4, 32);
    ctx.lineTo(ox + 50, 24);
    ctx.lineTo(ox + 61, 32);
    ctx.lineTo(ox + 50, 40);
    ctx.closePath();
    inked(ctx, 3);
  },
  shard: (ctx, ox) => {
    ctx.beginPath();
    ctx.moveTo(ox + 61, 30);
    ctx.lineTo(ox + 26, 12);
    ctx.lineTo(ox + 5, 34);
    ctx.lineTo(ox + 30, 52);
    ctx.closePath();
    inked(ctx, 4);
    ctx.fillStyle = 'rgba(20,26,43,0.3)'; // a shaded facet (STYLE-v2 3-tone hint)
    ctx.beginPath();
    ctx.moveTo(ox + 58, 31);
    ctx.lineTo(ox + 31, 49);
    ctx.lineTo(ox + 31, 33);
    ctx.closePath();
    ctx.fill();
  },
  crystal: (ctx, ox) => {
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3;
      ctx.moveTo(ox + 32 - Math.cos(a) * 25, 32 - Math.sin(a) * 25);
      ctx.lineTo(ox + 32 + Math.cos(a) * 25, 32 + Math.sin(a) * 25);
    }
    inkedLine(ctx, 6);
    starPath(ctx, ox + 32, 32, 6, 13, 7);
    inked(ctx, 3);
  },
  flame: (ctx, ox) => {
    ctx.beginPath();
    ctx.moveTo(ox + 32, 4);
    ctx.bezierCurveTo(ox + 44, 22, ox + 56, 34, ox + 50, 48);
    ctx.bezierCurveTo(ox + 46, 60, ox + 18, 60, ox + 14, 48);
    ctx.bezierCurveTo(ox + 10, 36, ox + 26, 26, ox + 32, 4);
    inked(ctx, 3.5);
    ctx.fillStyle = 'rgba(255,255,255,1)';
    ctx.beginPath(); // hot inner tongue (stays white under a tint multiply of a light colour)
    ctx.ellipse(ox + 32, 46, 8, 10, 0, 0, Math.PI * 2);
    ctx.fill();
  },
  bolt: (ctx, ox) => {
    const ys = [32, 20, 42, 24, 40, 32];
    ctx.beginPath();
    for (let i = 0; i < ys.length; i++) {
      const x = ox + 6 + (i * 52) / (ys.length - 1);
      if (i === 0) ctx.moveTo(x, ys[i]!);
      else ctx.lineTo(x, ys[i]!);
    }
    inkedLine(ctx, 6);
  },
  droplet: (ctx, ox) => {
    ctx.beginPath();
    ctx.arc(ox + 32, 34, 22, 0, Math.PI * 2);
    inked(ctx, 4);
    ctx.fillStyle = 'rgba(20,26,43,0.25)';
    ctx.beginPath();
    ctx.arc(ox + 38, 40, 13, 0, Math.PI * 2);
    ctx.fill();
  },
  smoke: (ctx, ox) =>
    radial(ctx, ox + 32, 32, 31, [
      [0, 0.75],
      [0.5, 0.45],
      [1, 0],
    ]),
  coin: (ctx, ox) => {
    ctx.beginPath();
    ctx.arc(ox + 32, 32, 24, 0, Math.PI * 2);
    inked(ctx, 4);
    ctx.strokeStyle = 'rgba(20,26,43,0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(ox + 32, 32, 14, 0, Math.PI * 2);
    ctx.stroke();
  },
  ribbon: (ctx, ox) => {
    const g = ctx.createLinearGradient(0, 16, 0, 48);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.8)');
    g.addColorStop(0.5, 'rgba(255,255,255,1)');
    g.addColorStop(0.65, 'rgba(255,255,255,0.8)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(ox, 16, 64, 32);
  },
};

/**
 * Creates the sheet on first use and returns its key, or null when no canvas can be built
 * (headless test doubles): the FX that need it are then skipped.
 */
export function ensureFx7Sheet(scene: Phaser.Scene): string | null {
  const tex = scene.textures;
  if (tex.exists(FX7_SHEET_KEY)) return FX7_SHEET_KEY;
  try {
    const c = tex.createCanvas(FX7_SHEET_KEY, FX7_CELL * FX_FRAMES.length, FX7_CELL);
    if (!c) return null;
    const ctx = c.getContext();
    for (let i = 0; i < FX_FRAMES.length; i++) {
      ctx.save();
      PAINT[FX_FRAMES[i]!](ctx, i * FX7_CELL);
      ctx.restore();
      c.add(FX_FRAMES[i]!, 0, i * FX7_CELL, 0, FX7_CELL, FX7_CELL);
    }
    c.refresh();
    return FX7_SHEET_KEY;
  } catch {
    return null;
  }
}

/** A sprite reference resolved for `setTexture(key, frame)`. */
export interface FxTextureRef {
  key: string;
  frame: string | undefined;
  /** Width / height to draw at (1 for plain textures: callers use their own size). */
  aspect: number;
  /** Soft light frame (draw additive); false for solid frames and plain textures. */
  soft: boolean;
}

const plainCache = new Map<string, FxTextureRef>();
const frameRefs = new Map<string, FxTextureRef>();

/**
 * Resolve a spec sprite key: `fx:<frame>` → the sheet frame; anything else → that texture if
 * loaded, else the `fx:glow` frame (so a typo still draws something). Cached (no allocation per
 * call after the first). Returns null when the sheet cannot be built (test doubles).
 */
export function fxTexture(scene: Phaser.Scene, sprite: string): FxTextureRef | null {
  if (sprite.startsWith('fx:')) {
    const hit = frameRefs.get(sprite);
    if (hit && scene.textures.exists(hit.key)) return hit;
    const key = ensureFx7Sheet(scene);
    if (!key) return null;
    const frame = sprite.slice(3) as FxFrame;
    const ok = (FX_FRAMES as readonly string[]).includes(frame);
    const ref: FxTextureRef = {
      key,
      frame: ok ? frame : 'glow',
      aspect: ok ? FX7_ASPECT[frame] : 1,
      soft: !ok || FX7_SOFT.has(frame),
    };
    frameRefs.set(sprite, ref);
    return ref;
  }
  if (scene.textures.exists(sprite)) {
    let ref = plainCache.get(sprite);
    if (!ref) {
      ref = { key: sprite, frame: undefined, aspect: 1, soft: false };
      plainCache.set(sprite, ref);
    }
    return ref;
  }
  return fxTexture(scene, 'fx:glow');
}
