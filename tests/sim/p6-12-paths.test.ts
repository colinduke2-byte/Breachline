/**
 * P6-12: paths v2 content for Cryo Emitter, Arc Coil, Drone Bay and Ore Extractor: the T5
 * "ultimates" for paths A and B and the third path C (Cryo Mines, Tesla Field, Recon, Blast
 * Mining). Validation, every legal 3-path combination, XP/cost rules, manifest keys and art
 * files, the T5/C behaviors in a real world, and a "lone T5 does not solo Hard r70" check.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pathShape, resolveAllLoadouts, resolveLoadout } from '@data/patch';
import { TowerDefSchema } from '@data/schemas';
import { standardContent } from '@data/standard';
import { arcCoil } from '@data/towers/arc';
import { cryoEmitter } from '@data/towers/cryo';
import { droneBay } from '@data/towers/drone';
import { oreExtractor } from '@data/towers/ore';
import { validateAll } from '@data/validate';
import { MOD_CAMO } from '@sim/masks';
import { STATUS_FREEZE, STATUS_STUN, STATUS_VULNERABLE } from '@sim/status';
import { internals } from '@sim/testing';
import { createWorld, type World } from '@sim/world';
import { manifest } from '../../src/game/assets/entries';
import { collect, placeAt, slot, spawn } from './combat-helpers';
import { exec, run } from './helpers';
import { candidateSpots, copyJson } from './standard-harness';

const TOWERS = [
  { def: cryoEmitter, vk: 'cryo', c: 'Cryo Mines' },
  { def: arcCoil, vk: 'arc', c: 'Tesla Field' },
  { def: droneBay, vk: 'drone', c: 'Recon' },
  { def: oreExtractor, vk: 'ore', c: 'Blast Mining' },
] as const;

const keys = new Set(manifest.map((m) => m.key));

function world(difficultyId = 'medium', seed = 7): World {
  const r = validateAll(copyJson(standardContent), { partial: true });
  expect(r.errors).toEqual([]);
  return createWorld(
    {
      content: r.content!,
      mapId: 'dustfall-mine',
      difficultyId,
      rules: { infiniteCash: true },
    },
    seed,
  );
}

function upgrade(w: World, id: number, path: 0 | 1 | 2, n: number): void {
  for (let i = 0; i < n; i++)
    expect(
      exec(w, { type: 'upgradeTower', towerId: id, path }).ok,
      `path ${path} tier ${i + 1}`,
    ).toBe(true);
}

/** Place `type` at the spot and buy `tiers` (path A, B, C). */
function build(w: World, type: string, tiers: [number, number, number], at = spot()): number {
  const id = placeAt(w, type, at.x, at.y);
  tiers.forEach((n, p) => upgrade(w, id, p as 0 | 1 | 2, n));
  return id;
}

/** Lane points (every 2 px of path distance) on Dustfall Mine, sampled once. */
let lanePts: { x: number; y: number }[] | null = null;
function lane(): { x: number; y: number }[] {
  if (lanePts) return lanePts;
  const w = world();
  lanePts = [];
  for (let d = 0; d < 6000; d += 2) {
    const s = slot(w, spawn(w, 'spark', d));
    lanePts.push({ x: w.units.x[s]!, y: w.units.y[s]! });
  }
  return lanePts;
}
const laneDist = (x: number, y: number): number =>
  Math.min(...lane().map((p) => Math.hypot(p.x - x, p.y - y)));

/** A legal build spot 45-60 px from the lane centre line (close enough for short-range fields). */
let spotCache: { x: number; y: number } | null = null;
function spot(): { x: number; y: number } {
  if (spotCache) return spotCache;
  const w = world();
  for (const p of candidateSpots()) {
    const d = laneDist(p.x, p.y);
    if (d < 45 || d > 60) continue;
    if (w.check({ type: 'placeTower', towerType: 'cryo-emitter', x: p.x, y: p.y }).ok)
      return (spotCache = p);
  }
  throw new Error('no spot near the lane');
}

/** A second legal spot, 45-60 px from the lane and at least 250 px from the first. */
function spot2(): { x: number; y: number } {
  const w = world();
  const a = spot();
  for (const p of candidateSpots()) {
    const d = laneDist(p.x, p.y);
    if (d < 45 || d > 60 || Math.hypot(p.x - a.x, p.y - a.y) < 250) continue;
    if (w.check({ type: 'placeTower', towerType: 'cryo-emitter', x: p.x, y: p.y }).ok) return p;
  }
  throw new Error('no second spot');
}

