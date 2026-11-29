/**
 * Runtime-generated FX textures (P4-02). A filled circle drawn once into a canvas texture lets
 * pooled, tinted Images replace per-frame `Graphics.fillCircle` calls (Phaser re-tessellates live
 * Graphics every frame; Images batch with the atlas).
 */
import type Phaser from 'phaser';

/** Key of the white filled-circle texture (`DOT_SIZE` px across, antialiased edge). */
export const DOT_KEY = '__fx-dot';
export const DOT_SIZE = 64;

/** Creates the dot texture on first use; returns its key. */
export function ensureDotTexture(scene: Phaser.Scene): string {
  const tex = scene.textures;
  if (tex.exists(DOT_KEY)) return DOT_KEY;
  const c = tex.createCanvas(DOT_KEY, DOT_SIZE, DOT_SIZE);
  if (!c) return DOT_KEY;
  const ctx = c.getContext();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(DOT_SIZE / 2, DOT_SIZE / 2, DOT_SIZE / 2 - 1, 0, Math.PI * 2);
  ctx.fill();
  c.refresh();
  return DOT_KEY;
}

/** Key of the P5-50 particle sheet: frames `dot`, `ring`, `shard`, `streak`, `puff`. */
export const FX_SHEET_KEY = '__fx-sheet';
const CELL = 64;
export const FX_SHEET_FRAMES = ['dot', 'ring', 'shard', 'streak', 'puff'] as const;

/**
 * Creates the particle sheet on first use (one canvas, five 64 px cells, so every particle
 * shares one GPU texture and batches). Returns its key, or null when the canvas cannot be
 * built (headless test doubles), in which case the particle effects are simply skipped.
 */
export function ensureFxSheet(scene: Phaser.Scene): string | null {
  const tex = scene.textures;
  if (tex.exists(FX_SHEET_KEY)) return FX_SHEET_KEY;
  try {
    const c = tex.createCanvas(FX_SHEET_KEY, CELL * FX_SHEET_FRAMES.length, CELL);
    if (!c) return null;
    const ctx = c.getContext();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#ffffff';
    const mid = CELL / 2;
    const soft = (cx: number, inner: number): void => {
      const g = ctx.createRadialGradient(cx, mid, 0, cx, mid, mid - 1);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(inner, 'rgba(255,255,255,1)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, mid, mid - 1, 0, Math.PI * 2);
      ctx.fill();
    };
    // dot: solid core, soft edge
    soft(mid, 0.7);
    // ring
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(CELL + mid, mid, mid - 6, 0, Math.PI * 2);
    ctx.stroke();
    // shard: kite pointing +x
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(CELL * 2 + 60, mid);
    ctx.lineTo(CELL * 2 + 18, mid - 14);
    ctx.lineTo(CELL * 2 + 6, mid);
    ctx.lineTo(CELL * 2 + 18, mid + 14);
    ctx.closePath();
    ctx.fill();
    // streak: thin tail at -x, thick head at +x
    ctx.beginPath();
    ctx.moveTo(CELL * 3 + 2, mid);
    ctx.lineTo(CELL * 3 + 62, mid - 6);
    ctx.lineTo(CELL * 3 + 62, mid + 6);
    ctx.closePath();
    ctx.fill();
    // puff: very soft
    soft(CELL * 4 + mid, 0.15);
    for (let i = 0; i < FX_SHEET_FRAMES.length; i++) {
      c.add(FX_SHEET_FRAMES[i] as string, 0, i * CELL, 0, CELL, CELL);
    }
    c.refresh();
    return FX_SHEET_KEY;
  } catch {
    return null;
  }
}
