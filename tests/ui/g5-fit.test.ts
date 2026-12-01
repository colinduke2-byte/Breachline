import { afterEach, describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { TUTORIAL_UI } from '@data/tutorial';
import { DAILY_POOL } from '@data/modes/dailyPool';
import {
  TOWER_PANEL_ROWS,
  towerPanelRects,
  type TowerPanelFlags,
} from '../../src/game/ui/hud/towerPanelLayout';
import { pathCardContent, pathCardRects, pathNameLines } from '../../src/game/ui/hud/upgradePanel3';
import { SHOP_CARD_FIT, shopCardMetrics } from '../../src/game/ui/hud/shopLayout';
import { laneChipLayout } from '../../src/game/ui/sandbox/sandboxSpawn';
import {
  motionPrefs,
  setEffectiveLow,
  setMotionPrefs,
  applySettingsToMotion,
} from '../../src/game/ui/transitions';
import { emptyExtras, loadExtras, resetExtrasMemory, saveExtras } from '../../src/meta/extras';
import {
  emptyModeRecords,
  loadModeRecords,
  recordModeMatch,
  resetModeRecordsMemory,
} from '../../src/meta/modeRecords';

const H = TUTORIAL_UI.hud;
const G = {
  midY: H.midY,
  midBottom: H.midBottom,
  pad: H.pad,
  innerW: H.innerW,
  cardGap: H.cardGap,
};
const base: TowerPanelFlags = {
  hasTargeting: true,
  canCollect: false,
  hasTargetModes: true,
  hasXp: true,
};

describe('G5 F1: tower panel layout', () => {
  it('the e2e spec geometry matches the tutorial data', () => {
    expect({
      panelX: H.panelX,
      pad: H.pad,
      innerW: H.innerW,
      midY: H.midY,
      midBottom: H.midBottom,
      cardGap: H.cardGap,
    }).toEqual({ panelX: 1280, pad: 12, innerW: 296, midY: 108, midBottom: 762, cardGap: 8 });
  });
  it('the XP widget pushes the target button and cards down by its full height', () => {
    const withXp = towerPanelRects(base, G);
    const without = towerPanelRects({ ...base, hasXp: false }, G);
    const xpH = TOWER_PANEL_ROWS.xpBarDy + TOWER_PANEL_ROWS.xpBarH + TOWER_PANEL_ROWS.xpGap;
    expect(withXp.target!.y - without.target!.y).toBe(xpH);
    expect(withXp.cardsTop - without.cardsTop).toBe(xpH);
    expect(withXp.xpY).not.toBeNull();
    expect(without.xpY).toBeNull();
  });
  it('the old no-XP geometry is unchanged (target 290, cards 346..708)', () => {
    const r = towerPanelRects({ ...base, hasXp: false }, G);
    expect(r.target!.y).toBe(290);
    expect(r.cardsTop).toBe(346);
    expect(r.cardsBottom).toBe(708);
  });
  it('rows never overlap and stay inside the panel, for every flag combination', () => {
    for (const hasXp of [false, true])
      for (const canCollect of [false, true])
        for (const hasTargetModes of [false, true]) {
          const r = towerPanelRects(
            { hasTargeting: hasTargetModes, canCollect, hasTargetModes, hasXp },
            G,
          );
          if (r.target) expect(r.target.y + r.target.h).toBeLessThanOrEqual(r.cardsTop);
          expect(r.cardsBottom).toBeLessThan(r.sellY);
          const cards = pathCardRects(2, 12, r.cardsTop, r.cardsBottom, 296, 8);
          expect(cards[1]!.y + cards[1]!.h).toBeLessThanOrEqual(r.cardsBottom);
        }
  });
});

describe('G5 F6: fit', () => {
  it('a short upgrade card drops the description before the stat line hits the border', () => {
    const slot = { next: { deltas: [{}, {}] } } as never;
    const r = towerPanelRects(base, G);
    const card = pathCardRects(2, 12, r.cardsTop, r.cardsBottom, 296, 8)[0]!;
    const c = pathCardContent(slot, { h: card.h, compact: false }, 26);
    // name line + deltas fit above the bottom padding
    const used = 8 + 44 + 4 + 26 + 2 + c.maxDeltas * 26 + 8;
    expect(used).toBeLessThanOrEqual(card.h);
    expect(pathNameLines(card.h, false)).toBe(1);
    expect(pathNameLines(220, false)).toBe(2);
  });
  it('shop card parts never overlap or leave the card for any height', () => {
    for (let h = 80; h < SHOP_CARD_FIT.full; h++) {
      const m = shopCardMetrics(h);
      expect(m.iconY - m.iconSize / 2).toBeGreaterThanOrEqual(0);
      expect(m.iconY + m.iconSize / 2).toBeLessThanOrEqual(m.nameY + 1);
      const nameBottom = m.nameY + m.nameLines * (m.nameFont + 2);
      expect(nameBottom).toBeLessThanOrEqual(m.costY - m.costFont / 2 + 1);
      expect(m.costY + m.costFont / 2).toBeLessThanOrEqual(h);
    }
    expect(shopCardMetrics(SHOP_CARD_FIT.full).nameLines).toBe(2);
    expect(shopCardMetrics(180).costY).toBe(162);
  });
  it('lane chips wrap to two per row and stay inside the panel', () => {
    for (const n of [1, 2, 3, 4, 5]) {
      const { rects, total } = laneChipLayout(n, 368, 12);
      expect(rects).toHaveLength(n);
      for (const r of rects) {
        expect(r.w).toBeGreaterThanOrEqual(150);
        expect(r.x + r.w).toBeLessThanOrEqual(368.0001);
        expect(r.y + r.h).toBeLessThanOrEqual(total);
      }
      for (let i = 0; i < n; i++)
        for (let j = i + 1; j < n; j++) {
          const a = rects[i]!;
          const b = rects[j]!;
          const sep = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
          expect(sep).toBe(true);
        }
    }
    expect(laneChipLayout(4, 368, 12).total).toBe(48 * 2 + 12);
  });
});

describe('G5 F7: effective Low reaches the motion prefs', () => {
  afterEach(() => {
    setEffectiveLow(false);
    setMotionPrefs({ reduce: false, low: false });
  });
  it('Auto that dropped to Low keeps Low motion across settings changes', () => {
    setEffectiveLow(true);
    expect(motionPrefs().low).toBe(true);
    applySettingsToMotion({ graphics: 'auto' });
    expect(motionPrefs().low).toBe(true);
    setEffectiveLow(false);
    applySettingsToMotion({ graphics: 'auto' });
    expect(motionPrefs().low).toBe(false);
    applySettingsToMotion({ graphics: 'low' });
    expect(motionPrefs().low).toBe(true);
  });
});

describe('G5 F3: in-memory fallback when storage is unavailable', () => {
  afterEach(() => {
    resetExtrasMemory();
    resetModeRecordsMemory();
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });
  const broken = {
    getItem(): never {
      throw new Error('SecurityError');
    },
    setItem(): never {
      throw new Error('SecurityError');
    },
  };
  it('extras survive within the page load when localStorage throws', () => {
    Object.defineProperty(globalThis, 'localStorage', { value: broken, configurable: true });
    const ex = { ...emptyExtras(), daily: { lastClaim: '2026-11-29', streak: 3, boostMatches: 0 } };
    expect(saveExtras(ex)).toBe(false); // nothing persisted...
    expect(loadExtras().daily?.lastClaim).toBe('2026-11-29'); // ...but this page load remembers
  });
  it('extras survive when localStorage is absent', () => {
    saveExtras({ ...emptyExtras(), seenUnits: ['scout'] });
    expect(loadExtras().seenUnits).toEqual(['scout']);
  });
  it('an explicit storage (or null) never touches the fallback', () => {
    saveExtras({ ...emptyExtras(), seenUnits: ['scout'] });
    expect(loadExtras(null).seenUnits ?? []).toEqual([]);
    expect(saveExtras(emptyExtras(), null)).toBe(false);
  });
  it('mode records keep the best run in memory', () => {
    const r = recordModeMatch('boss-rush', { rounds: 20, seconds: 300 } as never);
    expect(r).not.toBeNull();
    expect(loadModeRecords().bossRush).toBeDefined();
    expect(loadModeRecords(null)).toEqual(emptyModeRecords());
  });
});

describe('G5 F10/F11: names and content', () => {
  it('crystal-caverns is in the daily pool', () => {
    expect(DAILY_POOL.maps).toContain('crystal-caverns');
  });
  it('package.json is 1.4.0 (Wave 8 release bump)', () => {
    expect(JSON.parse(readFileSync('package.json', 'utf8')).version).toBe('1.4.0');
  });
  it('no source file names the inspiring franchise', () => {
    const bad = /\bBTD\d?\b|bloons|ninja kiwi/i;
    const hits: string[] = [];
    const walk = (dir: string): void => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.tsx?$/.test(f) && bad.test(readFileSync(p, 'utf8'))) hits.push(p);
      }
    };
    walk('src');
    expect(hits).toEqual([]);
  });
});