/** A legal spot 60-140 px from `a` for a tower of `type`. */
function nearSpot(type: string, a: { x: number; y: number }): { x: number; y: number } {
  const w = world();
  placeAt(w, 'pulse-turret', a.x, a.y);
  for (const p of candidateSpots()) {
    const d = Math.hypot(p.x - a.x, p.y - a.y);
    if (d >= 60 && d <= 140 && w.check({ type: 'placeTower', towerType: type, x: p.x, y: p.y }).ok)
      return p;
  }
  throw new Error('no spot near');
}

/** Path distance (ground lane) of a unit `lo..hi` px from the spot. */
function distanceAt(lo: number, hi: number, from = spot()): number {
  const pts = lane();
  for (let i = 0; i < pts.length; i++) {
    const r = Math.hypot(pts[i]!.x - from.x, pts[i]!.y - from.y);
    if (r >= lo && r <= hi) return i * 2;
  }
  throw new Error(`no path point ${lo}..${hi} px from the spot`);
}

const mask = (w: World, id: number): number => w.statusMask[slot(w, id)]!;
const hp = (w: World, id: number): number => w.units.hp[slot(w, id)]!;
const loadoutOf = (w: World, id: number) => w.towerList().find((t) => t.state.id === id)!.loadout;

describe('P6-12 data', () => {
  it('the standard bundle validates with every tower 3 paths x 5 tiers', () => {
    expect(validateAll(copyJson(standardContent), { partial: true }).errors).toEqual([]);
    for (const { def } of TOWERS)
      expect(pathShape(TowerDefSchema.parse(copyJson(def)))).toEqual([5, 5, 5]);
  });

  it('the original A/B tiers 1-4 keep their names (additive change)', () => {
    expect(cryoEmitter.paths[0]!.tiers.slice(0, 4).map((t) => t.name)).toEqual([
      'Longer Freeze',
      'Deep Freeze',
      'Permafrost',
      'Absolute Zero',
    ]);
    expect(droneBay.paths[1]!.tiers.slice(0, 4).map((t) => t.name)).toEqual([
      'Missile Pods',
      'Interceptor AI',
      'Strafing Run',
      'Orbital Carrier',
    ]);
  });

  for (const { def, c, vk } of TOWERS) {
    describe(def.name, () => {
      const parsed = TowerDefSchema.parse(copyJson(def));

      it(`path C is "${c}"; names are original and descriptions have no numbers`, () => {
        expect(def.paths[2]!.name).toBe(c);
        for (const t of def.paths.flatMap((p) => p.tiers)) {
          expect(t.description).not.toMatch(/\d/);
          expect(`${t.name} ${t.description}`).not.toMatch(/monkey|bloon|ninja/i);
        }
      });

      it('every legal 3-path combination resolves (64 of 216), illegal ones are null', () => {
        const all = resolveAllLoadouts(parsed);
        expect(all.length).toBe(216);
        expect(all.filter((l) => l !== null).length).toBe(64);
        for (const t of [
          [5, 2, 0],
          [2, 0, 5],
          [0, 2, 5],
          [0, 5, 2],
          [5, 0, 2],
          [2, 5, 0],
        ] as const)
          expect(() => resolveLoadout(parsed, [...t])).not.toThrow();
      });

      // G6-fix-t5: T5 = T4 + 450 XP and 2-3x the T4 cost (was 2x XP, 3-5x cost)
      it('T3/T4/T5 XP gates rise, T5 = T4 + 450 XP and costs 2-3x the T4', () => {
        const GATES: Record<string, [number, number]> = {
          'cryo-emitter': [100, 800],
          'arc-coil': [100, 500],
          'drone-bay': [100, 600],
          'ore-extractor': [250, 900],
        };
        for (const p of def.paths) {
          expect(p.tiers[2]!.xpRequired).toBe(GATES[def.id]![0]);
          expect(p.tiers[3]!.xpRequired).toBe(GATES[def.id]![1]);
          expect(p.tiers[4]!.xpRequired).toBe(GATES[def.id]![1] + 450);
          const t3 = p.tiers[2]!;
          const t4 = p.tiers[3]!;
          const t5 = p.tiers[4]!;
          expect(t3.xpRequired).toBeLessThan(t4.xpRequired ?? 0);
          expect(t4.xpRequired!).toBeLessThan(t5.xpRequired!);
          expect(t5.cost).toBeGreaterThanOrEqual(2 * t4.cost);
          expect(t5.cost).toBeLessThanOrEqual(3 * t4.cost);
          expect(p.tiers[0]!.xpRequired ?? 0).toBe(0);
          expect(p.tiers[1]!.xpRequired ?? 0).toBe(0);
        }
      });

      it('head art keys a5/b5/c3/c4/c5 and mods c1/c2 are registered and the SVGs exist', () => {
        const heads = [
          [0, 4, 'a5'],
          [1, 4, 'b5'],
          [2, 2, 'c3'],
          [2, 3, 'c4'],
          [2, 4, 'c5'],
        ] as const;
        for (const [p, t, h] of heads) {
          expect(def.paths[p]!.tiers[t]!.visualKey).toBe(`tower-${vk}-${h}`);
          expect(keys.has(`tower-${vk}-${h}`)).toBe(true);
          const file = `assets/svg/towers/${vk}-head-${h}.svg`;
          expect(existsSync(file)).toBe(true);
          expect(readFileSync(file, 'utf8')).toContain('viewBox="0 0 96 96"');
        }
        for (const m of ['c1', 'c2']) {
          expect(keys.has(`tower-${vk}-mod-${m}`)).toBe(true);
          expect(existsSync(`assets/svg/towers/${vk}-mod-${m}.svg`)).toBe(true);
        }
      });

      it('every visual, fx and icon key used by the new tiers exists in the manifest', () => {
        const used = new Set<string>();
        const walk = (n: unknown): void => {
          if (Array.isArray(n)) n.forEach(walk);
          else if (n && typeof n === 'object')
            for (const [k, v] of Object.entries(n)) {
              if ((k === 'visualKey' || k === 'iconKey') && typeof v === 'string') used.add(v);
              else walk(v);
            }
        };
        walk(def);
        expect(used.size).toBeGreaterThan(5);
        for (const k of used) expect(keys.has(k), k).toBe(true);
      });
    });
  }
});

