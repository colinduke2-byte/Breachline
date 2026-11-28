/**
 * P2-02 deliverables 4 and 5: multi-lane spawning (per unit / per group alternation, pinned
 * lanes, air routing, leak lane), freeplay scaling (HP, speed, pop income after r80) and the
 * seeded round generator + RBE budget helpers.
 */
import { describe, expect, it } from 'vitest';
import { exampleFreeplayRound } from '@data/examples';
import { createRoundGenerator, rbeBudget, roundRbe, countForBudget } from '@data/roundgen';
import { rules } from '@data/rules';
import { RoundDefSchema, type GameContentInput, type RoundDefInput } from '@data/schemas';
import { validateAll } from '@data/validate';
import { roundScaling, neutralScaling, groundLaneFor } from '@sim/rounds';
import { internals } from '@sim/testing';
import { createWorld, type World } from '@sim/world';
import { collect } from './combat-helpers';
import { content, copy, exec, rawContent, run } from './helpers';

function twinLanes(
  rounds: RoundDefInput[],
  alternation: 'unit' | 'group',
  mutate?: (c: GameContentInput) => void,
): World {
  const c = content((raw) => {
    const m = raw.maps!.find((x) => x.id === 'example-twin-lanes')!;
    m.laneAlternation = alternation;
    raw.roundSets![0]!.rounds = rounds;
    mutate?.(raw);
  });
  return createWorld({ content: c, mapId: 'example-twin-lanes', difficultyId: 'medium' }, 7);
}

const lanesOf = (w: World, ticks = 600) => {
  const spawned = collect(w, 'unitSpawned');
  exec(w, { type: 'startRound' });
  run(w, ticks);
  return spawned.filter((e) => e.parentId === -1).map((e) => e.lane);
};

describe('lanes', () => {
  it("'unit' alternation: every auto ground spawn takes the next ground lane", () => {
    const w = twinLanes(
      [{ round: 1, groups: [{ unit: 'spark', count: 5, spacing: 0.1 }] }],
      'unit',
    );
    // P4-04: the leading lane is (seed mod 2 + round - 1 + group) mod 2; seed 7 → ground-1 leads
    expect(lanesOf(w)).toEqual(['ground-1', 'ground-0', 'ground-1', 'ground-0', 'ground-1']);
  });

  it("'group' alternation: a group keeps one lane; groups alternate and the pattern shifts per round", () => {
    const groups = [
      { unit: 'spark', count: 3, spacing: 0.1 },
      { unit: 'spark', count: 2, spacing: 0.1, delay: 1 },
    ];
    const w = twinLanes(
      [
        { round: 1, groups },
        { round: 2, groups },
      ],
      'group',
    );
    expect(lanesOf(w)).toEqual(['ground-0', 'ground-0', 'ground-0', 'ground-1', 'ground-1']);
    run(w, 60 * 60); // round 1 leaks out and ends
    expect(w.state.phase).toBe('build');
    expect(lanesOf(w)).toEqual(['ground-1', 'ground-1', 'ground-1', 'ground-0', 'ground-0']);
  });

  it('pinned lanes are honoured (modulo the ground lane count); flyers take the air lane', () => {
    const w = twinLanes(
      [
        {
          round: 1,
          groups: [
            { unit: 'spark', count: 2, spacing: 0.1, lane: 'ground-1' },
            { unit: 'spark', count: 1, spacing: 0.1, delay: 0.5, lane: 'ground-0' },
            { unit: 'drone', count: 2, spacing: 0.1, delay: 1, modifiers: ['flying'] },
          ],
        },
      ],
      'unit',
    );
    expect(lanesOf(w)).toEqual(['ground-1', 'ground-1', 'ground-0', 'air', 'air']);
    // a one-lane map: ground-1 wraps to ground-0
    expect(groundLaneFor('ground-1', [0], 'unit', 1, 0, 0)).toBe(0);
    expect(groundLaneFor('auto', [0, 2], 'group', 3, 1, 0)).toBe(2); // (3 - 1 + 1) mod 2 = 1
  });

  it('pinned lanes do not advance the unit cursor', () => {
    const w = twinLanes(
      [
        {
          round: 1,
          groups: [
            { unit: 'spark', count: 1, spacing: 0, lane: 'ground-1' },
            { unit: 'spark', count: 2, spacing: 0.1, delay: 0.5 },
          ],
        },
      ],
      'unit',
    );
    expect(lanesOf(w)).toEqual(['ground-1', 'ground-0', 'ground-1']);
  });

  it('leaks carry the lane they used and that lane exit', () => {
    const w = twinLanes(
      [{ round: 1, groups: [{ unit: 'racer-x', count: 2, spacing: 0.2 }] }],
      'unit',
      (raw) =>
        raw.units!.push({
          id: 'racer-x',
          name: 'Racer X',
          layerColor: '#ffee00',
          speed: 8,
          size: 10,
          visualKey: 'u',
        }),
    );
    const leaks = collect(w, 'unitLeaked');
    exec(w, { type: 'startRound' });
    run(w, 600);
    expect(leaks.map((l) => [l.lane, l.x, l.y])).toEqual([
      ['ground-1', 1280, 450], // P4-04: seed 7 → ground-1 leads
      ['ground-0', 1280, 450],
    ]);
  });

  it('the example two-lane map and modifier rounds validate', () => {
    expect(validateAll(rawContent(), { partial: true }).errors).toEqual([]);
  });
});

