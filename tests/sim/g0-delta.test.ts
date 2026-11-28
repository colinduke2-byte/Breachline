/**
 * G0 delta-1 carry-over (docs/reviews/G0-delta-1.md): D1 damage/pierce buffs at the ctx boundary,
 * D2 prefix-based same-path discard, D3 rate-factor timers + clamps + total-order tie-break,
 * D4 ctx.inRound / idle clamp / declared signals, D6 private RNG.
 */
import { describe, expect, it } from 'vitest';
import { resolveLoadout } from '@data/patch';
import {
  BuffSchema,
  TowerDefSchema,
  type GameContentInput,
  type TowerDefInput,
} from '@data/schemas';
import { validateAll } from '@data/validate';
import { BehaviorRegistry } from '@sim/behaviors/registry';
import { createDefaultRegistry } from '@sim/behaviors';
import type { BehaviorModule, BehaviorState } from '@sim/behaviors/types';
import { combineBuffs, neutralBuffs, rateFactor, type ActiveBuff } from '@sim/buffs';
import { MAX_RATE_FACTOR } from '@sim/constants';
import { Rng } from '@sim/rng';
import { internals } from '@sim/testing';
import { createWorld } from '@sim/world';
import { arena, collect, gun, placeAt, spawn, towerDef } from './combat-helpers';
import { content, copy, exec, proj, rawContent, run } from './helpers';

describe('D1: the world applies damage and pierce buffs at the ctx boundary', () => {
  it('fireProjectile samples damage/pierce buffs at FIRE time and stores them on the projectile', () => {
    const w = arena();
    const t = placeAt(w, 'pulse-turret', 400, 380);
    const b = internals(w).buffs(t);
    b.damageMul = 3;
    b.pierceAdd = 2;
    spawn(w, 'dummy', 400);
    w.tick();
    const p = internals(w).projectiles;
    expect(p.count).toBe(1);
    expect([p.damage[0], p.pierce[0]]).toEqual([3, 3]);
    b.damageMul = 1; // a buff ending mid-flight does not change shots already fired
    w.tick();
    expect(p.damage[0]).toBe(3);
  });

  it('a 3× damage buff makes one pulse shot pop a whole striker', () => {
    const w = arena();
    const t = placeAt(w, 'pulse-turret', 400, 380);
    internals(w).buffs(t).damageMul = 3;
    spawn(w, 'striker', 400);
    const fired = collect(w, 'projectileFired');
    run(w, 10);
    expect(fired.length).toBe(1);
    expect(w.units.count).toBe(0);
    expect(w.getTower(t)!.state.pops).toBe(3);
  });

  it('splash damage and pierce are buffed at fire time too', () => {
    const w = arena();
    const t = placeAt(w, 'flak-example', 400, 380);
    internals(w).state.cash = 1e6;
    exec(w, { type: 'upgradeTower', towerId: t, path: 0 });
    const b = internals(w).buffs(t);
    b.damageAdd = 1;
    b.pierceMul = 2;
    spawn(w, 'dummy', 400);
    w.tick();
    const p = internals(w).projectiles;
    const i = Array.from({ length: p.count }, (_, k) => k).find(
      (k) => w.projectileVisualKeys[p.visual[k]!] === 'proj-flak',
    )!;
    expect([p.damage[i], p.pierce[i], p.splashDamage[i], p.splashPierce[i]]).toEqual([2, 2, 2, 8]);
  });

  it('damageUnit applies the buffs, then `scale` multiplies on top', () => {
    let armed = false;
    let popped = -1;
    const m: BehaviorModule<'projectile', BehaviorState> = {
      kind: 'projectile',
      init: () => ({}),
      update(def, _s, self, ctx) {
        if (!armed) return;
        armed = false;
        const t = ctx.findTarget(self, self.x, self.y, 500, 'first', null);
        popped = ctx.damageUnit(self, t, def.projectile.damage, 1.5);
      },
    };
    const w = arena(undefined, { behaviors: new BehaviorRegistry().register(m) });
    spawn(w, 'striker', 400);
    const t = placeAt(w, 'pulse-turret', 400, 380);
    internals(w).buffs(t).damageAdd = 1;
    armed = true;
    w.tick();
    expect(popped).toBe(3); // (1 + 1) × 1.5 = 3 layers
    expect(w.units.count).toBe(0);
  });
});

