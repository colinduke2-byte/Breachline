/**
 * G6-polish: towers can't be placed under the on-map HUD (bottom-left corner stack: abilities bar,
 * Collect all, Support Drops; the boss bar). UI-layer rule in SimUiPort; the sim is unchanged.
 */
import { describe, expect, it } from 'vitest';
import {
  HUD_REJECT_TEXT,
  circleOverlapsRect,
  ghostRejectText,
  hudRectsOnMap,
  overlapsHud,
} from '@game/input/placement';
import { BOSS_BAR_RECT, cornerLayout } from '@game/ui/hud/cornerLayout';
import { SimUiPort } from '@game/ui/simPort';
import { FEEL } from '@game/config';
import { createWorld, type WorldConfig } from '@sim/world';
import { p3Content } from '../sim/p3-02-helpers';

describe('HUD rects on the map', () => {
  it('match cornerLayout, plus the boss bar only while a boss is up', () => {
    const l = cornerLayout(3, true, 2);
    const rects = hudRectsOnMap({ abilities: 3, collect: true, drops: 2, boss: false });
    expect(rects).toEqual([l.tray, ...l.drops, l.collect]); // P7-20: the tray plate, whole
    expect(hudRectsOnMap({ abilities: 0, collect: false, drops: 0, boss: false })).toEqual([]);
    expect(hudRectsOnMap({ abilities: 0, collect: false, drops: 0, boss: true })).toEqual([
      BOSS_BAR_RECT,
    ]);
  });

  it('circle vs rect: inside, near a corner, touching', () => {
    const r = { x: 100, y: 100, w: 50, h: 50 };
    expect(circleOverlapsRect(125, 125, 1, r)).toBe(true);
    expect(circleOverlapsRect(90, 125, 11, r)).toBe(true); // reaches the left edge
    expect(circleOverlapsRect(90, 125, 10, r)).toBe(false); // touching only
    expect(circleOverlapsRect(90, 90, 14, r)).toBe(false); // corner is 10√2 ≈ 14.14 away
    expect(circleOverlapsRect(90, 90, 14.2, r)).toBe(true);
    expect(circleOverlapsRect(80, 80, 28, r)).toBe(false); // dist 28.28
  });

  it('a tower art circle next to the tray counts as under it', () => {
    const q = cornerLayout(1, false, 0).tray!; // P7-20: the plate around the Q slot
    const radius = FEEL.towerDisplay / 2;
    const rects = hudRectsOnMap({ abilities: 1, collect: false, drops: 0, boss: false });
    expect(overlapsHud(q.x + q.w / 2, q.y + q.h / 2, radius, rects)).toBe(true);
    expect(overlapsHud(q.x + q.w + radius - 1, q.y + q.h / 2, radius, rects)).toBe(true);
    expect(overlapsHud(q.x + q.w + radius + 1, q.y + q.h / 2, radius, rects)).toBe(false);
  });
});

describe('SimUiPort rejects placement under the corner stack', () => {
  const content = p3Content();
  function portWith(extra: Partial<WorldConfig>): SimUiPort {
    return new SimUiPort({
      createWorld: () =>
        createWorld({ content, mapId: 'range', difficultyId: 'medium', ...extra }, 1),
      toastMs: 1000,
      softRefreshMs: 0,
      popsRefreshMs: 0,
    });
  }

  it('ghost is invalid over a Support Drop button and confirming toasts the HUD text', () => {
    const port = portWith({ supportDropInventory: { 'spike-strip': 2 } });
    const vm = port.getViewModel();
    expect(vm.supportDrops).toHaveLength(1);
    const tower = vm.shop.find((s) => !s.isHero && !s.locked && s.affordable)!;
    expect(tower).toBeDefined();
    port.beginPlacement(tower.defId);
    const drop = cornerLayout(0, false, 1).drops[0]!;
    port.setGhost(drop.x + drop.w / 2, drop.y + drop.h / 2);
    expect(port.placementResult()?.ok).toBe(false);
    expect(ghostRejectText(port.placementResult()!)).toBe(HUD_REJECT_TEXT); // ghost label
    expect(port.pendingPlacementValid()).toBe(false);
    port.confirmPlacement();
    port.update(0);
    expect(port.getViewModel().toasts.at(-1)?.text).toBe(HUD_REJECT_TEXT);
    expect(port.world.towerList()).toHaveLength(0);
    expect(port.placingDef).not.toBeNull(); // still placing, so the player can move on

    // the same spot is fine without the drop row (no HUD there): only the sim decides
    const free = portWith({});
    free.beginPlacement(tower.defId);
    free.setGhost(drop.x + drop.w / 2, drop.y + drop.h / 2);
    expect(free.placementResult()?.ok).toBe(true);
    expect(ghostRejectText({ ok: false, reason: 'invalidPlacement', detail: 'onPath' })).toBe(
      "Can't build on the path",
    );
  });
});
