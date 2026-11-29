/**
 * G2b F4 + F6: PLAN §1.4 costs, §1.7 unlock table and XP gates over `standardContent.towers`,
 * plus the F6 outlier fixes (Sniper Burst Fire, Bunker Buster, Cluster x Fragmentation) and the
 * PLAN §1.3 "at least two answers per threat" check on the tiers the fixes touch.
 */
import { describe, expect, it } from 'vitest';
import { resolveLoadout } from '@data/patch';
import { TowerDefSchema, type TowerDef } from '@data/schemas';
import { standardContent } from '@data/standard';
import { missileBattery } from '@data/towers/missile';
import { railSniper } from '@data/towers/sniper';
import { validateAll } from '@data/validate';
import { createWorld } from '@sim/world';
import { placeAt, spawn } from './combat-helpers';
import { copy } from './helpers';
import { SPOTS } from './standard-harness';

const towers = (standardContent.towers as unknown[]).map((t) =>
  TowerDefSchema.parse(copy(t)),
) as TowerDef[];
const byId = (id: string) => towers.find((t) => t.id === id)!;

/** PLAN §1.4 cost and §1.7 unlock level. */
const TABLE: Record<string, { cost: number; unlock: number }> = {
  'pulse-turret': { cost: 200, unlock: 1 },
  'scatter-node': { cost: 300, unlock: 1 },
  'rail-sniper': { cost: 350, unlock: 1 },
  'missile-battery': { cost: 600, unlock: 2 },
  'cryo-emitter': { cost: 400, unlock: 3 },
  'arc-coil': { cost: 550, unlock: 4 },
  'drone-bay': { cost: 850, unlock: 5 },
  'ore-extractor': { cost: 1000, unlock: 6 },
  'laser-lance': { cost: 750, unlock: 7 },
};

describe('G2b F4: PLAN §1.4 / §1.7 table', () => {
  it('has the nine v1.0 towers (wave 5 adds more; see p5-1x tests)', () => {
    expect(towers.map((t) => t.id)).toEqual(expect.arrayContaining(Object.keys(TABLE)));
  });

  for (const [id, row] of Object.entries(TABLE))
    it(`${id}: cost ${row.cost}, unlock level ${row.unlock}`, () => {
      const t = byId(id);
      expect(t.cost).toBe(row.cost);
      expect(t.unlockLevel).toBe(row.unlock);
    });

  // P5-56: live tower XP retune (was 300 / 900 everywhere); support towers have their own scale
  const XP_GATES: Record<string, [number, number]> = {
    'pulse-turret': [250, 900],
    'scatter-node': [250, 900],
    'rail-sniper': [250, 900],
    'missile-battery': [250, 900],
    'cryo-emitter': [100, 800],
    'arc-coil': [100, 500],
    'drone-bay': [100, 600],
    'ore-extractor': [250, 900],
    'laser-lance': [250, 900],
    // wave 5 (P5-56 values): Gravity on the support scale; Radar never pops or pays, so it is
    // ungated (0 / 0) until an assist-XP source exists
    'gravity-well': [100, 600],
    radar: [0, 0],
    inferno: [250, 900],
  };
  for (const t of towers)
    it(`${t.id}: every path's T3 and T4 carry the P5-56 xpRequired gates`, () => {
      const [t3, t4] = XP_GATES[t.id]!;
      for (const path of t.paths) {
        expect(path.tiers[2]!.xpRequired).toBe(t3);
        expect(path.tiers[3]!.xpRequired).toBe(t4);
        expect(path.tiers[0]!.xpRequired).toBe(0);
        expect(path.tiers[1]!.xpRequired).toBe(0);
      }
    });
});

describe('G2b F6a: Rail Sniper Burst Fire no longer triples path A', () => {
  const sniper = TowerDefSchema.parse(copy(railSniper));
  const shotsPerReload = (tiers: [number, number]) => {
    const b = resolveLoadout(sniper, tiers).behaviors[0] as {
      interval: number;
      volley?: { shots: number };
    };
    return { shots: b.volley?.shots ?? 1, rate: (b.volley?.shots ?? 1) / b.interval };
  };

  it('Burst Fire is 2 shots and costs more than Quick Bolt', () => {
    expect(shotsPerReload([0, 2]).shots).toBe(2);
    expect(sniper.paths[1].tiers[1]!.cost).toBeGreaterThanOrEqual(500);
  });

  it('B2 fires at most 3x the shots per second of the base tower (was ~4x)', () => {
    const ratio = shotsPerReload([0, 2]).rate / shotsPerReload([0, 0]).rate;
    expect(ratio).toBeLessThanOrEqual(3);
    expect(ratio).toBeGreaterThan(shotsPerReload([0, 1]).rate / shotsPerReload([0, 0]).rate);
  });
});

