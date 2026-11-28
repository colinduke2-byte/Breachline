import { describe, expect, it } from 'vitest';
import { bakeKey, graphicsBounds, pixelRect } from '@game/ui/bakeMath';

// Phaser Graphics opcodes (gameobjects/graphics/Commands.js)
const ARC = 0;
const BEGIN = 1;
const FILL_RECT = 3;
const LINE_TO = 4;
const MOVE_TO = 5;
const LINE_STYLE = 6;
const FILL_STYLE = 7;
const FILL_PATH = 8;
const STROKE_PATH = 9;
const TRANSLATE = 16;
const GRADIENT = 21;

describe('graphicsBounds (P4-02)', () => {
  it('covers rects, paths and arcs, padded by half the widest line + 1', () => {
    const cmds = [
      FILL_STYLE,
      0xff0000,
      1,
      FILL_RECT,
      10,
      20,
      100,
      40,
      LINE_STYLE,
      6,
      0x000000,
      1,
      BEGIN,
      MOVE_TO,
      0,
      30,
      LINE_TO,
      50,
      90,
      STROKE_PATH,
      ARC,
      200,
      50,
      10,
      0,
      Math.PI,
      false,
      0,
      FILL_PATH,
    ];
    expect(graphicsBounds(cmds)).toEqual({ minX: -4, minY: 16, maxX: 214, maxY: 94 });
  });

  it('refuses transforms, gradients, unknown opcodes and empty buffers', () => {
    expect(graphicsBounds([])).toBeNull();
    expect(graphicsBounds([FILL_STYLE, 0, 1])).toBeNull(); // style only: nothing drawn
    expect(graphicsBounds([TRANSLATE, 1, 2, FILL_RECT, 0, 0, 1, 1])).toBeNull();
    expect(graphicsBounds([GRADIENT, 1, 2, 3, 4, 5, FILL_RECT, 0, 0, 1, 1])).toBeNull();
    expect(graphicsBounds([99])).toBeNull();
  });
});

describe('pixelRect / bakeKey', () => {
  it('floors the origin and ceils the far edge', () => {
    expect(pixelRect({ minX: -1.5, minY: 2.2, maxX: 10.1, maxY: 4 })).toEqual({
      x: -2,
      y: 2,
      w: 13,
      h: 2,
    });
  });

  it('keys by content and offset', () => {
    const a = [FILL_RECT, 0, 0, 10, 10];
    expect(bakeKey(a, 0, 0)).toBe(bakeKey([...a], 0, 0));
    expect(bakeKey(a, 0, 0)).not.toBe(bakeKey(a, 1, 0));
    expect(bakeKey(a, 0, 0)).not.toBe(bakeKey([FILL_RECT, 0, 0, 10, 11], 0, 0));
  });
});
