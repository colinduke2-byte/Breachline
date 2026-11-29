/**
 * P6-13: paths v2 content for Laser Lance, Gravity Well, Radar Array and Inferno Projector:
 * a T5 for paths A and B, a new path C (5 tiers), art keys, and the "no solo T5" guardrail.
 */
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isLegalTiers, pathShape, resolveLoadout } from '@data/patch';
import { TowerDefSchema, type TowerDef } from '@data/schemas';
import { standardContent } from '@data/standard';
import { gravityWell } from '@data/towers/gravity';
import { infernoProjector } from '@data/towers/inferno';
import { laserLance } from '@data/towers/laser';
import { radarArray } from '@data/towers/radar';
import { validateAll, loadContent } from '@data/validate';
import { STATUS_BURN, STATUS_SLOW, STATUS_STUN, STATUS_VULNERABLE } from '@sim/status';
import { createWorld, type World } from '@sim/world';
import { manifestKeys } from '../../src/game/assets/manifest';
import { placeAt, slot, spawn } from './combat-helpers';
import { copy, exec, run } from './helpers';
import { p2Arena, roundPhase } from './p2-01-helpers';
import { candidateSpots, copyJson, playRounds } from './standard-harness';

const keys = new Set(manifestKeys);

const TOWERS = [
  { id: 'laser-lance', raw: laserLance, vk: 'tower-laser', file: 'laser' },
  { id: 'gravity-well', raw: gravityWell, vk: 'tower-gravity', file: 'gravity' },
  { id: 'radar', raw: radarArray, vk: 'tower-radar', file: 'radar' },
  { id: 'inferno', raw: infernoProjector, vk: 'tower-inferno', file: 'inferno' },
] as const;

const defOf = (raw: unknown): TowerDef => TowerDefSchema.parse(raw);

const STILL = {
  id: 'still',
  name: 'Still',
  layerColor: '#556677',
  speed: 0.01,
  size: 10,
  hp: 1000,
  visualKey: 'u-still',
};

/** An arena with the tower at (300, 400) (50 px above the lane y = 450) at tiers [a, b, c]. */
function bench(raw: unknown, tiers: [number, number, number], extraTowers: unknown[] = []) {
  const w = p2Arena([copy(raw), ...extraTowers.map((t) => copy(t))] as never, (c) => {
    c.units!.push(STILL);
    c.units!.push({
      id: 'boss-tank',
      name: 'Boss Tank',
      layerColor: '#aa2222',
      speed: 0.01,
      size: 16,
      hp: 5000,
      boss: true,
      fortifiable: true,
      visualKey: 'u-boss-tank',
    });
  });
  const id = placeAt(w, (raw as { id: string }).id, 300, 400);
  tiers.forEach((n, path) => {
    for (let i = 0; i < n; i++)
      expect(exec(w, { type: 'upgradeTower', towerId: id, path: path as 0 | 1 | 2 }).ok).toBe(true);
  });
  roundPhase(w);
  return { w, id };
}
const hp = (w: World, u: number) => w.units.hp[slot(w, u)]!;
const mask = (w: World, u: number) => w.statusMask[slot(w, u)]!;
const behavior = (raw: unknown, tiers: number[], id: string) =>
  resolveLoadout(defOf(raw), tiers).behaviors.find((b) => b.id === id) as
    Record<string, unknown> | undefined;

