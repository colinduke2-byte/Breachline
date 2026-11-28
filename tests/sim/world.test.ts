import { describe, expect, it } from 'vitest';
import type { BehaviorDefOf } from '@data/schemas';
import { BehaviorRegistry } from '@sim/behaviors/registry';
import type { BehaviorModule } from '@sim/behaviors/types';
import type { Command } from '@sim/commands';
import { TICK_RATE } from '@sim/constants';
import type { SimEvent } from '@sim/events';
import { createWorld, type World, type WorldConfig } from '@sim/world';
import { internals } from '@sim/testing';
import { SPOT, abilityTower, content, copy, exec, run, world } from './helpers';

/**
 * A fake `projectile` module that exercises the BehaviorContext without the Phase-1 damage
 * pipeline: it consumes RNG, keeps state, targets units and pays cash on a cadence.
 */
type FakeState = { cooldown: number; rolls: number; lastTarget: number };
const fakeProjectile: BehaviorModule<'projectile', FakeState> = {
  kind: 'projectile',
  init: () => ({ cooldown: 0, rolls: 0, lastTarget: -1 }),
  update(def: BehaviorDefOf<'projectile'>, s, self, ctx) {
    s.cooldown -= ctx.dt;
    while (s.cooldown <= 0) {
      s.cooldown += def.interval;
      s.rolls += ctx.rng.int(0, 100);
      const t = ctx.findTarget(
        self,
        self.x,
        self.y,
        self.loadout.range,
        self.targeting,
        def.projectile.damage,
      );
      s.lastTarget = t < 0 ? -1 : (ctx.units.id[t] as number);
      if (t >= 0 && s.rolls % 7 === 0) ctx.grantCash(self, 1);
    }
  },
};
const fakeRegistry = (): BehaviorRegistry => new BehaviorRegistry().register(fakeProjectile);

/** A scripted match: commands keyed by tick. */
const SCRIPT: [number, Command][] = [
  [0, { type: 'placeTower', towerType: 'pulse-turret', x: SPOT.x, y: SPOT.y }],
  [1, { type: 'startRound' }],
  [30, { type: 'upgradeTower', towerId: 1, path: 0 }],
  [31, { type: 'setTargeting', towerId: 1, mode: 'strong' }],
  [60, { type: 'placeTower', towerType: 'pulse-turret', x: 400, y: 600 }],
  [61, { type: 'setAutoStart', enabled: true }],
  [90, { type: 'upgradeTower', towerId: 2, path: 1 }],
];

function scripted(seed: number, ticks: number, w = world({ behaviors: fakeRegistry() }, seed)) {
  const log: SimEvent[] = [];
  w.events.onAny((e) => log.push({ ...e }));
  for (let t = 0; t < ticks; t++) {
    for (const [at, cmd] of SCRIPT) if (at === w.state.tick) w.enqueue(cmd);
    w.tick();
  }
  return { w, log };
}

describe('determinism', () => {
  it('same seed + same commands → identical snapshots and event logs', () => {
    const a = scripted(777, 6000);
    const b = scripted(777, 6000);
    expect(a.w.snapshot()).toEqual(b.w.snapshot());
    expect(a.log).toEqual(b.log);
    // the run actually did things
    expect(a.w.state.round).toBeGreaterThanOrEqual(2);
    expect(a.log.some((e) => e.type === 'unitLeaked')).toBe(true);
  });

  it('different seeds diverge (RNG actually feeds state)', () => {
    const a = scripted(1, 600).w.snapshot();
    const b = scripted(2, 600).w.snapshot();
    expect(a.rng).not.toEqual(b.rng);
    expect(a.state.towers[0]!.behaviors).not.toEqual(b.state.towers[0]!.behaviors);
  });

  it('snapshot is JSON-safe', () => {
    const s = scripted(5, 1500).w.snapshot();
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });

  it('snapshot → restore (through JSON) → continue equals an uninterrupted run', () => {
    const full = scripted(99, 5000);
    const half = scripted(99, 2500);
    const saved = JSON.parse(JSON.stringify(half.w.snapshot()));
    const resumed = world({ behaviors: fakeRegistry() }, 99);
    resumed.restore(saved);
    const rest = scripted(99, 2500, resumed);
    expect(rest.w.snapshot()).toEqual(full.w.snapshot());
  });

  it('restore rejects a snapshot from another map/difficulty', () => {
    const s = world().snapshot();
    s.difficultyId = 'hard';
    expect(() => world().restore(s)).toThrow(/different map\/difficulty/);
  });
});

