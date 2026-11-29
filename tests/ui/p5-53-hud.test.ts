/**
 * P5-53: HUD and menus scale-up. Pure logic only (the Phaser rendering is covered by the e2e
 * specs): paged shop for 12 / 15 towers, hotkeys 1-9 0 - =, hold-to-repeat, sell confirm,
 * remembered speed, hero row, map paging, Reduce motion, and the help mechanics page.
 */
import { describe, expect, it } from 'vitest';
import { shopDisplayOrder, type ShopGeometry } from '../../src/game/ui/hud/format';
import {
  ABILITY_BAR,
  abilityButtonX,
  abilityHotkey,
  groupAbilities,
} from '../../src/game/ui/hud/abilityBar';
import { HoldRepeater } from '../../src/game/ui/hud/holdRepeat';
import { HOLD_REPEAT, SELL_CONFIRM, SHOP, SPEED_MEMORY_KEY } from '../../src/game/ui/hud/qolConfig';
import { SellGuard, needsSellConfirm } from '../../src/game/ui/hud/sellConfirm';
import { shopHotkeys, shopPageLayout, shopPageOf } from '../../src/game/ui/hud/shopLayout';
import { SpeedMemory, nextSpeed, pressesToReach } from '../../src/game/ui/hud/speedMemory';
import { buildHelpPages, defaultHelpInput } from '../../src/game/ui/help/helpPages';
import { LOADOUT_UI } from '../../src/game/ui/loadout/config';
import {
  MAP_PAGING,
  fitScale,
  mapPageCount,
  pageOfIndex,
  pageSlice,
} from '../../src/game/ui/loadout/mapPaging';
import { heroRowLayout } from '../../src/game/ui/loadout/model';
import { REDUCE_MOTION_KEY, ReduceMotionSetting } from '../../src/game/ui/settings/reduceMotion';
import { SETTINGS_KEY } from '@meta/settings'; // P5-58
import { SETTINGS_UI, settingsButtonRects } from '../../src/game/ui/settings/settingsConfig';
import type { AbilityVM, ShopItemVM } from '../../src/game/ui/port';

const GEO: ShopGeometry = {
  x: 12,
  y: 108,
  innerW: 296,
  midBottom: 762,
  cardW: 93,
  cardH: 180,
  gap: 8,
  heroH: 96,
};

function fakeShop(n: number, hero = true): ShopItemVM[] {
  const items: ShopItemVM[] = Array.from({ length: n }, (_, i) => ({
    defId: `t${i + 1}`,
    name: `Tower ${i + 1}`,
    iconKey: `t${i + 1}`,
    cost: 100 * (i + 1),
    affordable: i % 2 === 0,
    locked: i === 5,
    ...(i < 9 ? { hotkey: String(i + 1) } : {}),
  }));
  if (hero)
    items.push({
      defId: 'hero',
      name: 'Hero',
      iconKey: 'hero',
      cost: 900,
      affordable: true,
      locked: false,
      isHero: true,
    });
  return items;
}