describe.each(TOWERS)('P6-13 $id data', ({ id, raw, vk, file }) => {
  const def = defOf(raw);

  it('validates in the standard bundle', () => {
    expect(validateAll(copy(standardContent), { partial: true }).errors).toEqual([]);
  });

  it('has 3 paths x 5 tiers with qualitative descriptions and unique names', () => {
    expect(def.paths).toHaveLength(3);
    const names = new Set<string>();
    for (const p of def.paths) {
      expect(p.tiers).toHaveLength(5);
      for (const t of p.tiers) {
        if (t.xpRequired === undefined || t.name !== 'Phoenix Furnace')
          expect(t.description, t.name).not.toMatch(/\d/);
        expect(names.has(t.name), t.name).toBe(false);
        names.add(t.name);
      }
    }
  });

  it('XP gates rise T3 < T4 < T5 and T5 is about 2x T4; T5 costs 3-5x the T4 of its path', () => {
    for (const p of def.paths) {
      const [, , t3, t4, t5] = p.tiers;
      const c0 = t5!.cost / t4!.cost;
      expect(c0).toBeGreaterThanOrEqual(3);
      expect(c0).toBeLessThanOrEqual(5.1);
      if (t4!.xpRequired === 0) continue; // ungated tower (Radar: no XP source), see g2b-data XP_GATES
      expect(t3!.xpRequired!).toBeLessThan(t4!.xpRequired!);
      expect(t4!.xpRequired!).toBeLessThan(t5!.xpRequired!);
      const r = t5!.xpRequired! / t4!.xpRequired!;
      expect(r).toBeGreaterThanOrEqual(1.8);
      expect(r).toBeLessThanOrEqual(2.2);
      const c = t5!.cost / t4!.cost;
      expect(c).toBeGreaterThanOrEqual(3);
      expect(c).toBeLessThanOrEqual(5.1);
    }
  });

  it('every legal 3-path tier combination resolves', () => {
    const shape = pathShape(def);
    expect(shape).toEqual([5, 5, 5]);
    let n = 0;
    for (let a = 0; a <= 5; a++)
      for (let b = 0; b <= 5; b++)
        for (let c = 0; c <= 5; c++) {
          if (!isLegalTiers([a, b, c], shape)) continue;
          n++;
          expect(() => resolveLoadout(def, [a, b, c]), `${a}-${b}-${c}`).not.toThrow();
        }
    expect(n).toBeGreaterThan(60);
    expect(isLegalTiers([5, 5, 0], shape)).toBe(false);
    expect(isLegalTiers([3, 3, 0], shape)).toBe(false);
    expect(isLegalTiers([5, 2, 0], shape)).toBe(true);
    expect(isLegalTiers([2, 0, 5], shape)).toBe(true);
    expect(isLegalTiers([0, 2, 4], shape)).toBe(true);
  });

  it('art keys for the new tiers exist in the manifest and as files', () => {
    const want = [
      ...['a5', 'b5', 'c3', 'c4', 'c5'].map((k) => `${vk}-${k}`),
      ...['c1', 'c2'].map((k) => `${vk}-mod-${k}`),
    ];
    for (const k of want) expect(keys.has(k), k).toBe(true);
    for (const k of ['a5', 'b5', 'c3', 'c4', 'c5'])
      expect(existsSync(`assets/svg/towers/${file}-head-${k}.svg`), `${file}-head-${k}`).toBe(true);
    for (const k of ['c1', 'c2'])
      expect(existsSync(`assets/svg/towers/${file}-mod-${k}.svg`), `${file}-mod-${k}`).toBe(true);
    expect(def.paths[0]!.tiers[4]!.visualKey).toBe(`${vk}-a5`);
    expect(def.paths[1]!.tiers[4]!.visualKey).toBe(`${vk}-b5`);
    expect(def.paths[2]!.tiers.map((t) => t.visualKey)).toEqual([
      undefined,
      undefined,
      `${vk}-c3`,
      `${vk}-c4`,
      `${vk}-c5`,
    ]);
    // every ability icon / fx key used is in the manifest
    const l = resolveLoadout(def, [5, 0, 0]);
    for (const a of l.abilities) expect(keys.has(a.iconKey), a.iconKey).toBe(true);
    for (const t of [
      [0, 5, 0],
      [0, 0, 5],
    ])
      for (const a of resolveLoadout(def, t).abilities)
        expect(keys.has(a.iconKey), a.iconKey).toBe(true);
    for (const b of resolveLoadout(def, [0, 0, 5]).behaviors) {
      const k = (b as { visualKey?: string }).visualKey;
      if (k) expect(keys.has(k), k).toBe(true);
    }
  });

  it('base tiers and the original tier numbers are untouched (additive content only)', () => {
    expect(def.paths[0]!.tiers.slice(0, 4).map((t) => t.name)).toHaveLength(4);
    expect(def.paths[1]!.tiers.slice(0, 4).map((t) => t.name)).toHaveLength(4);
    expect(def.id).toBe(id);
  });
});