describe('D2: prefix-based same-path discard', () => {
  const pulseWith = (edit: (t: TowerDefInput) => void) => {
    const t = copy(towerDef(rawContent(), 'pulse-turret'));
    edit(t);
    return TowerDefSchema.parse(t);
  };

  it('re-adding behavior X discards the same path`s earlier ops under behaviors.X (no x0.8 x0.5 on the restated interval)', () => {
    const def = pulseWith((t) => {
      const main = copy(proj(t.base.behaviors![0]));
      main.interval = 0.1;
      t.paths[0].tiers[3].patch = { removeBehavior: ['main'], addBehavior: [main] };
    });
    expect(proj(resolveLoadout(def, [4, 0]).behaviors[0]).interval).toBe(0.1);
    // the other path still stacks on top of the restated behavior
    const b2 = proj(resolveLoadout(def, [4, 2]).behaviors[0]).projectile;
    expect(b2.pierce).toBe(2);
    expect(b2.damage.bypassImmunity).toEqual(['kinetic']);
    // and tiers below the swap are untouched
    expect(proj(resolveLoadout(def, [3, 0]).behaviors[0]).interval).toBeCloseTo(
      0.8 * 0.8 * 0.5,
      12,
    );
  });

  it('a set of an ancestor object discards the same path`s earlier ops beneath it', () => {
    const raw = rawContent();
    const pattern = towerDef(raw, 'pattern-turret');
    pattern.paths[0].tiers[3].patch = {
      set: { 'behaviors.main.projectile.damage': { amount: 5, type: 'energy' } },
    };
    pattern.paths[1].tiers[0].patch.add = { 'behaviors.main.projectile.damage.amount': 1 };
    const def = TowerDefSchema.parse(pattern);
    expect(proj(resolveLoadout(def, [4, 0]).behaviors[0]).projectile.damage).toMatchObject({
      amount: 5,
      type: 'energy',
    });
    expect(proj(resolveLoadout(def, [4, 1]).behaviors[0]).projectile.damage.amount).toBe(6); // other path on top
    expect(proj(resolveLoadout(def, [3, 1]).behaviors[0]).projectile.damage.amount).toBe(3); // A1 + B1 below the set
    const r = validateAll({ ...raw, towers: [pattern] } as GameContentInput, { partial: true });
    expect(r.errors).toEqual([]);
  });

  it('later tiers of the same path stack on top of the set again', () => {
    const def = TowerDefSchema.parse(towerDef(rawContent(), 'pattern-turret'));
    // A3 sets splash (object); B2 adds splash.radius (other path, optional) → 50 at [3,2]
    expect(proj(resolveLoadout(def, [3, 2]).behaviors[0]).projectile.splash!.radius).toBe(50);
  });
});

describe('D3: rate buffs scale elapsed time; clamps; total-order tie-break', () => {
  it('rateFactor is clamped to [0, MAX_RATE_FACTOR]', () => {
    const b = neutralBuffs();
    b.rateAdd = -3;
    expect(rateFactor(b)).toBe(0);
    b.rateAdd = 0;
    b.rateMul = 1e9;
    expect(rateFactor(b)).toBe(MAX_RATE_FACTOR);
  });

  it('a single buff may not make rate non-positive (schema)', () => {
    const base = { stackKey: 'k' };
    expect(BuffSchema.safeParse({ ...base, mul: { rate: 0 } }).success).toBe(false);
    expect(BuffSchema.safeParse({ ...base, add: { rate: -1 } }).success).toBe(false);
    expect(BuffSchema.safeParse({ ...base, add: { rate: -0.5 } }).success).toBe(true);
    expect(BuffSchema.safeParse({ ...base, mul: { rate: 0.5, range: 0 } }).success).toBe(true);
  });

  it('same stackKey, priority and source: exactly one applies, the earliest in the list', () => {
    const mk = (rate: number): ActiveBuff => ({
      sourceId: -1,
      buff: BuffSchema.parse({ stackKey: 'research', mul: { rate } }),
    });
    expect(combineBuffs([mk(2), mk(3)], neutralBuffs()).rateMul).toBe(2);
    expect(combineBuffs([mk(3), mk(2)], neutralBuffs()).rateMul).toBe(3);
  });

  const shots = (setup: (w: ReturnType<typeof arena>, t: number) => void, ticks: number) => {
    const w = arena();
    spawn(w, 'dummy', 400);
    const t = placeAt(w, 'pulse-turret', 400, 380);
    const fired = collect(w, 'projectileFired');
    setup(w, t);
    run(w, ticks);
    return { w, t, n: fired.length };
  };

  it('rate ×2 doubles the fire rate; factor 0 stops the timer and state stays finite', () => {
    const base = shots(() => {}, 480).n; // 8 s at 0.8 s
    const fast = shots((w, t) => (internals(w).buffs(t).rateMul = 2), 480).n;
    expect(base).toBe(10);
    expect(fast).toBe(20);
    const stopped = shots((w, t) => (internals(w).buffs(t).rateAdd = -1), 480);
    expect(stopped.n).toBe(0);
    const json = JSON.stringify(stopped.w.snapshot());
    expect(json).not.toContain('"cooldown":null');
    // fired on placement (0 - dt, then + 0.8), then frozen
    expect(stopped.w.getTower(stopped.t)!.state.behaviors[0]!.state.cooldown).toBeCloseTo(
      0.8 - 1 / 60,
      12,
    );
  });

  it('a rate buff acts on the CURRENT reload at once (not only after it)', () => {
    const { w, t } = shots(() => {}, 0); // fired once on placement; 0.8 s reload pending
    const fired = collect(w, 'projectileFired');
    internals(w).buffs(t).rateMul = 4;
    run(w, 12); // 0.8 / 4 = 0.2 s
    expect(fired.length).toBe(1);
  });
});

