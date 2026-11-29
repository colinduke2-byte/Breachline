/**
 * G6-D (G6 delta D1): the upgrade-detail gesture state machine (src/game/ui/hud/detailGesture.ts).
 * Pins the real-touch rules for iPhone: a touch never peeks, a hold-to-buy that ends on the bare
 * body (button gone at MAXED) never pins, stale presses never pin, and the emulated mouse iOS may
 * send after a tap never peeks. Mouse hover / click keep working.
 */
import { describe, expect, it } from 'vitest';
import { DetailGesture, type CardRect, type GesturePointer } from '@game/ui/hud/detailGesture';
import { DETAIL_GESTURE } from '@game/ui/hud/qolConfig';

const CARDS: CardRect[] = [
  { x: 1290, y: 300, w: 300, h: 95 },
  { x: 1290, y: 400, w: 300, h: 95 },
  { x: 1290, y: 500, w: 300, h: 95 },
];
const inCard = (path: number): { x: number; y: number } => ({
  x: CARDS[path]!.x + 60,
  y: CARDS[path]!.y + 70,
});
const mouse = (at: { x: number; y: number }, downTime = 0): GesturePointer => ({
  id: 0,
  wasTouch: false,
  downTime,
  ...at,
});
const finger = (at: { x: number; y: number }, downTime: number, id = 1): GesturePointer => ({
  id,
  wasTouch: true,
  downTime,
  ...at,
});

describe('DetailGesture: touch', () => {
  it('a touch over a card body never peeks', () => {
    const g = new DetailGesture();
    expect(g.over(finger(inCard(0), 100), 7, 0, 100)).toBe(false);
    expect(g.open).toBeNull();
  });

  it('tap = down + up on the same body pins; a second tap closes', () => {
    const g = new DetailGesture();
    const t1 = finger(inCard(1), 100);
    g.down(t1, 7, 1);
    expect(g.up(t1, 7, 1)).toBe(true);
    expect(g.open).toEqual({ towerId: 7, path: 1, pinned: true });
    g.release();
    // the pinned detail survives the per-frame tick of a touch pointer
    expect(g.tick(t1, CARDS)).toBe(false);
    const t2 = finger(inCard(1), 900);
    g.down(t2, 7, 1);
    expect(g.up(t2, 7, 1)).toBe(true);
    expect(g.open).toBeNull();
  });

  it('hold-to-buy to MAXED: the finger lifts over the bare body, nothing opens', () => {
    const g = new DetailGesture();
    // touchstart lands on the buy button (top object): the body gets no `down`
    const hold = finger(inCard(1), 100);
    g.notePointer(hold, 100);
    // ...repeats buy, the card rebuilds without a button; touchend now hits the body
    expect(g.up({ ...hold, downTime: 100 }, 7, 1)).toBe(false);
    g.notePointer(hold, 2600);
    g.release();
    expect(g.open).toBeNull();
    expect(g.tick(hold, CARDS)).toBe(false);
    expect(g.open).toBeNull();
  });

  it('a stale body press (dragged off the card) never pins a later release', () => {
    const g = new DetailGesture();
    // press the body, slide to the map, lift there: the body never sees `up`
    const drag = finger(inCard(1), 100);
    g.down(drag, 7, 1);
    // without the scene-level release (e.g. a cancelled event) the press token still differs
    const hold = finger(inCard(1), 3000);
    expect(g.up(hold, 7, 1)).toBe(false);
    expect(g.open).toBeNull();
    // and with it the record is gone entirely
    g.down(drag, 7, 1);
    g.release();
    expect(g.up(drag, 7, 1)).toBe(false);
    expect(g.open).toBeNull();
  });

  it('a press on one body released over another (or another tower) does nothing', () => {
    const g = new DetailGesture();
    const t = finger(inCard(0), 100);
    g.down(t, 7, 0);
    expect(g.up(t, 7, 1)).toBe(false);
    g.down(t, 7, 0);
    expect(g.up(t, 8, 0)).toBe(false);
    expect(g.open).toBeNull();
  });

  it("iOS's emulated mouse right after a tap never peeks; a real mouse later does", () => {
    const g = new DetailGesture();
    g.notePointer(finger(inCard(2), 100), 100);
    expect(g.over(mouse(inCard(2)), 7, 2, 100 + DETAIL_GESTURE.ghostMouseMs - 1)).toBe(false);
    expect(g.open).toBeNull();
    expect(g.over(mouse(inCard(2)), 7, 2, 100 + DETAIL_GESTURE.ghostMouseMs)).toBe(true);
    expect(g.open?.pinned).toBe(false);
  });

  it('a hover peek closes as soon as the active pointer is a touch', () => {
    const g = new DetailGesture();
    expect(g.over(mouse(inCard(0)), 7, 0, 0)).toBe(true);
    expect(g.tick(finger(inCard(0), 50), CARDS)).toBe(true);
    expect(g.open).toBeNull();
  });
});

describe('DetailGesture: mouse', () => {
  it('hover peeks, leaving the card closes it (polled, works for rebuilt cards)', () => {
    const g = new DetailGesture();
    expect(g.over(mouse(inCard(2)), 7, 2, 0)).toBe(true);
    expect(g.open).toEqual({ towerId: 7, path: 2, pinned: false });
    expect(g.tick(mouse(inCard(2)), CARDS)).toBe(false);
    expect(g.tick(mouse({ x: 400, y: 450 }), CARDS)).toBe(true);
    expect(g.open).toBeNull();
  });

  it('click pins over a peek; a pinned detail ignores hover and leaving', () => {
    const g = new DetailGesture();
    g.over(mouse(inCard(0)), 7, 0, 0);
    const c = mouse(inCard(0), 500);
    g.down(c, 7, 0);
    expect(g.up(c, 7, 0)).toBe(true);
    expect(g.open?.pinned).toBe(true);
    expect(g.over(mouse(inCard(1)), 7, 1, 600)).toBe(false);
    expect(g.tick(mouse({ x: 400, y: 450 }), CARDS)).toBe(false);
    expect(g.open).toEqual({ towerId: 7, path: 0, pinned: true });
  });

  it('mouse hold-to-buy to MAXED: at most an unpinned peek, closed by leaving', () => {
    const g = new DetailGesture();
    const m = mouse(inCard(1), 100);
    // press on the button: no body `down`; the card rebuilds; the release hits the body
    expect(g.up(m, 7, 1)).toBe(false);
    g.release();
    // Phaser's over/out pass on mouseup finds the bare body under the mouse: a peek
    expect(g.over(m, 7, 1, 2700)).toBe(true);
    expect(g.open?.pinned).toBe(false);
    expect(g.tick(mouse({ x: 400, y: 450 }), CARDS)).toBe(true);
    expect(g.open).toBeNull();
  });

  it('close() also forgets a pending press', () => {
    const g = new DetailGesture();
    const c = mouse(inCard(0), 10);
    g.down(c, 7, 0);
    expect(g.close()).toBe(false);
    expect(g.up(c, 7, 0)).toBe(false);
    expect(g.open).toBeNull();
  });
});