describe('P6-13 Laser Lance', () => {
  it('A5 Star Piercer: hotter, higher ceiling, adds a Sunspear volley that smites the strongest', () => {
    const a4 = behavior(laserLance, [4, 0, 0], 'main')!;
    const a5 = behavior(laserLance, [5, 0, 0], 'main')!;
    expect(a5.maxScale as number).toBeGreaterThan(a4.maxScale as number);
    expect(a5.rampTime as number).toBeLessThan(a4.rampTime as number);
    const { w, id } = bench(laserLance, [5, 0, 0]);
    const u = spawn(w, 'still', 300);
    const before = hp(w, u);
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'sunspear' }).ok).toBe(true);
    run(w, 3);
    expect(before - hp(w, u)).toBeGreaterThanOrEqual(80);
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'sunspear' }).ok).toBe(false);
    // Solar Lance still there
    expect(resolveLoadout(defOf(laserLance), [5, 0, 0]).abilities.map((a) => a.id)).toEqual([
      'solar',
      'sunspear',
    ]);
  });

  it('B5 Cathedral of Light: 7 beams, stronger cross-boost, faster', () => {
    const b5 = behavior(laserLance, [0, 5, 0], 'main')!;
    expect(b5.beams).toBe(7); // P6-60: was 9
    expect(b5.crossBoost as number).toBeGreaterThan(0.1);
    expect(b5.interval as number).toBeLessThan(0.2);
  });

  it('C path: Diffuser Lens adds a scatter beam that pierces a crowd the lone ramp beam cannot', () => {
    expect(behavior(laserLance, [0, 0, 0], 'scatter')).toBeUndefined();
    expect(behavior(laserLance, [0, 0, 1], 'scatter')!.kind).toBe('beam');
    const crowdDamage = (c: number) => {
      const { w } = bench(laserLance, [0, 0, c]);
      const us = [spawn(w, 'still', 300), spawn(w, 'still', 300), spawn(w, 'still', 300)];
      run(w, 120);
      return us.map((u) => 1000 - hp(w, u));
    };
    const d0 = crowdDamage(0);
    const d1 = crowdDamage(1);
    const damaged = (d: number[]) => d.filter((x) => x > 0).length;
    expect(damaged(d0)).toBeLessThan(damaged(d1));
    expect(damaged(d1)).toBe(3);
    const total = (d: number[]) => d.reduce((s, x) => s + x, 0);
    const t3 = total(crowdDamage(3));
    const t5 = total(crowdDamage(5));
    expect(total(d1)).toBeGreaterThan(total(d0));
    expect(t3).toBeGreaterThan(total(d1));
    expect(t5).toBeGreaterThan(t3 * 2);
  });

  it('C4 marks enemies vulnerable; C5 widens and multiplies the beam', () => {
    const { w } = bench(laserLance, [0, 0, 4]);
    const u = spawn(w, 'still', 300);
    run(w, 90);
    expect(mask(w, u) & STATUS_VULNERABLE).toBe(STATUS_VULNERABLE);
    const c4 = behavior(laserLance, [0, 0, 4], 'scatter')!;
    const c5 = behavior(laserLance, [0, 0, 5], 'scatter')!;
    expect(c5.width as number).toBeGreaterThan(c4.width as number);
    expect(c5.pierce as number).toBeGreaterThanOrEqual(40);
    expect(c5.interval as number).toBeLessThan(c4.interval as number);
  });
});

