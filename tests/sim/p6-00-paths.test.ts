/**
 * P6-00: upgrade paths v2 (2–3 paths × 4–5 tiers, BTD6 crosspath rule): the rule, the shape-aware
 * tier index, schema/validation, the 3×5 reference tower in a real world (crosspath rejects, XP
 * gates on T3/T4/T5, snapshot round trip, tiers migration) and the balance bot's path order.
 */
import { describe, expect, it } from 'vitest';
import { exampleContent, exampleContentP6, exampleTriPathTower } from '@data/examples';
import {
  LEGACY_SHAPE,
  isLegalTiers,
  pathShape,
  resolveAllLoadouts,
  resolveLoadout,
  tierBase,
  tierCombos,
  tierIndex,
  tierTableSize,
} from '@data/patch';
import { TowerDefSchema } from '@data/schemas';
import { standardContent } from '@data/standard';
import { loadContent, validateAll } from '@data/validate';
import { canUpgrade, crosspathState } from '@sim/upgrades';
import { createWorld, migrateTiers, type World } from '@sim/world';
import { upgradeOrder } from '../../tools/balance/policy';
import { copy, exec } from './helpers';

/** The pre-P6 2×4 rule, verbatim, as the oracle. */
function oldCanUpgrade(tiers: readonly [number, number], path: 0 | 1): string {
  const next = tiers[path] + 1;
  if (next > 4) return 'maxTier';
  const a = path === 0 ? next : tiers[0];
  const b = path === 1 ? next : tiers[1];
  return Math.min(a, b) <= 2 ? 'ok' : 'pathCapped';
}
const verdict = (c: ReturnType<typeof canUpgrade>): string => (c.ok ? 'ok' : c.reason);

describe('crosspath rule', () => {
  it('2×4 towers: identical to the old rule for every state and path', () => {
    for (let a = 0; a <= 4; a++)
      for (let b = 0; b <= 4; b++)
        for (const p of [0, 1] as const) {
          expect(verdict(canUpgrade([a, b], p))).toBe(oldCanUpgrade([a, b], p));
          expect(verdict(canUpgrade([a, b], p, [4, 4]))).toBe(oldCanUpgrade([a, b], p));
        }
    let n = 0;
    for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) if (isLegalTiers([a, b])) n++;
    expect(n).toBe(21); // unchanged: 25 combos minus the 4 with both > 2
  });

  it('3×5: one path to T5, a second to T2, the third closed', () => {
    const S = [5, 5, 5];
    for (const ok of [
      [5, 2, 0],
      [2, 0, 5],
      [0, 2, 4],
      [0, 0, 0],
      [2, 2, 0],
      [0, 5, 1],
    ])
      expect(isLegalTiers(ok, S)).toBe(true);
    for (const bad of [
      [3, 3, 0],
      [1, 1, 1],
      [5, 2, 1],
      [6, 0, 0],
      [3, 0, 3],
      [2, 2, 2],
    ])
      expect(isLegalTiers(bad, S)).toBe(false);
    let n = 0;
    for (const t of tierCombos(S)) if (isLegalTiers(t, S)) n++;
    expect(n).toBe(64); // 1 + 3×5 + 3 × (2×2 + 2×3×2)
    expect(canUpgrade([5, 2, 0], 2, S)).toEqual({ ok: false, reason: 'pathCapped' });
    expect(canUpgrade([5, 2, 0], 0, S)).toEqual({ ok: false, reason: 'maxTier' });
    expect(canUpgrade([5, 1, 0], 1, S).ok).toBe(true);
    expect(canUpgrade([2, 2, 0], 0, S).ok).toBe(true);
    expect(canUpgrade([3, 2, 0], 1, S)).toEqual({ ok: false, reason: 'pathCapped' });
    expect(canUpgrade([1, 1, 0], 2, S)).toEqual({ ok: false, reason: 'pathCapped' });
    expect(canUpgrade([0, 0, 0], 3, S)).toEqual({ ok: false, reason: 'maxTier' }); // no path 3
    expect(crosspathState([1, 1, 0], 2, S)).toBe('closed');
    expect(crosspathState([3, 2, 0], 1, S)).toBe('capped');
    expect(crosspathState([5, 0, 0], 0, S)).toBe('maxed');
    expect(crosspathState([1, 0, 0], 2, S)).toBeNull();
  });

  it('mixed shapes: each path is capped by its own tier count', () => {
    const S = [4, 4, 5];
    expect(isLegalTiers([0, 0, 5], S)).toBe(true);
    expect(isLegalTiers([5, 0, 0], S)).toBe(false);
    expect(canUpgrade([4, 0, 0], 0, S)).toEqual({ ok: false, reason: 'maxTier' });
    expect(canUpgrade([0, 0, 4], 2, S).ok).toBe(true);
  });
});