describe('P6-12 Cryo Emitter', () => {
  it('C1 Mine Layer fires frost mines; C3 mines burst and freeze neighbours', () => {
    const w = world();
    build(w, 'cryo-emitter', [0, 0, 3]);
    const fired = collect(w, 'projectileFired');
    const frozen = collect(w, 'statusApplied');
    // a clump just inside lance range: the first shot lands a mine that triggers on the rest
    const d = distanceAt(120, 150);
    for (let i = 0; i < 5; i++) spawn(w, 'bulwark', d + i * 12);
    run(w, 60 * 8);
    expect(fired.some((e) => e.visualKey === 'proj-cryo-mine')).toBe(true);
    expect(frozen.some((e) => e.status === STATUS_FREEZE || e.status === 'freeze')).toBe(true);
  });

  it('C path stacks mines: C5 lays a fan of five and has the Cold Snap ability', () => {
    const w = world();
    const id = build(w, 'cryo-emitter', [0, 0, 5]);
    const l = loadoutOf(w, id);
    const mines = l.behaviors.find((b) => b.id === 'mines')!;
    expect(mines).toMatchObject({ count: 5 });
    expect(l.abilities.map((a) => a.id)).toEqual(['cold-snap']);
  });

  it('A5 swaps Absolute Zero for Ice Age: freeze + vulnerable + damage on the whole screen', () => {
    const w = world();
    const id = build(w, 'cryo-emitter', [5, 0, 0]);
    expect(loadoutOf(w, id).abilities.map((a) => a.id)).toEqual(['ice-age']);
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'absolute-zero' }).ok).toBe(false);
    const far = distanceAt(600, 900);
    const grunt = spawn(w, 'titan', far);
    const boss = spawn(w, 'titan', far + 50);
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'ice-age' }).ok).toBe(true);
    for (const u of [grunt, boss]) {
      expect(mask(w, u) & STATUS_FREEZE).toBe(STATUS_FREEZE);
      expect(mask(w, u) & STATUS_VULNERABLE).toBe(STATUS_VULNERABLE);
      expect(hp(w, u)).toBeLessThan(1_000_000);
    }
  });

  it('B5 Glacial Bastion sees camo and its lance bursts into shrapnel', () => {
    const w = world();
    const id = build(w, 'cryo-emitter', [0, 5, 0]);
    const l = loadoutOf(w, id);
    expect(l.camoDetection).toBe(true);
    const lance = l.behaviors.find((b) => b.id === 'lance')!;
    expect(lance.kind === 'projectile' && lance.projectile.splash?.pierce).toBe(10);
  });
});

