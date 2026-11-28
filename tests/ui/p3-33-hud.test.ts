/**
 * P3-33: hero card + panel, Support Drops row, challenge banner. The Phaser rendering is covered by
 * tests/e2e/p3-33-hud.spec.ts (screenshots); here: the pure helpers, the section diffing and the
 * view models the HUD reads (mock port and the real SimUiPort).
 */
import { describe, expect, it } from 'vitest';
import { SimUiPort } from '@game/ui/simPort';
import { createWorld, type WorldConfig } from '@sim/world';
import { SectionTracker, sectionSignatures } from '../../src/game/ui/hud/diff';
import {
  bannerExpanded,
  dropCountLabel,
  heroXpText,
  shopCardRects,
  shopDisplayOrder,
} from '../../src/game/ui/hud/format';
import { BANNER_MS, DROP_SIZE } from '../../src/game/ui/hud/theme';
import { createMockUiPort } from '../../src/game/ui/mockPort';
import type { UiViewModel } from '../../src/game/ui/port';
import { DAMAGE, SUPPORT, p3Content } from '../sim/p3-02-helpers';

describe('hero card (shop)', () => {
  it('is hidden when no hero is picked and goes first when there is one', () => {
    const plain = [
      { defId: 'a', name: 'A', iconKey: 'a', cost: 1, affordable: true, locked: false },
      { defId: 'b', name: 'B', iconKey: 'b', cost: 1, affordable: true, locked: false },
    ];
    expect(shopDisplayOrder(plain).map((s) => s.defId)).toEqual(['a', 'b']);
    const withHero = [...plain, { ...plain[0]!, defId: 'h', isHero: true }];
    expect(shopDisplayOrder(withHero).map((s) => s.defId)).toEqual(['h', 'a', 'b']);
  });

  it('mock port: hero card exists until the hero is placed', () => {
    const p = createMockUiPort();
    expect(p.getViewModel().shop.filter((s) => s.isHero)).toHaveLength(1);
    p.debugGrantCash(2000);
    const id = p.debugPlace('fake-hero', 400, 400);
    expect(p.getViewModel().shop.some((s) => s.isHero)).toBe(false);
    p.selectTower(id);
    expect(p.getViewModel().selected?.hero).toMatchObject({ level: 1, maxLevel: 10 });
  });
});

describe('hero panel', () => {
  it('XP caption', () => {
    expect(heroXpText({ xp: 450, nextLevelXp: 600 })).toBe('450 / 600 XP');
    expect(heroXpText({ xp: 5000, nextLevelXp: null })).toBe('MAX');
  });

  it('Buy XP goes through the port and levels the hero (mock)', () => {
    const p = createMockUiPort();
    p.debugGrantCash(5000);
    const id = p.debugPlace('fake-hero', 400, 400);
    p.selectTower(id);
    const h0 = p.getViewModel().selected!.hero!;
    expect(h0.buyXpCost).not.toBeNull();
    expect(h0.buyXpAffordable).toBe(true);
    const cash = p.getViewModel().cash;
    p.buyHeroXp(id);
    const vm = p.getViewModel();
    expect(vm.selected!.hero!.level).toBe(2);
    expect(vm.cash).toBe(cash - h0.buyXpCost!);
  });

  it('the tower section re-renders when the hero XP or an ability cooldown changes', () => {
    const p = createMockUiPort();
    p.debugGrantCash(5000);
    const id = p.debugPlace('fake-hero', 400, 400);
    p.selectTower(id);
    const vm = p.getViewModel() as UiViewModel;
    const ab = {
      towerId: id,
      abilityId: 'rally',
      name: 'Rally',
      iconKey: 'ability-rally',
      readiness: 0.2,
      ready: false,
      needsPoint: false,
    };
    const a = sectionSignatures({ ...vm, abilities: [ab] }).tower;
    const b = sectionSignatures({ ...vm, abilities: [{ ...ab, readiness: 0.8 }] }).tower;
    expect(a).not.toBe(b);
    // ...but a plain tower's section ignores ability readiness (the row has it)
    const plain = createMockUiPort();
    plain.debugGrantCash(900);
    const tid = plain.debugPlace('pulse-turret', 400, 400);
    plain.selectTower(tid);
    const pv = plain.getViewModel() as UiViewModel;
    const pa = { ...ab, towerId: tid };
    expect(sectionSignatures({ ...pv, abilities: [pa] }).tower).toBe(
      sectionSignatures({ ...pv, abilities: [{ ...pa, readiness: 0.8 }] }).tower,
    );
  });
});

