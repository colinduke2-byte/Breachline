/** P2-29: Arc Coil data (PLAN §1.3, §1.4, §1.7). */
import { describe, expect, it } from 'vitest';
import { resolveLoadout } from '@data/patch';
import { TowerDefSchema } from '@data/schemas';
import { standardContent } from '@data/standard';
import { arcCoil } from '@data/towers/arc';
import { manifestKeys } from '../../src/game/assets/manifest';
import { validateAll } from '@data/validate';
import { createWorld, type World } from '@sim/world';
import { placeAt, spawn } from './combat-helpers';
import { copy, exec } from './helpers';
import { SPOTS } from './standard-harness';

const SPOT = SPOTS[0];
const keys = new Set(manifestKeys);

function world(): World {
  const r = validateAll(copy(standardContent), { partial: true });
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

function upgrade(w: World, id: number, path: 0 | 1, n: number): void {
  for (let i = 0; i < n; i++)
    expect(exec(w, { type: 'upgradeTower', towerId: id, path }).ok).toBe(true);
}

describe('P2-29 Arc Coil', () => {
  it('validateAll passes with the standard bundle', () => {
    expect(validateAll(copy(standardContent), { partial: true }).errors).toEqual([]);
  });

  it('matches PLAN §1.4 and §1.7', () => {
    expect(arcCoil.cost).toBe(550);
    expect(arcCoil.unlockLevel).toBe(4);
    expect(arcCoil.base.targets).toBe('both');
    expect(arcCoil.base.behaviors?.[0]).toMatchObject({
      kind: 'chain',
      damage: { type: 'energy' },
    });
    expect(arcCoil.paths.slice(0, 2).map((p) => p.tiers.slice(0, 4).map((t) => t.name))).toEqual([
      ['Longer Chains', 'Capacitor', 'Storm Coil', 'Tempest'],
      ['Signal Scanner', 'Ionize', 'Overcharge Grid', 'Command Relay'],
    ]);
  });

  it('every legal tier combination resolves', () => {
    const def = TowerDefSchema.parse(arcCoil);
    for (let a = 0; a <= 4; a++)
      for (let b = 0; b <= 4; b++) {
        if (a > 2 && b > 2) continue;
        expect(resolveLoadout(def, [a, b]).behaviors[0]!.kind).toBe('chain');
      }
  });

  it('visual keys exist in the asset manifest', () => {
    const used = [
      arcCoil.visualKey,
      ...arcCoil.paths.flatMap((p) => p.tiers.map((t) => t.visualKey)),
      'tower-arc-head',
      'proj-arc',
      'ability-tempest',
    ].filter((k): k is string => !!k);
    for (const k of used) expect(keys.has(k), k).toBe(true);
    const chain = arcCoil.base.behaviors![0]!;
    expect('visualKey' in chain && keys.has(chain.visualKey as string)).toBe(true);
  });

  it('a base Arc Coil pops units on Dustfall', () => {
    const w = world();
    placeAt(w, 'arc-coil', SPOT.x, SPOT.y);
    let pops = 0;
    w.events.on('layerPopped', () => pops++);
    spawn(w, 'spark', 1100);
    for (let i = 0; i < 60 * 20 && pops === 0; i++) w.tick();
    expect(pops).toBeGreaterThan(0);
  });

  it('hits flying units and Plated (kinetic-immune) units, but not camo without detection', () => {
    const w = world();
    placeAt(w, 'arc-coil', SPOT.x, SPOT.y);
    let pops = 0;
    w.events.on('layerPopped', () => pops++);
    spawn(w, 'spark', 1100, ['flying']);
    for (let i = 0; i < 60 * 20 && pops === 0; i++) w.tick();
    expect(pops).toBeGreaterThan(0);

    const w2 = world();
    placeAt(w2, 'arc-coil', SPOT.x, SPOT.y);
    let p2 = 0;
    w2.events.on('layerPopped', () => p2++);
    spawn(w2, 'plated', 1100);
    for (let i = 0; i < 60 * 20 && p2 === 0; i++) w2.tick();
    expect(p2).toBeGreaterThan(0);

    const w3 = world();
    placeAt(w3, 'arc-coil', SPOT.x, SPOT.y);
    let p3 = 0;
    w3.events.on('layerPopped', () => p3++);
    spawn(w3, 'spark', 1100, ['camo']);
    for (let i = 0; i < 60 * 8; i++) w3.tick();
    expect(p3).toBe(0);
  });

  it('B1 Signal Scanner lets it pop camo units', () => {
    const w = world();
    const id = placeAt(w, 'arc-coil', SPOT.x, SPOT.y);
    upgrade(w, id, 1, 1);
    let pops = 0;
    w.events.on('layerPopped', () => pops++);
    spawn(w, 'spark', 1100, ['camo']);
    for (let i = 0; i < 60 * 20 && pops === 0; i++) w.tick();
    expect(pops).toBeGreaterThan(0);
  });

  it('A3 Storm Coil chains further with no falloff', () => {
    const t = resolveLoadout(TowerDefSchema.parse(arcCoil), [3, 0]).behaviors[0]!;
    expect(t).toMatchObject({ kind: 'chain', falloff: 1 });
    expect((t as { jumps: number }).jumps).toBeGreaterThan(5);
  });

  it('B2 Ionize applies a vulnerable status on hit', () => {
    const t = resolveLoadout(TowerDefSchema.parse(arcCoil), [0, 2]).behaviors[0] as {
      onHit: { status: string }[];
    };
    expect(t.onHit.map((s) => s.status)).toContain('vulnerable');
  });

  it('A4 Tempest strikes every unit on screen (camo only with detection)', () => {
    const w = world();
    const id = placeAt(w, 'arc-coil', SPOT.x, SPOT.y);
    upgrade(w, id, 0, 4);
    // Far from the tower: only the ability can reach them. Spark is 1 layer.
    for (let i = 0; i < 5; i++) spawn(w, 'spark', 200 + i * 60);
    spawn(w, 'spark', 900, ['flying']);
    spawn(w, 'spark', 300, ['camo']);
    let pops = 0;
    w.events.on('layerPopped', () => pops++);
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'tempest' }).ok).toBe(true);
    w.tick();
    // 6 detected units popped; the camo spark is skipped because this build lacks detection.
    expect(pops).toBe(6);
  });

  it('A4 Tempest reaches camo units when the tower has detection (B1 + A3 is illegal, so use a Relay)', () => {
    const w = world();
    const id = placeAt(w, 'arc-coil', SPOT.x, SPOT.y);
    upgrade(w, id, 0, 4);
    // 4/0 has no detection; the Command Relay needs 0/4, so a second Arc Coil grants it.
    const relay = placeAt(w, 'arc-coil', SPOT.x - 55, SPOT.y);
    upgrade(w, relay, 1, 4);
    spawn(w, 'spark', 300, ['camo']);
    let pops = 0;
    w.events.on('layerPopped', () => pops++);
    w.tick();
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'tempest' }).ok).toBe(true);
    w.tick();
    expect(pops).toBe(1);
  });

  it('B3 Overcharge Grid speeds nearby attack towers', () => {
    const w = world();
    const pulse = placeAt(w, 'pulse-turret', SPOT.x + 50, SPOT.y);
    const shots = (world_: World): number => {
      let n = 0;
      world_.events.on('projectileFired', () => n++);
      spawn(world_, 'bulwark', 1000);
      for (let i = 0; i < 60 * 10; i++) world_.tick();
      return n;
    };
    void pulse;
    const base = shots(w);

    const w2 = world();
    placeAt(w2, 'pulse-turret', SPOT.x + 50, SPOT.y);
    const arc = placeAt(w2, 'arc-coil', SPOT.x, SPOT.y);
    upgrade(w2, arc, 1, 3);
    const boosted = shots(w2);
    expect(boosted).toBeGreaterThan(base);
  });

  it('B4 Command Relay lets a nearby Pulse Turret hit camo units', () => {
    const run = (relay: boolean): number => {
      const w = world();
      placeAt(w, 'pulse-turret', SPOT.x + 50, SPOT.y);
      if (relay) {
        const arc = placeAt(w, 'arc-coil', SPOT.x, SPOT.y);
        upgrade(w, arc, 1, 4);
      }
      let pops = 0;
      w.events.on('layerPopped', () => pops++);
      spawn(w, 'spark', 1100, ['camo']);
      for (let i = 0; i < 60 * 15; i++) w.tick();
      return pops;
    };
    expect(run(false)).toBe(0);
    expect(run(true)).toBeGreaterThan(0);
  });
});
