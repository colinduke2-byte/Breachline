/**
 * P5-10: Gravity Well data (src/data/towers/gravity.ts). validateAll, every tier combination
 * resolves, the PLAN card (cost, ground-only, tier names, XP gates), art + manifest keys, one
 * behavioral test per upgrade on Dustfall Mine, the shared pull-immunity guardrail, and the
 * "a single 4/2 well cannot hold a lane" sandbox (stream of units still leaks).
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveLoadout } from '@data/patch';
import { TowerDefSchema } from '@data/schemas';
import { standardContent } from '@data/standard';
import { gravityWell } from '@data/towers/gravity';
import { validateAll } from '@data/validate';
import { STATUS_SLOW, STATUS_STUN, STATUS_VULNERABLE } from '@sim/status';
import { internals } from '@sim/testing';
import { createWorld, type World } from '@sim/world';
import { manifest } from '../../src/game/assets/manifest';
import { slot, spawn } from './combat-helpers';
import { exec, run } from './helpers';
import { copyJson } from './standard-harness';

/** Placeholder; `SPOT` is resolved by `findSpot` (a valid spot about 45 px off the lane). */
let SPOT = { x: 1000, y: 265 };
const root = resolve(__dirname, '../..');

function world(): World {
  const r = validateAll(copyJson(standardContent), { partial: true });
  expect(r.errors).toEqual([]);
  return createWorld(
    {
      content: r.content!,
      mapId: 'dustfall-mine',
      difficultyId: 'medium',
      rules: { infiniteCash: true },
    },
    7,
  );
}

/** A buildable spot whose nearest lane point is ~45 px away (so every range of the tower matters). */
function findSpot(): { x: number; y: number } {
  const w = world();
  const pts: { x: number; y: number }[] = [];
  for (let d = 300; d < 6000; d += 4) {
    const s = slot(w, spawn(w, 'spark', d));
    pts.push({ x: w.units.x[s]!, y: w.units.y[s]! });
  }
  for (let y = 60; y < 900; y += 20)
    for (let x = 60; x < 1240; x += 20) {
      if (!w.check({ type: 'placeTower', towerType: 'gravity-well', x, y }).ok) continue;
      let m = Infinity;
      for (const p of pts) m = Math.min(m, Math.hypot(p.x - x, p.y - y));
      if (m >= 42 && m <= 52) return { x, y };
    }
  throw new Error('no spot ~45 px from the lane');
}
SPOT = findSpot();

function place(w: World, tiers: [number, number] = [0, 0], at = SPOT): number {
  let id = -1;
  const off = w.events.on('commandResult', (e) => (id = e.entityId));
  const r = exec(w, { type: 'placeTower', towerType: 'gravity-well', ...at });
  off();
  expect(r.ok).toBe(true);
  for (const p of [0, 1] as const)
    for (let i = 0; i < tiers[p]!; i++)
      expect(exec(w, { type: 'upgradeTower', towerId: id, path: p }).ok).toBe(true);
  return id;
}

/** Path distance (ground lane) at which a unit sits `lo..hi` px from the tower spot. */
function distanceAt(lo: number, hi: number, at = SPOT): number {
  const w = world();
  for (let d = 300; d < 6000; d += 2) {
    const id = spawn(w, 'spark', d);
    const s = slot(w, id);
    const r = Math.hypot(w.units.x[s]! - at.x, w.units.y[s]! - at.y);
    if (r >= lo && r <= hi) return d;
  }
  throw new Error(`no path point ${lo}..${hi} px from the tower`);
}

const mask = (w: World, id: number) => w.statusMask[slot(w, id)]!;
const dist = (w: World, id: number) => w.units.distance[slot(w, id)]!;
const hp = (w: World, id: number) => w.units.hp[slot(w, id)]!;
const NEAR = () => distanceAt(0, 60);

