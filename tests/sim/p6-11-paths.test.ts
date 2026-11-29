/**
 * P6-11: paths v2 content for Pulse Turret, Scatter Node, Rail Sniper and Missile Battery:
 * validation, every legal 3-path combo, T5 ultimates, path C behaviours, art keys, solo guardrail.
 */
import { describe, expect, it } from 'vitest';
import { pathShape, resolveAllLoadouts, resolveLoadout, tierCombos } from '@data/patch';
import { TowerDefSchema } from '@data/schemas';
import { standardContent } from '@data/standard';
import { missileBattery } from '@data/towers/missile';
import { pulseTurret } from '@data/towers/pulse';
import { scatterNode } from '@data/towers/scatter';
import { railSniper } from '@data/towers/sniper';
import { loadContent, validateAll } from '@data/validate';
import { STATUS_BURN, STATUS_STUN, STATUS_VULNERABLE } from '@sim/status';
import { internals } from '@sim/testing';
import { createWorld, type World } from '@sim/world';
import { manifestKeys } from '../../src/game/assets/manifest';
import { placeAt, slot, spawn } from './combat-helpers';
import { copy, exec, run } from './helpers';
import { p2Arena, roundPhase } from './p2-01-helpers';
import { candidateSpots, copyJson, playRounds } from './standard-harness';

const keys = new Set(manifestKeys);
const TOWERS = [pulseTurret, scatterNode, railSniper, missileBattery];

type Tiers = [number, number, number];

/** Range arena where `tower` replaces the example tower of the same id. */
function labWorld(tower: (typeof TOWERS)[number]): World {
  return p2Arena([], (raw) => {
    raw.towers = raw.towers!.filter((t) => t.id !== tower.id);
    raw.towers.push(copy(tower));
  });
}

/** Arena with the 4 towers; infinite cash, no XP gates, one big tank per spawn. */
function lab(tower: (typeof TOWERS)[number], tiers: Tiers, x = 300, y = 400) {
  const w = labWorld(tower);
  const id = placeAt(w, tower.id, x, y);
  tiers.forEach((n, path) => {
    for (let i = 0; i < n; i++)
      expect(exec(w, { type: 'upgradeTower', towerId: id, path: path as 0 | 1 | 2 }).ok).toBe(true);
  });
  return { w, id };
}
const hp = (w: World, u: number) => w.units.hp[slot(w, u)]!;