describe('tier index', () => {
  it('2×4 keeps a × 5 + b; 3×5 uses radix 6', () => {
    expect(tierBase(LEGACY_SHAPE)).toBe(5);
    for (let a = 0; a <= 4; a++)
      for (let b = 0; b <= 4; b++) expect(tierIndex([a, b], 5)).toBe(a * 5 + b);
    expect(tierBase([5, 5, 5])).toBe(6);
    expect(tierIndex([5, 2, 0], 6)).toBe(5 * 36 + 2 * 6);
    expect(tierTableSize([5, 5, 5])).toBe(216);
    tierCombos([5, 5, 5]).forEach((t, i) => expect(tierIndex(t, 6)).toBe(i));
  });
});

describe('schema and validation', () => {
  it('the 3×5 reference tower validates and resolves every legal combo', () => {
    const r = validateAll(copy(exampleContentP6), { partial: true });
    expect(r.errors).toEqual([]);
    const def = TowerDefSchema.parse(copy(exampleTriPathTower));
    expect(pathShape(def)).toEqual([5, 5, 5]);
    const all = resolveAllLoadouts(def);
    expect(all.length).toBe(216);
    expect(all.filter((l) => l !== null).length).toBe(64);
    // C3 adds the shard behavior; C5 sets its pierce
    expect(resolveLoadout(def, [0, 2, 5]).behaviors.find((b) => b.id === 'shard')).toMatchObject({
      projectile: { pierce: 20 },
    });
    // pre-P6 callers passing 2 tiers on a 3-path tower read path C as 0
    expect(resolveLoadout(def, [2, 0])).toEqual(resolveLoadout(def, [2, 0, 0]));
  });

  it('the original towers still load unchanged (2 paths × 4 tiers)', () => {
    const c = loadContent(copy(standardContent));
    expect(c.towers.length).toBeGreaterThanOrEqual(9);
    // P6-1x content towers are 3x5 now; the rest keep the old shape
    const p6 = new Set(['pulse-turret', 'scatter-node', 'rail-sniper', 'missile-battery']);
    for (const t of c.towers.filter((x) => !p6.has(x.id))) expect(pathShape(t)).toEqual([4, 4]);
    // the wave-5 towers too
    for (const id of ['gravity-well', 'radar', 'inferno'])
      expect(c.towers.map((t) => t.id)).toContain(id);
  });

  it('rejects 1 or 4 paths, 3 or 6 tiers, and falling XP gates', () => {
    const bad = (mut: (t: Record<string, unknown>) => void): string[] => {
      const c = copy(exampleContentP6);
      const t = (c.towers as Record<string, unknown>[]).at(-1)!;
      mut(t);
      return validateAll(c, { partial: true }).errors;
    };
    const paths = (t: Record<string, unknown>) => t.paths as { tiers: unknown[] }[];
    expect(bad((t) => paths(t).splice(1, 2)).length).toBeGreaterThan(0);
    expect(bad((t) => paths(t).push(copy(paths(t)[0]!))).length).toBeGreaterThan(0);
    expect(bad((t) => paths(t)[0]!.tiers.splice(3, 2)).length).toBeGreaterThan(0);
    expect(bad((t) => paths(t)[0]!.tiers.push(copy(paths(t)[0]!.tiers[4]))).length).toBeGreaterThan(
      0,
    );
    const xp = bad((t) => {
      (paths(t)[2]!.tiers[4] as { xpRequired: number }).xpRequired = 10;
    });
    expect(xp.some((e) => e.includes('xpRequired lower'))).toBe(true);
  });
});

function triWorld(towerXp?: number): World {
  const content = loadContent(copy(exampleContentP6), { partial: true });
  return createWorld(
    {
      content,
      mapId: 'example-outpost',
      difficultyId: 'medium',
      rules: { infiniteCash: true },
      allowMissingBehaviors: true,
      ...(towerXp === undefined
        ? {}
        : {
            unlocks: {
              unlockAll: false,
              playerLevel: 99,
              towerXp: { 'tri-path-example': towerXp },
            },
          }),
    },
    7,
  );
}

