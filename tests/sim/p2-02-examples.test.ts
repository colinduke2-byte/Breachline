/**
 * P2-02 examples: the Wave 2.0 example bundle validates, every tier combination of the example
 * Drone Bay and Ore Extractor builds a world with the default registry, and their abilities are
 * wired (Strafing Run and Central Reserve signal declared modules; Orbital Strike waits for the
 * `strike` effect runtime).
 */
import { describe, expect, it } from 'vitest';
import { exampleContentWave2 } from '@data/examples';
import { resolveLoadout } from '@data/patch';
import { TowerDefSchema } from '@data/schemas';
import { validateAll } from '@data/validate';
import { createWorld } from '@sim/world';
import { placeAt } from './combat-helpers';
import { copy, exec } from './helpers';
import { droneDef, oreDef } from './p2-02-helpers';

describe('P2-02 examples', () => {
  it('the Wave 2.0 example bundle validates', () => {
    const r = validateAll(copy(exampleContentWave2), { partial: true });
    expect(r.errors).toEqual([]);
  });

  it('every legal tier combination resolves (drone + economy kinds)', () => {
    for (const def of [TowerDefSchema.parse(droneDef()), TowerDefSchema.parse(oreDef())]) {
      for (let a = 0; a <= 4; a++)
        for (let b = 0; b <= 4; b++) {
          if (a > 2 && b > 2) continue;
          const l = resolveLoadout(def, [a, b]);
          expect(l.behaviors[0]!.kind).toBe(def.id === 'drone-bay' ? 'drone' : 'economy');
        }
    }
  });

  it('a world with the default registry accepts them; abilities route as documented', () => {
    const r = validateAll(copy(exampleContentWave2), { partial: true });
    const w = createWorld(
      {
        content: r.content!,
        mapId: 'example-outpost',
        difficultyId: 'medium',
        rules: { infiniteCash: true },
      },
      1,
    );
    const bay = placeAt(w, 'drone-bay', 300, 300);
    const ore = placeAt(w, 'ore-extractor', 500, 300);
    for (let i = 0; i < 3; i++) exec(w, { type: 'upgradeTower', towerId: bay, path: 1 });
    expect(exec(w, { type: 'useAbility', towerId: bay, abilityId: 'strafe' }).ok).toBe(true);
    exec(w, { type: 'upgradeTower', towerId: bay, path: 1 });
    expect(
      exec(w, { type: 'useAbility', towerId: bay, abilityId: 'orbital', x: 600, y: 450 }),
    ).toEqual({ ok: true, reason: null }); // P2-01: the point `strike` effect now runs
    for (let i = 0; i < 4; i++) exec(w, { type: 'upgradeTower', towerId: ore, path: 1 });
    expect(exec(w, { type: 'useAbility', towerId: ore, abilityId: 'withdraw' }).ok).toBe(true);
    expect(w.drones.count).toBe(1);
    expect(w.droneVisualKeys).toEqual(['drone-scout', 'drone-gunship']);
  });
});
