import { describe, expect, it } from 'vitest';
import { standardContent } from '../../src/data/standard';
import { SAMPLE_PROFILE } from '../../src/meta/fixtures';
import { defaultProfile } from '../../src/meta/profile';
import { PROGRESSION, levelProgress } from '../../src/meta/progression';
import { MIN_TOUCH_TARGET } from '../../src/game/layout';
import { PROFILE_UI } from '../../src/game/ui/profile/config';
import {
  dropOwnedLabel,
  dropRows,
  fmtInt,
  levelView,
  statRows,
  tryBuyDrop,
  unlockRows,
  type DropLike,
  type ProfileContent,
} from '../../src/game/ui/profile/view';

const drops: DropLike[] = [
  {
    id: 'spike-strip',
    name: 'Spike Strip',
    description: 'x',
    shardCost: 15,
    maxPerMatch: 3,
    iconKey: 'drop-spike-strip',
  },
  {
    id: 'cash-crate',
    name: 'Cash Crate',
    description: 'x',
    shardCost: 40,
    maxPerMatch: 3,
    iconKey: 'drop-cash-crate',
  },
];
const content: ProfileContent = {
  towers: standardContent.towers as unknown as ProfileContent['towers'],
  heroes: [],
  supportDrops: drops,
};

describe('profile: level + stats', () => {
  it('level view matches levelProgress', () => {
    const p = { ...defaultProfile(0), xp: 450 };
    const lp = levelProgress(450);
    const v = levelView(p);
    expect(v.level).toBe(lp.level);
    expect(v.frac).toBeCloseTo(lp.into / (lp.span as number), 10);
    expect(v.label).toContain(`level ${lp.level + 1}`);
  });
  it('max level fills the bar', () => {
    const v = levelView({ xp: 999999 });
    expect(v.level).toBe(PROGRESSION.maxLevel);
    expect(v.maxed).toBe(true);
    expect(v.frac).toBe(1);
  });
  it('stats list and number formatting', () => {
    expect(fmtInt(1234567)).toBe('1,234,567');
    const rows = statRows(SAMPLE_PROFILE);
    expect(rows.map((r) => r[0])).toContain('Best round');
    expect(rows.find((r) => r[0] === 'Total XP')?.[1]).toBe(fmtInt(SAMPLE_PROFILE.xp));
  });
});

describe('profile: unlock list + tower XP bars', () => {
  it('lists every tower with its unlock level, locked below that level', () => {
    const rows = unlockRows(content, { level: 1, towerXp: {} });
    expect(rows).toHaveLength(content.towers.length);
    expect(rows.find((r) => r.id === 'pulse-turret')?.unlocked).toBe(true);
    const laser = rows.find((r) => r.id === 'laser-lance');
    expect(laser?.unlockLevel).toBe(7);
    expect(laser?.unlocked).toBe(false);
    const maxUnlock = Math.max(...content.towers.map((t) => t.unlockLevel ?? 1)); // wave 5 adds later unlocks
    expect(unlockRows(content, { level: maxUnlock, towerXp: {} }).every((r) => r.unlocked)).toBe(
      true,
    );
    expect(unlockRows(content, { level: 1, towerXp: {} }, true).every((r) => r.unlocked)).toBe(
      true,
    );
  });
  it('per-tower bars run toward the T3 / T4 xpRequired gates', () => {
    const [pulse] = unlockRows(content, { level: 3, towerXp: { 'pulse-turret': 450 } });
    expect(pulse?.gates.map((g) => g.tier)).toEqual([3, 4]);
    const [t3, t4] = pulse?.gates ?? [];
    expect(t3?.need).toBe(250); // P5-56 retune (was 300)
    expect(t3?.done).toBe(true);
    expect(t3?.frac).toBe(1);
    expect(t4?.need).toBe(900);
    expect(t4?.done).toBe(false);
    expect(t4?.frac).toBeCloseTo(0.5, 10);
  });
});

describe('profile: Support Drop shop', () => {
  const rich = { ...defaultProfile(0), shards: 100 };
  it('rows show cost, owned and the per-match cap', () => {
    const rows = dropRows(content, { ...rich, supportDrops: { 'spike-strip': 2 } });
    expect(rows[0]).toMatchObject({ cost: 15, owned: 2, perMatch: 3, affordable: true });
    expect(dropOwnedLabel(rows[0] as (typeof rows)[number])).toContain('3/match');
    expect(dropRows(content, { ...rich, shards: 20 })[1]?.affordable).toBe(false);
  });
  it('buying goes through buySupportDrop: shards down, inventory up', () => {
    const r = tryBuyDrop(rich, content, 'spike-strip', 5);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.profile.shards).toBe(85);
      expect(r.profile.supportDrops['spike-strip']).toBe(1);
      expect(r.text).toContain('Spike Strip');
    }
  });
  it('rejections come back as text', () => {
    const poor = tryBuyDrop({ ...rich, shards: 3 }, content, 'spike-strip', 5);
    expect(poor).toEqual({ ok: false, text: 'Not enough Shards.' });
    expect(tryBuyDrop(rich, content, 'nope', 5).ok).toBe(false);
    const full = { ...rich, supportDrops: { 'spike-strip': PROGRESSION.supportDropMaxOwned } };
    expect(tryBuyDrop(full, content, 'spike-strip', 5).ok).toBe(false);
    expect(dropRows(content, full)[0]?.full).toBe(true);
  });
});

describe('profile layout', () => {
  it('every control is at least 44 px', () => {
    const { buyBtn, back, minTouch } = PROFILE_UI;
    expect(minTouch).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(buyBtn.h).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(buyBtn.w).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(back.h).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(back.w).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
  });
  it('the three columns fit the 1600 px screen without overlap', () => {
    const { left, mid, right } = PROFILE_UI;
    expect(left.x + left.w).toBeLessThan(mid.x);
    expect(mid.x + mid.w).toBeLessThan(right.x);
    expect(right.x + right.w).toBeLessThanOrEqual(1600);
  });
});
