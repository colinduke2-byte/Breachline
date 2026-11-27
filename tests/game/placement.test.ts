import { describe, expect, it } from 'vitest';
import { confirmAnchor, ghostFromPointer, pickTower, towerHeadKey } from '@game/input/placement';
import { pulseTurret } from '@data/standard';

const AREA = { x: 0, y: 0, w: 1280, h: 900 };
const LAYOUT = { dy: 44, size: 56, gap: 12, ghostRadius: 32 };

describe('ghostFromPointer', () => {
  it('mouse: ghost under the pointer', () => {
    expect(ghostFromPointer(400, 300, false, 70, AREA)).toEqual({ x: 400, y: 300 });
  });
  it('touch: ghost drawn 70 px above the finger', () => {
    expect(ghostFromPointer(400, 300, true, 70, AREA)).toEqual({ x: 400, y: 230 });
  });
  it('clamps into the play area (finger at the top edge)', () => {
    expect(ghostFromPointer(-5, 20, true, 70, AREA)).toEqual({ x: 0, y: 0 });
    expect(ghostFromPointer(1400, 950, false, 70, AREA)).toEqual({ x: 1280, y: 900 });
  });
});

describe('confirmAnchor', () => {
  /** Buttons span x ∈ [ax - 62, ax + 62], y ∈ [ay + dy, ay + dy + size] (Hud.positionConfirm). */
  const box = (a: { x: number; y: number }) => ({
    x0: a.x - 62,
    x1: a.x + 62,
    y0: a.y + LAYOUT.dy,
    y1: a.y + LAYOUT.dy + LAYOUT.size,
  });

  it('puts the buttons above the ghost when there is room', () => {
    const ghost = { x: 500, y: 400 };
    const b = box(confirmAnchor(ghost, { x: 500, y: 470 }, LAYOUT));
    expect(b.y1).toBeLessThanOrEqual(ghost.y - LAYOUT.ghostRadius);
  });

  it('never covers the finger, anywhere on the map', () => {
    for (let fy = 0; fy <= 900; fy += 25) {
      const finger = { x: 640, y: fy };
      const ghost = ghostFromPointer(finger.x, finger.y, true, 70, AREA);
      const b = box(confirmAnchor(ghost, finger, LAYOUT));
      const under = finger.y >= b.y0 && finger.y <= b.y1;
      // Near the bottom the HUD clamps the buttons up; the finger is then far below the ghost.
      if (b.y1 <= 900 - 12) expect(under).toBe(false);
    }
  });

  it('falls back to below the finger near the top edge', () => {
    const finger = { x: 300, y: 80 };
    const ghost = ghostFromPointer(finger.x, finger.y, true, 70, AREA);
    const b = box(confirmAnchor(ghost, finger, LAYOUT));
    expect(b.y0).toBeGreaterThan(finger.y);
  });
});

describe('towerHeadKey', () => {
  const p = pulseTurret.paths;
  it('base head until a tier with art is owned', () => {
    expect(towerHeadKey('tower-pulse', p, [0, 0])).toBe('tower-pulse-head');
    expect(towerHeadKey('tower-pulse', p, [2, 2])).toBe('tower-pulse-head');
  });
  it('T3/T4 art by the highest owned tier', () => {
    expect(towerHeadKey('tower-pulse', p, [3, 0])).toBe('tower-pulse-a3');
    expect(towerHeadKey('tower-pulse', p, [4, 2])).toBe('tower-pulse-a4');
    expect(towerHeadKey('tower-pulse', p, [2, 3])).toBe('tower-pulse-b3');
    expect(towerHeadKey('tower-pulse', p, [1, 4])).toBe('tower-pulse-b4');
  });
});

describe('pickTower', () => {
  const towers = [
    { x: 100, y: 100, footprint: 20 },
    { x: 150, y: 100, footprint: 20 },
  ];
  it('finds the nearest tower within footprint + slop', () => {
    expect(pickTower(towers, 128, 100, 8, 28)).toBe(1);
    expect(pickTower(towers, 120, 100, 8, 28)).toBe(0);
  });
  it('misses outside the radius; minimum radius helps fingers', () => {
    expect(pickTower(towers, 100, 140, 8, 28)).toBe(-1);
    expect(pickTower([{ x: 0, y: 0, footprint: 10 }], 0, 27, 2, 28)).toBe(0);
  });
});