describe('freeplay scaling', () => {
  it('roundScaling: neutral up to the final round and outside freeplay', () => {
    const out = neutralScaling(rules);
    expect(roundScaling(rules, 60, 60, true, out)).toEqual({ hpMul: 1, speedMul: 1, popCash: 1 });
    expect(roundScaling(rules, 70, 60, false, out)).toEqual({ hpMul: 1, speedMul: 1, popCash: 1 });
    const r = roundScaling(rules, 70, 60, true, out);
    expect(r.hpMul).toBeCloseTo(1 + 10 * rules.freeplay.hpScalePerRound, 12);
    expect(r.speedMul).toBeCloseTo(1 + 10 * rules.freeplay.speedScalePerRound, 12);
    expect(r.popCash).toBe(1);
    // halved pop income only after round 80
    expect(roundScaling(rules, 80, 60, true, out).popCash).toBe(1);
    expect(roundScaling(rules, 81, 60, true, out).popCash).toBe(rules.freeplay.popIncomeMul);
  });

  function freeplayWorld(round: number): World {
    const c = content((raw) => {
      raw.roundSets![0]!.rounds = Array.from({ length: 3 }, (_, i) => ({
        round: i + 1,
        groups: [{ unit: 'striker', count: 1, spacing: 0, delay: 3600 }],
      }));
    });
    const w = createWorld(
      {
        content: c,
        mapId: 'example-outpost',
        difficultyId: 'medium',
        roundGenerator: createRoundGenerator(c.units),
      },
      3,
    );
    // jump to a won game at `round - 1` and continue into freeplay
    const s = internals(w).state;
    s.round = round - 1;
    s.phase = 'won';
    exec(w, { type: 'continueFreeplay' });
    return w;
  }

  // G2a F3 (re-pinned): 1-HP layers never scale (was ceil(1.6) = 2, a doubling cliff at the
  // first freeplay round), and half-dollar pop income is paid in whole dollars via the carry
  it('1-HP layers keep 1 HP, units move faster, and pops pay half cash in whole dollars', () => {
    const w = freeplayWorld(90); // medium final round 60: k = 30
    exec(w, { type: 'startRound' });
    expect(w.state.round).toBe(90);
    const k = 30;
    const id = internals(w).spawn('striker', 100);
    const i = w.units.indexOf(id);
    expect(w.units.maxHp[i]).toBe(1);
    const d0 = w.units.distance[i]!;
    w.tick();
    const v = (w.units.distance[w.units.indexOf(id)]! - d0) * 60;
    expect(v).toBeCloseTo(
      1.8 * rules.baseUnitSpeed * (1 + rules.freeplay.speedScalePerRound * k),
      6,
    );
    const pops = collect(w, 'layerPopped');
    const before = w.state.cash;
    const dmg = {
      amount: 1,
      type: 'kinetic' as const,
      bypassImmunity: [],
      vsBoss: 1,
      vsFlying: 1,
      ignoreFortified: false,
    };
    internals(w).hit(w.units.indexOf(id), dmg, 10, -1);
    w.tick();
    expect(pops.map((p) => p.cash)).toEqual([0, 1, 0]);
    expect(w.state.cash).toBe(before + 1);
    expect(w.state.popCarry).toBe(0.5);
    expect(Number.isInteger(w.state.cash)).toBe(true);
  });

  it('generated rounds are used past the authored set, and a restore regenerates them', () => {
    const w = freeplayWorld(81);
    const spawned = collect(w, 'unitSpawned');
    exec(w, { type: 'startRound' });
    run(w, 120);
    expect(spawned.length).toBeGreaterThan(0);
    const snap = JSON.parse(JSON.stringify(w.snapshot()));
    const b = freeplayWorld(81);
    b.restore(snap);
    run(w, 600);
    run(b, 600);
    expect(JSON.stringify(b.snapshot())).toBe(JSON.stringify(w.snapshot()));
  });
});

