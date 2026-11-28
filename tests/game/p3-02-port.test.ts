/**
 * P3-02 UI port: the hero card in the shop and hero placement through the placement flow, the
 * hero selection panel (level, XP bar, Buy XP), the Support Drops row (point drops reuse the
 * aiming flow) and the challenge banner, against a real world.
 */
import { describe, expect, it } from 'vitest';
import { SimUiPort } from '@game/ui/simPort';
import { internals } from '@sim/testing';
import { createWorld, type WorldConfig } from '@sim/world';
import { p3Content } from '../sim/p3-02-helpers';

const SUPPORT = 'example-support-hero';
const content = p3Content();

function portWith(extra: Partial<WorldConfig> = {}) {
  const port = new SimUiPort({
    createWorld: () =>
      createWorld({ content, mapId: 'range', difficultyId: 'medium', ...extra }, 1),
    toastMs: 1000,
    softRefreshMs: 0,
    popsRefreshMs: 0,
  });
  const tick = (n = 1): void => {
    for (let i = 0; i < n; i++) port.world.tick();
    port.afterTicks();
    port.update(16);
  };
  return { port, tick };
}

describe('hero through the port', () => {
  it('hero card → placement ghost → placeHero; card gone once placed', () => {
    const { port, tick } = portWith({ hero: SUPPORT, rules: { infiniteCash: true } });
    const shop = port.getViewModel().shop;
    const card = shop.find((s) => s.isHero)!;
    expect(card).toMatchObject({ defId: SUPPORT, iconKey: 'hero-rook-portrait', locked: false });
    expect(shop.filter((s) => s.isHero)).toHaveLength(1);
    expect(shop.at(-1)).toBe(card); // after the towers
    port.beginPlacement(SUPPORT);
    expect(port.placingDef?.id).toBe(SUPPORT);
    port.setGhost(400, 450);
    expect(port.placementResult()).toMatchObject({ ok: false, detail: 'onPath' });
    port.setGhost(400, 350);
    expect(port.pendingPlacementValid()).toBe(true);
    port.confirmPlacement();
    tick();
    expect(port.world.state.heroPlaced).toBe(true);
    expect(port.getViewModel().shop.some((s) => s.isHero)).toBe(false);
  });

  it('selected hero: level, XP bar, Buy XP; no upgrade paths', () => {
    const { port, tick } = portWith({ hero: SUPPORT });
    port.beginPlacement(SUPPORT);
    port.setGhost(400, 350);
    port.confirmPlacement();
    tick();
    const id = port.world.towerList()[0]!.state.id;
    port.selectTower(id);
    tick();
    let sel = port.getViewModel().selected!;
    expect(sel.paths.every((p) => p.next === null)).toBe(true);
    expect(sel.hero).toMatchObject({
      level: 1,
      maxLevel: 10,
      xp: 0,
      levelXp: 0,
      nextLevelXp: 180,
      progress: 0,
      nextLevelDescription: 'Wider command radius.',
      buyXpCost: 270,
      buyXpAffordable: false, // 650 − 550 = 100
      canSell: true,
    });
    internals(port.world).state.cash = 1000;
    port.buyHeroXp(id);
    tick();
    sel = port.getViewModel().selected!;
    expect(sel.hero).toMatchObject({ level: 2, xp: 180, levelXp: 180, nextLevelXp: 460 });
    expect(port.getViewModel().toasts.some((t) => /level 2/.test(t.text))).toBe(true);
  });
});

describe('Support Drops row', () => {
  const inv = { 'spike-strip': 2, 'shield-patch': 1, 'cash-crate': 5 };

  it('lists only drops the player brought, with uses left; instant drops fire', () => {
    const { port, tick } = portWith({ supportDropInventory: inv });
    const row = port.getViewModel().supportDrops!;
    expect(row.map((d) => [d.dropId, d.left, d.needsPoint, d.usable])).toEqual([
      ['spike-strip', 2, true, true],
      ['shield-patch', 1, false, true],
      ['cash-crate', 3, false, true],
    ]);
    const lives = port.world.state.lives;
    port.useSupportDrop('shield-patch');
    tick();
    expect(port.world.state.lives).toBe(lives + 25);
    expect(port.getViewModel().supportDrops![1]).toMatchObject({ left: 0, usable: false });
  });

  it('point drops reuse the aiming flow; off the track stays aiming', () => {
    const { port, tick } = portWith({ supportDropInventory: inv });
    port.useSupportDrop('spike-strip');
    tick();
    expect(port.getViewModel().aiming).toMatchObject({
      towerId: -1,
      abilityId: '',
      dropId: 'spike-strip',
      name: 'Spike Strip',
      radius: 22,
    });
    port.setGhost(500, 300);
    expect(port.pendingPlacementValid()).toBe(false);
    port.confirmPlacement();
    tick();
    expect(port.getViewModel().aiming?.dropId).toBe('spike-strip');
    port.setGhost(500, 455);
    expect(port.pendingPlacementValid()).toBe(true);
    port.confirmPlacement();
    tick();
    expect(port.getViewModel().aiming).toBeNull();
    expect(port.world.state.hazards).toHaveLength(1);
    expect(port.getViewModel().supportDrops![0]!.left).toBe(1);
  });

  it('challenge: banner from data, Cash Crate shows why it is locked', () => {
    const { port } = portWith({
      supportDropInventory: inv,
      challenge: 'austerity',
    });
    const vm = port.getViewModel();
    expect(vm.challenge).toEqual({
      id: 'austerity',
      name: 'Austerity',
      description: 'No economy towers, and nothing can be sold.',
      iconKey: 'medal-challenge',
    });
    expect(vm.supportDrops!.find((d) => d.dropId === 'cash-crate')).toMatchObject({
      usable: false,
      lockLabel: 'Not in Challenges',
    });
    expect(portWith().port.getViewModel().challenge).toBeNull();
  });
});
