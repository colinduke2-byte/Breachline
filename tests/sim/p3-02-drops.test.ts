/**
 * P3-02 Support Drops: inventory and per-match limits, challenge rules, and each v1.0 drop from
 * src/data/examples/support-drops.ts: Spike Strip (track hazard), Orbital Strike, Shield Patch,
 * Cash Crate. Plus track-hazard geometry, expiry, crediting, and snapshots.
 */
import { describe, expect, it } from 'vitest';
import { snapToTrack } from '@sim/hazards';
import { internals } from '@sim/testing';
import { collect, spawn } from './combat-helpers';
import { exec, run } from './helpers';
import { buildPhase, roundPhase } from './p2-01-helpers';
import { p3World, why } from './p3-02-helpers';

const ALL = { 'spike-strip': 5, 'orbital-strike': 5, 'shield-patch': 5, 'cash-crate': 5 };

describe('inventory and limits', () => {
  it('uses = min(owned, maxPerMatch); supportDropsUsed counts them', () => {
    const none = p3World();
    expect(why(none.check({ type: 'useSupportDrop', dropId: 'shield-patch' }))).toBe(
      'supportDropUnavailable',
    );
    const two = p3World({ supportDropInventory: { 'shield-patch': 2 } });
    expect(exec(two, { type: 'useSupportDrop', dropId: 'shield-patch' }).ok).toBe(true);
    expect(exec(two, { type: 'useSupportDrop', dropId: 'shield-patch' }).ok).toBe(true);
    expect(exec(two, { type: 'useSupportDrop', dropId: 'shield-patch' }).reason).toBe(
      'supportDropUnavailable',
    );
    const five = p3World({ supportDropInventory: ALL });
    for (let i = 0; i < 3; i++)
      expect(exec(five, { type: 'useSupportDrop', dropId: 'cash-crate' }).ok).toBe(true);
    expect(exec(five, { type: 'useSupportDrop', dropId: 'cash-crate' }).ok).toBe(false);
    expect(five.state.supportDropsUsed).toEqual({ 'cash-crate': 3 });
  });

  it('Shield Patch +25 lives, Cash Crate +$500; events say what was used', () => {
    const w = p3World({ supportDropInventory: ALL });
    const used = collect(w, 'supportDropUsed');
    const lives = w.state.lives;
    const cash = w.state.cash;
    exec(w, { type: 'useSupportDrop', dropId: 'shield-patch' });
    exec(w, { type: 'useSupportDrop', dropId: 'cash-crate' });
    expect(w.state.lives).toBe(lives + 25);
    expect(w.state.cash).toBe(cash + 500);
    expect(used).toMatchObject([
      { dropId: 'shield-patch', hasPoint: false },
      { dropId: 'cash-crate', hasPoint: false },
    ]);
  });

  it('challenges: no Cash Crate; noLifeGain: no Shield Patch; supportDropsDisabled: none', () => {
    const ch = p3World({ mode: 'challenge', supportDropInventory: ALL });
    expect(why(ch.check({ type: 'useSupportDrop', dropId: 'cash-crate' }))).toBe(
      'supportDropUnavailable',
    );
    expect(ch.check({ type: 'useSupportDrop', dropId: 'shield-patch' }).ok).toBe(true);
    const zt = p3World({ supportDropInventory: ALL, rules: { noLifeGain: true } });
    expect(why(zt.check({ type: 'useSupportDrop', dropId: 'shield-patch' }))).toBe(
      'supportDropUnavailable',
    );
    const off = p3World({ supportDropInventory: ALL, rules: { supportDropsDisabled: true } });
    expect(why(off.check({ type: 'useSupportDrop', dropId: 'shield-patch' }))).toBe(
      'supportDropUnavailable',
    );
  });
});

describe('Orbital Strike', () => {
  it('needs a point; hits ground, air and camo in the circle; credited to no tower', () => {
    const w = p3World({ supportDropInventory: ALL });
    expect(why(w.check({ type: 'useSupportDrop', dropId: 'orbital-strike' }))).toBe(
      'targetRequired',
    );
    spawn(w, 'spark', 600);
    spawn(w, 'spark', 620, ['camo']);
    spawn(w, 'spark', 900);
    const pops = collect(w, 'layerPopped');
    expect(exec(w, { type: 'useSupportDrop', dropId: 'orbital-strike', x: 610, y: 450 }).ok).toBe(
      true,
    );
    expect(pops).toHaveLength(2);
    expect(pops.every((p) => p.towerId === -1)).toBe(true);
    expect(w.units.count).toBe(1);
  });
});

