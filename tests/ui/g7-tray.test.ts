/** G7 F7: bigger tray slots that still fit the corner stack; hotkeys stable across pages. */
import { describe, expect, it } from 'vitest';
import { supportDrops } from '@data/supportDrops';
import { GAME_HEIGHT, MIN_TOUCH_TARGET } from '@game/layout';
import { ABILITY_TRAY, abilityHotkey, trayHotkeyTarget, trayLayout } from '@game/ui/hud/abilityBar';
import { cornerLayout, rectsOverlap, type Rect } from '@game/ui/hud/cornerLayout';

describe('G7 F7 ability tray', () => {
  it('slots are 64-68 px (about 28 pt on an iPhone 13 landscape canvas)', () => {
    expect(ABILITY_TRAY.slot).toBeGreaterThanOrEqual(64);
    expect(ABILITY_TRAY.slot).toBeLessThanOrEqual(68);
    expect(ABILITY_TRAY.slot).toBeGreaterThan(MIN_TOUCH_TARGET);
    // the iPhone 13 landscape viewport is ~390 pt tall for a 900 px canvas
    expect((ABILITY_TRAY.slot * 390) / GAME_HEIGHT).toBeGreaterThan(27);
  });

  it('tray, Collect all and every Support Drop never overlap, for any ability count', () => {
    for (let n = 1; n <= 14; n++) {
      const l = cornerLayout(n, true, supportDrops.length);
      const all: Rect[] = [l.tray!, l.collect!, ...l.drops];
      for (let i = 0; i < all.length; i++)
        for (let j = i + 1; j < all.length; j++)
          expect(rectsOverlap(all[i]!, all[j]!), `${n}: ${i} vs ${j}`).toBe(false);
      for (const r of all) expect(r.y).toBeGreaterThanOrEqual(0);
    }
  });

  it('each type keeps its key on every page; the label follows the type', () => {
    const n = 12;
    const pages = trayLayout(n).pages;
    for (let p = 0; p < pages; p++) {
      const l = trayLayout(n, p);
      for (let i = 0; i < l.slots.length; i++) {
        const group = l.first + i;
        const key = abilityHotkey(group);
        if (key) expect(trayHotkeyTarget(key, n, (p + 1) % pages)).toBe(group);
      }
    }
    expect(abilityHotkey(6)).toBeUndefined(); // the seventh type has no key, Y stays type 6
    expect(trayHotkeyTarget('y', 7, 0)).toBe(5);
  });
});