describe('P5-53 paged shop', () => {
  for (const n of [9, 12, 15]) {
    it(`${n} towers plus a hero: every tower is on some page, inside the panel, >= 44 px`, () => {
      const order = shopDisplayOrder(fakeShop(n));
      const first = shopPageLayout(order, GEO, 0);
      expect(first.pages).toBe(Math.ceil(n / SHOP.perPage));
      const seen = new Set<string>();
      for (let p = 0; p < first.pages; p++) {
        const l = shopPageLayout(order, GEO, p);
        expect(l.page).toBe(p);
        expect(l.items.filter((i) => i.isHero)).toHaveLength(1);
        l.items.forEach((it, i) => {
          const r = l.rects[i]!;
          if (!it.isHero) seen.add(it.defId);
          expect(r.w).toBeGreaterThanOrEqual(44);
          expect(r.h).toBeGreaterThanOrEqual(44);
          expect(r.x).toBeGreaterThanOrEqual(GEO.x);
          expect(r.x + r.w).toBeLessThanOrEqual(GEO.x + GEO.innerW + 0.5);
          expect(r.y).toBeGreaterThanOrEqual(GEO.y);
          expect(r.y + r.h).toBeLessThanOrEqual(GEO.midBottom);
        });
        // no two cards overlap
        for (let a = 0; a < l.rects.length; a++)
          for (let b = a + 1; b < l.rects.length; b++) {
            const A = l.rects[a]!;
            const B = l.rects[b]!;
            const apart =
              A.x + A.w <= B.x || B.x + B.w <= A.x || A.y + A.h <= B.y || B.y + B.h <= A.y;
            expect(apart).toBe(true);
          }
        if (l.pager) {
          for (const r of [l.pager.prev, l.pager.next]) {
            expect(r.w).toBeGreaterThanOrEqual(44);
            expect(r.h).toBeGreaterThanOrEqual(44);
            expect(r.y + r.h).toBeLessThanOrEqual(GEO.midBottom);
          }
          // cards stop above the pager
          const lowest = Math.max(...l.rects.map((r) => r.y + r.h));
          expect(lowest).toBeLessThanOrEqual(l.pager.prev.y);
        }
      }
      expect(seen.size).toBe(n);
    });
  }

  it('9 towers or fewer keep one page and no pager (the pre-P5 grid)', () => {
    const l = shopPageLayout(shopDisplayOrder(fakeShop(9)), GEO, 0);
    expect(l.pages).toBe(1);
    expect(l.pager).toBeNull();
  });

  it('clamps the page, and finds the page that holds a tower', () => {
    const order = shopDisplayOrder(fakeShop(15));
    expect(shopPageLayout(order, GEO, 99).page).toBe(1);
    expect(shopPageLayout(order, GEO, -4).page).toBe(0);
    expect(shopPageOf(order, 't1')).toBe(0);
    expect(shopPageOf(order, 't10')).toBe(1);
    expect(shopPageOf(order, 'nope')).toBe(0);
  });

  it('towers 10-12 get the hotkeys 0, - and =; the port label wins when present', () => {
    const keys = shopHotkeys(fakeShop(12));
    expect(keys.get('t1')).toBe('1');
    expect(keys.get('t9')).toBe('9');
    expect(keys.get('t10')).toBe('0');
    expect(keys.get('t11')).toBe('-');
    expect(keys.get('t12')).toBe('=');
    expect(keys.has('hero')).toBe(false); // 13th card: no key left
    expect(new Set(keys.values()).size).toBe(keys.size);
  });
});

describe('P5-53 hold to repeat', () => {
  it('fires nothing before the delay, then once per interval', () => {
    const h = new HoldRepeater();
    h.start(1000);
    expect(h.poll(1000 + HOLD_REPEAT.delayMs - 1)).toBe(0);
    expect(h.poll(1000 + HOLD_REPEAT.delayMs)).toBe(1);
    expect(h.poll(1000 + HOLD_REPEAT.delayMs + 1)).toBe(0);
    expect(h.poll(1000 + HOLD_REPEAT.delayMs + HOLD_REPEAT.intervalMs)).toBe(1);
  });

  it('a late frame still fires only once per poll (rebuilds happen between purchases)', () => {
    const h = new HoldRepeater();
    h.start(0);
    expect(h.poll(HOLD_REPEAT.delayMs + HOLD_REPEAT.intervalMs * 5)).toBe(1);
    expect(h.poll(HOLD_REPEAT.delayMs + HOLD_REPEAT.intervalMs * 5)).toBe(1);
  });

  it('stop() reports whether a repeat fired, so the release does not buy twice', () => {
    const h = new HoldRepeater();
    h.start(0);
    expect(h.stop()).toBe(false); // a plain click
    h.start(0);
    h.poll(HOLD_REPEAT.delayMs);
    expect(h.stop()).toBe(true);
    expect(h.poll(99999)).toBe(0);
  });
});

describe('P5-53 sell confirm', () => {
  it('only towers worth more than the threshold ask', () => {
    expect(needsSellConfirm(SELL_CONFIRM.aboveCash)).toBe(false);
    expect(needsSellConfirm(SELL_CONFIRM.aboveCash + 1)).toBe(true);
  });

  it('cheap towers sell on the first tap', () => {
    expect(new SellGuard().tap(1, 500, 0)).toBe(true);
  });

  it('valuable towers arm on the first tap and sell on the second inside the window', () => {
    const g = new SellGuard();
    expect(g.tap(7, 2500, 0)).toBe(false);
    expect(g.isArmed(7, 100)).toBe(true);
    expect(g.tap(7, 2500, 100)).toBe(true);
    expect(g.armed).toBeNull();
  });

  it('the confirm expires, and another tower does not inherit it', () => {
    const g = new SellGuard();
    g.tap(7, 2500, 0);
    expect(g.tap(8, 2500, 10)).toBe(false);
    expect(g.isArmed(7, 20)).toBe(false);
    expect(g.expire(10 + SELL_CONFIRM.windowMs + 1)).toBe(true);
    expect(g.tap(8, 2500, 10 + SELL_CONFIRM.windowMs + 2)).toBe(false);
  });
});

