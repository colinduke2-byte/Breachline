/** P2-30: Laser Lance data (PLAN §1.3, §1.4, §1.7). */
import { describe, expect, it } from 'vitest';
import { resolveLoadout } from '@data/patch';
import { TowerDefSchema } from '@data/schemas';
import { standardContent } from '@data/standard';
import { laserLance } from '@data/towers/laser';
import { validateAll } from '@data/validate';
import { TICK_RATE } from '@sim/constants';
import { createWorld } from '@sim/world';
import { manifestKeys } from '../../src/game/assets/manifest';
import { collect, placeAt, slot, spawn } from './combat-helpers';
import { copy, exec, run } from './helpers';
import { p2Arena, roundPhase } from './p2-01-helpers';
import { SPOTS } from './standard-harness';

const keys = new Set(manifestKeys);
const def = TowerDefSchema.parse(laserLance);

/** Arena (units barely move) with a laser at (300,520) upgraded to the given [a, b] tiers. */
function lance(a = 0, b = 0) {
  const w = p2Arena([copy(laserLance)], (raw) => {
    raw.units!.push({
      id: 'boss-tank',
      name: 'Boss Tank',
      layerColor: '#aa2222',
      speed: 1,
      size: 16,
      hp: 5000,
      boss: true,
      fortifiable: true,
      visualKey: 'u-boss-tank',
    });
  });
  const id = placeAt(w, 'laser-lance', 300, 520);
  for (let i = 0; i < a; i++)
    expect(exec(w, { type: 'upgradeTower', towerId: id, path: 0 }).ok).toBe(true);
  for (let i = 0; i < b; i++)
    expect(exec(w, { type: 'upgradeTower', towerId: id, path: 1 }).ok).toBe(true);
  roundPhase(w);
  return { w, id };
}
const hp = (w: ReturnType<typeof lance>['w'], u: number) => w.units.hp[slot(w, u)]!;

describe('P2-30 Laser Lance', () => {
  it('validateAll passes with the standard bundle', () => {
    expect(validateAll(copy(standardContent), { partial: true }).errors).toEqual([]);
  });

  it('matches PLAN §1.4 and §1.7', () => {
    expect(laserLance.cost).toBe(750);
    expect(laserLance.unlockLevel).toBe(7);
    expect(laserLance.base.targets).toBe('both');
    expect(laserLance.base.behaviors?.[0]?.kind).toBe('rampBeam');
    expect(laserLance.paths.slice(0, 2).map((p) => p.tiers.slice(0, 4).map((t) => t.name))).toEqual(
      [
        // P6-13: additive
        ['Focus Lens', 'Overcharge', 'Melt', 'Solar Lance'],
        ['Split Beam', 'Refractor', 'Thermal Optics', 'Prism Array'],
      ],
    );
  });

  it('every legal tier combination resolves', () => {
    for (let a = 0; a <= 4; a++)
      for (let b = 0; b <= 4; b++) {
        if (a > 2 && b > 2) continue;
        expect(resolveLoadout(def, [a, b]).behaviors[0]!.kind).toBe('rampBeam');
      }
  });

  it('visual keys exist in the asset manifest', () => {
    const used = [
      laserLance.visualKey,
      ...laserLance.paths.flatMap((p) => p.tiers.map((t) => t.visualKey)),
      'tower-laser-head',
      'proj-laser-beam',
      'ability-solar-lance',
    ].filter((k): k is string => !!k);
    for (const k of used) expect(keys.has(k), k).toBe(true);
  });

  it('a base Laser Lance pops units on Dustfall', () => {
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
    placeAt(w, 'laser-lance', SPOTS[0].x, SPOTS[0].y);
    let pops = 0;
    w.events.on('layerPopped', () => pops++);
    spawn(w, 'spark', 1100);
    roundPhase(w);
    for (let i = 0; i < 60 * 20 && pops === 0; i++) w.tick();
    expect(pops).toBeGreaterThan(0);
  });

  it('ramps: damage per hit grows while holding one target', () => {
    const { w } = lance();
    const t = spawn(w, 'tank', 300);
    const fx = collect(w, 'towerFx');
    run(w, TICK_RATE * 3);
    const ramp = fx.filter((e) => e.unitId === t).map((e) => e.value as number);
    expect(ramp.length).toBeGreaterThan(30);
    expect(ramp[ramp.length - 1]).toBeGreaterThan(ramp[0]!);
    expect(ramp[ramp.length - 1]).toBeCloseTo(1, 1);
  });

  it('hard counters (PLAN §1.3): energy hits Plated and flying; camo needs B3', () => {
    const { w } = lance();
    const pops: number[] = [];
    w.events.on('layerPopped', (e) => pops.push((e as { unitId: number }).unitId));
    const p = spawn(w, 'plated', 300);
    placeAt(w, 'laser-lance', 300, 220); // near the air lane (y = 150)
    const f = spawn(w, 'spark', 300, ['flying']);
    run(w, TICK_RATE * 2);
    expect(pops).toContain(p);
    expect(pops).toContain(f);
    // base cannot see camo
    const c = lance();
    const cu = spawn(c.w, 'tank', 300, ['camo']);
    const h0 = hp(c.w, cu);
    run(c.w, TICK_RATE);
    expect(hp(c.w, cu)).toBe(h0);
    // Thermal Optics (B3) can
    const d = lance(0, 3);
    const du = spawn(d.w, 'tank', 300, ['camo']);
    const h1 = hp(d.w, du);
    run(d.w, TICK_RATE);
    expect(hp(d.w, du)).toBeLessThan(h1);
  });

  it('Melt (A3): far more damage to a boss than the base lance', () => {
    const dmg = (a: number) => {
      const { w } = lance(a);
      const t = spawn(w, 'boss-tank', 300);
      const h0 = hp(w, t);
      run(w, TICK_RATE * 2);
      return h0 - hp(w, t);
    };
    expect(dmg(3)).toBeGreaterThan(dmg(0) * 2);
  });

  it('Solar Lance (A4): ability is usable and fills the ramp instantly', () => {
    const { w, id } = lance(4);
    const t = spawn(w, 'tank', 300);
    run(w, 3);
    const fx = collect(w, 'towerFx');
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'solar' }).ok).toBe(true);
    run(w, 3);
    const v = fx.filter((e) => e.unitId === t).map((e) => e.value as number);
    expect(v.length).toBeGreaterThan(0);
    expect(Math.max(...v)).toBeGreaterThanOrEqual(0.99);
  });

  it('Prism Array (B4): locks five different units; Split Beam locks two', () => {
    const locked = (b: number, n: number) => {
      const { w } = lance(0, b);
      const ids = Array.from({ length: n }, (_, i) => spawn(w, 'tank', 260 + i * 12));
      const fx = collect(w, 'towerFx');
      run(w, 10);
      return new Set(fx.filter((e) => ids.includes(e.unitId as number)).map((e) => e.unitId)).size;
    };
    expect(locked(0, 6)).toBe(1);
    expect(locked(1, 6)).toBe(2);
    expect(locked(4, 6)).toBe(5);
  });

  it('Refractor (B2): on a kill the beam jumps and keeps part of its ramp', () => {
    const { w } = lance(0, 2);
    const s = spawn(w, 'spark', 300);
    const t = spawn(w, 'tank', 330);
    const fx = collect(w, 'towerFx');
    run(w, TICK_RATE * 2);
    expect(slot(w, s)).toBe(-1);
    const onTank = fx.filter((e) => e.unitId === t).map((e) => e.value as number);
    expect(onTank.length).toBeGreaterThan(0);
  });
});
