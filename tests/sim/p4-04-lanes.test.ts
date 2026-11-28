/**
 * P4-04: two-lane spawn order fairness (`laneAlternation: 'unit'`, src/sim/rounds.ts
 * `groundLaneFor` / `lanePhase`) and the per-map round pressure knob (`MapDef.roundPressure`,
 * src/sim/rounds.ts `pressuredCount`).
 *
 * Fairness harness: the example twin-lane map is mirrored about y = 450, so one tower ON the
 * mirror line covers both lanes identically. Before P4-04 'unit' was a match-wide round-robin, so
 * every even-count group's first unit took `ground-0`, one spacing ahead of its twin, and a
 * `first`-targeting tower on the mirror line skewed the leaks (these two scenarios measured
 * 0 / 96 and 48 / 96 with the old order, 4 seeds). Now the leading lane rotates per group and
 * round, with a per-match phase (seed mod n), and both split exactly.
 */
import { describe, expect, it } from 'vitest';
import type { RoundDefInput } from '@data/schemas';
import { validateAll } from '@data/validate';
import { groundLaneFor, lanePhase, pressuredCount } from '@sim/rounds';
import { internals } from '@sim/testing';
import { createWorld, type World } from '@sim/world';
import { collect } from './combat-helpers';
import { content, exec, rawContent, run } from './helpers';

/** Mirror-line tower spot: ~110 px from both converging lane segments of example-twin-lanes. */
const MID = { x: 1000, y: 450 } as const;

function twinWorld(
  rounds: RoundDefInput[],
  seed: number,
  pressure?: Record<string, number>,
  difficultyId = 'medium',
): World {
  const c = content((raw) => {
    const m = raw.maps!.find((x) => x.id === 'example-twin-lanes')!;
    m.laneAlternation = 'unit';
    if (pressure) m.roundPressure = pressure;
    raw.roundSets![0]!.rounds = rounds;
  });
  return createWorld({ content: c, mapId: 'example-twin-lanes', difficultyId }, seed);
}

/** Six rounds of two groups of `count` units each (second group 3 s later). */
const scenario = (unit: string, count: number, spacing: number): RoundDefInput[] =>
  [1, 2, 3, 4, 5, 6].map((round) => ({
    round,
    groups: [
      { unit, count, spacing },
      { unit, count, spacing, delay: 3 },
    ],
  }));

/** Lives leaked per ground lane over every round, one pulse turret on the mirror line. */
function playLeaks(rounds: RoundDefInput[], seed: number): { g0: number; g1: number } {
  const w = twinWorld(rounds, seed);
  const out = { g0: 0, g1: 0 };
  w.events.on('unitLeaked', (e) => {
    if (e.lane === 'ground-0') out.g0 += e.livesLost;
    else if (e.lane === 'ground-1') out.g1 += e.livesLost;
  });
  internals(w).state.cash = 1_000_000;
  const placed = exec(w, { type: 'placeTower', towerType: 'pulse-turret', x: MID.x, y: MID.y });
  expect(placed.ok, placed.reason ?? '').toBe(true);
  for (let r = 0; r < rounds.length; r++) {
    internals(w).state.lives = 1_000_000;
    exec(w, { type: 'startRound' });
    let guard = 0;
    while (w.state.phase !== 'build' && guard++ < 60 * 300) w.tick();
  }
  return out;
}

/** Start the next round, play 10 s, return the lanes of its round spawns. */
const roundLanes = (w: World): string[] => {
  const spawned = collect(w, 'unitSpawned');
  exec(w, { type: 'startRound' });
  run(w, 600);
  return spawned.filter((e) => e.parentId === -1).map((e) => String(e.lane));
};

