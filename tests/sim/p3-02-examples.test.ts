/**
 * P3-02 examples + perf: the Phase 3 example bundle validates; every level of both example
 * heroes builds and runs with the default registry; and a perf run (1,500 units crossing three
 * track hazards, a support hero with auras, freeze fields emitting `statusApplied`) shows no pool
 * growth after warm-up.
 */
import { describe, expect, it } from 'vitest';
import { exampleContentP3 } from '@data/examples';
import { validateAll } from '@data/validate';
import { internals } from '@sim/testing';
import { copy, exec, run } from './helpers';
import { testTower } from './p2-01-helpers';
import { DAMAGE, SUPPORT, p3World, placeHero } from './p3-02-helpers';

describe('P3-02 examples', () => {
  it('the Phase 3 example bundle validates', () => {
    const r = validateAll(copy(exampleContentP3), { partial: true });
    expect(r.errors).toEqual([]);
    expect(r.content!.heroes.map((h) => h.levels.length)).toEqual([9, 9]);
    expect(r.content!.supportDrops.map((d) => d.maxPerMatch)).toEqual([3, 3, 3, 3]);
    expect(r.content!.challenges).toHaveLength(5);
  });

  it('validateAll rejects non-ascending hero XP, a bad defaultTargeting and id clashes', () => {
    const raw = copy(exampleContentP3);
    const h = raw.heroes![0]!;
    h.levels![1]!.xp = h.levels![0]!.xp;
    h.targetingModes = ['first'];
    h.defaultTargeting = 'close';
    raw.heroes![1]!.id = 'pulse-turret';
    const errs = validateAll(raw, { partial: true }).errors.join('\n');
    expect(errs).toMatch(/xp must be > 0 and ascending/);
    expect(errs).toMatch(/defaultTargeting "close"/);
    expect(errs).toMatch(/id is also a tower id/);
  });

  it.each([SUPPORT, DAMAGE])('%s: every level runs with the default registry', (hero) => {
    const w = p3World({ rules: { infiniteCash: true } });
    const id = placeHero(w, hero);
    for (let i = 0; i < 5; i++) internals(w).spawn('drone', 300 + i * 20, []);
    exec(w, { type: 'startRound' });
    for (let lvl = 1; lvl <= 10; lvl++) {
      expect(w.getTower(id)!.state.hero!.level).toBe(lvl);
      run(w, 30);
      for (const a of w.getTower(id)!.loadout.abilities) {
        const pt = a.targeting === 'point' ? { x: 400, y: 450 } : {};
        expect(
          w.check({ type: 'useAbility', towerId: id, abilityId: a.id, ...pt }).ok ||
            w.getTower(id)!.state.abilityCooldowns.some((c) => c > 0),
        ).toBe(true);
        exec(w, { type: 'useAbility', towerId: id, abilityId: a.id, ...pt });
      }
      if (lvl < 10) expect(exec(w, { type: 'buyHeroXp', towerId: id }).ok).toBe(true);
    }
  });
});

describe('P3-02 perf', () => {
  it('1,500 units over 3 hazards + a hero + freeze fields: no pool growth', () => {
    const w = p3World(
      {
        rules: { infiniteCash: true, infiniteLives: true },
        supportDropInventory: { 'spike-strip': 3 },
      },
      (raw) => {
        const fx = raw.supportDrops!.find((d) => d.id === 'spike-strip')!.effects[0]!;
        if (fx.effect === 'trackHazard') fx.pops = 1_000_000;
        raw.roundSets![0]!.rounds[0] = {
          round: 1,
          groups: [{ unit: 'dummy', count: 1, spacing: 0, delay: 3600 }],
        };
        raw.towers!.push(
          testTower(
            'freezer',
            [
              {
                kind: 'burst',
                id: 'main',
                interval: 0.5,
                range: 120,
                status: { status: 'freeze', duration: 0.2 },
                visualKey: 'fx',
              },
            ],
            { targets: 'ground' },
          ),
        );
      },
      42,
    );
    placeHero(w, SUPPORT, 640, 350);
    for (let i = 0; i < 6; i++)
      exec(w, {
        type: 'placeTower',
        towerType: i % 2 ? 'freezer' : 'pulse-turret',
        x: 120 + i * 200,
        y: 550,
      });
    for (const x of [300, 600, 900])
      exec(w, { type: 'useSupportDrop', dropId: 'spike-strip', x, y: 450 });
    exec(w, { type: 'startRound' });
    for (let i = 0; i < 1500; i++) internals(w).spawn('dummy', (i * 800) / 1500);
    // warm-up long enough for the event pools to reach their high-water mark (freeze pulses
    // every 0.5 s re-apply in waves); after that nothing may grow
    for (let t = 0; t < 1200; t++) w.tick();
    const inn = internals(w);
    const sizes = () => ({
      units: inn.units.capacity,
      events: w.events.pooled,
      hazards: w.state.hazards.length,
      near: (w as unknown as { near: Int32Array }).near.length,
    });
    const before = sizes();
    let applied = 0;
    const off = w.events.on('statusApplied', () => applied++);
    const N = 600;
    const t0 = performance.now();
    for (let t = 0; t < N; t++) w.tick();
    const ms = (performance.now() - t0) / N;
    off();
    console.log(
      `[perf p3-02] ${ms.toFixed(3)} ms/tick | units ${w.units.count} | hazards 3 | ` +
        `statusApplied ${(applied / N).toFixed(1)}/tick`,
    );
    expect(w.units.count).toBe(1500);
    expect(w.state.phase).toBe('round');
    expect(applied).toBeGreaterThan(0);
    expect(sizes()).toEqual(before);
    expect(ms).toBeLessThan(10);
  });
});
