/**
 * P2-02 PERF: 10 Drone Bays × 6 hunting drones (air priority) + 2 economy towers, over 1,200
 * ground and 300 flying tanky units, regen on half of them, for 600 ticks. Prints ms/tick
 * (target < 2 ms on a dev machine), asserts a generous CI budget, and asserts ZERO pool growth
 * after warm-up (units, projectiles, drone view, scratch, events).
 */
import { describe, expect, it } from 'vitest';
import { internals } from '@sim/testing';
import { createWorld } from '@sim/world';
import { EXTRA_UNITS } from './combat-helpers';
import { content, copy } from './helpers';
import { droneDef, mainOf, oreDef } from './p2-02-helpers';

const ROWS = [100, 250, 400, 550, 700, 850];
const points: [number, number][] = [];
ROWS.forEach((y, r) => {
  const [a, b] = r % 2 === 0 ? [40, 1240] : [1240, 40];
  points.push([a, y], [b, y]);
});

function build() {
  const c = content((raw) => {
    raw.units!.push(...copy(EXTRA_UNITS));
    raw.towers!.push(
      droneDef((t) =>
        Object.assign(mainOf(t), { count: 6, patrol: 'hunt', interval: 0.3, range: 160 }),
      ),
      oreDef(),
    );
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
    raw.roundSets![0]!.rounds[0] = {
      round: 1,
      groups: [{ unit: 'dummy', count: 1, spacing: 0, delay: 3600 }],
    };
  });
  const w = createWorld(
    { content: c, mapId: 'serpent', difficultyId: 'medium', rules: { infiniteCash: true } },
    42,
  );
  for (let i = 0; i < 10; i++)
    w.enqueue({
      type: 'placeTower',
      towerType: 'drone-bay',
      x: 120 + i * 115,
      y: 175 + (i % 4) * 150,
    });
  w.enqueue({ type: 'placeTower', towerType: 'ore-extractor', x: 640, y: 325 });
  w.enqueue({ type: 'placeTower', towerType: 'ore-extractor', x: 640, y: 625 });
  w.enqueue({ type: 'startRound' });
  w.tick();
  const len = w.content.lanes[0]!.length;
  const air = w.content.lanes[1]!.length;
  const inn = internals(w);
  for (let i = 0; i < 1200; i++)
    inn.spawn('dummy', (i * (len - 400)) / 1200, i % 2 === 0 ? ['regen'] : []);
  for (let i = 0; i < 300; i++) inn.spawn('dummy', (i * (air - 300)) / 300, ['flying']);
  return w;
}

describe('P2-02 perf', () => {
  it('10 bays × 6 hunting drones over 1,500 units: ms/tick and no pool growth', () => {
    const w = build();
    expect(w.towerList().length).toBe(12);
    expect(w.drones.count).toBe(60);
    for (let t = 0; t < 240; t++) w.tick(); // warm-up
    const inn = internals(w);
    const priv = w as unknown as {
      near: Int32Array;
      cand: Int32Array;
      scratchBufs: Int32Array[];
      droneStore: { key: Int32Array };
    };
    const sizes = () => ({
      units: inn.units.capacity,
      projectiles: inn.projectiles.capacity,
      events: w.events.pooled,
      near: priv.near.length,
      cand: priv.cand.length,
      scratch: priv.scratchBufs.map((b) => b.length).join(','),
      drones: priv.droneStore.key.length,
    });
    const before = sizes();
    let fired = 0;
    w.events.on('projectileFired', () => fired++);
    const N = 600;
    const t0 = performance.now();
    for (let t = 0; t < N; t++) w.tick();
    const ms = (performance.now() - t0) / N;
    console.log(
      `[perf p2-02 drones] ${ms.toFixed(3)} ms/tick | units ${w.units.count} | drones ` +
        `${w.drones.count} | shots ${fired} | projectiles ${w.projectiles.count}`,
    );
    expect(sizes()).toEqual(before);
    expect(fired).toBeGreaterThan(1000);
    expect(w.units.count).toBe(1500);
    expect(ms).toBeLessThan(10); // generous CI budget; target < 2 ms
  });
});