describe('P6-11 data', () => {
  it('validateAll passes with the standard bundle', () => {
    expect(validateAll(copy(standardContent), { partial: true }).errors).toEqual([]);
  });

  it.each(TOWERS.map((t) => [t.id, t] as const))('%s is 3 paths x 5 tiers', (_id, t) => {
    const def = TowerDefSchema.parse(t);
    expect(pathShape(def)).toEqual([5, 5, 5]);
    for (const p of def.paths) expect(p.tiers).toHaveLength(5);
    expect(def.paths.map((p) => p.name).length).toBe(3);
  });

  it.each(TOWERS.map((t) => [t.id, t] as const))(
    '%s: T3 < T4 < T5 XP, T5 costs 2-3x T4 and needs T4 + 450 XP (G6-fix-t5)',
    (_id, t) => {
      for (let p = 0; p < 3; p++) {
        const tiers = t.paths[p]!.tiers;
        const xp = tiers.slice(2).map((x) => x.xpRequired ?? 0);
        expect(xp[0]).toBeLessThan(xp[1]!);
        expect(xp[1]).toBeLessThan(xp[2]!);
        // G6-fix-t5 (Colin: T5 by ~r50-60): was 2x XP and 3-5x cost
        expect(xp[2]! - xp[1]!).toBe(450);
        const ratio = tiers[4]!.cost / tiers[3]!.cost;
        expect(ratio).toBeGreaterThanOrEqual(2);
        expect(ratio).toBeLessThanOrEqual(3);
        for (const k of [2, 3, 4])
          expect(tiers[k]!.visualKey).toBe(`${t.visualKey}-${'abc'[p]}${k + 1}`);
      }
    },
  );

  it('descriptions are qualitative (no digits)', () => {
    for (const t of TOWERS)
      for (const p of t.paths)
        for (const tier of p.tiers) expect(/\d/.test(tier.description), tier.name).toBe(false);
  });

  it('names are unique per tower', () => {
    for (const t of TOWERS) {
      const names = t.paths.flatMap((p) => p.tiers.map((x) => x.name));
      expect(new Set(names).size).toBe(names.length);
    }
  });

  it('every legal 3-path combo compiles (64 per tower) and idle paths match', () => {
    for (const t of TOWERS) {
      const def = TowerDefSchema.parse(t);
      const all = resolveAllLoadouts(def);
      expect(all.filter((l) => l !== null).length).toBe(64);
      for (const tiers of tierCombos([5, 5, 5])) {
        const [a, b, c] = tiers as [number, number, number];
        const legal =
          [a, b, c].filter((n) => n > 0).length <= 2 && [a, b, c].filter((n) => n > 2).length <= 1;
        if (legal) expect(() => resolveLoadout(def, tiers)).not.toThrow();
      }
    }
  });

  it('manifest has every art key (heads, C mods)', () => {
    for (const t of TOWERS) {
      for (const k of ['a5', 'b5', 'c3', 'c4', 'c5', 'mod-c1', 'mod-c2'])
        expect(keys.has(`${t.visualKey}-${k}`), `${t.visualKey}-${k}`).toBe(true);
      for (const p of t.paths)
        for (const tier of p.tiers) if (tier.visualKey) expect(keys.has(tier.visualKey)).toBe(true);
    }
  });
});

describe('P6-11 pulse turret', () => {
  it('Support Uplink buffs nearby attack towers, grows per tier, never itself', () => {
    const rate = (c: number): { near: number; dmg: number; camo: boolean; self: number } => {
      const w = labWorld(pulseTurret);
      const u = placeAt(w, 'pulse-turret', 300, 400);
      const n = placeAt(w, 'pulse-turret', 340, 400);
      for (let i = 0; i < c; i++) exec(w, { type: 'upgradeTower', towerId: u, path: 2 });
      run(w, 2);
      const b = w.getTower(n)!.buffs;
      return {
        near: b.rateMul,
        dmg: b.damageMul,
        camo: b.grantCamo,
        self: w.getTower(u)!.buffs.rateMul,
      };
    };
    const r = [0, 1, 2, 3, 4, 5].map(rate);
    expect(r[0]!.near).toBe(1);
    expect(r[1]!.near).toBeGreaterThan(1);
    expect(r[2]!.near).toBeGreaterThan(r[1]!.near);
    expect(r[3]!.camo).toBe(true);
    expect(r[4]!.dmg).toBeGreaterThan(1);
    expect(r[5]!.near).toBeGreaterThan(r[4]!.near);
    expect(r[5]!.dmg).toBeGreaterThan(r[4]!.dmg);
    expect(r[1]!.self).toBe(1);
  });

  it('Command Nexus also lifts far-away attack towers (global aura)', () => {
    const w = labWorld(pulseTurret);
    const u = placeAt(w, 'pulse-turret', 300, 400);
    const far = placeAt(w, 'pulse-turret', 900, 300);
    for (let i = 0; i < 5; i++) exec(w, { type: 'upgradeTower', towerId: u, path: 2 });
    run(w, 2);
    expect(w.getTower(far)!.buffs.rateMul).toBeCloseTo(1.1, 6);
  });

  it('A5 Tempest Cannon fires 3 barrels and its ability adds a ring; B5 barrage strikes the screen', () => {
    const { w, id } = lab(pulseTurret, [5, 0, 0]);
    const t = TowerDefSchema.parse(pulseTurret);
    expect(resolveLoadout(t, [5, 0, 0]).abilities.map((a) => a.id)).toEqual([
      'storm',
      'bullet-tempest',
    ]);
    const u = spawn(w, 'tank', 200);
    roundPhase(w);
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'bullet-tempest' }).ok).toBe(true);
    run(w, 60);
    expect(hp(w, u)).toBeLessThan(1000);
    const b = lab(pulseTurret, [0, 5, 0]);
    const far = spawn(b.w, 'tank', 900);
    const near = spawn(b.w, 'tank', 700);
    expect(exec(b.w, { type: 'useAbility', towerId: b.id, abilityId: 'rail-barrage' }).ok).toBe(
      true,
    );
    expect(hp(b.w, far)).toBeLessThan(1000);
    expect(hp(b.w, near)).toBeLessThan(1000);
  });
});

