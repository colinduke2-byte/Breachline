/**
 * PERF BENCHMARK (P1-01 deliverable 7): 1,500 units + 40 towers + ~400 projectiles for 600 ticks
 * in Node. Prints ms/tick (target < 2 ms on a dev machine) and asserts a generous budget so CI
 * noise can't flake it, plus ZERO pool growth after warm-up (units, projectiles, grid, scratch,
 * event payloads).
 *
 * Map: a serpentine lane (6 rows × 1200 px) filling the play area; units are tanky dummies so the
 * counts stay steady; towers fire piercing shots so every tick runs targeting, swept collision
 * and the damage pipeline at full load.
 */
import { describe, expect, it } from 'vitest';
import { internals } from '@sim/testing';
import { createWorld } from '@sim/world';
import { EXTRA_UNITS } from './combat-helpers';
import { content, copy, P } from './helpers';

const ROWS = [100, 250, 400, 550, 700, 850];
const points: [number, number][] = [];
ROWS.forEach((y, r) => {
  const [a, b] = r % 2 === 0 ? [40, 1240] : [1240, 40];
  points.push([a, y], [b, y]);
});

function build(churn = false) {
  const c = content((raw) => {
    raw.units!.push(...copy(EXTRA_UNITS));
    raw.maps!.push({
      id: 'serpent',
      name: 'Serpent',
      flavor: 'Perf.',
      tier: 'beginner',
      size: { w: 1280, h: 900 },
      backgroundKey: 'bg',
      lanes: [
        { id: 'ground-0', kind: 'ground', halfWidth: 22, points },
        {
          id: 'air',
          kind: 'air',
          points: [
            [0, 0],
            [1280, 900],
          ],
        },
      ],
    });
    // round 1 never finishes on its own: its last group spawns an hour in
    raw.roundSets![0]!.rounds[0] = {
      round: 1,
      groups: [
        { unit: 'dummy', count: 1, spacing: 0, delay: 3600 },
        // churn: a stream of 4-child units to pop (split, overkill, kill, compaction)
        ...(churn ? [{ unit: 'quad', count: 100000, spacing: 0.02 }] : []),
      ],
    };
    const t = raw.towers!.find((x) => x.id === 'pulse-turret')!;
    Object.assign(t.base.behaviors![0]!, { interval: 0.1 });
    Object.assign(t.base.behaviors!.map(P)[0]!.projectile, {
      pierce: 40,
      lifetime: 1.2,
      speed: 450,
    });
  });
  const w = createWorld(
    { content: c, mapId: 'serpent', difficultyId: 'medium', rules: { infiniteCash: true } },
    42,
  );
  for (let g = 0; g < 5; g++)
    for (let i = 0; i < 8; i++)
      w.enqueue({
        type: 'placeTower',
        towerType: 'pulse-turret',
        x: 100 + i * 150,
        y: 175 + g * 150,
      });
  w.enqueue({ type: 'startRound' });
  w.tick();
  const len = w.content.lanes[0]!.length;
  if (!churn) for (let i = 0; i < 1500; i++) internals(w).spawn('dummy', (i * (len - 400)) / 1500);
  return w;
}

describe('perf', () => {
  it('1,500 units + 40 towers + ~400 projectiles: ms/tick, and no pool growth after warm-up', () => {
    const w = build();
    expect(w.towerList().length).toBe(40);
    const inn = internals(w);
    for (let t = 0; t < 240; t++) w.tick(); // warm-up: pools reach steady state
    const sizes = () => ({
      units: inn.units.capacity,
      projectiles: inn.projectiles.capacity,
      events: w.events.pooled,
      // private scratch, read for the assertion only
      near: (w as unknown as { near: Int32Array }).near.length,
      cand: (w as unknown as { cand: Int32Array }).cand.length,
      grid: (w as unknown as { grid: { items: Int32Array } }).grid.items.length,
    });
    const before = sizes();
    let projSum = 0;
    let projMax = 0;
    const N = 600;
    const t0 = performance.now();
    for (let t = 0; t < N; t++) {
      w.tick();
      projSum += w.projectiles.count;
      if (w.projectiles.count > projMax) projMax = w.projectiles.count;
    }
    const ms = (performance.now() - t0) / N;
    const after = sizes();
    const avgProj = projSum / N;
    console.log(
      `[perf] ${ms.toFixed(3)} ms/tick | units ${w.units.count} | towers ${w.towerList().length} | ` +
        `projectiles avg ${avgProj.toFixed(0)} max ${projMax} | pops ${w.towerList().reduce((a, t) => a + t.state.pops, 0)}`,
    );
    expect(w.units.count).toBe(1500);
    expect(avgProj).toBeGreaterThan(380);
    expect(after).toEqual(before);
    expect(ms).toBeLessThan(10); // generous CI budget; target < 2 ms
  });

  it('churn: a stream of splitting units popped under load (split, kill, compaction)', () => {
    const w = build(true);
    for (let t = 0; t < 600; t++) w.tick();
    const N = 600;
    let units = 0;
    const pops0 = w.towerList().reduce((a, t) => a + t.state.pops, 0);
    const t0 = performance.now();
    for (let t = 0; t < N; t++) {
      w.tick();
      units += w.units.count;
    }
    const ms = (performance.now() - t0) / N;
    const pops = w.towerList().reduce((a, t) => a + t.state.pops, 0) - pops0;
    console.log(
      `[perf churn] ${ms.toFixed(3)} ms/tick | units avg ${(units / N).toFixed(0)} | ` +
        `pops ${pops} in ${N} ticks | projectiles ${w.projectiles.count} | lives ${w.state.lives}`,
    );
    expect(pops).toBeGreaterThan(1000);
    expect(ms).toBeLessThan(10);
  });
});
