/**
 * P8-02: Phaser drawing of the selected-tower panel's buff zone (chips + buffed stats line) and
 * of the chip tooltip. All decisions (what to show, packing, wording) are in buffChips.ts.
 * Coordinates are panel-local (the container sits at PANEL.x).
 */
import type Phaser from 'phaser';
import {
  BUFF_UI,
  type BuffChipLike,
  type BuffStatLike,
  type StatLine,
  chipText,
  chipTooltip,
  packChips,
} from './buffChips';
import { C, FS_BODY, T } from './theme';
import { roundedBox, textStyle } from './widgets';

/** What a chip (or the "+N" chip, or the stats line) opens in the tooltip. */
export interface BuffTipTarget {
  /** Stable key: `chipKey` of the chip, `more` for the "+N" chip, `stats` for the stats line. */
  key: string;
  chips: readonly BuffChipLike[];
  stats: readonly StatLine[];
}

export interface BuffZoneHooks {
  over(t: BuffTipTarget, p: Phaser.Input.Pointer): void;
  down(t: BuffTipTarget, p: Phaser.Input.Pointer): void;
  up(t: BuffTipTarget, p: Phaser.Input.Pointer): void;
}

export interface BuffZoneRect {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface BuffZoneResult {
  /** Chip texts as drawn, in order (the "+N" chip last), for the e2e render check. */
  labels: string[];
  rects: BuffZoneRect[];
  /** Timed chips, with the centre of their icon (panel-local) for the live countdown ring. */
  timers: { chip: BuffChipLike; cx: number; cy: number }[];
}

const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;

/** A small glyph per stat inside the round icon (white on the source colour). */
export function drawBuffGlyph(
  g: Phaser.GameObjects.Graphics,
  stat: BuffStatLike,
  cx: number,
  cy: number,
  r: number,
): void {
  g.lineStyle(2, C.white, 1);
  g.fillStyle(C.white, 1);
  switch (stat) {
    case 'range':
      g.strokeCircle(cx, cy, r * 0.55);
      g.fillCircle(cx, cy, 1.6);
      break;
    case 'rate':
      for (const dx of [-r * 0.32, r * 0.18]) {
        g.beginPath();
        g.moveTo(cx + dx - 2, cy - r * 0.45);
        g.lineTo(cx + dx + 2.5, cy);
        g.lineTo(cx + dx - 2, cy + r * 0.45);
        g.strokePath();
      }
      break;
    case 'damage':
      g.fillTriangle(cx, cy - r * 0.6, cx + r * 0.5, cy + r * 0.45, cx - r * 0.5, cy + r * 0.45);
      break;
    case 'pierce':
      g.beginPath();
      g.moveTo(cx - r * 0.55, cy);
      g.lineTo(cx + r * 0.5, cy);
      g.strokePath();
      g.fillTriangle(cx + r * 0.7, cy, cx + r * 0.2, cy - r * 0.4, cx + r * 0.2, cy + r * 0.4);
      break;
    case 'camo':
      g.strokeEllipse(cx, cy, r * 1.2, r * 0.8);
      g.fillCircle(cx, cy, 2);
      break;
  }
}

/**
 * Chips row at `y` and the buffed stats line at `statsY`. Up to 3 chips that fit, then a "+N" chip.
 * Returns the rects (for the hover poll) and the timed chips (for the countdown ring).
 */
export function renderBuffZone(
  scene: Phaser.Scene,
  c: Phaser.GameObjects.Container,
  buffs: readonly BuffChipLike[],
  stats: readonly StatLine[],
  geo: { x: number; innerW: number; y: number; statsY: number },
  hooks: BuffZoneHooks,
): BuffZoneResult {
  const U = BUFF_UI;
  const rects: BuffZoneRect[] = [];
  const labels: string[] = [];
  const timers: BuffZoneResult['timers'] = [];
  const measure = scene.add.text(0, 0, '', textStyle(U.fontSize, T.white));
  const widthOf = (s: string): number => {
    measure.setText(s);
    return Math.ceil(measure.width);
  };
  const chipW = (b: BuffChipLike): number => U.padX * 2 + U.icon + U.iconGap + widthOf(chipText(b));
  const widths = buffs.map(chipW);
  const moreLabel = `+${Math.max(1, buffs.length - 1)}`;
  const moreW = U.padX * 2 + widthOf(moreLabel);
  const pack = packChips(widths, geo.innerW, moreW);
  measure.destroy();

  const attach = (zone: Phaser.GameObjects.Zone, t: BuffTipTarget): void => {
    zone.setInteractive({ useHandCursor: true });
    zone.on('pointerover', (p: Phaser.Input.Pointer) => hooks.over(t, p));
    zone.on('pointerdown', (p: Phaser.Input.Pointer) => hooks.down(t, p));
    zone.on('pointerup', (p: Phaser.Input.Pointer) => hooks.up(t, p));
  };

  // Buffed stats, one green line ("Range 180 → 252 · Attack speed +25%"), the rest in the tip.
  if (stats.length > 0) {
    const t = scene.add
      .text(geo.x + 2, geo.statsY, '', textStyle(U.statsFont, T.green))
      .setOrigin(0, 0);
    const full = stats.map((s) => s.text);
    let shown = full.length;
    const fits = (n: number): boolean => {
      t.setText(full.slice(0, n).join(' · ') + (n < full.length ? ' …' : ''));
      return t.width <= geo.innerW - 4;
    };
    while (shown > 1 && !fits(shown)) shown--;
    fits(shown);
    t.setMaxLines(1);
    c.add(t);
    const hitH = Math.max(t.height, U.statsHitH);
    const zone = scene.add.zone(geo.x + geo.innerW / 2, geo.statsY + hitH / 2, geo.innerW, hitH);
    attach(zone, { key: 'stats', chips: [], stats });
    c.add(zone);
    rects.push({ key: 'stats', x: geo.x, y: geo.statsY, w: geo.innerW, h: hitH });
  }
  let x = geo.x;
  for (let i = 0; i < pack.shown; i++) {
    const b = buffs[i]!;
    const w = widths[i]!;
    const g = scene.add.graphics();
    roundedBox(g, x, geo.y, w, U.chipH, C.panelDeep, 10, b.color);
    const cx = x + U.padX + U.icon / 2;
    const cy = geo.y + U.chipH / 2;
    g.fillStyle(b.color, 1);
    g.fillCircle(cx, cy, U.icon / 2);
    g.lineStyle(2, C.ink, 1);
    g.strokeCircle(cx, cy, U.icon / 2);
    drawBuffGlyph(g, b.stat, cx, cy, U.icon / 2);
    c.add(g);
    c.add(
      scene.add
        .text(x + U.padX + U.icon + U.iconGap, cy, chipText(b), textStyle(U.fontSize, T.green))
        .setOrigin(0, 0.5),
    );
    const key = `${b.sourceKind}:${b.sourceId}:${b.stat}`;
    const hitY = geo.y + U.hitUp;
    const zone = scene.add.zone(x + w / 2, hitY + U.hitH / 2, w, U.hitH);
    attach(zone, { key, chips: [b], stats: [] });
    c.add(zone);
    rects.push({ key, x, y: hitY, w, h: U.hitH });
    labels.push(chipText(b));
    if (b.remainingSec !== undefined) timers.push({ chip: b, cx, cy });
    x += w + U.chipGap;
  }
  if (pack.extra > 0) {
    const rest = buffs.slice(pack.shown);
    const label = `+${pack.extra}`;
    const g = scene.add.graphics();
    roundedBox(g, x, geo.y, moreW, U.chipH, C.panelDeep, 10, C.cyan);
    c.add(g);
    c.add(
      scene.add
        .text(x + moreW / 2, geo.y + U.chipH / 2, label, textStyle(U.fontSize, T.cyan))
        .setOrigin(0.5),
    );
    const hitY = geo.y + U.hitUp;
    const zone = scene.add.zone(x + moreW / 2, hitY + U.hitH / 2, moreW, U.hitH);
    attach(zone, { key: 'more', chips: rest, stats: [] });
    c.add(zone);
    rects.push({ key: 'more', x, y: hitY, w: moreW, h: U.hitH });
    labels.push(label);
  }
  return { rects, timers, labels };
}

/**
 * The tooltip popover: "From <source>" per chip (green label + countdown), or the buffed stat
 * lines. Returns the box (a container at 0,0 to be positioned) and its timed-text for live update.
 */
export function buildBuffTip(
  scene: Phaser.Scene,
  target: BuffTipTarget,
  w: number,
  onClose: () => void,
): {
  box: Phaser.GameObjects.Container;
  h: number;
  timerText: Map<string, Phaser.GameObjects.Text>;
} {
  const P = 14;
  const items: Phaser.GameObjects.GameObject[] = [];
  const timerText = new Map<string, Phaser.GameObjects.Text>();
  let y = P - 2;
  const add = (t: Phaser.GameObjects.Text): void => {
    items.push(t);
    y += t.height + 2;
  };
  const wrap = w - P * 2;
  for (const b of target.chips) {
    const tip = chipTooltip(b);
    add(
      scene.add.text(P, y, tip.title, {
        ...textStyle(FS_BODY, T.white),
        wordWrap: { width: wrap },
      }),
    );
    add(
      scene.add.text(P, y, b.label, {
        ...textStyle(FS_BODY - 2, T.green),
        wordWrap: { width: wrap },
      }),
    );
    for (const line of tip.lines) {
      const t = scene.add.text(P, y, line, textStyle(FS_BODY - 2, hex(0xffd84a)));
      timerText.set(`${b.sourceKind}:${b.sourceId}:${b.stat}`, t);
      add(t);
    }
    y += 6;
  }
  if (target.stats.length > 0) {
    add(scene.add.text(P, y, 'Buffed stats', textStyle(FS_BODY - 2, T.grey)));
    for (const s of target.stats) {
      add(
        scene.add.text(P, y, s.text, {
          ...textStyle(FS_BODY, T.green),
          wordWrap: { width: wrap },
        }),
      );
    }
    y += 4;
  }
  const h = y + P - 6;
  const bg = scene.add.graphics();
  roundedBox(bg, 0, 0, w, h, C.panelFill, 14, C.ink);
  bg.lineStyle(3, C.green, 1);
  bg.strokeRoundedRect(4, 4, w - 8, h - 8, 11);
  // Swallows taps (they must not reach the map); a tap on the box closes a pinned tip.
  const block = scene.add.zone(w / 2, h / 2, w, h).setInteractive();
  block.on('pointerup', onClose);
  const box = scene.add.container(0, 0).setName('buff-tip');
  box.add([bg, block, ...items]);
  return { box, h, timerText };
}

/** Countdown ring around a timed chip's icon: the fraction left, clockwise from 12 o'clock. */
export function drawCountdownRing(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  frac: number,
): void {
  const rad = BUFF_UI.icon / 2 + 3;
  const top = -Math.PI / 2;
  g.lineStyle(3, C.ink, 0.7);
  g.strokeCircle(cx, cy, rad);
  if (frac <= 0.001) return;
  g.lineStyle(3, C.yellow, 1);
  g.beginPath();
  g.arc(cx, cy, rad, top, top + Math.PI * 2 * Math.min(1, frac), false);
  g.strokePath();
}
