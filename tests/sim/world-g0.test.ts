/**
 * G0 regression tests for the world surface: refunds (F4), signals (F5), freeplay (F6), split
 * identity columns/events (F7), leak RBE under HP multipliers (F8), queryRadius order (F11),
 * registry/freezing/readonly/content stamp (F12) and event payloads (F13).
 */
import { describe, expect, it } from 'vitest';
import type { BehaviorDefOf, RoundDef, TowerDefInput } from '@data/schemas';
import { BehaviorRegistry } from '@sim/behaviors/registry';
import type { BehaviorModule, BehaviorState } from '@sim/behaviors/types';
import { TICK_RATE } from '@sim/constants';
import { EventQueue, SIM_EVENT_TYPES, type SimEvent } from '@sim/events';
import { internals } from '@sim/testing';
import { createWorld, type World, type WorldConfig } from '@sim/world';
import { SPOT, abilityTower, content, copy, exec, run, world, P } from './helpers';

const place = (w: World, towerType = 'pulse-turret', at: { x: number; y: number } = SPOT) =>
  exec(w, { type: 'placeTower', towerType, x: at.x, y: at.y });

const cfg = (mutate?: Parameters<typeof content>[0], extra: Partial<WorldConfig> = {}) => ({
  content: content(mutate),
  mapId: 'example-outpost',
  difficultyId: 'medium',
  allowMissingBehaviors: true,
  ...extra,
});

/** A projectile-kind module with a scriptable update and a signal hook. */
function scripted(
  update: BehaviorModule<'projectile'>['update'],
  withSignal = true,
): BehaviorRegistry {
  const m: BehaviorModule<'projectile', BehaviorState> = {
    kind: 'projectile',
    init: () => ({ signals: [] }),
    update,
  };
  if (withSignal) {
    (m as { signals: readonly string[] }).signals = ['collect', 'fill-ramp'];
    m.onSignal = (_def, state, _self, _ctx, signal, value) => {
      state.signals = [...(state.signals as string[]), `${signal}:${value}`];
    };
  }
  return new BehaviorRegistry().register(m);
}

describe('F4 sell refund: full only for an unused tower in its build phase', () => {
  it('place → use cash ability → sell no longer mints cash (was: 650 → 900)', () => {
    const w = createWorld(
      cfg((raw) => raw.towers!.push(abilityTower())),
      1,
    );
    for (let i = 0; i < 5; i++) {
      expect(place(w, 'cash-turret').ok).toBe(true);
      const id = w.towerList()[0]!.id;
      expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'payday' }).ok).toBe(true);
      expect(exec(w, { type: 'sellTower', towerId: id }).ok).toBe(true);
    }
    // each loop: -200 + 50 + 70% of 200
    expect(w.state.cash).toBe(650 - 5 * 10);
  });

  it('an unused tower sold in its build phase is a full undo', () => {
    const w = world();
    place(w);
    exec(w, { type: 'upgradeTower', towerId: 1, path: 1 });
    exec(w, { type: 'sellTower', towerId: 1 });
    expect(w.state.cash).toBe(650);
  });

  it('placing during a round and selling before it ends is a normal sale (no free rental)', () => {
    const w = world();
    exec(w, { type: 'startRound' });
    place(w);
    exec(w, { type: 'sellTower', towerId: 1 });
    expect(w.state.cash).toBe(650 - 200 + 140);
  });

  it('a tower that generated cash through ctx is used', () => {
    const reg = scripted((_d, _s, self, ctx) => ctx.grantCash(self, 1));
    const w = world({ behaviors: reg });
    place(w);
    expect(w.getTower(1)!.state.used).toBe(true);
    const before = w.state.cash;
    exec(w, { type: 'sellTower', towerId: 1 });
    expect(w.state.cash - before).toBe(140); // sold at tick start: 70%, no further income
  });
});

describe('F5 signals: abilities and collectTower reach a behavior through onSignal', () => {
  const signalTower = (): TowerDefInput => {
    const t = abilityTower();
    t.id = 'lance';
    t.base.abilities = [
      {
        id: 'solar',
        name: 'Solar Lance',
        description: 'Fills the ramp.',
        cooldown: 30,
        iconKey: 'ability-solar',
        effects: [{ effect: 'signalBehavior', behaviorId: 'main', signal: 'fill-ramp', value: 2 }],
      },
    ];
    return t;
  };
  const signals = (w: World) => w.getTower(1)!.state.behaviors[0]!.state.signals;

  it('signalBehavior delivers signal + value to the named behavior', () => {
    const w = createWorld(
      cfg((raw) => raw.towers!.push(signalTower()), { behaviors: scripted(undefined) }),
      1,
    );
    place(w, 'lance');
    expect(exec(w, { type: 'useAbility', towerId: 1, abilityId: 'solar' }).ok).toBe(true);
    expect(signals(w)).toEqual(['fill-ramp:2']);
  });

  it('collectTower routes SIGNAL_COLLECT; towers without a hook are notInteractive', () => {
    const w = world({ behaviors: scripted(undefined) });
    place(w);
    expect(exec(w, { type: 'collectTower', towerId: 1 }).ok).toBe(true);
    expect(signals(w)).toEqual(['collect:0']);
    const plain = world({ behaviors: scripted(undefined, false) });
    place(plain);
    expect(exec(plain, { type: 'collectTower', towerId: 1 }).reason).toBe('notInteractive');
    expect(exec(plain, { type: 'collectTower', towerId: 9 }).reason).toBe('towerNotFound');
  });
});

