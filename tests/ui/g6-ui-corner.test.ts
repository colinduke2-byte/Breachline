/**
 * G6-fix-ui (Colin's Verdant Hard r72 screenshot): the bottom-left corner stack. With a full
 * abilities bar (6), Collect all and every Support Drop, nothing overlaps, everything stays on
 * screen inside the play area, and every button is a full touch target. The Hud places all
 * three rows from `cornerLayout`, so this is the geometry drawn at 1600×900 and, scaled, on a
 * Pixel 7 in landscape (the logical resolution is the same).
 */
import { describe, expect, it } from 'vitest';
import { supportDrops } from '@data/supportDrops';
import { ABILITY_BAR, abilityBarCapacity } from '@game/ui/hud/abilityBar';
import { sectionSignatures } from '@game/ui/hud/diff';
import { CORNER, cornerLayout, rectsOverlap, type Rect } from '@game/ui/hud/cornerLayout';
import { GAME_HEIGHT, MIN_TOUCH_TARGET, PLAY_AREA } from '@game/layout';

const all = (l: ReturnType<typeof cornerLayout>): Rect[] => [
  ...l.abilities,
  ...(l.collect ? [l.collect] : []),
  ...l.drops,
];

describe('bottom-left corner stack', () => {
  const drops = supportDrops.length;

  it('6 abilities + Collect all + every drop: no overlaps, on screen, touch-sized', () => {
    const l = cornerLayout(ABILITY_BAR.hotkeys.length, true, drops);
    expect(l.abilities).toHaveLength(6);
    expect(l.drops).toHaveLength(drops);
    const rects = all(l);
    for (let i = 0; i < rects.length; i++) {
      const a = rects[i]!;
      expect(a.x).toBeGreaterThanOrEqual(0);
      expect(a.y).toBeGreaterThanOrEqual(0);
      expect(a.x + a.w).toBeLessThanOrEqual(PLAY_AREA.x + PLAY_AREA.w);
      expect(a.y + a.h).toBeLessThanOrEqual(GAME_HEIGHT);
      expect(Math.min(a.w, a.h)).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
      for (let j = i + 1; j < rects.length; j++) {
        expect(
          rectsOverlap(a, rects[j]!),
          `${JSON.stringify(a)} vs ${JSON.stringify(rects[j])}`,
        ).toBe(false);
      }
    }
    // rows stack bottom-up: abilities, Collect all, drops
    expect(l.collect!.y + l.collect!.h).toBeLessThanOrEqual(l.abilities[0]!.y - CORNER.rowGap);
    expect(l.drops[0]!.y + l.drops[0]!.h).toBeLessThanOrEqual(l.collect!.y - CORNER.rowGap);
  });

  it('drops never move when Collect all appears or goes', () => {
    expect(cornerLayout(6, false, 3).drops).toEqual(cornerLayout(6, true, 3).drops);
    expect(cornerLayout(0, false, 3).drops).toEqual(cornerLayout(6, true, 3).drops);
  });

  it('rectsOverlap: edges touching is not an overlap', () => {
    const a = { x: 0, y: 0, w: 10, h: 10 };
    expect(rectsOverlap(a, { x: 10, y: 0, w: 5, h: 5 })).toBe(false);
    expect(rectsOverlap(a, { x: 9, y: 9, w: 5, h: 5 })).toBe(true);
  });
});

describe('abilities bar signature (G6 F5 hot spot)', () => {
  const ab = (towerId: number, readiness: number) => ({
    towerId,
    abilityId: 'storm',
    name: 'Storm',
    iconKey: 'k',
    readiness,
    ready: readiness >= 1,
    needsPoint: false,
  });
  it('a non-representative tower cooling down does not rebuild the bar', () => {
    const base = { abilities: [ab(1, 1), ab(2, 0.1), ab(3, 0.2)] } as never;
    const a = sectionSignatures(base);
    const b = sectionSignatures({ abilities: [ab(1, 1), ab(2, 0.6), ab(3, 0.9)] } as never);
    expect(a.abilities).toBe(b.abilities);
    // the ready count changes what the badge shows: rebuild
    const c = sectionSignatures({ abilities: [ab(1, 1), ab(2, 1), ab(3, 0.9)] } as never);
    expect(c.abilities).not.toBe(a.abilities);
  });
});

describe('abilities bar capacity', () => {
  it('shows only the buttons that fit left of the side panel (at least the 6 hotkeyed)', () => {
    const n = abilityBarCapacity();
    expect(n).toBeGreaterThanOrEqual(ABILITY_BAR.hotkeys.length);
    const last = cornerLayout(n, false, 0).abilities.at(-1)!;
    expect(last.x + last.w).toBeLessThanOrEqual(PLAY_AREA.x + PLAY_AREA.w);
    const over = cornerLayout(n + 1, false, 0).abilities.at(-1)!;
    expect(over.x + over.w + ABILITY_BAR.margin).toBeGreaterThan(PLAY_AREA.x + PLAY_AREA.w);
  });
});