describe('P4-04 lane fairness', () => {
  const cases = [
    { name: 'striker pairs, spacing 0.6', rounds: scenario('striker', 2, 0.6) },
    { name: 'drone quads, spacing 0.6', rounds: scenario('drone', 4, 0.6) },
  ];
  for (const { name, rounds } of cases) {
    it(`${name}: a first-targeting tower on the mirror line leaks both lanes within 15%`, () => {
      let g0 = 0;
      let g1 = 0;
      for (const seed of [1, 2, 3, 4]) {
        const l = playLeaks(rounds, seed);
        g0 += l.g0;
        g1 += l.g1;
      }
      expect(g0 + g1).toBeGreaterThan(40); // the tower must be overwhelmed for this to mean much
      expect(Math.abs(g0 - g1) / Math.max(g0, g1)).toBeLessThanOrEqual(0.15);
    });
  }

  it('the leading lane rotates per group and per round, and the phase is seed mod n', () => {
    expect(lanePhase(8, 2)).toBe(0);
    expect(lanePhase(7, 2)).toBe(1);
    expect(lanePhase(7, 1)).toBe(0);
    const rounds: RoundDefInput[] = [1, 2].map((round) => ({
      round,
      groups: [
        { unit: 'spark', count: 2, spacing: 0.1 },
        { unit: 'spark', count: 2, spacing: 0.1, delay: 1 },
      ],
    }));
    const w = twinWorld(rounds, 8); // phase 0
    internals(w).state.lives = 1_000_000;
    expect(roundLanes(w)).toEqual(['ground-0', 'ground-1', 'ground-1', 'ground-0']);
    run(w, 60 * 60);
    expect(w.state.phase).toBe('build');
    expect(roundLanes(w)).toEqual(['ground-1', 'ground-0', 'ground-0', 'ground-1']);
    // seed 7 (phase 1): the same round starts on the other lane
    expect(roundLanes(twinWorld(rounds, 7))).toEqual([
      'ground-1',
      'ground-0',
      'ground-0',
      'ground-1',
    ]);
  });

  it('one ground lane: always lane 0, whatever the phase', () => {
    for (const ph of [0, 1, 5])
      for (let j = 0; j < 4; j++) expect(groundLaneFor('auto', [2], 'unit', 3, 1, j, ph)).toBe(2);
  });

  it('is deterministic and restore-safe (stateless in round/group/index)', () => {
    const rounds = scenario('drone', 4, 0.3);
    expect(playLeaks(rounds, 5)).toEqual(playLeaks(rounds, 5));
    const a = twinWorld(rounds, 3);
    exec(a, { type: 'startRound' });
    run(a, 50); // mid-group
    const b = twinWorld(rounds, 3);
    b.restore(a.snapshot());
    const la = collect(a, 'unitSpawned');
    const lb = collect(b, 'unitSpawned');
    run(a, 400);
    run(b, 400);
    expect(la.length).toBeGreaterThan(0);
    expect(lb.map((e) => e.lane)).toEqual(la.map((e) => e.lane));
  });
});

describe('P4-04 round pressure', () => {
  it('pressuredCount rounds half up, never below 1, and is the identity at 1', () => {
    expect(pressuredCount(10, 1)).toBe(10);
    expect(pressuredCount(10, 0.85)).toBe(9); // 8.5 → 9
    expect(pressuredCount(12, 0.92)).toBe(11); // 11.04
    expect(pressuredCount(1, 0.5)).toBe(1);
    expect(pressuredCount(4, 1.5)).toBe(6);
  });

  it("scales the map's spawn counts for that difficulty only, and the round still ends", () => {
    const rounds: RoundDefInput[] = [
      { round: 1, groups: [{ unit: 'spark', count: 10, spacing: 0.1, lane: 'ground-0' }] },
    ];
    const spawnsOf = (diff: string) => {
      const w = twinWorld(rounds, 1, { easy: 0.5, hard: 1.3 }, diff);
      const n = roundLanes(w).length;
      run(w, 60 * 60);
      return { n, phase: w.state.phase };
    };
    expect(spawnsOf('easy')).toEqual({ n: 5, phase: 'build' });
    expect(spawnsOf('medium')).toEqual({ n: 10, phase: 'build' }); // no key → 1
    expect(spawnsOf('hard')).toEqual({ n: 13, phase: 'build' });
  });

  it('rejects unknown difficulty keys', () => {
    const raw = rawContent();
    raw.maps!.find((x) => x.id === 'example-twin-lanes')!.roundPressure = { nightmare: 2 };
    expect(validateAll(raw, { partial: true }).errors.join('\n')).toContain(
      'roundPressure: unknown difficulty "nightmare"',
    );
  });
});
