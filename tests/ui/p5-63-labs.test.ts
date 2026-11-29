import { describe, expect, it } from 'vitest';
import { LAB_TUNING, labCost, labs } from '@data/labs';
import { research } from '@data/research';
import { standardContent } from '@data/standard';
import {
  DEFAULT_SETTINGS,
  MetaService,
  createMemoryStore,
  defaultProfile,
  worldInputsFor,
  type Profile,
} from '@meta/index';
import { LABS_KEY } from '@meta/service';
import { buyLabLevel, labNodeIdsFor, sanitizeLabLevels, type LabLevels } from '@meta/labs';
import { LabsModel, LAB_REJECT_TEXT, type LabsHost } from '../../src/game/ui/labs/model';
import { LABS_UI as U } from '../../src/game/ui/labs/config';
import { GAME_HEIGHT, GAME_WIDTH, MIN_TOUCH_TARGET } from '../../src/game/layout';

const towers = (standardContent.towers ?? []).map((t) => ({
  id: t.id,
  name: t.name,
  visualKey: t.visualKey,
}));

function host(shards: number, labsInit: LabLevels = {}): LabsHost & { commits: number } {
  const h = {
    profile: { ...defaultProfile(0), shards } as Profile,
    labs: labsInit,
    now: () => 99,
    commits: 0,
    commitLabs(levels: LabLevels, profile?: Profile) {
      h.labs = levels;
      if (profile) h.profile = profile;
      h.commits++;
    },
  };
  return h;
}

describe('buying Lab levels', () => {
  it('costs the ladder, spends Shards, rejects when short or maxed', () => {
    const h = host(1000);
    const m = new LabsModel(towers, h);
    expect(m.row('pulse-turret')?.cost).toBe(labCost(1));
    expect(m.buy('pulse-turret')).toEqual({ ok: true });
    expect(h.labs['pulse-turret']).toBe(1);
    expect(h.profile.shards).toBe(1000 - labCost(1));
    expect(h.profile.updatedAt).toBe(99);
    for (let i = 1; i < LAB_TUNING.maxLevel; i++) expect(m.buy('pulse-turret').ok).toBe(true);
    expect(m.row('pulse-turret')?.status).toBe('max');
    expect(m.buy('pulse-turret')).toEqual({ ok: false, reason: 'maxLevel' });
    expect(m.buy('nope')).toEqual({ ok: false, reason: 'unknownLab' });
    const poor = new LabsModel(towers, host(labCost(1) - 1));
    expect(poor.row('radar')?.status).toBe('unaffordable');
    expect(poor.buy('radar')).toEqual({ ok: false, reason: 'notEnoughShards' });
    expect(LAB_REJECT_TEXT.notEnoughShards).toMatch(/Shards/);
  });

  it('shows every level with exact effect text, owned and next marked', () => {
    const m = new LabsModel(towers, host(0, { 'pulse-turret': 2 }));
    const lines = m.levelLines('pulse-turret');
    expect(lines.map((l) => l.owned)).toEqual([true, true, false, false, false]);
    expect(lines[2]?.next).toBe(true);
    expect(lines[0]?.lines).toEqual(['+3% fire rate: Pulse Turret']);
    expect(lines[4]?.perk).toBe(true);
    for (const l of lines) for (const t of l.lines) expect(t).not.toMatch(/undefined|NaN/);
  });

  it('sanitizes stored levels', () => {
    expect(sanitizeLabLevels({ 'pulse-turret': 9, radar: -1, bogus: 3, 'arc-coil': 1.5 })).toEqual({
      'pulse-turret': LAB_TUNING.maxLevel,
    });
    expect(sanitizeLabLevels(null)).toEqual({});
    const p = { ...defaultProfile(0), shards: 5 } as Profile;
    expect(buyLabLevel(p, {}, 'radar', 1).ok).toBe(false);
  });

  it('layout: cards and button fit the screen and touch size', () => {
    const g = U.grid;
    const rows = Math.ceil(labs.length / g.cols);
    expect(g.x + g.cols * g.cardW + (g.cols - 1) * g.gap).toBeLessThan(U.detail.x);
    expect(g.y + rows * g.cardH + (rows - 1) * g.gap).toBeLessThanOrEqual(GAME_HEIGHT);
    expect(U.detail.x + U.detail.w).toBeLessThanOrEqual(GAME_WIDTH);
    expect(U.buyBtn.h).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(g.cardH).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
  });
});

describe('feeding the world', () => {
  const content = { research, supportDrops: standardContent.supportDrops ?? [] } as never;
  const profile = defaultProfile(0);
  it('worldInputsFor appends lab node ids to research only when labs are given', () => {
    const off = worldInputsFor(profile, content, 'standard', { unlockAll: false });
    const on = worldInputsFor(profile, content, 'standard', { unlockAll: false }, { inferno: 2 });
    expect(off.research).toEqual([]);
    expect(on.research).toEqual(labNodeIdsFor({ inferno: 2 }));
    expect(on.research).toEqual(['lab-inferno-1', 'lab-inferno-2']);
    expect(
      worldInputsFor(profile, content, 'sandbox', { unlockAll: false }, { inferno: 2 }),
    ).toEqual({});
  });
});

describe('MetaService persistence', () => {
  const open = (kv = createMemoryStore()) =>
    MetaService.open({
      kv,
      mirror: null,
      now: () => 5,
      readSettings: () => DEFAULT_SETTINGS,
      writeSettings: () => undefined,
    });

  it('stores Lab levels with the Shards spend and reloads them', async () => {
    const kv = createMemoryStore();
    const a = await open(kv);
    a.commit({ ...a.profile, shards: 500 });
    const r = buyLabLevel(a.profile, a.labs, 'gravity-well', 6);
    if (!r.ok) throw new Error('buy failed');
    a.commitLabs(r.levels, r.profile);
    await a.flush();
    // G5 F2: the levels are in the profile (no separate key any more)
    expect(kv.data.has(LABS_KEY)).toBe(false);
    expect(JSON.parse(kv.data.get('profile') ?? '{}').labs).toEqual({ 'gravity-well': 1 });
    const b = await open(kv);
    expect(b.labs).toEqual({ 'gravity-well': 1 });
    expect(b.profile.shards).toBe(500 - labCost(1));
  });

  it('a fresh store has no Labs, and a corrupt one is ignored', async () => {
    expect((await open()).labs).toEqual({});
    const kv = createMemoryStore();
    await kv.set(LABS_KEY, '{not json');
    expect((await open(kv)).labs).toEqual({});
  });
});
