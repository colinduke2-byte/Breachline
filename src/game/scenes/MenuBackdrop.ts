import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../layout';
import { C, FONT, T } from '../ui/hud/theme';

/**
 * Shared bright cartoon sci-fi backdrop for the menu scenes (P2-23): a sky gradient, stars, two
 * planets and a ridge silhouette, all drawn with Graphics (no art dependencies). Static: one
 * draw call set, depth 0.
 */
export function drawMenuBackdrop(scene: Phaser.Scene): void {
  const g = scene.add.graphics().setDepth(0);
  const bands = 24;
  for (let i = 0; i < bands; i++) {
    const t = i / (bands - 1);
    const col = Phaser.Display.Color.Interpolate.ColorWithColor(
      Phaser.Display.Color.ValueToColor(0x1a2f6b),
      Phaser.Display.Color.ValueToColor(0x4a2a7a),
      1,
      t,
    );
    g.fillStyle(Phaser.Display.Color.GetColor(col.r, col.g, col.b), 1);
    g.fillRect(0, (GAME_HEIGHT / bands) * i, GAME_WIDTH, GAME_HEIGHT / bands + 1);
  }
  // deterministic stars (no Math.random: same picture every visit)
  let seed = 7;
  const rnd = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  for (let i = 0; i < 90; i++) {
    g.fillStyle(0xffffff, 0.35 + rnd() * 0.55);
    g.fillCircle(rnd() * GAME_WIDTH, rnd() * GAME_HEIGHT * 0.75, 1 + rnd() * 2.2);
  }
  planet(g, 1470, 170, 95, 0xff9a3c, 0xc4651a);
  planet(g, 230, 330, 64, 0x4fd6ff, 0x1d8fb8);
  g.fillStyle(0x10203f, 1);
  g.beginPath();
  g.moveTo(0, GAME_HEIGHT);
  const pts = [0, 780, 200, 740, 420, 790, 650, 745, 900, 800, 1150, 750, 1400, 795, 1600, 760];
  for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i] as number, pts[i + 1] as number);
  g.lineTo(GAME_WIDTH, GAME_HEIGHT);
  g.closePath();
  g.fillPath();
}

function planet(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  r: number,
  fill: number,
  shade: number,
): void {
  g.fillStyle(shade, 1);
  g.fillCircle(x, y, r);
  g.fillStyle(fill, 1);
  g.fillCircle(x - r * 0.08, y - r * 0.08, r * 0.92);
  g.fillStyle(0xffffff, 0.22);
  g.fillCircle(x - r * 0.35, y - r * 0.35, r * 0.28);
  g.lineStyle(5, C.ink, 1);
  g.strokeCircle(x, y, r);
}

/** Outlined cartoon title text. */
export function titleStyle(size: number): Phaser.Types.GameObjects.Text.TextStyle {
  return {
    fontFamily: FONT,
    fontSize: `${size}px`,
    fontStyle: 'bold',
    color: T.white,
    stroke: T.ink,
    strokeThickness: Math.round(size / 7),
  };
}