describe('events', () => {
  it('are queued during the tick and flushed after it, in order', () => {
    const w = world();
    const types: string[] = [];
    w.events.onAny((e) => {
      types.push(e.type);
      expect(w.events.pending).toBeGreaterThan(0); // still inside flush
    });
    w.enqueue({ type: 'placeTower', towerType: 'pulse-turret', x: SPOT.x, y: SPOT.y });
    w.enqueue({ type: 'startRound' });
    expect(types).toEqual([]);
    w.tick();
    expect(types).toEqual([
      'cashChanged',
      'towerPlaced',
      'commandResult',
      'roundStarted',
      'commandResult',
      'unitSpawned',
    ]);
    expect(w.events.pending).toBe(0);
  });
});

describe('round flow', () => {
  it('spawns on schedule, leaks cost RBE lives, round end pays $100 + round', () => {
    const w = world();
    const log: SimEvent[] = [];
    w.events.onAny((e) => log.push({ ...e }));
    exec(w, { type: 'startRound' });
    const lives0 = w.state.lives;
    run(w, 60 * TICK_RATE);
    const spawned = log.filter((e) => e.type === 'unitSpawned');
    expect(spawned).toHaveLength(12);
    // 0.8s spacing → 48 ticks apart
    const leaks = log.filter((e) => e.type === 'unitLeaked');
    expect(leaks).toHaveLength(12);
    expect(lives0 - w.state.lives).toBe(12);
    const ended = log.find((e) => e.type === 'roundEnded');
    expect(ended).toMatchObject({ round: 1, bonus: 101 });
    expect(w.state.phase).toBe('build');
    expect(w.state.cash).toBe(650 + 101);
  });

  it('round 2 drone leaks cost 2 lives each (RBE)', () => {
    const w = world();
    exec(w, { type: 'startRound' });
    run(w, 60 * TICK_RATE);
    const before = w.state.lives;
    exec(w, { type: 'startRound' });
    run(w, 60 * TICK_RATE);
    expect(before - w.state.lives).toBe(10 * 1 + 4 * 2);
  });

  it('flying units use the air lane; auto-start chains rounds', () => {
    const w = world();
    const lanes: string[] = [];
    w.events.on('unitSpawned', (e) => {
      if (e.unitType === 'drone') lanes.push(e.lane);
    });
    exec(w, { type: 'setAutoStart', enabled: true });
    exec(w, { type: 'startRound' });
    run(w, 200 * TICK_RATE);
    expect(w.state.round).toBe(3);
    expect(lanes.slice(-4)).toEqual(['air', 'air', 'air', 'air']);
  });

  it('lives reaching 0 → gameLost, then everything is rejected', () => {
    const w = world({ rules: { livesOverride: 5 } });
    let lost = 0;
    w.events.on('gameLost', () => lost++);
    exec(w, { type: 'startRound' });
    run(w, 60 * TICK_RATE);
    expect(lost).toBe(1);
    expect(w.state.phase).toBe('lost');
    expect(w.state.lives).toBe(0);
    expect(exec(w, { type: 'setSpeed', speed: 2 }).reason).toBe('gameOver');
  });

  it('surviving the final round → gameWon', () => {
    const c = content((raw) => {
      raw.difficulties![1]!.finalRound = 1;
    });
    const w = createWorld(
      { content: c, mapId: 'example-outpost', difficultyId: 'medium', allowMissingBehaviors: true },
      1,
    );
    let won = 0;
    w.events.on('gameWon', () => won++);
    exec(w, { type: 'startRound' });
    run(w, 60 * TICK_RATE);
    expect(won).toBe(1);
    expect(w.state.phase).toBe('won');
  });
});

