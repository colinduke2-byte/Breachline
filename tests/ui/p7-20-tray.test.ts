/**
 * P7-20: HUD declutter. The slim ability tray (stacking, paging, hotkeys, placement rejection,
 * corner stack), per-tower accents, the ticking cash / lives counters and the shop tower art size.
 */
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { supportDrops } from '@data/supportDrops';
import {
  ABILITY_TRAY,
  TRAY_H,
  groupAbilities,
  trayHotkeyTarget,
  trayLayout,
  trayPulseAlpha,
} from '@game/ui/hud/abilityBar';
import {
  DEFAULT_ACCENT,
  HERO_ACCENT,
  TOWER_ACCENTS,
  abilityAccent,
  abilityOwners,
  mixColor,
} from '@game/ui/hud/accents';
import { COUNTER, TickingCounter } from '@game/ui/hud/counters';
import { cornerLayout, rectsOverlap, type Rect } from '@game/ui/hud/cornerLayout';
import { SHOP_ART, shopArtSize, shopCardMetrics } from '@game/ui/hud/shopLayout';
import { hudRectsOnMap, overlapsHud } from '@game/input/placement';
import { FEEL } from '@game/config';
import { GAME_HEIGHT, MIN_TOUCH_TARGET, PLAY_AREA } from '@game/layout';
import type { AbilityVM } from '@game/ui/port';

const ab = (towerId: number, abilityId: string, readiness: number): AbilityVM => ({
  towerId,
  abilityId,
  name: abilityId,
  iconKey: `ability-${abilityId}`,
  readiness,
  ready: readiness >= 1,
  needsPoint: false,
});

const inside = (r: Rect, o: Rect): boolean =>
  r.x >= o.x && r.y >= o.y && r.x + r.w <= o.x + o.w && r.y + r.h <= o.y + o.h;

describe('ability tray geometry', () => {
  it('is empty with no abilities, one touch-sized slot per type up to maxSlots', () => {
    expect(trayLayout(0).tray).toBeNull();
    for (let n = 1; n <= ABILITY_TRAY.maxSlots; n++) {
      const l = trayLayout(n);
      expect(l.slots).toHaveLength(n);
      expect(l.pager).toBeNull();
      expect(l.pages).toBe(1);
      for (const s of l.slots) {
        expect(Math.min(s.w, s.h)).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
        expect(inside(s, l.tray!)).toBe(true);
      }
      for (let i = 1; i < n; i++) expect(rectsOverlap(l.slots[i - 1]!, l.slots[i]!)).toBe(false);
    }
  });

  it('docks bottom-left inside the play area and is much smaller than the old bar', () => {
    const t = trayLayout(ABILITY_TRAY.maxSlots).tray!;
    expect(t.x).toBeGreaterThanOrEqual(0);
    expect(t.y + t.h).toBeLessThanOrEqual(GAME_HEIGHT);
    expect(t.h).toBe(TRAY_H);
    // the P5-53 bar was 72 px buttons, up to 14 across (~1180 px) at 96 px tall
    // G7 F7: 64 px slots (was 56): 440 x 80, still far under the old bar
    expect(t.w).toBeLessThanOrEqual(440);
    expect(t.h).toBeLessThanOrEqual(80);
    expect(t.x + t.w).toBeLessThan(PLAY_AREA.x + PLAY_AREA.w);
  });

  it('pages past maxSlots: the last slot is a pager, the plate keeps its width', () => {
    const n = 12;
    const p0 = trayLayout(n, 0);
    const per = ABILITY_TRAY.maxSlots - 1;
    expect(p0.pager).not.toBeNull();
    expect(p0.perPage).toBe(per);
    expect(p0.pages).toBe(Math.ceil(n / per));
    expect(p0.slots).toHaveLength(per);
    for (const s of p0.slots) expect(rectsOverlap(s, p0.pager!)).toBe(false);
    const last = trayLayout(n, p0.pages - 1);
    expect(last.first).toBe(per * (p0.pages - 1));
    expect(last.slots).toHaveLength(n - last.first);
    expect(last.tray).toEqual(p0.tray);
    expect(trayLayout(n, p0.pages).page).toBe(0); // wraps
    expect(trayLayout(n, -1).page).toBe(p0.pages - 1);
  });
});

describe('ability stacking and hotkeys', () => {
  it('towers with the same ability stack into one slot; the tap uses the ready one', () => {
    const g = groupAbilities([ab(1, 'storm', 0.2), ab(2, 'storm', 1), ab(3, 'cold-snap', 0.5)]);
    expect(g).toHaveLength(2);
    expect(g[0]).toMatchObject({ abilityId: 'storm', towerId: 2, total: 2, readyCount: 1 });
    expect(trayLayout(g.length).slots).toHaveLength(2);
  });

  it('Q..Y fire visible slots (same as before with <= 6 types)', () => {
    expect(trayHotkeyTarget('q', 3, 0)).toBe(0);
    expect(trayHotkeyTarget('E', 3, 0)).toBe(2);
    expect(trayHotkeyTarget('r', 3, 0)).toBeNull();
    expect(trayHotkeyTarget('y', 6, 0)).toBe(5);
    expect(trayHotkeyTarget('x', 6, 0)).toBeNull();
  });

  it('G7 F7: with a pager, Q..Y still fire ability TYPES 0..5 on every page', () => {
    for (const page of [0, 1, 2]) {
      expect(trayHotkeyTarget('y', 9, page)).toBe(5);
      expect(trayHotkeyTarget('q', 9, page)).toBe(0);
      expect(trayHotkeyTarget('w', 9, page)).toBe(1);
      expect(trayHotkeyTarget('t', 9, page)).toBe(4);
    }
  });

  it('the ready pulse breathes between its bounds, and holds under Reduce motion', () => {
    const vals = [0, 200, 550, 900].map((t) => trayPulseAlpha(t, false));
    for (const v of vals) {
      expect(v).toBeGreaterThanOrEqual(ABILITY_TRAY.pulseMin - 1e-9);
      expect(v).toBeLessThanOrEqual(ABILITY_TRAY.pulseMax + 1e-9);
    }
    expect(new Set(vals.map((v) => v.toFixed(3))).size).toBeGreaterThan(1);
    expect(trayPulseAlpha(0, true)).toBe(trayPulseAlpha(777, true));
  });
});