describe('P5-53 remembered speed', () => {
  const mem = (initial?: string): { s: SpeedMemory; store: Map<string, string> } => {
    const store = new Map<string, string>();
    if (initial) store.set(SPEED_MEMORY_KEY, initial);
    return {
      store,
      s: new SpeedMemory({
        getItem: (k) => store.get(k) ?? null,
        setItem: (k, v) => void store.set(k, v),
      }),
    };
  };

  it('defaults to 1x, persists the last choice and reads it back', () => {
    const a = mem();
    expect(a.s.get()).toBe(1);
    a.s.set(3);
    expect(a.store.get(SPEED_MEMORY_KEY)).toBe('3');
    expect(mem('3').s.get()).toBe(3);
  });

  it('garbage in storage falls back to 1x', () => {
    expect(mem('banana').s.get()).toBe(1);
    expect(mem('7').s.get()).toBe(1);
  });

  it('cycles 1 -> 2 -> 3 -> 1 and counts the presses to reach a speed', () => {
    expect(nextSpeed(1)).toBe(2);
    expect(nextSpeed(3)).toBe(1);
    expect(pressesToReach(1, 3)).toBe(2);
    expect(pressesToReach(2, 1)).toBe(2);
    expect(pressesToReach(2, 2)).toBe(0);
  });

  it('a throwing storage never breaks it', () => {
    const s = new SpeedMemory({
      getItem: () => {
        throw new Error('no');
      },
      setItem: () => {
        throw new Error('no');
      },
    });
    s.set(2);
    expect(s.get()).toBe(2);
  });
});

describe('P5-53 loadout hero row', () => {
  it('keeps the configured width while the cards fit', () => {
    const r = heroRowLayout(3, 1600);
    expect(r.cardW).toBe(LOADOUT_UI.heroCard.w);
    expect(r.gap).toBe(LOADOUT_UI.heroCard.gap);
  });

  for (const n of [4, 5, 6]) {
    it(`${n} cards (No hero plus ${n - 1} heroes) fit the screen, centred, >= 44 px`, () => {
      const r = heroRowLayout(n, 1600);
      expect(r.xs).toHaveLength(n);
      expect(r.cardW).toBeGreaterThanOrEqual(44);
      expect(r.xs[0]!).toBeGreaterThanOrEqual(0);
      expect(r.xs[n - 1]! + r.cardW).toBeLessThanOrEqual(1600);
      expect(r.xs[0]!).toBeCloseTo(1600 - (r.xs[n - 1]! + r.cardW), 5);
    });
  }
});

describe('P5-53 map paging', () => {
  it('pages 5 maps into 3 + 2 and finds the page of a map', () => {
    const maps = ['a', 'b', 'c', 'd', 'e'];
    expect(mapPageCount(maps.length)).toBe(2);
    expect(pageSlice(maps, 0)).toEqual(['a', 'b', 'c']);
    expect(pageSlice(maps, 1)).toEqual(['d', 'e']);
    expect(pageSlice(maps, 9)).toEqual(['d', 'e']);
    expect(pageOfIndex(4)).toBe(1);
    expect(pageOfIndex(-1)).toBe(0);
    expect(mapPageCount(3)).toBe(1);
    expect(mapPageCount(0)).toBe(1);
  });

  it('pager buttons are >= 44 px', () => {
    expect(MAP_PAGING.btn.w).toBeGreaterThanOrEqual(44);
    expect(MAP_PAGING.btn.h).toBeGreaterThanOrEqual(44);
  });

  it('difficulty stats text shrinks to fit and never grows', () => {
    expect(fitScale(300, 400)).toBe(1);
    expect(fitScale(800, 400)).toBeCloseTo(0.5, 5);
    expect(fitScale(0, 400)).toBe(1);
    expect(fitScale(1e9, 400)).toBeGreaterThan(0);
  });
});

