/**
 * P8-01: stat icon textures for the ghost's buff row, generated once per game: a dark badge
 * (STYLE-v2 outline colour) with a WHITE ring and glyph, so `setTint(sourceColour)` colours the
 * glyph and ring while the badge stays dark. Glyphs: range (sweep rings), rate (bolt), damage
 * (burst), pierce (arrow through a bar), camo (eye).
 */
import type Phaser from 'phaser';
import type { BuffStat } from './contract';

/** Texture key of a stat icon. */
export function buffIconKey(stat: BuffStat): string {
  return `buff-icon-${stat}`;
}

const STATS: readonly BuffStat[] = ['range', 'rate', 'damage', 'pierce', 'camo'];
/** Texture px (drawn at 30 logical px; 2x for crisp scaling on high-DPI canvases). */
const S = 64;
const C = S / 2;
const BADGE = 0x141a2b;

export function ensureBuffIcons(scene: Phaser.Scene): void {
  for (const stat of STATS) {
    const key = buffIconKey(stat);
    if (scene.textures.exists(key)) continue;
    const g = scene.make.graphics({}, false);
    g.fillStyle(BADGE, 1);
    g.fillCircle(C, C, 30);
    g.lineStyle(4, 0xffffff, 1);
    g.strokeCircle(C, C, 27);
    g.fillStyle(0xffffff, 1);
    g.lineStyle(5, 0xffffff, 1);
    drawGlyph(g, stat);
    g.generateTexture(key, S, S);
    g.destroy();
  }
}

function drawGlyph(g: Phaser.GameObjects.Graphics, stat: BuffStat): void {
  switch (stat) {
    case 'range':
      g.strokeCircle(C, C, 15);
      g.fillCircle(C, C, 5);
      g.lineBetween(C, C, C + 12, C - 12);
      break;
    case 'rate':
      g.fillPoints(
        pts([
          { x: C + 4, y: C - 19 },
          { x: C - 11, y: C + 3 },
          { x: C - 1, y: C + 3 },
          { x: C - 5, y: C + 19 },
          { x: C + 11, y: C - 4 },
          { x: C + 1, y: C - 4 },
        ]),
        true,
      );
      break;
    case 'damage': {
      const star: { x: number; y: number }[] = [];
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8 - Math.PI / 2;
        const r = i % 2 === 0 ? 19 : 8;
        star.push({ x: C + Math.cos(a) * r, y: C + Math.sin(a) * r });
      }
      g.fillPoints(pts(star), true);
      break;
    }
    case 'pierce':
      g.fillRect(C - 3, C - 17, 6, 34);
      g.lineBetween(C - 18, C + 10, C + 10, C - 8);
      g.fillTriangle(C + 18, C - 14, C + 4, C - 13, C + 12, C - 1);
      break;
    case 'camo':
      g.fillEllipse(C, C, 40, 22);
      g.fillStyle(BADGE, 1);
      g.fillCircle(C, C, 8);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(C + 3, C - 3, 3);
      break;
  }
}

/** Phaser reads only x / y from the points (texture generation, once per game). */
function pts(p: { x: number; y: number }[]): Phaser.Math.Vector2[] {
  return p as Phaser.Math.Vector2[];
}
