/**
 * P5-11 Radar Array: card acceptance criteria. Reveal (camo answer), the Intel and Uplink
 * upgrades, the 4/2 rule, aura stack keys and the art/registration of every tier.
 */
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { radarArray } from '@data/towers/radar';
import { standardContent } from '@data/standard';
import { TowerDefSchema } from '@data/schemas';
import { resolveLoadout } from '@data/patch';
import { validateAll } from '@data/validate';
import { MOD_CAMO } from '@sim/masks';
import { manifest } from '../../src/game/assets/entries';
import { collect, placeAt, slot, spawn } from './combat-helpers';
import { copy, exec, run } from './helpers';
import { p2Arena, roundPhase, testTower } from './p2-01-helpers';
import type { BehaviorDefInput } from '@data/schemas';
import type { World } from '@sim/world';

const gunDef = (id: string) =>
  testTower(
    id,
    [
      {
        kind: 'projectile',
        id: 'main',
        interval: 1,
        projectile: {
          speed: 900,
          damage: { amount: 1, type: 'kinetic' },
          pierce: 1,
          lifetime: 0.5,
          visualKey: 'p',
        },
      } as BehaviorDefInput,
    ],
    { range: 120 },
  );

const arena5 = (): World => p2Arena([copy(radarArray) as never, gunDef('gun')]);
const upgrade = (w: World, id: number, path: 0 | 1, n: number): void => {
  for (let i = 0; i < n; i++)
    expect(exec(w, { type: 'upgradeTower', towerId: id, path }).ok).toBe(true);
};

describe('P5-11 Radar Array data', () => {
  it('validates inside the standard bundle', () => {
    expect(validateAll(copy(standardContent), { partial: true }).errors).toEqual([]);
    expect(standardContent.towers!.some((t) => t.id === 'radar')).toBe(true);
  });

  it('matches the card: cost 450, support, no attack, paths and tier names', () => {
    expect(radarArray.cost).toBe(450);
    expect(radarArray.category).toBe('support');
    expect(radarArray.base.behaviors).toEqual([{ kind: 'reveal', id: 'scan' }]);
    expect(radarArray.paths.slice(0, 2).map((p) => p.tiers.slice(0, 4).map((t) => t.name))).toEqual(
      [
        // P6-13: additive
        ['Long Sweep', 'Target Painter', 'Weak-Point Scan', 'Deep Scan'],
        ['Signal Boost', 'Fire Control', 'Network', 'Satellite Uplink'],
      ],
    );
  });

  it('every legal tier combination resolves; 3/3 style combos are rejected in sim', () => {
    const def = TowerDefSchema.parse(radarArray);
    for (let a = 0; a <= 4; a++)
      for (let b = 0; b <= 4; b++) {
        if (a > 2 && b > 2) continue;
        expect(resolveLoadout(def, [a, b]).behaviors[0]!.kind).toBe('reveal');
      }
    const w = arena5();
    const id = placeAt(w, 'radar', 400, 380);
    upgrade(w, id, 0, 3);
    upgrade(w, id, 1, 2);
    expect(exec(w, { type: 'upgradeTower', towerId: id, path: 1 }).ok).toBe(false);
    upgrade(w, id, 0, 1);
    expect(w.getTower(id)!.state.tiers.slice(0, 2)).toEqual([4, 2]); // P6-13
  });
});

describe('P5-11 reveal and Deep Scan', () => {
  it('base: reveals camo in radius so a camo-blind gun fires; leaves with the unit', () => {
    const w = arena5();
    const a = spawn(w, 'tank', 400, ['camo']);
    const fired = collect(w, 'projectileFired');
    placeAt(w, 'gun', 400, 380);
    run(w, 30);
    expect(fired).toHaveLength(0);
    placeAt(w, 'radar', 480, 380); // base range 130 reaches x = 400
    run(w, 30);
    expect(w.units.revealed[slot(w, a)]).toBe(1);
    expect(fired.length).toBeGreaterThan(0);
    expect(w.units.mods[slot(w, a)]! & MOD_CAMO).toBe(MOD_CAMO);
  });

  it('A1 Long Sweep widens the reveal radius', () => {
    const w = arena5();
    const id = placeAt(w, 'radar', 600, 380);
    const a = spawn(w, 'tank', 400, ['camo']); // 200 away: outside 130
    w.tick();
    expect(w.units.revealed[slot(w, a)]).toBe(0);
    upgrade(w, id, 0, 1); // +40 -> 170, still short
    w.tick();
    expect(w.units.revealed[slot(w, a)]).toBe(0);
    const b = spawn(w, 'tank', 450, ['camo']); // 150 away: inside 170
    w.tick();
    expect(w.units.revealed[slot(w, b)]).toBe(1);
  });

  it('A4 Deep Scan strips camo permanently', () => {
    const w = arena5();
    const id = placeAt(w, 'radar', 400, 380);
    upgrade(w, id, 0, 4);
    const s = spawn(w, 'striker', 420, ['camo']);
    w.tick();
    expect(w.units.mods[slot(w, s)]! & MOD_CAMO).toBe(0);
  });
});

