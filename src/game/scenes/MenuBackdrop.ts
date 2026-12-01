import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../layout';
import { isReduceMotion } from '../ui/settings/reduceMotion'; // P5-58
import { C, FONT, T } from '../ui/hud/theme';
import { motionPrefs } from '../ui/transitions';
import { addMenuDiorama } from './MenuDiorama'; // P7-21

/**
 * Shared bright cartoon sci-fi backdrop for the menu scenes (P2-23): a sky gradient, stars, two
 * planets and a ridge silhouette, all drawn with Graphics (no art dependencies). Static: one
 * draw call set, depth 0.
 */
export function drawMenuBackdrop(scene: Phaser.Scene, opts: { live?: boolean } = {}): void {
  // P7-21: the main menu passes `live`: a drifting starfield, planets and a firing diorama
  // (src/game/scenes/MenuDiorama.ts). Reduce motion or Graphics Low keeps the static picture
  // (planets, stars) plus the diorama's towers standing still, with no units.
  const live = opts.live === true && typeof scene.make?.graphics === 'function';
  const animated = live && !isReduceMotion() && !motionPrefs().low;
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
    const sx = rnd() * GAME_WIDTH;
    const sy = rnd() * GAME_HEIGHT * 0.75;
    const sr = 1 + rnd() * 2.2;
    if (!animated) g.fillCircle(sx, sy, sr); // animated: the parallax layers draw the stars
  }
  if (!animated) {
    planet(g, 1470, 170, 95, 0xff9a3c, 0xc4651a);
    planet(g, 230, 330, 64, 0x4fd6ff, 0x1d8fb8);
  }
  g.fillStyle(0x10203f, 1);
  g.beginPath();
  g.moveTo(0, GAME_HEIGHT);
  const pts = [0, 780, 200, 740, 420, 790, 650, 745, 900, 800, 1150, 750, 1400, 795, 1600, 760];
  for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i] as number, pts[i + 1] as number);
  g.lineTo(GAME_WIDTH, GAME_HEIGHT);
  g.closePath();
  g.fillPath();
  if (live) {
    addMenuDiorama(scene, animated); // P7-21
    return;
  }
  animateBackdrop(scene); // P5-57
}

/** Strip layers: baked once into a texture, then scrolled by tilePositionX (no per-frame draw). */
const STRIPS = [
  { key: 'p5-57-menu-far', y: 600, h: 190, speed: 6, col: 0x1b2a58, kind: 'towers', seed: 11 },
  { key: 'p5-57-menu-near', y: 660, h: 160, speed: 16, col: 0x14264d, kind: 'mixed', seed: 23 },
] as const;

function bakeStrip(scene: Phaser.Scene, s: (typeof STRIPS)[number]): void {
  if (scene.textures.exists(s.key)) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  let seed = s.seed;
  const rnd = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  g.fillStyle(s.col, 1);
  const base = s.h;
  // 1600 px wide and seamless: every shape is drawn at x and x - 1600 where it would cross the edge
  for (let x = 40; x < GAME_WIDTH; x += 120 + rnd() * 90) {
    const kind = s.kind === 'towers' || rnd() < 0.55 ? 0 : 1;
    for (const ox of [0, -GAME_WIDTH]) {
      const cx = x + ox;
      if (kind === 0) {
        const hh = 40 + rnd() * 60;
        g.fillRect(cx - 18, base - hh, 36, hh);
        g.fillTriangle(cx - 30, base, cx - 18, base - hh * 0.4, cx - 18, base);
        g.fillTriangle(cx + 30, base, cx + 18, base - hh * 0.4, cx + 18, base);
        g.fillCircle(cx, base - hh - 8, 16);
        g.fillRect(cx, base - hh - 12, 30, 8);
      } else {
        g.fillEllipse(cx, base - 16, 46, 32);
        g.fillTriangle(cx - 22, base - 20, cx - 40, base - 38, cx - 30, base - 12);
        g.fillStyle(0xffd93a, 0.9);
        g.fillCircle(cx + 10, base - 20, 3);
        g.fillStyle(s.col, 1);
      }
    }
  }
  g.fillRect(0, base - 6, GAME_WIDTH, 6);
  g.generateTexture(s.key, GAME_WIDTH, s.h);
  g.destroy();
}

/** Parallax silhouettes of towers and units plus twinkling stars; static under Reduce motion. */
function animateBackdrop(scene: Phaser.Scene): void {
  const reduce = isReduceMotion(); // P5-58: the setting (OS preference only as the default)
  if (typeof scene.make?.graphics !== 'function') return;
  const strips: Phaser.GameObjects.TileSprite[] = [];
  for (const s of STRIPS) {
    bakeStrip(scene, s);
    if (!scene.textures.exists(s.key)) continue;
    strips.push(scene.add.tileSprite(0, s.y, GAME_WIDTH, s.h, s.key).setOrigin(0, 0).setDepth(0.2));
  }
  const stars = scene.add.graphics().setDepth(0.1);
  let seed = 99;
  for (let i = 0; i < 24; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const x = (seed / 0x100000000) * GAME_WIDTH;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    stars.fillStyle(0xffffff, 1);
    stars.fillCircle(x, (seed / 0x100000000) * GAME_HEIGHT * 0.6, 2.4);
  }
  if (reduce) return;
  scene.tweens.add({ targets: stars, alpha: 0.25, duration: 1800, yoyo: true, repeat: -1 });
  const onUpdate = (_t: number, dt: number): void => {
    for (let i = 0; i < strips.length; i++)
      (strips[i] as Phaser.GameObjects.TileSprite).tilePositionX +=
        ((STRIPS[i] as (typeof STRIPS)[number]).speed * dt) / 1000;
  };
  scene.events.on(Phaser.Scenes.Events.UPDATE, onUpdate);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
    scene.events.off(Phaser.Scenes.Events.UPDATE, onUpdate),
  );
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

/**
 * P7-21: a glint sweep over the title: white copies of each letter flash left to right every few
 * seconds (no mask needed). Skipped under Reduce motion or Graphics Low.
 */
export function addTitleGlint(scene: Phaser.Scene, title: Phaser.GameObjects.Text): void {
  if (isReduceMotion() || motionPrefs().low) return;
  const str = title.text;
  const left = title.x - title.width / 2;
  const style = { ...titleStyle(150), color: T.white };
  const probe = scene.add.text(0, 0, '', style).setVisible(false);
  // Every Text's width includes the same stroke/shadow padding `pad`, so a prefix width alone
  // drifted each copy right (the "BIREACHLINE" glint). Place copies by their measured centre:
  // centre_i = (W(prefix + ch) + W(prefix)) / 2 - pad / 2, with pad = 2·W('I') - W('II').
  const W = (t: string): number => {
    probe.setText(t);
    return t === '' ? 0 : probe.width;
  };
  const pad = Math.max(0, 2 * W('I') - W('II'));
  const n = str.length;
  for (let i = 0; i < n; i++) {
    const before = i === 0 ? pad : W(str.slice(0, i));
    const centre = (W(str.slice(0, i + 1)) + before) / 2 - pad / 2;
    const letter = scene.add
      .text(left + centre, title.y, str.charAt(i), style)
      .setOrigin(0.5, 0.5)
      .setDepth(title.depth + 0.1)
      .setAlpha(0);
    scene.tweens.add({
      targets: letter,
      alpha: 0.95,
      duration: 120,
      yoyo: true,
      delay: 1200 + i * 75,
      repeat: -1,
      repeatDelay: 3600,
    });
  }
  probe.destroy();
}
