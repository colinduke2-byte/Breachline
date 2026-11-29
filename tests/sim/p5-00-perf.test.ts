/**
 * P5-00 PERF: the P2-02-style serpent map with 1,200 tanky ground units, 6 Pulse Turrets, 2
 * Gravity Wells, 2 Inferno cones and a Radar, then +40 extension units (shielded, blinking,
 * burrowing, healers) and a Hive spawner. Prints ms/tick for both (target < 2 ms on a dev
 * machine), asserts a generous CI budget and ZERO pool growth after warm-up.
 */
import { describe, expect, it } from 'vitest';
import {
  exampleGravityWell,
  exampleInfernoCone,
  exampleP5Units,
  exampleRadarArray,
} from '@data/examples';
import { internals } from '@sim/testing';
import { createWorld, type World } from '@sim/world';
import { EXTRA_UNITS } from './combat-helpers';
import { content, copy } from './helpers';

const ROWS = [100, 250, 400, 550, 700, 850];
const points: [number, number][] = [];
ROWS.forEach((y, r) => {
  const [a, b] = r % 2 === 0 ? [40, 1240] : [1240, 40];
  points.push([a, y], [b, y]);
});

function build(ext: boolean): World {
  const c = content((raw) => {
    raw.units!.push(...copy(EXTRA_UNITS));
    const p5 = copy(exampleP5Units);
    for (const u of p5) {
      u.hp = 1_000_000;
      u.speed = 0.2;
      u.children = [];
      if (u.shield) u.shield = { hp: 40, rechargeDelay: 0.5, rechargeRate: 20 };
      if (u.boss) u.spawnTrail = { unit: 'dummy', count: 2, interval: 1, maxAlive: 20 };
    }
    raw.units!.push(...p5);
    raw.towers!.push(copy(exampleGravityWell), copy(exampleInfernoCone), copy(exampleRadarArray));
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
    {
      content: c,
      mapId: 'serpent',
      difficultyId: 'medium',
      rules: { infiniteCash: true, infiniteLives: true },
    },
    42,
  );
  const place = (towerType: string, x: number, y: number) =>
    w.enqueue({ type: 'placeTower', towerType, x, y });
  for (let i = 0; i < 6; i++) place('pulse-turret', 120 + i * 200, 175 + (i % 2) * 300);
  place('gravity-example', 300, 325);
  place('gravity-example', 900, 625);
  place('inferno-example', 500, 175);
  place('inferno-example', 700, 475);
  place('radar-example', 640, 325);
  w.enqueue({ type: 'startRound' });
  w.tick();
  const len = w.content.lanes[0]!.length;
  const inn = internals(w);
  for (let i = 0; i < 1200; i++)
    inn.spawn('dummy', (i * (len - 400)) / 1200, i % 3 === 0 ? ['camo'] : []);
  if (ext) {
    const kinds = ['ex-aegis', 'ex-phantom', 'ex-burrower', 'ex-mender'];
    for (let i = 0; i < 40; i++) inn.spawn(kinds[i % 4]!, (i * (len - 600)) / 40 + 50);
    inn.spawn('ex-hive', len / 2);
  }
  return w;
}

function measure(w: World): { ms: number; sizes: unknown; after: unknown } {
  for (let t = 0; t < 240; t++) w.tick(); // warm-up
  const inn = internals(w);
  const priv = w as unknown as { near: Int32Array; cand: Int32Array; scratchBufs: Int32Array[] };
  const sizes = () => ({
    units: inn.units.capacity,
    projectiles: inn.projectiles.capacity,
    events: w.events.pooled,
    near: priv.near.length,
    cand: priv.cand.length,
    scratch: priv.scratchBufs.map((b) => b.length).join(','),
  });
  const before = sizes();
  const N = 600;
  const t0 = performance.now();
  for (let t = 0; t < N; t++) w.tick();
  const ms = (performance.now() - t0) / N;
  return { ms, sizes: before, after: sizes() };
}

describe('P5-00 perf', () => {
  it('1,200 units + towers, then +40 shield/phase/heal units and a spawner: ms/tick', () => {
    const base = measure(build(false));
    const w = build(true);
    let heals = 0;
    let phases = 0;
    let breaks = 0;
    let trails = 0;
    w.events.on('unitHeal', () => heals++);
    w.events.on('unitPhase', () => phases++);
    w.events.on('unitShieldBreak', () => breaks++);
    w.events.on('unitSpawnTrail', () => trails++);
    const ext = measure(w);
    console.log(
      `[perf p5-00] base ${base.ms.toFixed(3)} ms/tick | +ext ${ext.ms.toFixed(3)} ms/tick | ` +
        `units ${w.units.count} | heals ${heals} phases ${phases} breaks ${breaks} trails ${trails}`,
    );
    expect(base.after).toEqual(base.sizes);
    expect(ext.after).toEqual(ext.sizes);
    expect(heals).toBeGreaterThan(0);
    expect(phases).toBeGreaterThan(0);
    expect(trails).toBeGreaterThan(0);
    expect(ext.ms).toBeLessThan(10); // generous CI budget; target < 2 ms
  });
});
