/**
 * Pure helpers for ./bake.ts (P4-02): Graphics command-buffer bounds, the integer texture rect and
 * the content key of a baked texture. No Phaser import (unit-tested in tests/ui/p4-02-bake.test.ts).
 */

/** Opcodes of `Phaser.GameObjects.Graphics` command buffers (src/gameobjects/graphics/Commands.js). */
const CMD = {
  ARC: 0,
  BEGIN_PATH: 1,
  CLOSE_PATH: 2,
  FILL_RECT: 3,
  LINE_TO: 4,
  MOVE_TO: 5,
  LINE_STYLE: 6,
  FILL_STYLE: 7,
  FILL_PATH: 8,
  STROKE_PATH: 9,
  FILL_TRIANGLE: 10,
  STROKE_TRIANGLE: 11,
  SAVE: 14,
  RESTORE: 15,
} as const;

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * Local-space bounds of a Graphics command buffer, padded by half the widest line, or null when
 * the buffer is empty or uses a command we do not bake (transforms, gradients, unknown). Arcs use
 * their full circle box (conservative). Pure.
 */
export function graphicsBounds(cmds: readonly unknown[]): Bounds | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let line = 0;
  const pt = (x: number, y: number): void => {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };
  const n = (i: number): number => cmds[i] as number;
  for (let i = 0; i < cmds.length; i++) {
    switch (cmds[i]) {
      case CMD.ARC: {
        const r = n(i + 3);
        pt(n(i + 1) - r, n(i + 2) - r);
        pt(n(i + 1) + r, n(i + 2) + r);
        i += 7;
        break;
      }
      case CMD.FILL_RECT:
        pt(n(i + 1), n(i + 2));
        pt(n(i + 1) + n(i + 3), n(i + 2) + n(i + 4));
        i += 4;
        break;
      case CMD.LINE_TO:
      case CMD.MOVE_TO:
        pt(n(i + 1), n(i + 2));
        i += 2;
        break;
      case CMD.LINE_STYLE:
        line = Math.max(line, n(i + 1));
        i += 3;
        break;
      case CMD.FILL_STYLE:
        i += 2;
        break;
      case CMD.FILL_TRIANGLE:
      case CMD.STROKE_TRIANGLE:
        pt(n(i + 1), n(i + 2));
        pt(n(i + 3), n(i + 4));
        pt(n(i + 5), n(i + 6));
        i += 6;
        break;
      case CMD.BEGIN_PATH:
      case CMD.CLOSE_PATH:
      case CMD.FILL_PATH:
      case CMD.STROKE_PATH:
      case CMD.SAVE:
      case CMD.RESTORE:
        break;
      default:
        return null;
    }
  }
  if (!(maxX >= minX && maxY >= minY)) return null;
  const pad = line / 2 + 1; // +1: antialiasing fringe
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

/** Integer texture rect covering `b`: origin floored, size ceiled (≥ 1). Pure. */
export function pixelRect(b: Bounds): { x: number; y: number; w: number; h: number } {
  const x = Math.floor(b.minX);
  const y = Math.floor(b.minY);
  return {
    x,
    y,
    w: Math.max(1, Math.ceil(b.maxX) - x),
    h: Math.max(1, Math.ceil(b.maxY) - y),
  };
}

/** FNV-1a over the command buffer and offset: the cache key of a baked look. Pure. */
export function bakeKey(cmds: readonly unknown[], ox: number, oy: number): string {
  let h = 2166136261;
  const s = `${cmds.join(',')}|${ox},${oy}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `__bake-${(h >>> 0).toString(36)}-${cmds.length}`;
}