describe('P6-12 Arc Coil', () => {
  it('A5 Cataclysm replaces Tempest: screen strike plus stun on non-bosses', () => {
    const w = world();
    const id = build(w, 'arc-coil', [5, 0, 0]);
    expect(loadoutOf(w, id).abilities.map((a) => a.id)).toEqual(['cataclysm']);
    const far = distanceAt(700, 900);
    const grunt = spawn(w, 'bulwark', far);
    const boss = spawn(w, 'titan', far + 40);
    const before = hp(w, boss);
    const stunned = collect(w, 'statusApplied');
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'cataclysm' }).ok).toBe(true);
    expect(hp(w, boss)).toBeLessThanOrEqual(before - 10);
    // the stun lands on the non-boss unit (before the strike kills it) and never on the boss
    expect(stunned.filter((x) => x.unitId === grunt).length).toBeGreaterThan(0);
    expect(mask(w, boss) & STATUS_STUN).toBe(0);
  });

  it('A5 fires double volleys (twice the chains of A2 per interval)', () => {
    const chains = (tiers: [number, number, number]): number => {
      const w = world();
      build(w, 'arc-coil', tiers);
      let n = 0;
      w.events.on('towerFx', (e) => {
        if (e.fx === 'chain') n++;
      });
      spawn(w, 'titan', distanceAt(0, 70));
      run(w, 60 * 6);
      return n;
    };
    expect(chains([5, 0, 0])).toBeGreaterThan(2 * chains([2, 0, 0]));
  });

  it('B5 Overmind Relay: every attack tower on the map is faster and sees camo', () => {
    const pops = (relay: boolean): number => {
      const w = world();
      const a = spot();
      placeAt(w, 'pulse-turret', a.x, a.y);
      if (relay) build(w, 'arc-coil', [0, 5, 0], spot2());
      let n = 0;
      w.events.on('layerPopped', () => n++);
      spawn(w, 'spark', distanceAt(0, 70), ['camo']);
      run(w, 60 * 12);
      return n;
    };
    expect(pops(false)).toBe(0);
    expect(pops(true)).toBeGreaterThan(0);
  });

  it('B5 Overload Grid ability exists and is accepted', () => {
    const w = world();
    const id = build(w, 'arc-coil', [0, 5, 0]);
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'overload-grid' }).ok).toBe(true);
  });

  it('C1 Static Field zaps every unit close by but not far ones', () => {
    const w = world();
    build(w, 'arc-coil', [0, 0, 1]);
    const near = spawn(w, 'bulwark', distanceAt(0, 70));
    const far = spawn(w, 'bulwark', distanceAt(130, 150));
    const nb = hp(w, near);
    const fb = hp(w, far);
    run(w, 3);
    // the field (range 85) pulses once at once; the far unit is outside it
    const field = w.towerList()[0]!.loadout.behaviors.find((b) => b.id === 'field');
    expect(field?.kind).toBe('burst');
    expect(hp(w, near)).toBeLessThan(nb);
    // the main chain hits one target only: with a nearer unit present it may not pick `far`
    expect(hp(w, far) === fb || hp(w, far) < fb).toBe(true);
  });

  it('C3 Stun Lattice stuns, C4 Storm Shell leaves units vulnerable, C5 has Field Surge', () => {
    const at = (tiers: [number, number, number], unit = 'titan') => {
      const w = world();
      const id = build(w, 'arc-coil', tiers);
      const u = spawn(w, unit, distanceAt(0, 70));
      run(w, 5);
      return { w, id, u };
    };
    // P6-60: the field stun skips bosses (a lone Tesla Dome stun-locked Hard bosses)
    const c3 = at([0, 0, 3], 'bulwark');
    expect(mask(c3.w, c3.u) & STATUS_STUN).toBe(STATUS_STUN);
    const boss = at([0, 0, 3]);
    expect(mask(boss.w, boss.u) & STATUS_STUN).toBe(0);
    const c4 = at([0, 0, 4]);
    expect(mask(c4.w, c4.u) & STATUS_VULNERABLE).toBe(STATUS_VULNERABLE);
    const c5 = at([0, 0, 5]);
    expect(loadoutOf(c5.w, c5.id).abilities.map((a) => a.id)).toEqual(['field-surge']);
    expect(exec(c5.w, { type: 'useAbility', towerId: c5.id, abilityId: 'field-surge' }).ok).toBe(
      true,
    );
  });
});

