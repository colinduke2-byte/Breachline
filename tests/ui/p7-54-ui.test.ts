/**
 * P7-54: BTD6-clear UI. Tier art keys for the upgrade cards, pip states, the path-locked bar,
 * the top-row layout, the round splash timing / boss rounds and the cash pop-up timing.
 */
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import type { UpgradeSlotVM } from '@game/ui/port';
import { popupFrame, popupText } from '@game/ui/hud/fx/model';
import { roundBossName, splashDuration, splashFrame } from '@game/ui/hud/fx/model';
import {
  CARD_ART,
  cardGreyed,
  nextTierArt,
  pathBarText,
  tierPipStates,
  topRowLayout,
} from '@game/ui/hud/upgradePanel3';
import { FX_UI, GLASS } from '@game/ui/hud/theme';

type Next = NonNullable<UpgradeSlotVM['next']>;
const next = (o: Partial<Next> = {}): Next => ({
  name: 'X',
  description: '',
  cost: 100,
  affordable: true,
  lockReason: null,
  deltas: [],
  ...o,
});
const slot = (o: Partial<UpgradeSlotVM>): UpgradeSlotVM => ({
  path: 0,
  nextTier: 0,
  owned: 0,
  maxTier: 5,
  next: next(),
  ...o,
});

describe('tier pips', () => {
  it('marks owned, next and locked', () => {
    expect(tierPipStates(slot({ owned: 2 }))).toEqual([
      'owned',
      'owned',
      'next',
      'locked',
      'locked',
    ]);
  });
  it('XP-locked next tier', () => {
    const s = slot({ owned: 2, next: next({ lockReason: 'needsXp', lock: 'xp' }) });
    expect(tierPipStates(s)[2]).toBe('xp');
  });
  it('crosspath-locked rows are closed', () => {
    const s = slot({
      owned: 0,
      crosspath: 'closed',
      next: next({ lockReason: 'pathCapped' }),
    });
    expect(tierPipStates(s)).toEqual(['closed', 'closed', 'closed', 'closed', 'closed']);
    expect(pathBarText(s)).toBe('PATH LOCKED');
    expect(cardGreyed(s)).toBe(true);
  });
  it('capped path says so; maxed has all owned', () => {
    const c = slot({ owned: 2, crosspath: 'capped', next: next({ lockReason: 'pathCapped' }) });
    expect(pathBarText(c)).toBe('CAPPED AT T2');
    expect(tierPipStates(slot({ owned: 5, next: null }))).toEqual(Array(5).fill('owned'));
    expect(cardGreyed(slot({ owned: 5, next: null }))).toBe(false);
  });
  it('4-tier slots (no maxTier) keep 4 pips', () => {
    const s = slot({ maxTier: undefined });
    expect(tierPipStates(s)).toHaveLength(4);
  });
});

describe('top row layout (44 px touch rows)', () => {
  it('fits art, pips and button inside a 296 px card for 4 and 5 pips', () => {
    for (const n of [4, 5]) {
      const l = topRowLayout(296, n);
      const last = l.pipXs[n - 1]! + l.pipSize / 2;
      expect(l.pipXs[0]! - l.pipSize / 2).toBeGreaterThanOrEqual(l.art + CARD_ART);
      expect(last).toBeLessThan(l.btnX);
      expect(l.btnX + l.btnW).toBeLessThanOrEqual(296);
      expect(l.btnW).toBeGreaterThanOrEqual(44);
    }
  });
});

describe('next tier art keys', () => {
  const all = (k: string): boolean => /^tower-/.test(k) && !k.includes('missing');
  it('T3+ uses the declared head, T1/T2 use mods', () => {
    const t5 = nextTierArt('laser-lance', 0, 5, all)!;
    expect(t5.head).toBe('tower-laser-a5');
    expect(t5.base).toBe('tower-laser-base-t2');
    expect(t5.mods).toEqual([]);
    const t2 = nextTierArt('laser-lance', 1, 2, all)!;
    expect(t2.head).toBe('tower-laser-head');
    expect(t2.mods).toEqual(['tower-laser-mod-b1', 'tower-laser-mod-b2']);
    expect(t2.base).toBe('tower-laser');
  });
  it('falls back to the plain head when art is missing; null for unknown towers', () => {
    const only = (k: string): boolean => k === 'tower-laser' || k === 'tower-laser-head';
    const t = nextTierArt('laser-lance', 2, 4, only)!;
    expect(t.head).toBe('tower-laser-head');
    expect(nextTierArt('commander-rook', 0, 1, all)).toBeNull();
    expect(nextTierArt('laser-lance', 0, 1, () => false)).toBeNull();
  });
});

describe('round splash', () => {
  it('fades in, settles, fades out and ends', () => {
    expect(splashDuration(false)).toBe(FX_UI.splash.ms);
    expect(splashDuration(true)).toBe(FX_UI.splash.bossMs);
    expect(splashFrame(0, false, false).scale).toBeCloseTo(FX_UI.splash.slamScale);
    const mid = splashFrame(400, false, false);
    expect(mid.alpha).toBe(1);
    expect(mid.scale).toBe(1);
    const end = splashFrame(FX_UI.splash.ms - 50, false, false);
    expect(end.alpha).toBeLessThan(1);
    expect(splashFrame(FX_UI.splash.ms, false, false).active).toBe(false);
    expect(splashFrame(FX_UI.splash.ms + 10, true, false).active).toBe(true);
  });
  it('reduce motion: text fades only, no slam', () => {
    expect(splashFrame(0, false, true).scale).toBe(1);
    expect(splashFrame(300, false, true).scale).toBe(1);
    expect(splashFrame(300, false, true).alpha).toBe(1);
  });
  it('boss rounds come from the round data', () => {
    const set = standardContent.roundSets![0]!;
    const units = new Map(standardContent.units!.map((u) => [u.id, u]));
    let bosses = 0;
    for (const r of set.rounds) {
      const has = r.groups.some((g) => units.get(g.unit)?.boss === true);
      expect(roundBossName(r.round) !== null).toBe(has);
      if (has) bosses++;
    }
    expect(bosses).toBeGreaterThan(0);
    expect(roundBossName(1)).toBeNull();
  });
});

describe('cash pop-ups', () => {
  it('rises and fades, then ends; reduce motion stays in place', () => {
    const a = popupFrame(FX_UI.cash.ms * 0.5, false);
    expect(a.rise).toBeGreaterThan(0);
    expect(a.rise).toBeLessThanOrEqual(FX_UI.cash.rise);
    expect(popupFrame(FX_UI.cash.ms * 0.9, false).alpha).toBeLessThan(1);
    expect(popupFrame(FX_UI.cash.ms, false).active).toBe(false);
    expect(popupFrame(FX_UI.cash.ms * 0.5, true).rise).toBe(0);
  });
  it('text and tokens', () => {
    expect(popupText(1234)).toBe('+$1,234');
    expect(FX_UI.cash.pool).toBeGreaterThan(0);
    expect(GLASS.highlightAlpha).toBeGreaterThan(0);
  });
});