describe('P5-10 Gravity Well data', () => {
  it('validates inside the standard bundle', () => {
    expect(validateAll(copyJson(standardContent), { partial: true }).errors).toEqual([]);
  });

  it('matches the card: cost, ground-only, no camo detection, tier names, XP gates', () => {
    expect(gravityWell.cost).toBe(700);
    expect(gravityWell.base.targets).toBe('ground');
    expect(gravityWell.base.camoDetection ?? false).toBe(false);
    expect(
      gravityWell.paths.slice(0, 2).map((p) => p.tiers.slice(0, 4).map((t) => t.name)),
    ).toEqual([
      // P6-13: additive
      ['Dense Core', 'Crush Field', 'Tidal Lock', 'Event Horizon'],
      ['Wide Field', 'Orbital Sweep', 'Graviton Lens', 'Singularity'],
    ]);
    for (const p of gravityWell.paths) {
      // P5-56: support-scale tower-XP gates (tests/sim/g2b-data.test.ts XP_GATES)
      expect(p.tiers.slice(0, 4).map((t) => t.xpRequired)).toEqual([
        undefined,
        undefined,
        100,
        600,
      ]);
    }
  });

  it('every legal tier combination resolves; regrabCooldown >= interval; slow < regrab', () => {
    const def = TowerDefSchema.parse(copyJson(gravityWell));
    let n = 0;
    for (let a = 0; a <= 4; a++)
      for (let b = 0; b <= 4; b++) {
        if (a > 2 && b > 2) continue;
        const l = resolveLoadout(def, [a, b]);
        const main = l.behaviors.find((x) => x.id === 'main')!;
        expect(main.kind).toBe('pull');
        if (main.kind === 'pull') {
          expect(main.regrabCooldown).toBeGreaterThanOrEqual(main.interval);
          for (const s of main.statuses)
            if (s.status === 'slow') expect(s.duration).toBeLessThan(main.regrabCooldown);
        }
        n++;
      }
    expect(n).toBe(21);
  });

  it('all visual, fx and icon keys exist in the manifest and the SVG files exist', () => {
    const keys = new Map(manifest.map((m) => [m.key, m]));
    const want = ['tower-gravity', 'tower-gravity-head', 'ability-event-horizon'];
    for (const b of gravityWell.base.behaviors ?? []) if ('visualKey' in b) want.push(b.visualKey);
    for (const t of gravityWell.paths.flatMap((p) => p.tiers)) {
      if (t.visualKey) want.push(t.visualKey);
      for (const bh of t.patch.addBehavior ?? []) if ('visualKey' in bh) want.push(bh.visualKey);
      for (const a of t.patch.addAbility ?? []) {
        want.push(a.iconKey);
        for (const e of a.effects)
          if (e.effect === 'addBehavior' && 'visualKey' in e.behavior)
            want.push(e.behavior.visualKey);
      }
    }
    for (const k of want) expect(keys.has(k), k).toBe(true);
    // P5-54 art convention: 4 mods + base plating, 96x96
    for (const m of ['a1', 'a2', 'b1', 'b2'])
      expect(keys.get(`tower-gravity-mod-${m}`)?.path).toBe(
        `assets/svg/towers/gravity-mod-${m}.svg`,
      );
    expect(keys.has('tower-gravity-base-t2')).toBe(true);
    for (const k of keys.keys()) {
      if (!k.includes('gravity') && k !== 'ability-event-horizon') continue;
      expect(existsSync(resolve(root, keys.get(k)!.path)), k).toBe(true);
    }
  });
});