describe('G2b F6b: Bunker Buster is a real boss answer', () => {
  const def = TowerDefSchema.parse(copy(missileBattery));
  const ability = () => resolveLoadout(def, [4, 0]).abilities.find((a) => a.id === 'bunker')!;

  it('deals at least 10x the old 200 and reloads in <= 45 s', () => {
    const eff = ability().effects[0] as { damage: { amount: number } };
    expect(eff.damage.amount).toBeGreaterThanOrEqual(2000);
    expect(ability().cooldown).toBeLessThanOrEqual(45);
  });

  it('one strike takes a real bite out of a Dreadnought', () => {
    const r = validateAll(copy(standardContent), { partial: true });
    const w = createWorld(
      {
        content: r.content!,
        mapId: 'dustfall-mine',
        difficultyId: 'medium',
        rules: { infiniteCash: true },
      },
      7,
    );
    const id = placeAt(w, 'missile-battery', SPOTS[0].x, SPOTS[0].y);
    for (let i = 0; i < 4; i++) w.enqueue({ type: 'upgradeTower', towerId: id, path: 0 });
    w.tick();
    const pops: string[] = [];
    w.events.on('layerPopped', (e) => pops.push(e.unitType));
    spawn(w, 'dreadnought', 1000);
    w.enqueue({ type: 'useAbility', towerId: id, abilityId: 'bunker' });
    w.tick();
    w.tick();
    expect(pops).toContain('dreadnought'); // 700 HP shell gone in one strike
  });
});

describe('G2b F6c: Cluster bomblets respect Fragmentation', () => {
  const def = TowerDefSchema.parse(copy(missileBattery));
  const bomblet = (tiers: [number, number]) => {
    const b = resolveLoadout(def, tiers).behaviors[0]!;
    if (b.kind !== 'projectile') throw new Error('projectile expected');
    return b.projectile.onImpact?.projectile.damage.bypassImmunity;
  };

  it('A2+B2 bomblets bypass blast immunity', () => {
    expect(bomblet([2, 2])).toEqual(['blast']);
    expect(bomblet([4, 2])).toEqual(['blast']);
  });

  it('A2 alone (no Fragmentation) bomblets do not', () => {
    expect(bomblet([2, 0])).toEqual([]);
    expect(bomblet([2, 1])).toEqual([]);
  });

  it('B2 alone builds and has no bomblets', () => {
    expect(bomblet([0, 2])).toBeUndefined();
    const b = resolveLoadout(def, [0, 2]).behaviors[0]!;
    expect(b.kind === 'projectile' && b.projectile.damage.bypassImmunity).toEqual(['blast']);
  });

  it('Missile base is homing (G2b F1)', () => {
    const b = resolveLoadout(def, [0, 0]).behaviors[0]!;
    expect(b.kind === 'projectile' && b.projectile.homing).toBe(true);
  });
});

describe('G2b F6: PLAN §1.3 boss answers still >= 2', () => {
  it('Laser, Sniper A4 (vsBoss), Missile A4 (bossOnly strike) and Drone B1 all exist', () => {
    const sniperA4 = resolveLoadout(byId('rail-sniper'), [4, 0]).behaviors[0] as {
      damage: { vsBoss: number };
    };
    expect(sniperA4.damage.vsBoss).toBeGreaterThan(1);
    const buster = resolveLoadout(byId('missile-battery'), [4, 0]).abilities.find(
      (a) => a.id === 'bunker',
    )!;
    expect(JSON.stringify(buster.effects)).toContain('"bossOnly":true');
    expect(byId('laser-lance').paths[0].tiers.some((t) => t.name === 'Melt')).toBe(true);
    expect(byId('drone-bay').paths[1].tiers[0]!.name).toBe('Missile Pods');
  });
});
