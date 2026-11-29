import type Phaser from 'phaser';
import type { MedalStyle } from '@data/difficulties';
import { OUTLINE_W } from '../hud/theme';
import { makeIcon } from '../hud/widgets';
import { MEDAL_BOARD_UI as M } from './config';

/**
 * P5-67: a medal icon at (x, y); `dim` when unearned. With a `style` it gets a ring in that
 * tier's colour (used for the mode medals, whose art is the mode's glyph, not the tier).
 */
export function drawMedal(
  scene: Phaser.Scene,
  into: Phaser.GameObjects.Container,
  key: string,
  x: number,
  y: number,
  size: number,
  opts: { dim?: boolean; ringStyle?: MedalStyle | null } = {},
): void {
  if (opts.ringStyle) {
    const g = scene.add.graphics();
    g.lineStyle(OUTLINE_W + 1, M.tierColor[opts.ringStyle], 1);
    g.strokeCircle(x, y + size * 0.1, size * 0.52);
    into.add(g);
  }
  const ic = makeIcon(scene, key, size, opts.dim ?? false);
  ic.setPosition(x, y);
  into.add(ic);
}