describe('commands: economy and upgrades', () => {
  it('placing charges the difficulty-adjusted price (rounded to 5)', () => {
    const hard = world({ difficultyId: 'hard' });
    exec(hard, { type: 'placeTower', towerType: 'pulse-turret', x: SPOT.x, y: SPOT.y });
    expect(hard.state.cash).toBe(650 - 215); // 200 × 1.08 = 216 → 215
  });

  it('sell is a full refund in the same phase, 70% after a round boundary', () => {
    const w = world();
    exec(w, { type: 'placeTower', towerType: 'pulse-turret', x: SPOT.x, y: SPOT.y });
    exec(w, { type: 'sellTower', towerId: 1 });
    expect(w.state.cash).toBe(650);
    exec(w, { type: 'placeTower', towerType: 'pulse-turret', x: SPOT.x, y: SPOT.y });
    exec(w, { type: 'upgradeTower', towerId: 2, path: 1 }); // +100
    exec(w, { type: 'startRound' });
    exec(w, { type: 'sellTower', towerId: 2 });
    expect(w.state.cash).toBe(650 - 300 + Math.floor(300 * 0.7));
  });

  it('upgrades swap the loadout and keep behavior state by id', () => {
    interface Call {
      prevInterval: number;
      nextInterval: number;
      stateRef: FakeState;
      stateJson: string;
    }
    const calls: Call[] = [];
    const spied: BehaviorModule<'projectile', FakeState> = {
      ...fakeProjectile,
      onDefChanged(prev, next, state) {
        calls.push({
          prevInterval: prev.interval,
          nextInterval: next.interval,
          stateRef: state,
          stateJson: JSON.stringify(state),
        });
        return state;
      },
    };
    const w = world({ behaviors: new BehaviorRegistry().register(spied) });
    exec(w, { type: 'placeTower', towerType: 'pulse-turret', x: SPOT.x, y: SPOT.y });
    run(w, 100);
    const slotBefore = w.getTower(1)!.state.behaviors[0]!;
    const stateBefore = slotBefore.state as FakeState;
    const jsonBefore = JSON.stringify(stateBefore);
    expect(stateBefore.rolls).toBeGreaterThan(0); // not a trivially-equal fresh state
    internals(w).state.cash = 10_000;
    // Upgrade commands apply at tick step 1, before any behavior update, so `onDefChanged`
    // sees exactly the pre-upgrade state.
    exec(w, { type: 'upgradeTower', towerId: 1, path: 1 });
    const t = w.getTower(1)!;
    expect(t.state.tiers).toEqual([0, 1]);
    expect(t.loadout.range).toBe(200);
    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.stateRef).toBe(stateBefore); // identity: kept, not re-initialised
    expect(call.stateJson).toBe(jsonBefore); // exact values at the moment of the swap
    expect(call.prevInterval).toBeGreaterThan(0);
    expect(call.nextInterval).toBe(call.prevInterval); // path B T1 does not touch the interval
    expect(t.state.behaviors[0]!.state).toBe(stateBefore);
  });

  it('a fresh init (not carried) would differ: guards the test above', () => {
    const w = world({ behaviors: fakeRegistry() });
    exec(w, { type: 'placeTower', towerType: 'pulse-turret', x: SPOT.x, y: SPOT.y });
    run(w, 100);
    expect(JSON.stringify(w.getTower(1)!.state.behaviors[0]!.state)).not.toBe(
      JSON.stringify(fakeProjectile.init({} as never, {} as never)),
    );
  });
});

describe('targetRequired', () => {
  const pointAbilityWorld = (): World => {
    const t = abilityTower();
    t.id = 'point-turret';
    t.base.abilities![0]!.targeting = 'point';
    return createWorld(
      {
        content: content((raw) => raw.towers!.push(t)),
        mapId: 'example-outpost',
        difficultyId: 'medium',
        allowMissingBehaviors: true,
      },
      1,
    );
  };

  it('a point-targeted ability needs finite x and y', () => {
    const w = pointAbilityWorld();
    expect(
      exec(w, { type: 'placeTower', towerType: 'point-turret', x: SPOT.x, y: SPOT.y }).ok,
    ).toBe(true);
    const use = (x?: number, y?: number): Command => ({
      type: 'useAbility',
      towerId: 1,
      abilityId: 'payday',
      x,
      y,
    });
    expect(w.check(use())).toMatchObject({ ok: false, reason: 'targetRequired' });
    expect(w.check(use(100))).toMatchObject({ ok: false, reason: 'targetRequired' });
    expect(w.check(use(100, Number.NaN))).toMatchObject({ ok: false, reason: 'targetRequired' });
    expect(w.check(use(Infinity, 5))).toMatchObject({ ok: false, reason: 'targetRequired' });
    expect(w.check(use(100, 200))).toMatchObject({ ok: true });
  });

  it('an untargeted ability needs no x/y', () => {
    const w = createWorld(
      {
        content: content((raw) => raw.towers!.push(abilityTower())),
        mapId: 'example-outpost',
        difficultyId: 'medium',
        allowMissingBehaviors: true,
      },
      1,
    );
    exec(w, { type: 'placeTower', towerType: 'cash-turret', x: SPOT.x, y: SPOT.y });
    expect(w.check({ type: 'useAbility', towerId: 1, abilityId: 'payday' })).toMatchObject({
      ok: true,
    });
  });
});