describe('P5-11 auras and stack keys', () => {
  const buffs = (w: World, id: number) => w.getTower(id)!.buffs;

  it('A2 +1 damage, A3 x1.2 damage on attack towers in range only', () => {
    const w = arena5();
    const radar = placeAt(w, 'radar', 400, 380);
    const near = placeAt(w, 'gun', 470, 380);
    const far = placeAt(w, 'gun', 900, 380);
    upgrade(w, radar, 0, 2);
    w.tick();
    expect(buffs(w, near).damageAdd).toBe(1);
    expect(buffs(w, far).damageAdd).toBe(0);
    upgrade(w, radar, 0, 1);
    w.tick();
    expect(buffs(w, near).damageMul).toBeCloseTo(1.2);
    expect(buffs(w, radar).damageAdd).toBe(0); // not itself
  });

  it('B1 range x1.10, B2 rate x1.12, B3 Network adds x1.05 / x1.05 on its own key', () => {
    const w = arena5();
    const radar = placeAt(w, 'radar', 400, 380);
    const near = placeAt(w, 'gun', 470, 380);
    upgrade(w, radar, 1, 1);
    w.tick();
    expect(buffs(w, near).rangeMul).toBeCloseTo(1.1);
    upgrade(w, radar, 1, 1);
    w.tick();
    expect(buffs(w, near).rateMul).toBeCloseTo(1.12);
    upgrade(w, radar, 0, 0);
    upgrade(w, radar, 1, 1);
    w.tick();
    expect(buffs(w, near).rangeMul).toBeCloseTo(1.1 * 1.05);
    expect(buffs(w, near).rateMul).toBeCloseTo(1.12 * 1.05);
  });

  it('cap: several radars never stack the same key, and the worst case stays sane', () => {
    const w = arena5();
    const radars = [0, 1, 2].map((i) => placeAt(w, 'radar', 400 + i * 60, 380));
    for (const r of radars) upgrade(w, r, 1, 3);
    const gun = placeAt(w, 'gun', 460, 300);
    w.tick();
    const b = buffs(w, gun);
    expect(b.rangeMul).toBeCloseTo(1.1 * 1.05); // one application per key, not three
    expect(b.rateMul).toBeCloseTo(1.12 * 1.05);
    expect(b.rangeMul).toBeLessThanOrEqual(1.2);
    expect(b.rateMul).toBeLessThanOrEqual(1.2);
  });

  it('stack keys are distinct from Arc and Rook keys', () => {
    const keys = new Set<string>();
    const walk = (v: unknown): void => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') {
        for (const [k, x] of Object.entries(v)) {
          if (k === 'stackKey') keys.add(x as string);
          else walk(x);
        }
      }
    };
    // P6-13: the original A/B x 4 tiers only (path C and T5 keys are pinned in p6-13)
    walk(radarArray.paths.slice(0, 2).map((p) => p.tiers.slice(0, 4)));
    for (const reserved of ['overcharge-grid', 'command-relay', 'overwatch', 'rook-command'])
      expect(keys.has(reserved)).toBe(false);
    expect(keys.size).toBe(6);
  });

  it('B4 Satellite Uplink: every attack tower gets +40% range (no camo; Colin) for 12 s', () => {
    const w = arena5();
    const radar = placeAt(w, 'radar', 400, 380);
    const faraway = placeAt(w, 'gun', 1100, 300);
    upgrade(w, radar, 1, 4);
    expect(w.getTower(radar)!.state.tiers.slice(0, 2)).toEqual([0, 4]); // P6-13
    expect(exec(w, { type: 'useAbility', towerId: radar, abilityId: 'satellite-uplink' }).ok).toBe(
      true,
    );
    w.tick();
    expect(buffs(w, faraway).rangeMul).toBeCloseTo(1.4);
    expect(buffs(w, faraway).grantCamo).toBe(false);
    roundPhase(w);
    run(w, 60 * 12 + 5);
    expect(buffs(w, faraway).grantCamo).toBe(false);
    expect(buffs(w, faraway).rangeMul).toBe(1);
  });
});

describe('P5-11 art', () => {
  const keys = new Set(manifest.map((e) => e.key));
  it('every visual key exists in the manifest and every file exists', () => {
    const used = [
      radarArray.visualKey,
      'tower-radar-head',
      ...radarArray.paths.flatMap((p) => p.tiers.map((t) => t.visualKey)),
      ...radarArray.paths.flatMap((p) =>
        p.tiers.flatMap((t) => t.patch.addAbility?.map((a) => a.iconKey) ?? []),
      ),
      'tower-radar-base-t2',
      ...['a1', 'a2', 'b1', 'b2'].map((m) => `tower-radar-mod-${m}`),
    ].filter((k): k is string => !!k);
    for (const k of used) expect(keys.has(k), k).toBe(true);
    for (const e of manifest.filter((m) => m.key.includes('radar')))
      expect(existsSync(e.path), e.path).toBe(true);
  });
});