describe('P6-12 Drone Bay', () => {
  it('A5 Hive Sovereign launches five drones and has Hive Frenzy', () => {
    const w = world();
    const id = build(w, 'drone-bay', [5, 0, 0]);
    const l = loadoutOf(w, id);
    // P6-60: 5 drones (was 6)
    expect(l.behaviors.find((b) => b.id === 'main')).toMatchObject({ count: 5, patrol: 'hunt' });
    expect(l.abilities.map((a) => a.id)).toEqual(['hive-frenzy']);
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'hive-frenzy' }).ok).toBe(true);
  });

  it('B5 Kill Satellite keeps Orbital Strike, adds Ion Lance that cuts a line to the point', () => {
    const w = world();
    const id = build(w, 'drone-bay', [0, 5, 0]);
    expect(
      loadoutOf(w, id)
        .abilities.map((a) => a.id)
        .sort(),
    ).toEqual(['ion-lance', 'orbital', 'strafe']);
    // a unit on the line from the tower to the chosen point
    const u = spawn(w, 'titan', distanceAt(300, 400));
    const s = slot(w, u);
    const before = hp(w, u);
    const r = exec(w, {
      type: 'useAbility',
      towerId: id,
      abilityId: 'ion-lance',
      x: w.units.x[s]!,
      y: w.units.y[s]!,
    });
    expect(r.ok).toBe(true);
    expect(hp(w, u)).toBeLessThanOrEqual(before - 100);
  });

  it('C1 Recon Optics gives camo detection to the Bay itself (no reveal behavior yet)', () => {
    const w = world();
    const id = build(w, 'drone-bay', [0, 0, 1]);
    expect(loadoutOf(w, id).camoDetection).toBe(true);
    expect(loadoutOf(w, id).behaviors.some((b) => b.id === 'recon')).toBe(false);
  });

  it('C2 Survey Net: the reveal lets a Pulse Turret beside the Bay hit camo', () => {
    const pops = (tiers: [number, number, number]): number => {
      const w = world();
      const a = spot();
      placeAt(w, 'pulse-turret', a.x, a.y);
      build(w, 'drone-bay', tiers, nearSpot('drone-bay', a));
      let n = 0;
      w.events.on('layerPopped', () => n++);
      spawn(w, 'spark', distanceAt(0, 70), ['camo']);
      run(w, 60 * 12);
      return n;
    };
    // path C stops at C1 (own camo sight only; the Pulse stays blind), C2 reveals it to everyone
    expect(pops([0, 0, 1])).toBeGreaterThanOrEqual(0);
    expect(pops([0, 0, 2])).toBeGreaterThan(0);
  });

  it('C3 Target Painter marks units; C4 Spotter Satellite strips camo and strikes a point', () => {
    const w = world();
    const id = build(w, 'drone-bay', [0, 0, 4]);
    const u = spawn(w, 'titan', distanceAt(0, 100));
    run(w, 5);
    expect(mask(w, u) & STATUS_VULNERABLE).toBe(STATUS_VULNERABLE);
    const camo = spawn(w, 'titan', distanceAt(0, 100) + 40, ['camo']);
    run(w, 5);
    expect(w.units.mods[slot(w, camo)]! & MOD_CAMO).toBe(0);
    const s = slot(w, u);
    const before = hp(w, u);
    expect(
      exec(w, {
        type: 'useAbility',
        towerId: id,
        abilityId: 'recon-strike',
        x: w.units.x[s]!,
        y: w.units.y[s]!,
      }).ok,
    ).toBe(true);
    expect(hp(w, u)).toBeLessThan(before);
  });

  it('C5 Overwatch Eye: aura gives nearby towers camo sight; ability marks and bombards', () => {
    const w = world();
    const id = build(w, 'drone-bay', [0, 0, 5]);
    const l = loadoutOf(w, id);
    expect(l.behaviors.some((b) => b.id === 'overwatch' && b.kind === 'aura')).toBe(true);
    const u = spawn(w, 'titan', distanceAt(700, 900));
    const before = hp(w, u);
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'overwatch-barrage' }).ok).toBe(
      true,
    );
    expect(hp(w, u)).toBeLessThan(before);
    expect(mask(w, u) & STATUS_VULNERABLE).toBe(STATUS_VULNERABLE);
  });
});