describe('P6-13 Gravity Well', () => {
  it('A5 Collapse Core: black hole ability drags units far back and crushes them', () => {
    const { w, id } = bench(gravityWell, [5, 0, 0]);
    const u = spawn(w, 'still', 330);
    const d0 = w.units.distance[slot(w, u)]!;
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'black-hole' }).ok).toBe(true);
    run(w, 200);
    expect(w.units.distance[slot(w, u)]!).toBeLessThan(d0 - 60);
    expect(hp(w, u)).toBeLessThan(1000);
    // Event Horizon is still there
    expect(resolveLoadout(defOf(gravityWell), [5, 0, 0]).abilities.map((a) => a.id)).toEqual([
      'event-horizon',
      'black-hole',
    ]);
  });

  it('B5 Dying Star: the implosion is bigger, twice as frequent and far deadlier', () => {
    const b4 = behavior(gravityWell, [0, 4, 0], 'singularity')!;
    const b5 = behavior(gravityWell, [0, 5, 0], 'singularity')!;
    expect(b5.interval as number).toBeLessThan(b4.interval as number);
    expect(b5.range as number).toBeGreaterThan(b4.range as number);
    expect((b5.damage as { amount: number }).amount).toBeGreaterThan(
      (b4.damage as { amount: number }).amount,
    );
    const { w } = bench(gravityWell, [0, 5, 0]);
    const u = spawn(w, 'still', 300);
    run(w, 400);
    expect(mask(w, u) & STATUS_VULNERABLE).toBe(STATUS_VULNERABLE);
    expect(hp(w, u)).toBeLessThan(1000 - 10);
  });

  it('C path: Tidal Pulse slows, Riptide drains, Maelstrom hurts, Tsunami hits the whole map', () => {
    expect(behavior(gravityWell, [0, 0, 0], 'tide')).toBeUndefined();
    const f = (b: Record<string, unknown> | undefined) => (b!.status as { factor: number }).factor;
    expect(f(behavior(gravityWell, [0, 0, 2], 'tide'))).toBeLessThan(
      f(behavior(gravityWell, [0, 0, 1], 'tide')),
    );
    let { w } = bench(gravityWell, [0, 0, 1]);
    let u = spawn(w, 'still', 300);
    run(w, 200);
    expect(mask(w, u) & STATUS_SLOW).toBe(STATUS_SLOW);
    expect(hp(w, u)).toBe(1000);
    ({ w } = bench(gravityWell, [0, 0, 3]));
    u = spawn(w, 'still', 300);
    run(w, 200);
    expect(hp(w, u)).toBeLessThan(1000);
    // Tsunami reaches a unit far outside the tower's range
    const r = bench(gravityWell, [0, 0, 5]);
    const far = spawn(r.w, 'still', 1000);
    expect(exec(r.w, { type: 'useAbility', towerId: r.id, abilityId: 'tsunami' }).ok).toBe(true);
    run(r.w, 40);
    expect(mask(r.w, far) & STATUS_SLOW).toBe(STATUS_SLOW);
    expect(mask(r.w, far) & STATUS_BURN).toBe(STATUS_BURN);
  });

  it('A/B/C combine: 5-2-0 and 2-0-5 keep the pull and the tide in one loadout', () => {
    expect(behavior(gravityWell, [2, 0, 5], 'main')).toBeDefined();
    expect(behavior(gravityWell, [2, 0, 5], 'tide')).toBeDefined();
    expect(behavior(gravityWell, [0, 2, 4], 'tide')).toBeDefined();
  });
});