describe('Spike Strip (track hazard)', () => {
  it('snaps to the lane centre; off the track is invalidPlacement/offTrack', () => {
    const w = p3World({ supportDropInventory: ALL });
    expect(w.check({ type: 'useSupportDrop', dropId: 'spike-strip', x: 600, y: 300 })).toEqual({
      ok: false,
      reason: 'invalidPlacement',
      detail: 'offTrack',
    });
    const placed = collect(w, 'hazardPlaced');
    expect(exec(w, { type: 'useSupportDrop', dropId: 'spike-strip', x: 600, y: 460 }).ok).toBe(
      true,
    );
    expect(placed).toMatchObject([
      { x: 600, y: 450, dirX: 1, dirY: 0, lane: 'ground-0', pops: 20, towerId: -1 },
    ]);
    expect(w.state.hazards).toMatchObject([{ distance: 600, popsLeft: 20, left: -1 }]);
    expect(w.content.variants.hazards[w.state.hazards[0]!.spec]!.visualKey).toBe(
      'world-spike-strip',
    );
  });

  it('pure snapping: nearest lane within halfWidth, else null', () => {
    const w = p3World();
    const c = w.content;
    expect(snapToTrack(c.lanes, c.groundLanes, 100, 471)).toMatchObject({ distance: 100, y: 450 });
    expect(snapToTrack(c.lanes, c.groundLanes, 100, 473)).toBeNull();
    expect(snapToTrack(c.lanes, c.groundLanes, 100, 150)).toBeNull(); // air lane never counts
  });

  it('pops 20 layers of units crossing it, then is spent; flyers and the rest pass', () => {
    const w = p3World({ supportDropInventory: ALL });
    exec(w, { type: 'useSupportDrop', dropId: 'spike-strip', x: 600, y: 450 });
    for (let i = 0; i < 30; i++) spawn(w, 'spark', 560 - i * 3);
    spawn(w, 'spark', 590, ['flying']); // air lane: never touches it
    const removed = collect(w, 'hazardRemoved');
    const pops = collect(w, 'layerPopped');
    roundPhase(w);
    run(w, 60 * 3);
    expect(pops).toHaveLength(20);
    expect(removed).toMatchObject([{ reason: 'spent' }]);
    expect(w.state.hazards).toEqual([]);
    expect(w.units.count).toBe(11);
  });

  it('build phase: nothing moves, nothing crosses; a child spawned behind crosses again', () => {
    const w = p3World({ supportDropInventory: ALL });
    exec(w, { type: 'useSupportDrop', dropId: 'spike-strip', x: 600, y: 450 });
    spawn(w, 'pair', 598); // pops into 2 sparks: one in place, one 6 px behind
    run(w, 60);
    expect(w.state.hazards[0]!.popsLeft).toBe(20);
    const pops = collect(w, 'layerPopped');
    roundPhase(w);
    run(w, 60);
    // the pair layer, then the spark that spawned behind the spikes; the in-place spark survives
    expect(pops.map((p) => p.unitType)).toEqual(['pair', 'spark']);
    expect(w.units.count).toBe(1);
    expect(w.state.hazards[0]!.popsLeft).toBe(18);
  });

  it('a duration expires in round time only', () => {
    const w = p3World({ supportDropInventory: ALL }, (raw) => {
      const fx = raw.supportDrops!.find((d) => d.id === 'spike-strip')!.effects[0]!;
      if (fx.effect === 'trackHazard') fx.duration = 1;
    });
    const removed = collect(w, 'hazardRemoved');
    exec(w, { type: 'useSupportDrop', dropId: 'spike-strip', x: 600, y: 450 });
    run(w, 120); // build phase: paused
    expect(w.state.hazards).toHaveLength(1);
    roundPhase(w);
    run(w, 59);
    expect(w.state.hazards).toHaveLength(1);
    run(w, 2);
    expect(w.state.hazards).toEqual([]);
    expect(removed).toMatchObject([{ reason: 'expired' }]);
    buildPhase(w);
  });

  it('a tower ability hazard credits its pops to the tower', () => {
    const w = p3World({ rules: { infiniteCash: true } }, (raw) => {
      const t = JSON.parse(JSON.stringify(raw.towers!.find((x) => x.id === 'pulse-turret')!));
      t.id = 'spiker';
      t.base.abilities = [
        {
          id: 'spikes',
          name: 'Spikes',
          description: 'Spikes.',
          cooldown: 10,
          targeting: 'point',
          iconKey: 'ability-spikes',
          effects: [
            {
              effect: 'trackHazard',
              pops: 3,
              damage: { amount: 1, type: 'kinetic' },
              visualKey: 'hz',
            },
          ],
        },
      ];
      raw.towers!.push(t);
    });
    exec(w, { type: 'placeTower', towerType: 'spiker', x: 100, y: 100 });
    const id = w.towerList()[0]!.state.id;
    expect(
      exec(w, { type: 'useAbility', towerId: id, abilityId: 'spikes', x: 700, y: 450 }).ok,
    ).toBe(true);
    spawn(w, 'spark', 690);
    const pops = collect(w, 'layerPopped');
    roundPhase(w);
    run(w, 30);
    expect(pops).toMatchObject([{ towerId: id }]);
    expect(w.getTower(id)!.state.pops).toBe(1);
  });

  it('snapshot → restore keeps hazards and stays in lockstep', () => {
    const make = () => p3World({ supportDropInventory: ALL }, undefined, 3);
    const a = make();
    exec(a, { type: 'useSupportDrop', dropId: 'spike-strip', x: 600, y: 450 });
    for (let i = 0; i < 10; i++) spawn(a, 'drone', 500 - i * 10);
    roundPhase(a);
    run(a, 30);
    const b = make();
    b.restore(JSON.parse(JSON.stringify(a.snapshot())));
    run(a, 200);
    run(b, 200);
    expect(JSON.stringify(b.snapshot())).toBe(JSON.stringify(a.snapshot()));
    expect(internals(b).state.hazards).toEqual(a.state.hazards);
  });
});