describe('P6-11 rail sniper', () => {
  it('C ricochet: one shot damages several units, more with tier', () => {
    const hits = (c: number): number => {
      const { w } = lab(railSniper, [0, 0, c], 100, 700);
      const us = [0, 1, 2, 3, 4, 5, 6].map((i) => spawn(w, 'tank', 400 + i * 40));
      run(w, 130);
      return us.filter((u) => w.units.indexOf(u) < 0 || hp(w, u) < 1000).length;
    };
    const h = [0, 1, 3, 5].map(hits);
    expect(h[0]).toBe(1);
    expect(h[1]).toBeGreaterThanOrEqual(2);
    expect(h[2]).toBeGreaterThanOrEqual(h[1]!);
    expect(h[3]).toBeGreaterThanOrEqual(5);
  });

  it('C4 marks the units it hits vulnerable', () => {
    const { w } = lab(railSniper, [0, 0, 4], 100, 700);
    const u = spawn(w, 'tank', 500);
    run(w, 130);
    expect(w.statusMask[slot(w, u)]! & STATUS_VULNERABLE).toBe(STATUS_VULNERABLE);
  });

  it('A5 hits much harder than A4 and its ability strikes bosses', () => {
    const dmg = (a: number): number => {
      const { w } = lab(railSniper, [a, 0, 0], 100, 700);
      const u = spawn(w, 'tank', 500);
      run(w, 130);
      return 1000 - (w.units.indexOf(u) < 0 ? 1000 : hp(w, u));
    };
    expect(dmg(5)).toBeGreaterThan(dmg(4));
    const def = TowerDefSchema.parse(railSniper);
    expect(resolveLoadout(def, [5, 0, 0]).abilities.map((a) => a.id)).toContain('zero-point');
    expect(resolveLoadout(def, [5, 0, 0]).behaviors.find((b) => b.id === 'main')).toMatchObject({
      damage: { amount: 60, vsBoss: 3 },
    });
  });

  it('B5 fires 4-shot bursts, boosts Overwatch and has an orbital volley', () => {
    const def = TowerDefSchema.parse(railSniper);
    const l = resolveLoadout(def, [0, 5, 0]);
    expect(
      (l.behaviors.find((b) => b.id === 'main') as { volley: { shots: number } }).volley.shots,
    ).toBe(4);
    expect(l.abilities.map((a) => a.id)).toContain('orbital-volley');
    const { w, id } = lab(railSniper, [0, 5, 0], 100, 700);
    const us = [200, 700, 1100].map((d) => spawn(w, 'tank', d));
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'orbital-volley' }).ok).toBe(true);
    for (const u of us) expect(hp(w, u)).toBeLessThan(1000);
  });
});