describe('Support Drops row', () => {
  it('count label and touch size', () => {
    expect(dropCountLabel(3)).toBe('x3');
    expect(dropCountLabel(0)).toBe('x0');
    expect(dropCountLabel(-1)).toBe('x0');
    expect(DROP_SIZE).toBeGreaterThanOrEqual(44);
  });

  it('only the drops section changes when a drop is used', () => {
    const p = createMockUiPort();
    const t = new SectionTracker();
    t.update(p.getViewModel());
    p.useSupportDrop('fake-spikes');
    const changed = t.update(p.getViewModel());
    expect(changed).toContain('drops');
    expect(changed).not.toContain('shop');
    expect(p.getViewModel().supportDrops!.find((d) => d.dropId === 'fake-spikes')!.left).toBe(2);
  });

  it('the aiming drop changes the signature (highlight)', () => {
    const vm = createMockUiPort().getViewModel() as UiViewModel;
    const aim = { towerId: -1, abilityId: '', dropId: 'fake-spikes', name: 'x', radius: 20 };
    expect(sectionSignatures({ ...vm, aiming: aim }).drops).not.toBe(sectionSignatures(vm).drops);
  });
});

describe('challenge banner', () => {
  it('is big for BANNER_MS after it shows, then a pill', () => {
    expect(BANNER_MS).toBeGreaterThanOrEqual(2000);
    expect(bannerExpanded(1000, 1000, BANNER_MS)).toBe(true);
    expect(bannerExpanded(1000 + BANNER_MS - 1, 1000, BANNER_MS)).toBe(true);
    expect(bannerExpanded(1000 + BANNER_MS, 1000, BANNER_MS)).toBe(false);
    expect(bannerExpanded(500, 1000, BANNER_MS)).toBe(false);
  });

  it('mock port: debugChallenge flips only the challenge section', () => {
    const p = createMockUiPort();
    const t = new SectionTracker();
    t.update(p.getViewModel());
    expect(p.getViewModel().challenge).toBeNull();
    p.debugChallenge(true);
    expect(t.update(p.getViewModel())).toEqual(['challenge']);
    expect(p.getViewModel().challenge?.name).toBe('Austerity');
  });
});

describe('against the real SimUiPort', () => {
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

  it('hero card sorts first, drops and challenge come from data', () => {
    for (const hero of [SUPPORT, DAMAGE]) {
      const port = portWith({
        hero,
        supportDropInventory: { 'spike-strip': 2, 'cash-crate': 1 },
        challenge: 'austerity',
      });
      const vm = port.getViewModel();
      const ordered = shopDisplayOrder(vm.shop);
      expect(ordered[0]).toMatchObject({ defId: hero, isHero: true });
      expect(ordered).toHaveLength(vm.shop.length);
      expect(vm.supportDrops!.map((d) => d.dropId)).toEqual(['spike-strip', 'cash-crate']);
      expect(vm.challenge?.name).toBe('Austerity');
      expect(vm.supportDrops!.find((d) => d.dropId === 'cash-crate')).toMatchObject({
        usable: false,
        lockLabel: 'Not in Challenges',
      });
    }
  });

  it('no drops and no challenge: nothing for the HUD to show', () => {
    const vm = portWith({}).getViewModel();
    expect(vm.supportDrops ?? []).toEqual([]);
    expect(vm.challenge ?? null).toBeNull();
  });
});

describe('G3 F5: shop geometry with a hero', () => {
  const geo = {
    x: 12,
    y: 108,
    innerW: 296,
    midBottom: 762,
    cardW: 93,
    cardH: 180,
    gap: 8,
    heroH: 96,
  };
  const mk = (n: number, hero: boolean) =>
    Array.from({ length: n }, (_, i) => ({
      defId: `t${i}`,
      name: `T${i}`,
      iconKey: 'x',
      cost: 1,
      affordable: true,
      locked: false,
      ...(hero && i === 0 ? { isHero: true } : {}),
    }));

  it('ten cards (hero + nine) all end above the panel bottom, hero row is full width', () => {
    const rects = shopCardRects(mk(10, true), geo);
    expect(rects[0]).toMatchObject({ x: 12, w: 296, h: 96 });
    for (const r of rects) expect(r.y + r.h).toBeLessThanOrEqual(geo.midBottom);
    expect(rects[9]!.y).toBeGreaterThan(rects[0]!.y + rects[0]!.h);
  });

  it('nine cards without a hero keep the full card height', () => {
    const rects = shopCardRects(mk(9, false), geo);
    expect(rects.every((r) => r.h === 180)).toBe(true);
    expect(rects[8]!.y + rects[8]!.h).toBeLessThanOrEqual(geo.midBottom);
  });
});
