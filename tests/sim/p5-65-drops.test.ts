/**
 * P5-65: the three new Support Drops (Turret Pod, EMP Burst, Bounty Beacon). Data rules, then each
 * in a headless world on the real Dustfall Mine content.
 */
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { supportDrops } from '@data/supportDrops';
import { loadContent, validateAll } from '@data/validate';
import { manifest } from '@game/assets/entries';
import { PROGRESSION } from '@meta/progression';
import { STATUS_STUN } from '@sim/status';
import { createWorld, type World } from '@sim/world';
import { collect, slot, spawn } from './combat-helpers';
import { copy, exec, run } from './helpers';
import { roundPhase } from './p2-01-helpers';

const NEW = ['turret-pod', 'emp-burst', 'bounty-beacon'];
const content = loadContent(copy(standardContent), { partial: true });
const mk = (
  inv: Record<string, number> = { 'turret-pod': 3, 'emp-burst': 3, 'bounty-beacon': 3 },
): World =>
  createWorld(
    { content, mapId: 'dustfall-mine', difficultyId: 'medium', supportDropInventory: inv },
    1,
  );
const def = (id: string) => supportDrops.find((d) => d.id === id)!;

describe('data', () => {
  it('the bundle validates and lists the three new drops after the original four', () => {
    expect(validateAll(copy(standardContent), { partial: true }).errors).toEqual([]);
    expect(supportDrops.slice(4).map((d) => d.id)).toEqual(NEW);
  });

  it('max 3 per match, icon key drop-<id> in the art manifest, cost sane', () => {
    const keys = new Set(manifest.map((e) => e.key));
    for (const id of NEW) {
      const d = def(id);
      expect(d.maxPerMatch).toBe(3);
      expect(d.iconKey).toBe(`drop-${id}`);
      expect(keys.has(d.iconKey)).toBe(true);
      // a typical Medium win (about 135 shards) must still buy at most two of the cheapest drop
      expect(d.shardCost).toBeGreaterThanOrEqual(45);
    }
  });

  it('the shop can afford them: cost under one Medium win with the first-win bonus', () => {
    for (const id of NEW) expect(def(id).shardCost).toBeLessThanOrEqual(195);
    expect(PROGRESSION.supportDropMaxOwned).toBeGreaterThanOrEqual(3);
  });

  it('only the Bounty Beacon (cash) is barred from challenges', () => {
    expect(def('turret-pod').allowedInChallenges).not.toBe(false);
    expect(def('emp-burst').allowedInChallenges).not.toBe(false);
    expect(def('bounty-beacon').allowedInChallenges).toBe(false);
  });
});

describe('EMP Burst', () => {
  it('stuns every non-boss unit on screen for 2 s and leaves bosses moving', () => {
    const w = mk();
    const spark = spawn(w, 'spark', 100);
    const racer = spawn(w, 'racer', 300);
    const boss = spawn(w, 'dreadnought', 200);
    roundPhase(w);
    expect(exec(w, { type: 'useSupportDrop', dropId: 'emp-burst' }).ok).toBe(true);
    const stunned = (id: number): boolean => (w.statusMask[slot(w, id)]! & STATUS_STUN) !== 0;
    expect(stunned(spark)).toBe(true);
    expect(stunned(racer)).toBe(true);
    expect(stunned(boss)).toBe(false);
    // 2 seconds of round time (120 ticks), then it wears off
    const x0 = w.units.x[slot(w, spark)]!;
    run(w, 100);
    expect(w.units.x[slot(w, spark)]).toBe(x0);
    run(w, 60);
    expect(stunned(spark)).toBe(false);
  });

  it('counts against the inventory (3 per match)', () => {
    const w = mk({ 'emp-burst': 5 });
    for (let i = 0; i < 3; i++)
      expect(exec(w, { type: 'useSupportDrop', dropId: 'emp-burst' }).ok).toBe(true);
    expect(exec(w, { type: 'useSupportDrop', dropId: 'emp-burst' }).ok).toBe(false);
    expect(w.state.supportDropsUsed['emp-burst']).toBe(3);
  });
});

describe('Turret Pod (strike stand-in)', () => {
  it('needs a point, then damages units around it and credits no tower', () => {
    const w = mk();
    expect(w.check({ type: 'useSupportDrop', dropId: 'turret-pod' }).ok).toBe(false);
    const near = spawn(w, 'spark', 400);
    const far = spawn(w, 'spark', 900);
    const pops = collect(w, 'layerPopped');
    const s = slot(w, near);
    const r = exec(w, {
      type: 'useSupportDrop',
      dropId: 'turret-pod',
      x: w.units.x[s]!,
      y: w.units.y[s]!,
    });
    expect(r.ok).toBe(true);
    expect(pops.length).toBeGreaterThanOrEqual(1);
    expect(pops.every((p) => p.towerId === -1)).toBe(true);
    expect(slot(w, far)).toBeGreaterThanOrEqual(0); // out of the radius: untouched
  });
});

describe('Bounty Beacon (cash stand-in)', () => {
  it('pays its bounty immediately', () => {
    const w = mk();
    const cash = w.state.cash;
    expect(exec(w, { type: 'useSupportDrop', dropId: 'bounty-beacon' }).ok).toBe(true);
    expect(w.state.cash).toBe(cash + 250);
  });
});