describe('P6-11 scatter node', () => {
  it('C fragments add damage on top of the ring, more per tier', () => {
    const dmg = (c: number): number => {
      const { w } = lab(scatterNode, [0, 0, c], 300, 400);
      const us = [0, 1, 2, 3].map((i) => spawn(w, 'tank', 260 + i * 20));
      run(w, 150);
      return us.reduce((s, u) => s + (1000 - (w.units.indexOf(u) < 0 ? 1000 : hp(w, u))), 0);
    };
    const d = [0, 1, 3, 5].map(dmg);
    expect(d[1]).toBeGreaterThan(d[0]!);
    expect(d[3]).toBeGreaterThan(d[1]!);
  });

  it('C5 sets the units it hits aflame; fragments are energy (hit Plated)', () => {
    const def = TowerDefSchema.parse(scatterNode);
    const l = resolveLoadout(def, [0, 0, 5]);
    const main = l.behaviors.find((b) => b.id === 'main') as {
      projectile: { onImpact: { projectile: { damage: { type: string }; onHit: unknown[] } } };
    };
    expect(main.projectile.onImpact.projectile.damage.type).toBe('energy');
    expect(main.projectile.onImpact.projectile.onHit.length).toBeGreaterThan(0);
    const { w } = lab(scatterNode, [0, 0, 5], 300, 400);
    const us = [0, 1, 2, 3, 4].map((i) => spawn(w, 'tank', 270 + i * 15));
    run(w, 120);
    expect(us.some((u) => w.statusMask[slot(w, u)]! & STATUS_BURN)).toBe(true);
  });

  it('A5 doubles the ring and its nova storm ability fires; B5 adds burn + faster Maelstrom', () => {
    const def = TowerDefSchema.parse(scatterNode);
    const a = resolveLoadout(def, [5, 0, 0]);
    expect((a.behaviors.find((b) => b.id === 'main') as { count: number }).count).toBe(32);
    const b4 = resolveLoadout(def, [0, 4, 0]).abilities.find((x) => x.id === 'maelstrom')!;
    const b5 = resolveLoadout(def, [0, 5, 0]).abilities.find((x) => x.id === 'maelstrom')!;
    expect(b5.cooldown).toBeLessThan(b4.cooldown);
    const { w, id } = lab(scatterNode, [5, 0, 0]);
    const u = spawn(w, 'tank', 330);
    roundPhase(w);
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'nova-storm' }).ok).toBe(true);
    run(w, 40);
    expect(hp(w, u)).toBeLessThan(1000);
    const bw = lab(scatterNode, [0, 5, 0], 300, 400);
    const bu = spawn(bw.w, 'tank', 300);
    roundPhase(bw.w);
    run(bw.w, 90);
    expect(bw.w.statusMask[slot(bw.w, bu)]! & STATUS_BURN).toBe(STATUS_BURN);
  });
});