describe('D4: phase awareness, no banked shots, declared signals', () => {
  it('ctx.inRound is false in the build phase and true during a round', () => {
    const seen: boolean[] = [];
    const m: BehaviorModule<'projectile', BehaviorState> = {
      kind: 'projectile',
      init: () => ({}),
      update: (_d, _s, _self, ctx) => void seen.push(ctx.inRound),
    };
    const w = arena(undefined, { behaviors: new BehaviorRegistry().register(m) });
    placeAt(w, 'pulse-turret', 400, 380);
    exec(w, { type: 'startRound' });
    expect(seen).toEqual([false, true]);
  });

  it('an idle tower clamps its cooldown at 0: no burst when a target finally appears', () => {
    const w = arena();
    const t = placeAt(w, 'pulse-turret', 400, 380);
    run(w, 600);
    expect(w.getTower(t)!.state.behaviors[0]!.state.cooldown).toBe(0);
    const fired = collect(w, 'projectileFired');
    spawn(w, 'dummy', 400);
    run(w, 47);
    expect(fired.length).toBe(1);
    run(w, 1);
    expect(fired.length).toBe(2); // the next one exactly 0.8 s later
  });

  const signalModule = (signals?: string[]): BehaviorModule<'projectile', BehaviorState> => {
    const m: BehaviorModule<'projectile', BehaviorState> = {
      kind: 'projectile',
      init: () => ({ got: 0 }),
      onSignal: (_d, s) => void (s.got = (s.got as number) + 1),
    };
    if (signals) (m as { signals: readonly string[] }).signals = signals;
    return m;
  };

  it('collectTower needs a behavior that DECLARES SIGNAL_COLLECT (a bare onSignal hook is not enough)', () => {
    const undeclared = arena(undefined, {
      behaviors: new BehaviorRegistry().register(signalModule()),
    });
    placeAt(undeclared, 'pulse-turret', 400, 380);
    expect(exec(undeclared, { type: 'collectTower', towerId: 1 }).reason).toBe('notInteractive');
    const other = arena(undefined, {
      behaviors: new BehaviorRegistry().register(signalModule(['fill-ramp'])),
    });
    placeAt(other, 'pulse-turret', 400, 380);
    expect(exec(other, { type: 'collectTower', towerId: 1 }).reason).toBe('notInteractive');
    const declared = arena(undefined, {
      behaviors: new BehaviorRegistry().register(signalModule(['collect'])),
    });
    placeAt(declared, 'pulse-turret', 400, 380);
    expect(exec(declared, { type: 'collectTower', towerId: 1 }).ok).toBe(true);
    expect(declared.getTower(1)!.state.behaviors[0]!.state.got).toBe(1);
  });

  it('createWorld rejects a signalBehavior effect whose target module does not declare the signal', () => {
    const lance = (raw: GameContentInput) => {
      const t = gun('lance');
      t.base.abilities = [
        {
          id: 'solar',
          name: 'Solar',
          description: 'Fills the ramp.',
          cooldown: 30,
          iconKey: 'i',
          effects: [{ effect: 'signalBehavior', behaviorId: 'main', signal: 'fill-ramp' }],
        },
      ];
      raw.towers!.push(t);
    };
    const cfg = (mods: BehaviorRegistry) => ({
      content: content(lance),
      mapId: 'example-outpost',
      difficultyId: 'medium',
      behaviors: mods,
    });
    expect(() =>
      createWorld(cfg(new BehaviorRegistry().register(signalModule(['collect']))), 1),
    ).toThrow(/signal not declared.*"fill-ramp" to "main"/);
    expect(() =>
      createWorld(cfg(new BehaviorRegistry().register(signalModule(['fill-ramp']))), 1),
    ).not.toThrow();
  });
});

describe('D6: World.rng is private', () => {
  it('is not a property of the world; behaviors still get it through ctx', () => {
    const w = createWorld(
      { content: content(), mapId: 'example-outpost', difficultyId: 'medium' },
      1,
    );
    expect('rng' in w).toBe(false);
    expect(Object.values(w).some((v) => v instanceof Rng)).toBe(false);
    // @ts-expect-error: no public rng
    expect(w.rng).toBeUndefined();
    void createDefaultRegistry;
  });
});