describe('world: 3-path tower', () => {
  it('places with 3 tiers, follows the crosspath rule, and swaps loadouts', () => {
    const w = triWorld();
    expect(exec(w, { type: 'placeTower', towerType: 'tri-path-example', x: 560, y: 330 }).ok).toBe(
      true,
    );
    const id = w.towerList()[0]!.state.id;
    expect(w.towerList()[0]!.state.tiers).toEqual([0, 0, 0]);
    const up = (path: 0 | 1 | 2) => exec(w, { type: 'upgradeTower', towerId: id, path });
    for (let i = 0; i < 5; i++) expect(up(0).ok).toBe(true);
    expect(up(0).reason).toBe('maxTier');
    expect(up(1).ok).toBe(true);
    expect(up(1).ok).toBe(true);
    expect(up(1).reason).toBe('pathCapped');
    expect(up(2).reason).toBe('pathCapped');
    expect(w.towerList()[0]!.state.tiers).toEqual([5, 2, 0]);
    expect(w.towerList()[0]!.loadout.abilities.map((a) => a.id)).toEqual(['overfocus']);
    expect(w.towerList()[0]!.loadout.camoDetection).toBe(true);
    expect(w.check({ type: 'upgradeTower', towerId: id, path: 3 as 2 })).toMatchObject({
      ok: false,
      reason: 'invalidCommand',
    });
  });

  it('2-path towers reject path C as invalidCommand', () => {
    const w = triWorld();
    exec(w, { type: 'placeTower', towerType: 'pulse-turret', x: 560, y: 330 });
    const id = w.towerList()[0]!.state.id;
    expect(w.towerList()[0]!.state.tiers).toEqual([0, 0]);
    expect(w.check({ type: 'upgradeTower', towerId: id, path: 2 })).toMatchObject({
      ok: false,
      reason: 'invalidCommand',
    });
  });

  it('XP gates T3 / T4 / T5 per tier', () => {
    const at = (xp: number): string[] => {
      const w = triWorld(xp);
      exec(w, { type: 'placeTower', towerType: 'tri-path-example', x: 560, y: 330 });
      const id = w.towerList()[0]!.state.id;
      const out: string[] = [];
      for (let i = 0; i < 5; i++)
        out.push(exec(w, { type: 'upgradeTower', towerId: id, path: 2 }).reason ?? 'ok');
      return out;
    };
    expect(at(0)).toEqual(['ok', 'ok', 'upgradeLocked', 'upgradeLocked', 'upgradeLocked']);
    expect(at(300)).toEqual(['ok', 'ok', 'ok', 'upgradeLocked', 'upgradeLocked']);
    expect(at(900)).toEqual(['ok', 'ok', 'ok', 'ok', 'upgradeLocked']);
    expect(at(2000)).toEqual(['ok', 'ok', 'ok', 'ok', 'ok']);
  });

  it('snapshot round trip keeps 3 tiers; short tiers arrays are migrated with 0', () => {
    const w = triWorld();
    exec(w, { type: 'placeTower', towerType: 'tri-path-example', x: 560, y: 330 });
    exec(w, { type: 'placeTower', towerType: 'pulse-turret', x: 760, y: 280 });
    const [tri, pulse] = w.towerList().map((t) => t.state.id) as [number, number];
    exec(w, { type: 'upgradeTower', towerId: tri, path: 2 });
    exec(w, { type: 'upgradeTower', towerId: pulse, path: 1 });
    const snap = JSON.parse(JSON.stringify(w.snapshot()));
    const w2 = triWorld();
    w2.restore(snap);
    expect(w2.towerList().map((t) => t.state.tiers)).toEqual([
      [0, 0, 1],
      [0, 1],
    ]);
    expect(JSON.stringify(w2.snapshot())).toBe(JSON.stringify(snap));

    // a tower saved with 2 tiers (before it gained path C) restores as [a, b, 0]
    const old = JSON.parse(JSON.stringify(snap));
    old.state.towers[0].tiers = [1, 0];
    const w3 = triWorld();
    w3.restore(old);
    expect(w3.towerList()[0]!.state.tiers).toEqual([1, 0, 0]);
  });

  it('migrateTiers pads, trims zero extras, refuses non-zero extras', () => {
    const a = { type: 'x', tiers: [2] };
    migrateTiers(a, 3);
    expect(a.tiers).toEqual([2, 0, 0]);
    const b = { type: 'x', tiers: [2, 0, 0] };
    migrateTiers(b, 2);
    expect(b.tiers).toEqual([2, 0]);
    expect(() => migrateTiers({ type: 'x', tiers: [0, 0, 1] }, 2)).toThrow();
  });

  it('2-path example content is untouched by P6 (same towers, same shapes)', () => {
    expect(exampleContent.towers?.some((t) => t.id === 'tri-path-example')).toBe(false);
  });
});

describe('balance bots', () => {
  it('upgradeOrder: largest target first, ties by path (2-path order unchanged)', () => {
    expect(upgradeOrder([4, 2])).toEqual([0, 1]);
    expect(upgradeOrder([2, 4])).toEqual([1, 0]);
    expect(upgradeOrder([2, 2])).toEqual([0, 1]);
    expect(upgradeOrder([0, 2, 5])).toEqual([2, 1, 0]);
    expect(upgradeOrder([5, 0, 2])).toEqual([0, 2, 1]);
  });
});