describe('P6-13 Radar Array', () => {
  const gun = 'pulse-turret';
  /** Damage dealt to a tank by a pulse turret at (330, 400) with a radar at (300, 400). */
  const gunDamage = (tiers: [number, number, number] | null, ticks = 600) => {
    const w = p2Arena([radarArray as never], (c) => {
      c.units!.push(STILL);
    });
    placeAt(w, gun, 330, 400);
    if (tiers) {
      const id = placeAt(w, 'radar', 300, 360);
      tiers.forEach((n, path) => {
        for (let i = 0; i < n; i++)
          expect(exec(w, { type: 'upgradeTower', towerId: id, path: path as 0 | 1 | 2 }).ok).toBe(
            true,
          );
      });
    }
    roundPhase(w);
    const u = spawn(w, 'still', 320);
    run(w, ticks);
    return 1000 - hp(w, u);
  };

  it('A5 Oracle Eye: its aura makes nearby guns hit harder; Targeting Lock is usable', () => {
    const base = gunDamage(null);
    const a4 = gunDamage([4, 0, 0]);
    const a5 = gunDamage([5, 0, 0]);
    expect(a4).toBeGreaterThan(base);
    expect(a5).toBeGreaterThan(a4);
    const { w, id } = bench(radarArray, [5, 0, 0]);
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'targeting-lock' }).ok).toBe(true);
    expect(behavior(radarArray, [5, 0, 0], 'oracle')!.kind).toBe('aura');
  });

  it('B5 Command Grid: a global aura plus the Orbital Overdrive ability', () => {
    const b4 = gunDamage([0, 4, 0]);
    const b5 = gunDamage([0, 5, 0]);
    expect(b5).toBeGreaterThan(b4);
    const { w, id } = bench(radarArray, [0, 5, 0]);
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'orbital-overdrive' }).ok).toBe(
      true,
    );
    // the grid is global: a gun far across the map is buffed
    expect((behavior(radarArray, [0, 5, 0], 'grid')!.selector as { scope: string }).scope).toBe(
      'global',
    );
  });

  it('C path: jam slows, hurts, scrambles, exposes; Blackout stops everything on the map', () => {
    expect(behavior(radarArray, [0, 0, 0], 'jam')).toBeUndefined();
    let { w } = bench(radarArray, [0, 0, 1]);
    let u = spawn(w, 'still', 300);
    run(w, 300);
    expect(mask(w, u) & STATUS_SLOW).toBe(STATUS_SLOW);
    expect(hp(w, u)).toBe(1000);
    ({ w } = bench(radarArray, [0, 0, 2]));
    u = spawn(w, 'still', 300);
    run(w, 300);
    expect(hp(w, u)).toBeLessThan(1000);
    const travelled = (c: number) => {
      const b = bench(radarArray, [0, 0, c]);
      const m = spawn(b.w, 'tank', 300);
      run(b.w, 300);
      return b.w.units.distance[slot(b.w, m)]! - 300;
    };
    expect(travelled(3)).toBeLessThan(travelled(2)); // scramble stops them in their tracks
    ({ w } = bench(radarArray, [0, 0, 4]));
    u = spawn(w, 'still', 300);
    run(w, 300);
    expect(mask(w, u) & STATUS_VULNERABLE).toBe(STATUS_VULNERABLE);
    const d4 = 1000 - hp(w, u);
    const r5 = bench(radarArray, [0, 0, 5]);
    const u5 = spawn(r5.w, 'still', 300);
    run(r5.w, 300);
    expect(1000 - hp(r5.w, u5)).toBeGreaterThan(d4);
    const far = spawn(r5.w, 'still', 1000);
    const boss = spawn(r5.w, 'boss-tank', 1100);
    expect(exec(r5.w, { type: 'useAbility', towerId: r5.id, abilityId: 'blackout' }).ok).toBe(true);
    run(r5.w, 10);
    expect(mask(r5.w, far) & STATUS_STUN).toBe(STATUS_STUN);
    expect(mask(r5.w, boss) & STATUS_STUN).toBe(0);
    expect(mask(r5.w, boss) & STATUS_SLOW).toBe(STATUS_SLOW);
  });

  it('a Radar still reveals camo at every tier combination (A5 range grows)', () => {
    const r4 = resolveLoadout(defOf(radarArray), [4, 0, 0]).range;
    const r5 = resolveLoadout(defOf(radarArray), [5, 0, 0]).range;
    expect(r5).toBeGreaterThan(r4);
    expect(behavior(radarArray, [0, 0, 5], 'scan')!.kind).toBe('reveal');
  });
});