describe('P5-53 Reduce motion', () => {
  const make = (os: boolean): { s: ReduceMotionSetting; store: Map<string, string> } => {
    const store = new Map<string, string>();
    return {
      store,
      s: new ReduceMotionSetting(
        { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) },
        () => os,
      ),
    };
  };

  it('follows the OS preference until the player chooses, then persists the choice', () => {
    const a = make(true);
    expect(a.s.get()).toBe(true);
    a.s.set(false);
    expect(a.s.get()).toBe(false);
    // P5-58: stored in the settings object (the old key is only read by the migration)
    expect(a.store.get(REDUCE_MOTION_KEY)).toBeUndefined();
    expect(JSON.parse(a.store.get(SETTINGS_KEY)!).reduceMotion).toBe(false);
    const b = new ReduceMotionSetting(
      { getItem: (k) => a.store.get(k) ?? null, setItem: () => undefined },
      () => true,
    );
    expect(b.get()).toBe(false);
  });

  it('notifies listeners on a change only', () => {
    const { s } = make(false);
    const seen: boolean[] = [];
    const off = s.subscribe((v) => seen.push(v));
    s.set(false);
    s.set(true);
    off();
    s.set(false);
    expect(seen).toEqual([true]);
  });

  it('the settings panel still fits with the extra row (both contexts)', () => {
    const U = SETTINGS_UI;
    const top = U.centerY - U.panel.h / 2;
    const pause = settingsButtonRects('pause');
    expect(pause.quitNoSave.y + pause.quitNoSave.h).toBeLessThanOrEqual(top + U.panel.h);
    // menu: Close, then the Save Code row (same row as `restart`) and its ~60 px status line
    const menu = settingsButtonRects('menu');
    expect(menu.restart.y + menu.restart.h + 60).toBeLessThanOrEqual(top + U.panel.h);
    for (const b of [...Object.values(pause), ...Object.values(menu)])
      expect(b.h).toBeGreaterThanOrEqual(U.minTouch);
  });
});

describe('P5-53 help: new mechanics', () => {
  const base = defaultHelpInput();

  it('lists a mechanic once its unit or tower exists, naming it from the data', () => {
    const pages = buildHelpPages({
      ...base,
      unitNames: { aegis: 'Aegis', phantom: 'Phantom', mender: 'Mender' },
      towerNames: { 'gravity-well': 'Gravity Well' }, // P5-61: the real tower id
    });
    const page = pages.find((p) => p.id === 'mechanics');
    expect(page).toBeDefined();
    // P5-58: towers are on their own page
    const text = JSON.stringify(pages.filter((p) => p.id.startsWith('mechanics')));
    for (const w of ['Shields', 'Phasing', 'Healers', 'Gravity pull', 'Aegis', 'Gravity Well'])
      expect(text).toContain(w);
    expect(text).not.toContain('Burrowers'); // no burrower in this content
  });

  it('is absent while none of the new content exists', () => {
    const pages = buildHelpPages({ ...base, unitNames: {}, towerNames: {} });
    expect(pages.some((p) => p.id === 'mechanics')).toBe(false);
  });

  it('controls mention paging, hold to buy and the sell confirm', () => {
    const text = JSON.stringify(buildHelpPages()[0]);
    expect(text).toContain('Hold');
    expect(text).toContain('pages');
    expect(text).toContain('Sell twice');
  });
});

describe('P5-53 abilities bar', () => {
  const ab = (
    towerId: number,
    abilityId: string,
    ready: boolean,
    readiness = ready ? 1 : 0.3,
    needsPoint = false,
  ): AbilityVM => ({
    towerId,
    abilityId,
    name: abilityId,
    iconKey: abilityId,
    readiness,
    ready,
    needsPoint,
  });

  it('is empty (hidden) with no abilities', () => {
    expect(groupAbilities([])).toEqual([]);
  });

  it('groups towers with the same ability: first ready one is used, with a ready count', () => {
    const g = groupAbilities([
      ab(1, 'storm', false, 0.5),
      ab(2, 'freeze', true, 1, true),
      ab(3, 'storm', true),
      ab(4, 'storm', true),
    ]);
    expect(g.map((x) => x.abilityId)).toEqual(['storm', 'freeze']);
    expect(g[0]).toMatchObject({ towerId: 3, ready: true, readyCount: 2, total: 3 });
    expect(g[1]).toMatchObject({ towerId: 2, needsPoint: true, total: 1 });
  });

  it('with none ready it represents the one closest to ready (cooldown sweep)', () => {
    const g = groupAbilities([ab(1, 'storm', false, 0.2), ab(2, 'storm', false, 0.8)]);
    expect(g[0]).toMatchObject({ towerId: 2, ready: false, readiness: 0.8, readyCount: 0 });
  });

  it('buttons are >= 44 px, in order, and the hotkeys are free ones', () => {
    expect(ABILITY_BAR.size).toBeGreaterThanOrEqual(44);
    expect(abilityButtonX(1) - abilityButtonX(0)).toBeGreaterThanOrEqual(ABILITY_BAR.size);
    expect(abilityHotkey(0)).toBe('q');
    expect(abilityHotkey(99)).toBeUndefined();
    const taken = ['p', ' ', ',', '.', '-', '=', '0', '1', '9'];
    for (const k of ABILITY_BAR.hotkeys) expect(taken).not.toContain(k);
  });
});
