/**
 * P2-01 PERF: 1,500 units + 20 aura towers + 10 chain towers + 10 ramp-beam towers (2 beams
 * each) + 10 freeze-field towers, with statuses (slow on chain hits, burn on beam hits, freeze
 * pulses) on hundreds of units. Prints ms/tick (target < 2 ms) and asserts a generous CI budget
 * plus ZERO pool growth after warm-up (units, status entries, events, scratch).
 */
import { describe, expect, it } from 'vitest';
import { internals } from '@sim/testing';
import { createWorld } from '@sim/world';
import { EXTRA_UNITS } from './combat-helpers';
import { content, copy } from './helpers';
import { P2_UNITS, testTower } from './p2-01-helpers';

const ROWS = [100, 250, 400, 550, 700, 850];
const points: [number, number][] = [];
ROWS.forEach((y, r) => {
  const [a, b] = r % 2 === 0 ? [40, 1240] : [1240, 40];
  points.push([a, y], [b, y]);
});

function build() {
  const c = content((raw) => {
    raw.units!.push(...copy(EXTRA_UNITS), ...copy(P2_UNITS));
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
    raw.towers!.push(
      testTower(
        'amp',
        [
          {
            kind: 'aura',
            id: 'field',
            selector: { scope: 'range', categories: ['attack'] },
            buff: { stackKey: 'amp', mul: { rate: 1.1 } },
          },
        ],
        { range: 160, category: 'support' },
      ),
      testTower(
        'coil',
        [
          {
            kind: 'chain',
            id: 'main',
            interval: 0.2,
            damage: { amount: 1, type: 'energy' },
            jumps: 8,
            jumpRadius: 60,
            onHit: [{ status: 'slow', factor: 0.7, duration: 1 }],
            visualKey: 'fx',
          },
        ],
        { range: 150 },
      ),
      testTower(
        'lance',
        [
          {
            kind: 'rampBeam',
            id: 'main',
            interval: 0.1,
            damage: { amount: 1, type: 'energy' },
            beams: 2,
            rampTime: 2,
            maxScale: 8,
            crossBoost: 0.1,
            onHit: [
              {
                status: 'burn',
                duration: 2,
                tickInterval: 0.25,
                damage: { amount: 1, type: 'blast' },
              },
            ],
            visualKey: 'fx',
          },
        ],
        { range: 180 },
      ),
      testTower(
        'cryo',
        [
          {
            kind: 'burst',
            id: 'main',
            interval: 1,
            damage: { amount: 1, type: 'cryo' },
            status: { status: 'freeze', duration: 0.3 },
            visualKey: 'fx',
          },
        ],
        { range: 100, targets: 'ground' },
      ),
    );
  });
  const w = createWorld(
    { content: c, mapId: 'serpent', difficultyId: 'medium', rules: { infiniteCash: true } },
    42,
  );
  // 5 rows of 10 towers between the lane rows: 20 amps, 10 coils, 10 lances, 10 cryo
  const kinds = ['amp', 'coil', 'amp', 'lance', 'cryo'];
  for (let g = 0; g < 5; g++)
    for (let i = 0; i < 10; i++)
      w.enqueue({
        type: 'placeTower',
        towerType: kinds[g]!,
        x: 110 + i * 115,
        y: 175 + g * 150,
      });
  w.enqueue({ type: 'startRound' });
  w.tick();
  const len = w.content.lanes[0]!.length;
  for (let i = 0; i < 1500; i++) internals(w).spawn('dummy', (i * (len - 400)) / 1500);
  return w;
}

describe('P2-01 perf', () => {
  it('20 auras + 10 chain + 10 ramp beams + 10 freeze fields over 1,500 units', () => {
    const w = build();
    expect(w.towerList().length).toBe(50);
    const inn = internals(w);
    for (let t = 0; t < 240; t++) w.tick(); // warm-up
    const status = (w as unknown as { status: { capacity: number; active: number } }).status;
    const sizes = () => ({
      units: inn.units.capacity,
      events: w.events.pooled,
      statuses: status.capacity,
      scratch: (w as unknown as { scratchBufs: Int32Array[] }).scratchBufs.map((b) => b.length),
      near: (w as unknown as { near: Int32Array }).near.length,
    });
    const before = sizes();
    const N = 600;
    let active = 0;
    let fx = 0;
    const off = w.events.on('towerFx', () => fx++);
    const t0 = performance.now();
    for (let t = 0; t < N; t++) {
      w.tick();
      active += status.active;
    }
    const ms = (performance.now() - t0) / N;
    off();
    const buffed = w.towerList().filter((t) => t.buffs.rateMul > 1).length;
    console.log(
      `[perf p2-01] ${ms.toFixed(3)} ms/tick | units ${w.units.count} | towers 50 | ` +
        `statuses avg ${(active / N).toFixed(0)} | towerFx ${(fx / N).toFixed(0)}/tick | ` +
        `buffed towers ${buffed}`,
    );
    expect(w.units.count).toBe(1500);
    expect(active / N).toBeGreaterThan(100);
    expect(buffed).toBeGreaterThan(10);
    expect(sizes()).toEqual(before);
    expect(ms).toBeLessThan(10); // generous CI budget; target < 2 ms
  });
});
