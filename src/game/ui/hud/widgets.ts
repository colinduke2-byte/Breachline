/** Small Phaser widget helpers for the HUD (buttons, panels, placeholder icons). */
import Phaser from 'phaser';
import { bakeGraphics } from '../bake';
import type { DamageTypeVM } from '../port';
import { C, FONT, FS_BODY, GLASS, OUTLINE_W, T } from './theme';

export type Obj = Phaser.GameObjects.GameObject;

export function textStyle(
  size: number,
  color: string = T.white,
  bold = true,
): Phaser.Types.GameObjects.Text.TextStyle {
  return {
    fontFamily: FONT,
    fontSize: `${size}px`,
    fontStyle: bold ? 'bold' : 'normal',
    color,
    stroke: T.ink,
    strokeThickness: size >= 26 ? 5 : 4,
    lineSpacing: -6,
  };
}

/** Rounded rect with a thick dark outline, drawn into `g` at (x, y) relative to its container. */
export function roundedBox(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: number,
  radius = 12,
  stroke: number = C.ink,
  alpha = 1,
): void {
  g.fillStyle(fill, alpha);
  g.fillRoundedRect(x, y, w, h, radius);
  g.lineStyle(OUTLINE_W, stroke, 1);
  g.strokeRoundedRect(x, y, w, h, radius);
}

/**
 * P7-54: a glass plate: drop shadow, fill, ink outline, inner border and a soft top highlight
 * (GLASS tokens). Drawn into `g` (baked with the rest of the section, no per-frame cost).
 * `accent` swaps the inner border for a path / tower colour.
 */
export function glassPlate(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: number,
  radius = 12,
  accent?: number,
  alpha = 1,
): void {
  g.fillStyle(C.ink, GLASS.shadowAlpha);
  g.fillRoundedRect(x + 1, y + GLASS.shadowDy, w, h, radius);
  roundedBox(g, x, y, w, h, fill, radius, C.ink, alpha);
  const i = GLASS.innerInset;
  g.lineStyle(2, accent ?? GLASS.inner, accent === undefined ? GLASS.innerAlpha : 1);
  g.strokeRoundedRect(x + i - 1, y + i - 1, w - 2 * i + 2, h - 2 * i + 2, Math.max(2, radius - 3));
  const hh = Math.min(GLASS.highlightMaxH, h * GLASS.highlightFrac);
  const r = Math.max(2, radius - 3);
  g.fillStyle(C.white, GLASS.highlightAlpha);
  g.fillRoundedRect(x + 4, y + 4, w - 8, hh, { tl: r, tr: r, bl: 3, br: 3 });
  g.fillStyle(C.white, GLASS.highlightAlpha);
  g.fillRoundedRect(x + 4, y + 4, w - 8, hh * 0.5, { tl: r, tr: r, bl: 2, br: 2 });
  g.fillStyle(C.white, GLASS.rimAlpha);
  g.fillRoundedRect(x + radius, y + 3, w - radius * 2, 2, 1);
}

export interface ButtonOpts {
  x: number;
  y: number;
  w: number;
  h: number;
  label?: string;
  fontSize?: number;
  fill?: number;
  /** Lower half shade for a cartoon "pressable" look. */
  shade?: number;
  textColor?: string;
  radius?: number;
  /** Visual-only dimming. The click still fires so the adapter can answer with a toast. */
  dim?: boolean;
  /** G6-fix-ui: label stroke width (default: textStyle's 4-5 px; 0 = none, for dark text). */
  strokeThickness?: number;
  /** P5-53: fires on pointerdown (hold-to-repeat arms here). */
  onPress?: () => void;
  onClick: () => void;
}

/**
 * A pressable rounded button. Returns a container positioned at (x, y) (top-left) whose hit area
 * is an invisible rectangle child, so it behaves identically inside nested containers.
 */
