/**
 * P6-00: the upgrade VM for 2 or 3 paths (SimUiPort and the mock), the HUD card layout for
 * 3 paths × 5 tiers inside the 1600×900 side panel, and the tier-art key convention.
 */
import { describe, expect, it } from 'vitest';
import { exampleContentP6, exampleTriPathTower } from '@data/examples';
import { TowerDefSchema } from '@data/schemas';
import { loadContent } from '@data/validate';
import { buildThreatGuide } from '@game/ui/help/threatGuide';
import { pathLetter } from '@game/ui/matchEnd/model';
import { COMBAT_FX } from '@game/views/effectsConfig';
import {
  resolveTowerLayers,
  tierHeadArtKey,
  tierModArtKey,
  towerHeadKey,
  towerHeadKeyResolved,
  towerModKeysN,
} from '@game/input/placement';
import {
  CARD_TOP_H,
  pathCardContent,
  pathCardRects,
  pathLockText,
  pipLayout,
} from '@game/ui/hud/upgradePanel3';
import { createMockUiPort } from '@game/ui/mockPort';
import type { UpgradeSlotVM } from '@game/ui/port';
import { SimUiPort } from '@game/ui/simPort';
import { MIN_TOUCH_TARGET, SIDE_PANEL } from '@game/layout';
import { createWorld } from '@sim/world';

const content = loadContent(JSON.parse(JSON.stringify(exampleContentP6)), { partial: true });

function makePort(towerXp?: number) {
  const port = new SimUiPort({
    createWorld: () =>
      createWorld(
        {
          content,
          mapId: 'example-outpost',
          difficultyId: 'medium',
          rules: { infiniteCash: true },
          ...(towerXp === undefined
            ? {}
            : {
                unlocks: {
                  unlockAll: false,
                  playerLevel: 99,
                  towerXp: { 'tri-path-example': towerXp },
                },
              }),
        },
        1,
      ),
    toastMs: 1000,
    softRefreshMs: 0,
    popsRefreshMs: 0,
  });
  const tick = (n = 1): void => {
    for (let i = 0; i < n; i++) port.world.tick();
    port.afterTicks();
    port.update(16);
  };
  const place = (type: string, x: number, y: number): number => {
    port.beginPlacement(type);
    port.setGhost(x, y);
    port.confirmPlacement();
    tick();
    return port.world.towerList().at(-1)!.state.id;
  };
  return { port, tick, place };
}

describe('SimUiPort upgrade VM', () => {
  it('3-path tower: 3 slots with 5 pips, names, crosspath locks', () => {
    const { port, tick, place } = makePort();
    const id = place('tri-path-example', 560, 330);
    port.selectTower(id);
    tick();
    let sel = port.getViewModel().selected!;
    expect(sel.paths.length).toBe(3);
    expect(sel.paths.map((p) => [p.path, p.maxTier, p.pathName])).toEqual([
      [0, 5, 'Focus'],
      [1, 5, 'Reach'],
      [2, 5, 'Lattice'],
    ]);
    expect(sel.paths[2]!.next).toMatchObject({ name: 'Split Emitter', tier: 1, lock: null });
    for (let i = 0; i < 3; i++) {
      port.upgrade(id, 0);
      tick();
    }
    port.upgrade(id, 1);
    tick();
    sel = port.getViewModel().selected!;
    expect(sel.paths.map((p) => p.owned)).toEqual([3, 1, 0]);
    expect(sel.paths[2]).toMatchObject({ crosspath: 'closed', lock: 'crosspath' });
    expect(sel.paths[2]!.next).toMatchObject({
      lockReason: 'pathCapped',
      lockDetail: 'Path closed',
    });
    port.upgrade(id, 1);
    tick();
    sel = port.getViewModel().selected!;
    expect(sel.paths[1]).toMatchObject({ owned: 2, crosspath: 'capped', lock: 'crosspath' });
    expect(sel.paths[0]!.next).toMatchObject({ tier: 4, lock: null, xpRequired: 900 });
    expect(sel.paths[0]!.next!.deltas.length).toBeGreaterThan(0);
  });

  it('XP lock surfaces as lock "xp" with the tier requirement', () => {
    const { port, tick, place } = makePort(300);
    const id = place('tri-path-example', 560, 330);
    port.selectTower(id);
    for (let i = 0; i < 3; i++) {
      port.upgrade(id, 2);
      tick();
    }
    const s = port.getViewModel().selected!;
    expect(s.towerXp).toBe(300);
    expect(s.paths[2]).toMatchObject({ owned: 3 });
    expect(s.paths[2]!.next).toMatchObject({ lock: 'xp', lockReason: 'needsXp', xpRequired: 900 });
  });

  it('2-path tower: still exactly 2 slots, 4 pips', () => {
    const { port, tick, place } = makePort();
    const id = place('pulse-turret', 560, 330);
    port.selectTower(id);
    tick();
    const sel = port.getViewModel().selected!;
    expect(sel.paths.length).toBe(2);
    expect(sel.paths.map((p) => p.maxTier)).toEqual([4, 4]);
  });
});

describe('mock port', () => {
  it('debugPaths(3) previews the 3×5 tree', () => {
    const m = createMockUiPort();
    const id = m.debugPlace('pulse-turret', 500, 300);
    m.debugGrantCash(1e6);
    m.debugPaths(3);
    m.selectTower(id);
    m.debugBuy(id, 2);
    m.debugBuy(id, 0);
    const sel = m.getViewModel().selected!;
    expect(sel.paths.length).toBe(3);
    expect(sel.paths.map((p) => p.owned)).toEqual([1, 0, 1]);
    expect(sel.paths[1]).toMatchObject({ crosspath: 'closed', lock: 'crosspath' });
    m.debugPaths(2);
    expect(m.getViewModel().selected!.paths.length).toBe(2);
  });
});