describe('placement under the tray and the corner stack', () => {
  it('the whole plate rejects (including gaps between slots), and only the plate', () => {
    const l = cornerLayout(4, false, 0);
    const rects = hudRectsOnMap({ abilities: 4, collect: false, drops: 0, boss: false });
    const r = FEEL.towerDisplay / 2;
    const s0 = l.abilities[0]!;
    const s1 = l.abilities[1]!;
    const gapX = (s0.x + s0.w + s1.x) / 2;
    expect(overlapsHud(gapX, s0.y + s0.h / 2, 1, rects)).toBe(true);
    const t = l.tray!;
    expect(overlapsHud(t.x + t.w + r + 1, t.y + t.h / 2, r, rects)).toBe(false);
    expect(overlapsHud(t.x + t.w / 2, t.y - r - 1, r, rects)).toBe(false);
  });

  it('a paging tray, Collect all and every drop never overlap', () => {
    for (const n of [1, 6, 7, 20]) {
      const l = cornerLayout(n, true, supportDrops.length);
      const all: Rect[] = [l.tray!, l.collect!, ...l.drops];
      for (let i = 0; i < all.length; i++)
        for (let j = i + 1; j < all.length; j++)
          expect(rectsOverlap(all[i]!, all[j]!), `${n}: ${i} vs ${j}`).toBe(false);
      if (l.pager) expect(inside(l.pager, l.tray!)).toBe(true);
    }
  });
});

describe('accents (STYLE-v2 table)', () => {
  it('has an accent for every tower in the content', () => {
    for (const t of standardContent.towers ?? []) expect(TOWER_ACCENTS[t.id], t.id).toBeDefined();
  });

  it('ability ids are unique to one owner, and map to that owner', () => {
    const seen = new Map<string, string>();
    const owners = abilityOwners();
    expect(owners.size).toBeGreaterThan(20);
    for (const [id, o] of owners) {
      expect(seen.has(id)).toBe(false);
      seen.set(id, o.id);
    }
    expect(abilityAccent('storm')).toBe(TOWER_ACCENTS['pulse-turret']);
    expect(abilityAccent('cold-snap')).toBe(TOWER_ACCENTS['cryo-emitter']);
    // G7 F10: a hero's slot uses the hero's own accent (one table with the views)
    expect(abilityAccent('airstrike')).toBe(TOWER_ACCENTS['commander-rook']);
    expect(HERO_ACCENT).toBe(0xffd54a);
    expect(abilityAccent('no-such-ability')).toBe(DEFAULT_ACCENT);
  });

  it('mixColor blends per channel', () => {
    expect(mixColor(0xff0000, 0x000000, 0.5)).toBe(0x800000);
    expect(mixColor(0x123456, 0xffffff, 0)).toBe(0x123456);
    expect(mixColor(0x123456, 0xffffff, 1)).toBe(0xffffff);
  });
});

describe('ticking counters', () => {
  it('snaps the first value, then eases to the target in tickMs', () => {
    const c = new TickingCounter();
    c.set(100, 0, false);
    expect(c.value(0)).toBe(100);
    c.set(200, 1000, false);
    expect(c.value(1000)).toBe(100);
    const mid = c.value(1000 + COUNTER.tickMs / 2);
    expect(mid).toBeGreaterThan(100);
    expect(mid).toBeLessThan(200);
    expect(c.value(1000 + COUNTER.tickMs)).toBe(200);
    expect(c.animating(1000 + COUNTER.tickMs)).toBe(false);
  });

  it('a retarget mid-tick continues from what is shown', () => {
    const c = new TickingCounter();
    c.set(0, 0, false);
    c.set(1000, 0, false);
    const shown = c.value(100);
    c.set(2000, 100, false);
    expect(c.value(100)).toBe(shown);
  });

  it('Reduce motion snaps', () => {
    const c = new TickingCounter();
    c.set(5, 0, true);
    c.set(50, 10, true);
    expect(c.value(10)).toBe(50);
  });

  it('reports a drop (a leak), and the flash fades out', () => {
    const c = new TickingCounter();
    c.set(150, 0, false);
    expect(c.set(149, 100, false)).toBe(true);
    expect(c.set(160, 200, false)).toBe(false);
    c.flashAtTime(300);
    expect(c.flash(300)).toBeCloseTo(COUNTER.flashAlpha);
    expect(c.flash(300 + COUNTER.flashMs / 2)).toBeLessThan(COUNTER.flashAlpha);
    expect(c.flash(300 + COUNTER.flashMs)).toBe(0);
    expect(c.flash(0)).toBe(0);
  });
});

describe('shop tower art', () => {
  it('is bigger than the old icon, and its visible part stays clear of the name', () => {
    const m = shopCardMetrics(180);
    const art = shopArtSize(m.iconSize, true);
    expect(art).toBeGreaterThan(m.iconSize);
    const visible = art * (83 / 96); // the base art's drawn extent inside its 96 px canvas
    expect(m.iconY - visible / 2).toBeGreaterThanOrEqual(0);
    expect(m.iconY + visible / 2).toBeLessThanOrEqual(m.nameY);
    expect(shopArtSize(30, false)).toBe(Math.round(30 * SHOP_ART.compact));
  });
});