describe('F6 freeplay', () => {
  const generated: number[] = [];
  const gen = (round: number): RoundDef => {
    generated.push(round);
    return {
      round,
      groups: [{ unit: 'spark', count: 2, spacing: 0.5, delay: 0, modifiers: [], lane: 'auto' }],
    };
  };
  const finalRound1 = (raw: Parameters<Parameters<typeof content>[0] & object>[0]) => {
    raw.difficulties![1]!.finalRound = 1;
  };

  it('restoring a winning snapshot then continueFreeplay plays past the final round', () => {
    const a = createWorld(cfg(finalRound1), 3);
    let wins = 0;
    a.events.on('gameWon', () => wins++);
    exec(a, { type: 'startRound' });
    run(a, 60 * TICK_RATE);
    expect(a.state.phase).toBe('won');
    expect(exec(a, { type: 'startRound' }).reason).toBe('gameOver');
    const saved = JSON.parse(JSON.stringify(a.snapshot()));

    // was: "snapshot is for a different mode" (freeplay was a construction-time mode)
    const b = createWorld(cfg(finalRound1, { roundGenerator: gen }), 3);
    b.restore(saved);
    b.events.on('gameWon', () => wins++);
    const log: SimEvent[] = [];
    b.events.onAny((e) => log.push({ ...e }));
    expect(exec(b, { type: 'continueFreeplay' }).ok).toBe(true);
    expect(log.some((e) => e.type === 'freeplayStarted')).toBe(true);
    expect(b.state).toMatchObject({ phase: 'build', freeplay: true });
    for (let r = 2; r <= 4; r++) {
      expect(exec(b, { type: 'startRound' }).ok).toBe(true);
      run(b, 60 * TICK_RATE);
      expect(b.state).toMatchObject({ round: r, phase: 'build' });
    }
    expect(generated).toEqual([4]); // rounds 2–3 authored, 4 generated
    expect(wins).toBe(1); // gameWon fired once
    expect(exec(b, { type: 'continueFreeplay' }).reason).toBe('freeplayUnavailable');
  });

  it('continueFreeplay only after a standard-mode win; no generator → noMoreRounds', () => {
    expect(exec(world(), { type: 'continueFreeplay' }).reason).toBe('freeplayUnavailable');
    const ch = createWorld(cfg(finalRound1, { mode: 'challenge' }), 1);
    exec(ch, { type: 'startRound' });
    run(ch, 60 * TICK_RATE);
    expect(ch.state.phase).toBe('won');
    expect(exec(ch, { type: 'continueFreeplay' }).reason).toBe('freeplayUnavailable');

    const w = createWorld(cfg(finalRound1), 1);
    exec(w, { type: 'startRound' });
    run(w, 60 * TICK_RATE);
    exec(w, { type: 'continueFreeplay' });
    internals(w).state.round = 3;
    expect(exec(w, { type: 'startRound' }).reason).toBe('noMoreRounds');
  });
});

describe('F7 split identity data', () => {
  it('layerPopped carries childType; unitRegrew and bossDamaged exist', () => {
    expect(SIM_EVENT_TYPES).toEqual(expect.arrayContaining(['unitRegrew', 'bossDamaged']));
    const q = new EventQueue();
    expect(q.push('layerPopped')).toMatchObject({ childType: '' });
    expect(q.push('unitRegrew')).toMatchObject({ unitId: -1, unitType: '' });
  });

  it('round spawns record their origin type (regen cap) and full maxHp', () => {
    const w = world({ rules: { unitHpMul: 2 } });
    exec(w, { type: 'startRound' });
    const u = w.units;
    expect(u.count).toBe(1);
    expect([u.origin[0], u.type[0], u.hp[0], u.maxHp[0]]).toEqual([0, 0, 2, 2]);
  });
});

describe('F8 leak cost = layers left, independent of HP multipliers', () => {
  it('unitHpMul 2: round 1 costs 12, round 2 costs 10 + 4×2 (was: 24 and 32)', () => {
    const w = world({ rules: { unitHpMul: 2 } });
    const l0 = w.state.lives;
    exec(w, { type: 'startRound' });
    run(w, 60 * TICK_RATE);
    const l1 = w.state.lives;
    expect(l0 - l1).toBe(12);
    exec(w, { type: 'startRound' });
    run(w, 60 * TICK_RATE);
    expect(l1 - w.state.lives).toBe(18);
  });

  it('strong-targeting RBE: an HP-multiplied layer is still one layer, damaged or not', () => {
    const seen: number[] = [];
    const reg = scripted((_d, _s, _self, ctx) => {
      if (ctx.units.count > 0) seen.push(ctx.rbeOf(0));
    });
    const w = world({ behaviors: reg, rules: { unitHpMul: 4 } });
    place(w);
    exec(w, { type: 'startRound' }); // spawn (3a) precedes behaviors (5)
    w.tick();
    internals(w).units.hp[0] = 1; // 1 of 4 HP left
    w.tick();
    expect(seen).toEqual([1, 1, 1]); // was: 4 at full HP
  });
});