export function makeButton(scene: Phaser.Scene, o: ButtonOpts): Phaser.GameObjects.Container {
  const c = scene.add.container(o.x, o.y);
  const g = scene.add.graphics();
  const fill = o.fill ?? C.cyan;
  const radius = o.radius ?? 14;
  roundedBox(g, 0, 0, o.w, o.h, o.shade ?? fill, radius);
  g.fillStyle(fill, 1);
  g.fillRoundedRect(OUTLINE_W, OUTLINE_W, o.w - OUTLINE_W * 2, o.h * 0.62, {
    tl: radius - 2,
    tr: radius - 2,
    bl: 4,
    br: 4,
  });
  c.add(g);
  bakeGraphics(scene, g); // P4-02: a static shape; see ../bake.ts
  if (o.label) {
    const t = scene.add
      .text(o.w / 2, o.h / 2, o.label, {
        ...textStyle(o.fontSize ?? FS_BODY, o.textColor ?? T.white),
        ...(o.strokeThickness !== undefined ? { strokeThickness: o.strokeThickness } : {}),
      })
      .setOrigin(0.5);
    c.add(t);
  }
  const hit = scene.add.zone(o.w / 2, o.h / 2, o.w, o.h);
  hit.setInteractive({ useHandCursor: true });
  hit.on('pointerdown', () => {
    c.setScale(0.97);
    o.onPress?.();
  });
  hit.on('pointerout', () => c.setScale(1));
  hit.on('pointerup', () => {
    c.setScale(1);
    o.onClick();
  });
  c.add(hit);
  if (o.dim) c.setAlpha(0.5);
  return c;
}

/** Stable pastel color derived from a string, for placeholder icons. */
export function hashColor(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const hue = (h >>> 0) % 360;
  return Phaser.Display.Color.HSLToColor(hue / 360, 0.65, 0.55).color;
}

/**
 * Icon placeholder keyed by `iconKey`. If a texture with that key exists (real art dropped into the
 * atlas later) it is used as-is; otherwise a colored rounded square with the key's initials.
 * Returned container is centered on (0,0) inside a `size` box.
 */
export function makeIcon(
  scene: Phaser.Scene,
  iconKey: string,
  size: number,
  dim = false,
): Phaser.GameObjects.Container {
  const c = scene.add.container(0, 0);
  if (scene.textures.exists(iconKey)) {
    const img = scene.add.image(0, 0, iconKey);
    img.setScale(size / Math.max(img.width, img.height));
    if (dim) img.setTint(0x777777);
    c.add(img);
    return c;
  }
  const g = scene.add.graphics();
  const col = dim ? 0x6b7a90 : hashColor(iconKey);
  g.fillStyle(col, 1);
  g.fillRoundedRect(-size / 2, -size / 2, size, size, size * 0.24);
  g.lineStyle(OUTLINE_W, C.ink, 1);
  g.strokeRoundedRect(-size / 2, -size / 2, size, size, size * 0.24);
  g.fillStyle(0xffffff, 0.35);
  g.fillRoundedRect(-size / 2 + 4, -size / 2 + 4, size - 8, size * 0.32, size * 0.16);
  c.add(g);
  const letters = iconKey
    .split(/[-_ ]+/)
    .filter(Boolean)
    .slice(-2)
    .map((s) => s[0]!.toUpperCase())
    .join('');
  c.add(scene.add.text(0, 2, letters, textStyle(Math.round(size * 0.42), T.white)).setOrigin(0.5));
  return c;
}

/**
 * P7-20: a tower's in-game look for shop cards: its base (`visualKey`) with the T0 turret head
 * (`<visualKey>-head`) on top, facing up like a freshly placed tower. Falls back to `makeIcon`
 * when the base texture is missing (test ports, heroes' portraits). `size` is the art's edge.
 */
export function makeTowerArt(
  scene: Phaser.Scene,
  visualKey: string,
  size: number,
  dim = false,
): Phaser.GameObjects.Container {
  if (!scene.textures.exists(visualKey)) return makeIcon(scene, visualKey, size, dim);
  const c = scene.add.container(0, 0);
  const base = scene.add.image(0, 0, visualKey).setDisplaySize(size, size);
  c.add(base);
  const headKey = `${visualKey}-head`;
  if (scene.textures.exists(headKey)) {
    const head = scene.add.image(0, 0, headKey).setDisplaySize(size, size);
    head.setRotation(-Math.PI / 2);
    c.add(head);
  }
  if (dim) for (const o of c.list) (o as Phaser.GameObjects.Image).setTint(0x777777);
  return c;
}