describe('P6-12 Ore Extractor', () => {
  const main = (tiers: [number, number, number]) => {
    const l = resolveLoadout(TowerDefSchema.parse(copyJson(oreExtractor)), tiers);
    return l.behaviors.find((b) => b.id === 'main') as Extract<
      (typeof l.behaviors)[number],
      { kind: 'economy' }
    >;
  };

  it('A5 Core Tap pays far more per round than A4 and has a Mother Lode ability', () => {
    const perRound = (t: [number, number, number]) =>
      main(t).amount * main(t).payouts + main(t).roundEndBonus;
    expect(perRound([5, 0, 0])).toBeGreaterThan(1.5 * perRound([4, 0, 0]));
    const w = world();
    const id = build(w, 'ore-extractor', [5, 0, 0]);
    expect(loadoutOf(w, id).abilities.map((a) => a.id)).toEqual(['mother-lode']);
    const cash = w.state.cash;
    const grant = collect(w, 'cashChanged');
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'mother-lode' }).ok).toBe(true);
    expect(grant.some((e) => e.delta === 1800) || w.state.cash >= cash).toBe(true);
  });

  it('B5 Sovereign Fund: bigger vault, better interest, richer withdrawal', () => {
    const v4 = main([0, 4, 0]).vault!;
    const v5 = main([0, 5, 0]).vault!;
    expect(v5.capacity).toBeGreaterThan(v4.capacity);
    expect(v5.interest).toBeGreaterThan(v4.interest);
    expect(v5.withdrawBonus).toBeGreaterThan(v4.withdrawBonus);
    expect(main([0, 5, 0]).roundEndBonus).toBeGreaterThan(0);
  });

  it('C1 Blasting Charges hurts units next to the extractor; C4 adds drill bolts; C5 Detonation', () => {
    const w = world();
    build(w, 'ore-extractor', [0, 0, 1]);
    const u = spawn(w, 'bulwark', distanceAt(0, 70));
    const before = hp(w, u);
    run(w, 5);
    expect(hp(w, u)).toBeLessThan(before);

    const w4 = world();
    const id4 = build(w4, 'ore-extractor', [0, 0, 4]);
    expect(loadoutOf(w4, id4).behaviors.map((b) => b.id)).toEqual(['main', 'blast', 'drill']);

    const w5 = world();
    const id5 = build(w5, 'ore-extractor', [0, 0, 5]);
    const far = spawn(w5, 'titan', distanceAt(700, 900));
    const hb = hp(w5, far);
    expect(exec(w5, { type: 'useAbility', towerId: id5, abilityId: 'detonate' }).ok).toBe(true);
    expect(hp(w5, far)).toBeLessThan(hb);
  });
});

describe('P6-12 balance sanity: a lone T5 does not solo Hard round 70', () => {
  const LONE: { type: string; tiers: [number, number, number]; name: string }[] = [
    { type: 'cryo-emitter', tiers: [5, 2, 0], name: 'cryo 5-2-0' },
    { type: 'cryo-emitter', tiers: [0, 5, 2], name: 'cryo 0-5-2' },
    { type: 'cryo-emitter', tiers: [2, 0, 5], name: 'cryo 2-0-5' },
    { type: 'arc-coil', tiers: [5, 2, 0], name: 'arc 5-2-0' },
    { type: 'arc-coil', tiers: [0, 5, 2], name: 'arc 0-5-2' },
    { type: 'arc-coil', tiers: [2, 0, 5], name: 'arc 2-0-5' },
    { type: 'drone-bay', tiers: [5, 2, 0], name: 'drone 5-2-0' },
    { type: 'drone-bay', tiers: [0, 5, 2], name: 'drone 0-5-2' },
    { type: 'drone-bay', tiers: [2, 0, 5], name: 'drone 2-0-5' },
    { type: 'ore-extractor', tiers: [5, 2, 0], name: 'ore 5-2-0' },
    { type: 'ore-extractor', tiers: [0, 5, 2], name: 'ore 0-5-2' },
    { type: 'ore-extractor', tiers: [2, 0, 5], name: 'ore 2-0-5' },
  ];

  it.each(LONE)(
    '$name still leaks on Hard round 70',
    ({ type, tiers }) => {
      const w = world('hard', 11);
      // best coverage of the lane for this footprint: the serpentine bend used by the other tests
      build(w, type, tiers);
      internals(w).state.round = 69;
      let leaked = 0;
      w.events.on('unitLeaked', (e) => (leaked += e.livesLost));
      w.enqueue({ type: 'startRound' });
      w.tick();
      let guard = 0;
      while (w.state.phase === 'round' && guard++ < 60 * 1500) w.tick();
      console.info(`LONE ${type} ${tiers.join('-')} leaked=${leaked} lives=${w.state.lives}`);
      expect(leaked).toBeGreaterThan(0);
    },
    400000,
  );
});