describe('F11 queryRadius returns store order', () => {
  it('no id sort: output follows the store, truncation keeps the first matches', () => {
    let ids: number[] = [];
    const scratch = new Int32Array(2);
    const reg = scripted((_d, _s, self, ctx) => {
      const n = ctx.queryRadius(self, self.x, self.y, 5000, null, scratch);
      ids = Array.from(scratch.subarray(0, n), (r) => ctx.units.id[r] as number);
    });
    const w = world({ behaviors: reg });
    place(w);
    exec(w, { type: 'startRound' });
    run(w, 2 * TICK_RATE); // 3 sparks
    const u = internals(w).units;
    expect(u.count).toBe(3);
    // reverse the store so store order != id order (was: ids came back sorted)
    for (const col of [u.id, u.distance, u.x, u.y] as const) {
      const t = col[0]!;
      col[0] = col[2]!;
      col[2] = t;
    }
    w.tick();
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBeGreaterThan(ids[1]!);
  });
});

describe('F12 world surface', () => {
  it('the default registry is used and missing modules are an error at createWorld', () => {
    const base = { content: content(), mapId: 'example-outpost', difficultyId: 'medium' };
    // Phase 1: the default registry has `projectile`, so the example content needs nothing else
    expect(() => createWorld(base, 1)).not.toThrow();
    const empty = { ...base, behaviors: new BehaviorRegistry() };
    expect(() => createWorld(empty, 1)).toThrow(/no behavior module registered for "projectile"/);
    expect(() => createWorld({ ...empty, allowMissingBehaviors: true }, 1)).not.toThrow();
  });

  it('compiled loadouts are deep-frozen; a module mutating its def throws', () => {
    const reg = scripted((def: BehaviorDefOf<'projectile'>) => {
      (def as { interval: number }).interval = 99;
    });
    const w = world({ behaviors: reg });
    w.enqueue({ type: 'placeTower', towerType: 'pulse-turret', x: SPOT.x, y: SPOT.y });
    expect(() => w.tick()).toThrow(TypeError);
    const t = world();
    place(t);
    expect(Object.isFrozen(t.getTower(1)!.loadout.behaviors.map(P)[0]!.projectile.damage)).toBe(
      true,
    );
  });

  it('state and units are read-only views; cheats go through internals()', () => {
    const w = world();
    const typeOnly = (): void => {
      // @ts-expect-error world.state is DeepReadonly
      w.state.cash = 1;
      // @ts-expect-error world.units columns are read-only
      w.units.hp[0] = 1;
    };
    expect(typeOnly).toBeTypeOf('function');
    internals(w).state.cash = 5;
    expect(w.state.cash).toBe(5);
  });

  it('snapshots are stamped with a content hash; restore refuses other content', () => {
    const snap = world().snapshot();
    expect(snap.contentHash).toMatch(/^[0-9a-f]{8}$/);
    const changed = createWorld(
      cfg((raw) => {
        raw.towers![0]!.cost = 205;
      }),
      1234,
    );
    expect(() => changed.restore(copy(snap))).toThrow(/different game content/);
    expect(() => world().restore(copy(snap))).not.toThrow();
  });
});

describe('F13 event payloads', () => {
  it('commandResult.entityId is the created tower id (else -1)', () => {
    const w = world();
    const results: SimEvent[] = [];
    w.events.on('commandResult', (e) => results.push({ ...e }));
    place(w);
    exec(w, { type: 'setSpeed', speed: 2 });
    expect(results.map((r) => (r.type === 'commandResult' ? r.entityId : null))).toEqual([1, -1]);
  });

  it('cashChanged names the tower for economy income and purchases', () => {
    const reg = scripted((_d, s, self, ctx) => {
      if (s.paid) return;
      s.paid = true;
      ctx.grantCash(self, 7);
    });
    const w = world({ behaviors: reg });
    const cash: SimEvent[] = [];
    w.events.on('cashChanged', (e) => cash.push({ ...e }));
    place(w);
    expect(cash).toEqual([
      expect.objectContaining({ reason: 'towerBought', towerId: 1, delta: -200 }),
      expect.objectContaining({ reason: 'economy', towerId: 1, delta: 7 }),
    ]);
  });

  it('pop cash is aggregated into one cashChanged per tick', () => {
    let w: World | null = null;
    const reg = scripted(() => {
      const hooks = internals(w!);
      hooks.creditPop(1);
      hooks.creditPop(1);
      hooks.creditPop(2);
    });
    w = world({ behaviors: reg });
    place(w);
    const pops: SimEvent[] = [];
    w.events.on('cashChanged', (e) => {
      if (e.reason === 'pop') pops.push({ ...e });
    });
    w.tick();
    expect(pops).toEqual([expect.objectContaining({ delta: 4, towerId: -1, cash: w.state.cash })]);
  });
});