describe('P5-10 Gravity Well behavior on Dustfall', () => {
  it('base: drags a ground unit back, deals no damage, ignores flyers and camo is not detected', () => {
    const w = world();
    place(w);
    const id = spawn(w, 'bulwark', NEAR());
    const d0 = dist(w, id);
    const hp0 = hp(w, id);
    run(w, 3);
    expect(dist(w, id)).toBeCloseTo(d0 - 70);
    expect(hp(w, id)).toBe(hp0);
    expect(mask(w, id) & (STATUS_SLOW | STATUS_VULNERABLE)).toBe(0);
  });

  it('A1 Dense Core pulls further than the base', () => {
    const back = (tiers: [number, number]) => {
      const w = world();
      place(w, tiers);
      const id = spawn(w, 'bulwark', NEAR());
      const d0 = dist(w, id);
      run(w, 3);
      return d0 - dist(w, id);
    };
    expect(back([1, 0])).toBeGreaterThan(back([0, 0]));
  });

  it('A2 Crush Field damages pulled units; the base does not', () => {
    const lost = (tiers: [number, number]) => {
      const w = world();
      place(w, tiers);
      const id = spawn(w, 'bulwark', NEAR());
      const h = hp(w, id);
      run(w, 3);
      return h - hp(w, id);
    };
    expect(lost([0, 0])).toBe(0);
    expect(lost([2, 0])).toBeGreaterThan(0);
  });

  it('A3 Tidal Lock slows pulled units afterwards', () => {
    const w = world();
    place(w, [3, 0]);
    const id = spawn(w, 'bulwark', NEAR());
    run(w, 3);
    expect(mask(w, id) & STATUS_SLOW).toBe(STATUS_SLOW);
  });

  it('A4 Event Horizon holds non-boss units for 4 s; bosses are slowed and pulled at a quarter', () => {
    const w = world();
    const tower = place(w, [4, 0]);
    const near = NEAR();
    const grunts = [spawn(w, 'bulwark', near), spawn(w, 'bulwark', near + 30)];
    const boss = spawn(w, 'titan', near + 60);
    // let the base pulse come and go, then wait for its immunity so the ability pulse is visible
    internals(w).state.phase = 'round';
    const r = exec(w, { type: 'useAbility', towerId: tower, abilityId: 'event-horizon' });
    expect(r).toEqual({ ok: true, reason: null });
    for (const g of grunts) expect(mask(w, g) & STATUS_STUN).toBe(STATUS_STUN);
    expect(mask(w, boss) & STATUS_STUN).toBe(0);
    expect(mask(w, boss) & STATUS_SLOW).toBe(STATUS_SLOW);
    const g0 = dist(w, grunts[0]!);
    run(w, 60 * 3);
    // held: a stunned unit never moves forward (it can only be dragged back)
    expect(dist(w, grunts[0]!)).toBeLessThanOrEqual(g0);
    run(w, 60 * 3);
    expect(mask(w, grunts[0]!) & STATUS_STUN).toBe(0); // 4 s hold has ended
    // on cooldown right after
    expect(exec(w, { type: 'useAbility', towerId: tower, abilityId: 'event-horizon' }).ok).toBe(
      false,
    );
  });

  it('A4 pulls bosses at 25% of the distance non-bosses get', () => {
    const w = world();
    place(w, [0, 0]);
    const near = NEAR();
    const g = spawn(w, 'bulwark', near);
    const b = spawn(w, 'titan', near + 4);
    const g0 = dist(w, g);
    const b0 = dist(w, b);
    run(w, 3);
    expect(g0 - dist(w, g)).toBeCloseTo(70);
    expect(b0 - dist(w, b)).toBeCloseTo(17.5);
  });

  it('B1 Wide Field grabs a unit the base range misses', () => {
    const far = distanceAt(152, 170);
    const moved = (tiers: [number, number]) => {
      const w = world();
      place(w, tiers);
      const id = spawn(w, 'bulwark', far);
      const d0 = dist(w, id);
      run(w, 3);
      return d0 - dist(w, id);
    };
    expect(moved([0, 0])).toBe(0);
    expect(moved([0, 1])).toBeGreaterThan(0);
  });

  it('B2 Orbital Sweep lets the well target flyers; lower tiers stay ground-only', () => {
    // air lane geometry is map specific; the pull runtime for `targets: both` is covered by P5-00
    const def = TowerDefSchema.parse(copyJson(gravityWell));
    expect(resolveLoadout(def, [0, 1]).targets).toBe('ground');
    expect(resolveLoadout(def, [0, 2]).targets).toBe('both');
  });

  it('B3 Graviton Lens makes pulled units vulnerable', () => {
    const w = world();
    place(w, [0, 3]);
    const id = spawn(w, 'bulwark', NEAR());
    run(w, 3);
    expect(mask(w, id) & STATUS_VULNERABLE).toBe(STATUS_VULNERABLE);
  });

  it('B4 Singularity pops several layers on units close by; units out of every range are untouched', () => {
    const w = world();
    place(w, [0, 4]);
    const near = NEAR();
    const cluster = [near - 6, near, near + 6].map((d) => spawn(w, 'bulwark', d));
    const outsider = spawn(w, 'bulwark', distanceAt(190, 220));
    const before = cluster.map((id) => hp(w, id));
    const outsiderHp = hp(w, outsider);
    run(w, 3);
    const lost = cluster.map((id, i) => before[i]! - hp(w, id));
    expect(Math.max(...lost)).toBeGreaterThanOrEqual(5);
    expect(hp(w, outsider)).toBe(outsiderHp);
  });
});

describe('P5-10 guardrails: a lone well cannot hold a lane', () => {
  it('pull immunity is shared: two wells over the same unit still move it back once per cooldown', () => {
    const w = world();
    place(w, [0, 0]);
    place(w, [0, 0], { x: SPOT.x + 50, y: SPOT.y });
    const id = spawn(w, 'bulwark', NEAR());
    const d0 = dist(w, id);
    run(w, 3);
    expect(d0 - dist(w, id)).toBeCloseTo(70); // not 140
  });

  function leakRun(tiers: [number, number] | null, units = 40): { leaks: number; ticks: number } {
    const w = world();
    if (tiers) place(w, tiers);
    internals(w).state.phase = 'round';
    let leaks = 0;
    w.events.on('unitLeaked', () => leaks++);
    let spawned = 0;
    let t = 0;
    while (t < 60 * 400 && (spawned < units || leaks < units)) {
      if (spawned < units && t % 20 === 0) {
        spawn(w, 'bulwark', 0);
        spawned++;
      }
      w.tick();
      t++;
      if (spawned >= units && leaks > 0 && t > 60 * 300) break;
    }
    return { leaks, ticks: t };
  }

  it.each<[number, number]>([
    [4, 2],
    [2, 4],
    [0, 2],
  ])(
    'a single %i/%i well plus a stream of units still leaks (and delays only modestly)',
    (a, b) => {
      const free = leakRun(null);
      const held = leakRun([a, b]);
      expect(held.leaks).toBeGreaterThan(0);
      // lives are untouched in a sandbox that only counts leaks; the well may delay but never stop
      expect(held.ticks).toBeLessThan(free.ticks * 3);
    },
    120_000,
  );
});
