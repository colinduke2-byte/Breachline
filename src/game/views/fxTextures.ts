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