const DAMAGE_COLORS: Record<DamageTypeVM, number> = {
  kinetic: C.orange,
  blast: C.red,
  cryo: C.cyan,
  energy: C.yellow,
  none: C.grey,
};

/**
 * Damage-type icon: the manifest's real `icon-<type>` frame when its texture is loaded, else the
 * Graphics glyph below (HUD preview without the atlas, or `none`). Centered on (0,0).
 */
export function makeDamageTypeIcon(
  scene: Phaser.Scene,
  type: DamageTypeVM,
  size: number,
): Phaser.GameObjects.Image | Phaser.GameObjects.Graphics {
  const key = `icon-${type}`;
  if (type !== 'none' && scene.textures.exists(key)) {
    const img = scene.add.image(0, 0, key);
    img.setScale(size / Math.max(img.width, img.height));
    return img;
  }
  return makeDamageIcon(scene, type, size);
}

/** Tiny damage-type glyph drawn with Graphics, centered on (0,0) in a `size` box. */
export function makeDamageIcon(
  scene: Phaser.Scene,
  type: DamageTypeVM,
  size: number,
): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  const r = size / 2;
  g.fillStyle(DAMAGE_COLORS[type], 1);
  g.lineStyle(OUTLINE_W, C.ink, 1);
  switch (type) {
    case 'kinetic': // bullet
      g.fillRoundedRect(-r * 0.45, -r * 0.9, r * 0.9, r * 1.8, r * 0.4);
      g.strokeRoundedRect(-r * 0.45, -r * 0.9, r * 0.9, r * 1.8, r * 0.4);
      break;
    case 'blast': {
      // 8-point burst
      const pts: Phaser.Math.Vector2[] = [];
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const rad = i % 2 === 0 ? r : r * 0.55;
        pts.push(new Phaser.Math.Vector2(Math.cos(a) * rad, Math.sin(a) * rad));
      }
      g.fillPoints(pts, true);
      g.strokePoints(pts, true);
      break;
    }
    case 'cryo': // diamond crystal
      g.fillPoints(
        [
          new Phaser.Math.Vector2(0, -r),
          new Phaser.Math.Vector2(r * 0.65, 0),
          new Phaser.Math.Vector2(0, r),
          new Phaser.Math.Vector2(-r * 0.65, 0),
        ],
        true,
      );
      g.strokePoints(
        [
          new Phaser.Math.Vector2(0, -r),
          new Phaser.Math.Vector2(r * 0.65, 0),
          new Phaser.Math.Vector2(0, r),
          new Phaser.Math.Vector2(-r * 0.65, 0),
        ],
        true,
      );
      break;
    case 'energy': {
      // lightning bolt
      const bolt = [
        new Phaser.Math.Vector2(r * 0.2, -r),
        new Phaser.Math.Vector2(-r * 0.6, r * 0.1),
        new Phaser.Math.Vector2(-r * 0.05, r * 0.1),
        new Phaser.Math.Vector2(-r * 0.2, r),
        new Phaser.Math.Vector2(r * 0.6, -r * 0.2),
        new Phaser.Math.Vector2(r * 0.05, -r * 0.2),
      ];
      g.fillPoints(bolt, true);
      g.strokePoints(bolt, true);
      break;
    }
    default:
      g.fillCircle(0, 0, r * 0.6);
      g.strokeCircle(0, 0, r * 0.6);
  }
  return g;
}

/** Pill-shaped badge, width fitted to its text. Returns the container and its width. */
export function makeBadge(
  scene: Phaser.Scene,
  label: string,
  on: boolean,
  x: number,
  y: number,
  h = 36,
): { obj: Phaser.GameObjects.Container; w: number } {
  const t = scene.add.text(0, 0, label, textStyle(FS_BODY, on ? T.white : T.grey));
  const w = Math.ceil(t.width) + 22;
  const c = scene.add.container(x, y);
  const g = scene.add.graphics();
  roundedBox(g, 0, 0, w, h, on ? C.cyanDark : C.panelDeep, h / 2);
  c.add(g);
  t.setOrigin(0.5).setPosition(w / 2, h / 2);
  c.add(t);
  if (!on) c.setAlpha(0.55);
  return { obj: c, w };
}