describe('round generator', () => {
  // the example roster plus two heavier bosses, so every late-round share has a unit that fills
  // it within maxCount (a roster with gaps under-fills, see the roundgen header)
  const units = content((raw) =>
    raw.units!.push(
      {
        id: 'cruiser',
        name: 'Cruiser',
        layerColor: '#303030',
        speed: 0.3,
        size: 26,
        hp: 300,
        boss: true,
        fortifiable: true,
        children: [{ unit: 'warship', count: 2 }],
        visualKey: 'u',
      },
      {
        id: 'colossus',
        name: 'Colossus',
        layerColor: '#202020',
        speed: 0.2,
        size: 30,
        hp: 5000,
        boss: true,
        fortifiable: true,
        children: [{ unit: 'cruiser', count: 4 }],
        visualKey: 'u',
      },
    ),
  ).units;
  const gen = createRoundGenerator(units);

  it('is pure and seeded: same (round, rules, seed) → same round; seeds differ', () => {
    expect(gen(85, rules, 1)).toEqual(gen(85, rules, 1));
    expect(createRoundGenerator(copy(units))(85, rules, 1)).toEqual(gen(85, rules, 1));
    const a = JSON.stringify(gen(85, rules, 1));
    const others = [2, 3, 4, 5].map((s) => JSON.stringify(gen(85, rules, s)));
    expect(others.some((o) => o !== a)).toBe(true);
  });

  it('stays near the RBE budget and produces valid rounds (r81..r200)', () => {
    for (let r = 81; r <= 200; r += 7) {
      for (const seed of [1, 99]) {
        const round = RoundDefSchema.parse(gen(r, rules, seed));
        const budget = rbeBudget(r, rules);
        const rbe = roundRbe(round, units);
        // each group fills more than half its share and never exceeds it
        expect(rbe).toBeGreaterThan(budget * 0.5);
        expect(rbe).toBeLessThanOrEqual(budget + 1e-6);
        // legal: validateAll on a bundle with this round
        const raw = rawContent();
        raw.units!.push(...copy(units.filter((u) => u.id === 'colossus' || u.id === 'cruiser')));
        raw.roundSets![0]!.rounds = [{ ...round, round: 1 }];
        expect(validateAll(raw, { partial: true }).errors).toEqual([]);
        for (const g of round.groups) {
          const u = units.find((x) => x.id === g.unit)!;
          if (u.boss) expect(g.modifiers.filter((m) => m !== 'fortified')).toEqual([]);
          if (!u.fortifiable) expect(g.modifiers).not.toContain('fortified');
          expect(g.count).toBeLessThanOrEqual(rules.roundgen!.maxCount);
        }
      }
    }
  });

  it('budget curve and helpers', () => {
    const g = rules.roundgen!;
    expect(rbeBudget(100, rules)).toBe(g.rbeBase + g.rbePerRound * 100 + g.rbePerRound2 * 10000);
    expect(rbeBudget(120, rules)).toBeGreaterThan(rbeBudget(110, rules));
    expect(countForBudget(units, 'striker', 30)).toBe(10);
    expect(countForBudget(units, 'bastion', 30, true)).toBe(2); // fortified: 10 + 4 = 14
    const ex = exampleFreeplayRound(1);
    expect(ex.round.round).toBe(81);
    expect(ex.rbe).toBeGreaterThan(0);
  });

  it('throws a clear error without rules.roundgen', () => {
    const { roundgen: _omit, ...bare } = rules;
    expect(() => gen(81, bare, 1)).toThrow(/rules.roundgen/);
  });
});