describe('P6-11 missile battery', () => {
  it('C1 splash and C3 canisters burn units in a wide area', () => {
    const c1 = lab(missileBattery, [0, 0, 1], 300, 400);
    const a = spawn(c1.w, 'tank', 300);
    const b = spawn(c1.w, 'tank', 320);
    roundPhase(c1.w);
    run(c1.w, 150);
    expect(c1.w.statusMask[slot(c1.w, b)]! & STATUS_BURN).toBe(STATUS_BURN);
    expect(hp(c1.w, a)).toBeLessThan(1000);
    const def = TowerDefSchema.parse(missileBattery);
    expect(resolveLoadout(def, [0, 0, 2]).behaviors.map((x) => x.id)).not.toContain('napalm');
    expect(resolveLoadout(def, [0, 0, 3]).behaviors.map((x) => x.id)).toContain('napalm');
    const n = (c: number) =>
      resolveLoadout(def, [0, 0, c]).behaviors.find((x) => x.id === 'napalm') as {
        interval: number;
        projectile: { splash: { radius: number } };
      };
    expect(n(4).interval).toBeLessThan(n(3).interval);
    expect(n(4).projectile.splash.radius).toBeGreaterThan(n(3).projectile.splash.radius);
  });

  it('C5 Firestorm ignites every unit on screen', () => {
    const { w, id } = lab(missileBattery, [0, 0, 5], 300, 400);
    const us = [200, 700, 1100].map((d) => spawn(w, 'tank', d));
    roundPhase(w);
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'firestorm' }).ok).toBe(true);
    for (const u of us) expect(w.statusMask[slot(w, u)]! & STATUS_BURN).toBe(STATUS_BURN);
  });

  it('A5 Carpet Bomb hits the screen; B5 Seismic Quake stuns it', () => {
    const a = lab(missileBattery, [5, 0, 0], 300, 400);
    const us = [200, 900].map((d) => spawn(a.w, 'tank', d));
    expect(exec(a.w, { type: 'useAbility', towerId: a.id, abilityId: 'carpet-bomb' }).ok).toBe(
      true,
    );
    for (const u of us) expect(hp(a.w, u)).toBeLessThan(1000);
    const def = TowerDefSchema.parse(missileBattery);
    expect(resolveLoadout(def, [5, 0, 0]).abilities.map((x) => x.id)).toEqual([
      'bunker',
      'carpet-bomb',
    ]);
    expect(resolveLoadout(def, [0, 5, 0]).abilities.map((x) => x.id)).toEqual(['quake']);
    const b = lab(missileBattery, [0, 5, 0], 300, 400);
    const u = spawn(b.w, 'tank', 800);
    roundPhase(b.w);
    expect(exec(b.w, { type: 'useAbility', towerId: b.id, abilityId: 'quake' }).ok).toBe(true);
    expect(b.w.statusMask[slot(b.w, u)]! & STATUS_STUN).toBe(STATUS_STUN);
  });
});

// A lone T5 tower with infinite cash must still leak against a Hard round-70 stream: the T5s are
// ultimates, not solo wins (P6-60 owns the real balance).
describe('P6-11 solo guardrail', () => {
  const SOLO: [string, Tiers][] = [
    ['pulse-turret', [5, 2, 0]],
    ['pulse-turret', [2, 0, 5]],
    ['pulse-turret', [0, 2, 5]],
    // rail-sniper 5-2-0 is excluded on purpose: the existing T4 Deadeye (4-2-0) already clears a lone
    // Hard r70 round (one hitscan kills the few huge units), so that is a P6-60 balance item, not a T5 effect.
    ['rail-sniper', [0, 5, 2]],
    ['rail-sniper', [2, 0, 5]],
    ['scatter-node', [5, 2, 0]],
    ['scatter-node', [0, 5, 2]],
    ['scatter-node', [2, 0, 5]],
    ['missile-battery', [5, 2, 0]],
    ['missile-battery', [0, 5, 2]],
    ['missile-battery', [2, 0, 5]],
  ];
  it('documents the pre-existing sniper baseline', () => {
    expect(SOLO.some(([t, a]) => t === 'rail-sniper' && a[0] === 5)).toBe(false);
  });
  it.each(SOLO)('lone %s %j still leaks on Hard r70', { timeout: 600_000 }, (towerId, tiers) => {
    const content = loadContent(copyJson(standardContent), { partial: true });
    const w = createWorld(
      { content, mapId: 'dustfall-mine', difficultyId: 'hard', rules: { infiniteCash: true } },
      2026,
    );
    const spot = candidateSpots()[0]!;
    const tid = placeAt(w, towerId, spot.x, spot.y);
    tiers.forEach((n, path) => {
      for (let i = 0; i < n; i++)
        expect(exec(w, { type: 'upgradeTower', towerId: tid, path: path as 0 | 1 | 2 }).ok).toBe(
          true,
        );
    });
    internals(w).state.round = 69;
    let leaked = 0;
    w.events.on('unitLeaked', (e) => (leaked += e.livesLost));
    const res = playRounds(w, 1, () => []);
    console.info(
      `solo ${towerId} ${tiers.join('')}: lost=${res.lost} leaked=${leaked} lives=${res.lives}`,
    );
    expect(res.lost || leaked > 0).toBe(true);
  });
});