describe('command rejection reasons', () => {
  const place = (x: number = SPOT.x, y: number = SPOT.y): Command => ({
    type: 'placeTower',
    towerType: 'pulse-turret',
    x,
    y,
  });

  interface Case {
    name: string;
    cmd: Command;
    reason: string;
    cfg?: Partial<WorldConfig>;
    /** Runs before the command. Default: place one tower (id 1) at SPOT. */
    setup?: (w: World) => void;
  }
  const noSetup = (): void => {};
  const cases: Case[] = [
    {
      name: 'unknown tower',
      cmd: { type: 'placeTower', towerType: 'nope', x: 300, y: 300 },
      reason: 'unknownTower',
    },
    { name: 'on the path', cmd: place(300, 450), reason: 'invalidPlacement' },
    { name: 'out of bounds', cmd: place(5, 5), reason: 'invalidPlacement' },
    { name: 'in a blocked zone', cmd: place(1000, 600), reason: 'invalidPlacement' },
    { name: 'in a pad-only zone', cmd: place(175, 675), reason: 'invalidPlacement' },
    { name: 'overlapping a tower', cmd: place(SPOT.x + 10, SPOT.y), reason: 'invalidPlacement' },
    {
      name: 'not enough cash',
      cmd: place(),
      reason: 'insufficientCash',
      setup: (w) => void (internals(w).state.cash = 10),
    },
    {
      name: 'player level too low',
      cmd: place(),
      reason: 'towerLocked',
      cfg: { unlocks: { playerLevel: 0 } },
      setup: noSetup,
    },
    {
      name: 'not in the allowed arsenal',
      cmd: place(),
      reason: 'towerLocked',
      cfg: { rules: { allowedTowers: ['other'] } },
      setup: noSetup,
    },
    {
      name: 'banned category',
      cmd: place(),
      reason: 'towerLocked',
      cfg: { rules: { bannedCategories: ['attack'] } },
      setup: noSetup,
    },
    {
      name: 'upgrading a missing tower',
      cmd: { type: 'upgradeTower', towerId: 99, path: 0 },
      reason: 'towerNotFound',
    },
    {
      name: 'selling disabled (Austerity)',
      cmd: { type: 'sellTower', towerId: 1 },
      reason: 'sellingDisabled',
      cfg: { rules: { sellingDisabled: true } },
    },
    {
      name: 'bad targeting mode',
      cmd: { type: 'setTargeting', towerId: 1, mode: 'sideways' as never },
      reason: 'invalidTargetingMode',
    },
    {
      name: 'unknown ability',
      cmd: { type: 'useAbility', towerId: 1, abilityId: 'nope' },
      reason: 'abilityNotFound',
    },
    { name: 'bad speed', cmd: { type: 'setSpeed', speed: 7 }, reason: 'invalidSpeed' },
    {
      name: 'disabling forced auto-start',
      cmd: { type: 'setAutoStart', enabled: false },
      reason: 'forcedByRules',
      cfg: { rules: { forceAutoStart: true } },
    },
    {
      name: 'unknown support drop',
      cmd: { type: 'useSupportDrop', dropId: 'cash-crate' },
      reason: 'supportDropUnavailable',
    },
    {
      name: 'unknown hero (P3-02: heroes run; p3-02-heroes.test.ts)',
      cmd: { type: 'placeHero', heroType: 'rook', x: 300, y: 300 },
      reason: 'unknownTower',
    },
    { name: 'garbage', cmd: { type: 'explode' } as unknown as Command, reason: 'invalidCommand' },
  ];

  it.each(cases)('$name → $reason', ({ cmd, reason, cfg, setup }) => {
    const w = world(cfg ?? {});
    if (setup) setup(w);
    else expect(exec(w, place()).ok).toBe(true);
    expect(w.check(cmd)).toMatchObject({ ok: false, reason });
    expect(exec(w, cmd)).toEqual({ ok: false, reason });
  });

  it('invalidPlacement carries a detail for the ghost', () => {
    const w = world();
    expect(w.check(place(300, 450))).toEqual({
      ok: false,
      reason: 'invalidPlacement',
      detail: 'onPath',
    });
    expect(w.check(place(1000, 600))).toEqual({
      ok: false,
      reason: 'invalidPlacement',
      detail: 'blocked',
    });
    expect(w.check(place(175, 675))).toEqual({
      ok: false,
      reason: 'invalidPlacement',
      detail: 'padOnly',
    });
    expect(w.check(place(5, 5))).toEqual({
      ok: false,
      reason: 'invalidPlacement',
      detail: 'outOfBounds',
    });
  });

  it('pathCapped and maxTier come from the 2×4 rule', () => {
    const w = world();
    exec(w, place());
    internals(w).state.cash = 1_000_000;
    for (let i = 0; i < 4; i++)
      expect(exec(w, { type: 'upgradeTower', towerId: 1, path: 0 }).ok).toBe(true);
    expect(exec(w, { type: 'upgradeTower', towerId: 1, path: 0 }).reason).toBe('maxTier');
    expect(exec(w, { type: 'upgradeTower', towerId: 1, path: 1 }).ok).toBe(true);
    expect(exec(w, { type: 'upgradeTower', towerId: 1, path: 1 }).ok).toBe(true);
    expect(exec(w, { type: 'upgradeTower', towerId: 1, path: 1 }).reason).toBe('pathCapped');
    expect(w.getTower(1)!.state.tiers).toEqual([4, 2]);
  });

  it('upgradeLocked when tower XP is below xpRequired (unless unlockAll)', () => {
    const w = world({ unlocks: { towerXp: { 'pulse-turret': 299 } } });
    exec(w, place());
    internals(w).state.cash = 1_000_000;
    exec(w, { type: 'upgradeTower', towerId: 1, path: 0 });
    exec(w, { type: 'upgradeTower', towerId: 1, path: 0 });
    expect(exec(w, { type: 'upgradeTower', towerId: 1, path: 0 }).reason).toBe('upgradeLocked');
    const all = world({ unlocks: { unlockAll: true } });
    exec(all, place());
    internals(all).state.cash = 1_000_000;
    for (let i = 0; i < 3; i++)
      expect(exec(all, { type: 'upgradeTower', towerId: 1, path: 0 }).ok).toBe(true);
  });

  it('upgrade with too little cash → insufficientCash', () => {
    const w = world();
    exec(w, place());
    internals(w).state.cash = 0;
    expect(exec(w, { type: 'upgradeTower', towerId: 1, path: 0 }).reason).toBe('insufficientCash');
  });

  it('roundInProgress and noMoreRounds', () => {
    const w = world();
    exec(w, { type: 'startRound' });
    expect(exec(w, { type: 'startRound' }).reason).toBe('roundInProgress');
    internals(w).state.phase = 'build';
    internals(w).state.round = 3;
    expect(exec(w, { type: 'startRound' }).reason).toBe('noMoreRounds');
  });

  it('abilities: trackHazard needs a point on the track; cooldowns tick only during rounds', () => {
    const w = world();
    exec(w, place());
    internals(w).state.cash = 1_000_000;
    for (let i = 0; i < 4; i++) exec(w, { type: 'upgradeTower', towerId: 1, path: 0 });
    // Storm Gatling (`buffTowers`) works since P2-01; `trackHazard` since P3-02 (every effect
    // kind runs now; an off-track point is `invalidPlacement`, tests/sim/p3-02-drops.test.ts).
    expect(exec(w, { type: 'useAbility', towerId: 1, abilityId: 'storm' }).ok).toBe(true);
    const hz = content((raw) => {
      const t = abilityTower();
      t.id = 'hazard-turret';
      t.base.abilities![0]!.targeting = 'point';
      t.base.abilities![0]!.effects = [
        { effect: 'trackHazard', pops: 5, damage: { amount: 1, type: 'kinetic' }, visualKey: 'hz' },
      ];
      raw.towers!.push(t);
    });
    const h = createWorld(
      {
        content: hz,
        mapId: 'example-outpost',
        difficultyId: 'medium',
        allowMissingBehaviors: true,
      },
      1,
    );
    exec(h, { type: 'placeTower', towerType: 'hazard-turret', x: SPOT.x, y: SPOT.y });
    expect(
      exec(h, { type: 'useAbility', towerId: 1, abilityId: 'payday', x: 10, y: 10 }).reason,
    ).toBe('invalidPlacement');
    expect(
      exec(h, { type: 'useAbility', towerId: 1, abilityId: 'payday', x: 300, y: 450 }).ok,
    ).toBe(true);

    const c = content((raw) => raw.towers!.push(abilityTower()));
    const a = createWorld(
      { content: c, mapId: 'example-outpost', difficultyId: 'medium', allowMissingBehaviors: true },
      1,
    );
    exec(a, { type: 'placeTower', towerType: 'cash-turret', x: SPOT.x, y: SPOT.y });
    const cash = a.state.cash;
    expect(exec(a, { type: 'useAbility', towerId: 1, abilityId: 'payday' }).ok).toBe(true);
    expect(a.state.cash).toBe(cash + 50);
    expect(exec(a, { type: 'useAbility', towerId: 1, abilityId: 'payday' }).reason).toBe(
      'abilityOnCooldown',
    );
    run(a, 20 * TICK_RATE); // build phase: cooldown frozen
    expect(a.getTower(1)!.state.abilityCooldowns[0]).toBe(10);
    exec(a, { type: 'startRound' });
    run(a, 10 * TICK_RATE + 1);
    expect(exec(a, { type: 'useAbility', towerId: 1, abilityId: 'payday' }).ok).toBe(true);
  });

  it('support drops respect inventory, per-match max and challenge rules', () => {
    const c = content((raw) => {
      raw.supportDrops = [
        {
          id: 'cash-crate',
          name: 'Cash Crate',
          description: '+$500',
          shardCost: 10,
          maxPerMatch: 1,
          allowedInChallenges: false,
          iconKey: 'drop-cash',
          effects: [{ effect: 'grantCash', amount: 500 }],
        },
      ];
    });
    const base = {
      content: c,
      mapId: 'example-outpost',
      difficultyId: 'medium',
      allowMissingBehaviors: true,
    } as const;
    const none = createWorld(base, 1);
    expect(exec(none, { type: 'useSupportDrop', dropId: 'cash-crate' }).reason).toBe(
      'supportDropUnavailable',
    );
    const owned = createWorld({ ...base, supportDropInventory: { 'cash-crate': 3 } }, 1);
    expect(exec(owned, { type: 'useSupportDrop', dropId: 'cash-crate' }).ok).toBe(true);
    expect(owned.state.cash).toBe(1150);
    expect(exec(owned, { type: 'useSupportDrop', dropId: 'cash-crate' }).reason).toBe(
      'supportDropUnavailable',
    );
    const challenge = createWorld(
      { ...base, mode: 'challenge', supportDropInventory: { 'cash-crate': 3 } },
      1,
    );
    expect(exec(challenge, { type: 'useSupportDrop', dropId: 'cash-crate' }).reason).toBe(
      'supportDropUnavailable',
    );
  });

  it('enqueue copies the command (later mutation by the UI has no effect)', () => {
    const w = world();
    const cmd = {
      type: 'placeTower',
      towerType: 'pulse-turret',
      x: SPOT.x,
      y: SPOT.y,
    } as Command & { x: number };
    w.enqueue(cmd);
    cmd.x = 300 - 300; // would be out of bounds
    w.tick();
    expect(w.towerList()).toHaveLength(1);
  });

  it('Restricted Arsenal picks towers deterministically from the seed', () => {
    const cfg = { rules: { randomTowerCount: 1 } };
    expect(world(cfg, 5).state.allowedTowers).toEqual(world(cfg, 5).state.allowedTowers);
    expect(copy(world(cfg, 5).state.allowedTowers)).toHaveLength(1);
  });
});