describe('HUD upgrade cards (upgradePanel3)', () => {
  // Worst case in Hud.renderTower: targeting row + Collect row → cards start at 398
  const top = 108 + 142 + 40 + 56 + 52;
  const bottom = 762 - 48 - 6;
  const inner = SIDE_PANEL.w - 24;

  it('3 stacked cards fit the panel with a 44 px top row', () => {
    const rects = pathCardRects(3, 12, top, bottom, inner, 8);
    expect(rects.length).toBe(3);
    expect(rects.every((r) => r.compact)).toBe(true);
    expect(rects[2]!.y + rects[2]!.h).toBeLessThanOrEqual(bottom);
    for (const r of rects) {
      expect(CARD_TOP_H).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
      expect(r.h).toBeGreaterThanOrEqual(8 + CARD_TOP_H + 4 + 26 + 8); // pips + name line
      expect(r.x + r.w).toBeLessThanOrEqual(SIDE_PANEL.w);
    }
    expect(pathCardRects(2, 12, top, bottom, inner, 8).every((r) => !r.compact)).toBe(true);
  });

  it('5 pips clear the 156 px buy button; 4 pips keep the old spacing', () => {
    const five = pipLayout(5, inner, 156);
    expect(five.xs.length).toBe(5);
    expect(five.xs[4]! + five.radius).toBeLessThan(inner - 156 - 8);
    expect(pipLayout(4, inner, 156).xs).toEqual([20, 47, 74, 101]);
  });

  it('compact cards drop the description and keep the deltas that fit', () => {
    const slot = {
      path: 0,
      nextTier: 0,
      owned: 0,
      next: { deltas: [{}, {}, {}] },
    } as unknown as UpgradeSlotVM;
    expect(pathCardContent(slot, { h: 200, compact: false }, 26)).toEqual({
      showDescription: true,
      maxDeltas: 3,
    });
    const c = pathCardContent(slot, { h: 120, compact: true }, 26);
    expect(c.showDescription).toBe(false);
    expect(c.maxDeltas).toBe(1);
  });

  it('lock text tells closed from capped', () => {
    const s = (crosspath: 'closed' | 'capped') =>
      ({ path: 2, crosspath, next: { lockReason: 'pathCapped' } }) as unknown as UpgradeSlotVM;
    expect(pathLockText(s('closed'))).toBe('Path closed');
    expect(pathLockText(s('capped'))).toBe('Capped at T2');
  });
});

describe('tier art keys', () => {
  const def = TowerDefSchema.parse(JSON.parse(JSON.stringify(exampleTriPathTower)));
  it('convention: <vk>-<letter><tier> heads, <vk>-mod-<letter><n> overlays', () => {
    expect(tierHeadArtKey('tower-tri', 2, 5)).toBe('tower-tri-c5');
    expect(tierModArtKey('tower-tri', 2, 1)).toBe('tower-tri-mod-c1');
    for (let p = 0; p < 3; p++)
      for (let t = 3; t <= 5; t++)
        expect(def.paths[p]!.tiers[t - 1]!.visualKey).toBe(tierHeadArtKey('tower-tri', p, t));
    expect(towerModKeysN('tower-tri', [0, 2, 1])).toEqual([
      'tower-tri-mod-b1',
      'tower-tri-mod-b2',
      'tower-tri-mod-c1',
    ]);
    expect(towerModKeysN('tower-tri', [5, 0, 2])).toEqual(['tower-tri-mod-c1', 'tower-tri-mod-c2']);
  });

  it('missing art falls back to the highest available head of that path', () => {
    const all = () => true;
    expect(towerHeadKeyResolved('tower-tri', def.paths, [0, 2, 5], all)).toBe('tower-tri-c5');
    expect(towerHeadKey('tower-tri', def.paths, [0, 2, 5])).toBe('tower-tri-c5');
    const noT5 = (k: string) => !k.endsWith('5');
    expect(towerHeadKeyResolved('tower-tri', def.paths, [0, 2, 5], noT5)).toBe('tower-tri-c4');
    expect(towerHeadKeyResolved('tower-tri', def.paths, [5, 2, 0], () => false)).toBe(
      'tower-tri-head',
    );
    expect(towerHeadKeyResolved('tower-tri', def.paths, [1, 0, 2], all)).toBe('tower-tri-head');
  });
});

describe('P6-00 follow-ups (views, effects, match end, help)', () => {
  const def = TowerDefSchema.parse(JSON.parse(JSON.stringify(exampleTriPathTower)));
  it('resolveTowerLayers handles path C and falls back down the path', () => {
    const noT5 = (k: string) => !k.endsWith('5');
    const l = resolveTowerLayers('tower-tri', def.paths, [0, 2, 5], noT5);
    expect(l.head).toBe('tower-tri-c4');
    expect(l.mods).toEqual(['tower-tri-mod-b1', 'tower-tri-mod-b2']);
    expect(resolveTowerLayers('tower-tri', def.paths, [0, 0, 1], () => true).mods).toEqual([
      'tower-tri-mod-c1',
    ]);
  });
  it('a third upgrade pip colour; path letter C', () => {
    expect(COMBAT_FX.upgrade.pipColors.length).toBe(3);
    expect(pathLetter(2)).toBe('C');
  });
  it('the threat guide lists all 3 paths × 5 tiers without throwing', () => {
    expect(() => buildThreatGuide(content)).not.toThrow();
  });
});