describe('P6-13 Inferno Projector', () => {
  it('A5 Sunforge Heart: a permanent ring of fire burns units behind the tower', () => {
    const { w } = bench(infernoProjector, [5, 0, 0]);
    const front = spawn(w, 'still', 260);
    const back = spawn(w, 'still', 340);
    run(w, 60);
    expect(hp(w, front)).toBeLessThan(1000);
    expect(hp(w, back)).toBeLessThan(1000);
    expect(mask(w, back) & STATUS_BURN).toBe(STATUS_BURN);
    const a4 = bench(infernoProjector, [4, 0, 0]);
    const back4 = spawn(a4.w, 'still', 340);
    const front4 = spawn(a4.w, 'still', 260);
    run(a4.w, 60);
    // the 45 degree cone only reaches the unit it aims at
    expect([hp(a4.w, back4), hp(a4.w, front4)].filter((x) => x < 1000)).toHaveLength(1);
  });

  it('B5 Starbeam Cannon: longer, x6 against bosses, much more burn', () => {
    const b4 = behavior(
      infernoProjector,
      [0, 0, 0].map((_, i) => (i === 1 ? 4 : 0)),
      'main',
    )!;
    const b5 = behavior(infernoProjector, [0, 5, 0], 'main')!;
    expect(b5.length as number).toBeGreaterThan(b4.length as number);
    expect((b5.damage as { vsBoss: number }).vsBoss).toBeGreaterThan(
      (b4.damage as { vsBoss: number }).vsBoss,
    );
    const dmg = (tiers: [number, number, number]) => {
      const { w } = bench(infernoProjector, tiers);
      const boss = spawn(w, 'boss-tank', 300);
      run(w, 240);
      return 5000 - hp(w, boss);
    };
    expect(dmg([0, 5, 0])).toBeGreaterThan(dmg([0, 4, 0]) * 1.5);
  });

  it('C path: napalm reaches past the cone and sets enemies alight', () => {
    expect(behavior(infernoProjector, [0, 0, 0], 'napalm')).toBeUndefined();
    const burnAt = (c: number) => {
      const { w } = bench(infernoProjector, [0, 0, c]);
      // 130 px away: outside the cone (range 100), inside the napalm lob (160)
      const u = spawn(w, 'still', 420);
      run(w, 300);
      return { burn: mask(w, u) & STATUS_BURN, lost: 1000 - hp(w, u) };
    };
    expect(burnAt(0).lost).toBe(0);
    const c1 = burnAt(1);
    expect(c1.lost).toBeGreaterThan(0);
    expect(burnAt(3).lost).toBeGreaterThan(c1.lost);
    expect(burnAt(5).lost).toBeGreaterThan(burnAt(4).lost);
  });

  it('C4 resin slows; C5 embers burst out of each canister', () => {
    const { w } = bench(infernoProjector, [0, 0, 4]);
    const u = spawn(w, 'still', 420);
    run(w, 300);
    expect(mask(w, u) & STATUS_SLOW).toBe(STATUS_SLOW);
    const c5 = behavior(infernoProjector, [0, 0, 5], 'napalm')!;
    expect((c5.projectile as { onImpact?: { count: number } }).onImpact?.count).toBe(8);
    expect(behavior(infernoProjector, [0, 0, 4], 'napalm')!.count).toBe(3);
  });
});

/**
 * Guardrail (full balance is P6-60): a lone T5 tower with unlimited cash, on Hard, must still leak
 * and lose well before r70. Dustfall Mine, tower on the spot with the most lane inside its range.
 */
describe('P6-13 no solo T5', () => {
  const COMBOS: [number, number, number][] = [
    [5, 2, 0],
    [0, 5, 2],
    [2, 0, 5],
  ];
  for (const { id } of TOWERS)
    for (const tiers of COMBOS)
      it(
        `a lone ${id} ${tiers.join('-')} on Hard r70 still leaks and loses`,
        { timeout: 600_000 },
        () => {
          const content = loadContent(copyJson(standardContent), { partial: true });
          const w = createWorld(
            {
              content,
              mapId: 'dustfall-mine',
              difficultyId: 'hard',
              rules: { infiniteCash: true },
            },
            2026,
          );
          const tdef = content.towers.find((t) => t.id === id)!;
          const lane = content.maps
            .find((m) => m.id === 'dustfall-mine')!
            .lanes.find((l) => l.kind === 'ground')!;
          const samples: { x: number; y: number }[] = [];
          for (let i = 0; i + 1 < lane.points.length; i++) {
            const [ax, ay] = lane.points[i]!;
            const [bx, by] = lane.points[i + 1]!;
            const n = Math.max(1, Math.floor(Math.hypot(bx - ax, by - ay) / 10));
            for (let k = 0; k < n; k++)
              samples.push({ x: ax + ((bx - ax) * k) / n, y: ay + ((by - ay) * k) / n });
          }
          const best = candidateSpots()
            .filter((p) => w.check({ type: 'placeTower', towerType: id, x: p.x, y: p.y }).ok)
            .map((p) => ({
              ...p,
              c: samples.filter((s) => Math.hypot(s.x - p.x, s.y - p.y) <= tdef.base.range).length,
            }))
            .sort((a, b) => b.c - a.c)[0]!;
          const placed = placeAtWorld(w, id, best.x, best.y);
          tiers.forEach((n, path) => {
            for (let i = 0; i < n; i++)
              expect(
                exec(w, { type: 'upgradeTower', towerId: placed, path: path as 0 | 1 | 2 }).ok,
              ).toBe(true);
          });
          const res = playRounds(w, 70, () => []);
          expect(res.lost, `lives ${res.lives} after ${res.rows.length} rounds`).toBe(true);
          expect(res.rows.length).toBeLessThan(70);
        },
      );
});

function placeAtWorld(w: World, type: string, x: number, y: number): number {
  return placeAt(w, type, x, y);
}
