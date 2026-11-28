/**
 * P2-21: Ore Extractor data (src/data/towers/ore.ts). validateAll, every tier combination
 * resolves, headless per-round payout for base / A2 / B2 on the standard content, vault interest
 * at round end, sell collects first, and the payback table.
 */
import { describe, expect, it } from 'vitest';
import { resolveLoadout } from '@data/patch';
import { TowerDefSchema } from '@data/schemas';
import { standardContent } from '@data/standard';
import { oreExtractor } from '@data/towers/ore';
import { validateAll } from '@data/validate';
import { economyCollectable, type EconomyState } from '@sim/behaviors/economy';
import { createWorld, type World } from '@sim/world';
import { manifest } from '../../src/game/assets/manifest';
import { exec } from './helpers';
import { copyJson } from './standard-harness';

const SPOT = { x: 1000, y: 265 };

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

function place(w: World, tiers: [number, number] = [0, 0]): number {
  let id = -1;
  const off = w.events.on('commandResult', (e) => (id = e.entityId));
  const r = exec(w, { type: 'placeTower', towerType: 'ore-extractor', ...SPOT });
  off();
  expect(r.ok).toBe(true);
  for (const p of [0, 1] as const)
    for (let i = 0; i < tiers[p]!; i++)
      expect(exec(w, { type: 'upgradeTower', towerId: id, path: p }).ok).toBe(true);
  return id;
}

function playRound(w: World): void {
  exec(w, { type: 'startRound' });
  let guard = 0;
  while (w.state.phase === 'round' && guard++ < 60 * 300) w.tick();
}

const held = (w: World, id: number) =>
  economyCollectable(w.getTower(id)!.loadout, w.getTower(id)!.state.behaviors);
const stored = (w: World, id: number) =>
  (w.getTower(id)!.state.behaviors[0]!.state as unknown as EconomyState).stored;

/** Cash the tower produced in round 1 (pickups held, or cash events for Auto-Collect). */
function round1Income(tiers: [number, number]): number {
  const w = world();
  let granted = 0;
  w.events.on('towerCash', (e) => (granted += e.amount));
  const id = place(w, tiers);
  playRound(w);
  return held(w, id).cash + granted;
}

describe('P2-21 Ore Extractor data', () => {
  it('validates inside the standard bundle', () => {
    expect(validateAll(copyJson(standardContent), { partial: true }).errors).toEqual([]);
  });

  it('is an economy tower with no targeting', () => {
    expect(oreExtractor.category).toBe('economy');
    expect(oreExtractor.cost).toBe(1000);
    expect(oreExtractor.targetingModes).toEqual([]);
  });

  it('every legal tier combination resolves to an economy loadout', () => {
    const def = TowerDefSchema.parse(copyJson(oreExtractor));
    let n = 0;
    for (let a = 0; a <= 4; a++)
      for (let b = 0; b <= 4; b++) {
        if (a > 2 && b > 2) continue;
        expect(resolveLoadout(def, [a, b]).behaviors[0]!.kind).toBe('economy');
        n++;
      }
    expect(n).toBe(21);
  });

  it('all visual keys exist in the asset manifest', () => {
    const keys = new Set(manifest.map((m) => m.key));
    const want = ['tower-ore', 'tower-ore-head', 'proj-ore-pickup', 'ability-central-reserve'];
    for (const t of oreExtractor.paths.flatMap((p) => p.tiers))
      if (t.visualKey) want.push(t.visualKey);
    for (const k of want) expect(keys.has(k), k).toBe(true);
  });

  it('pays per round: base $112, A2 $210, B2 deposits $112 plus interest', () => {
    expect(round1Income([0, 0])).toBe(4 * 28);
    expect(round1Income([2, 0])).toBe(6 * 35);
    expect(round1Income([0, 1])).toBe(4 * 28); // Auto-Collect: straight to the player
    const w = world();
    const id = place(w, [0, 2]);
    playRound(w);
    expect(stored(w, id)).toBe(112 + Math.floor(112 * 0.05));
  });

  it('the Vault accrues interest at round end, on what it already holds', () => {
    const w = world();
    const id = place(w, [0, 2]);
    playRound(w);
    const s1 = stored(w, id);
    playRound(w);
    expect(stored(w, id)).toBe(s1 + 112 + Math.floor((s1 + 112) * 0.05));
  });

  it('selling collects first', () => {
    const w = world();
    const id = place(w);
    playRound(w);
    const spent = w.getTower(id)!.state.spent;
    const before = w.state.cash;
    exec(w, { type: 'sellTower', towerId: id });
    expect(w.state.cash).toBe(before + 112 + Math.floor(spent * 0.7));
  });

  it('payback table (base pays back in 8-10 rounds)', () => {
    const rows: [string, [number, number]][] = [
      ['base', [0, 0]],
      ['A2', [2, 0]],
      ['A4', [4, 0]],
      ['B1', [0, 1]],
    ];
    const def = TowerDefSchema.parse(copyJson(oreExtractor));
    const out: Record<string, number> = {};
    for (const [name, tiers] of rows) {
      const b = resolveLoadout(def, tiers).behaviors[0]!;
      if (b.kind !== 'economy') throw new Error('economy expected');
      out[name] = b.amount * b.payouts + b.roundEndBonus;
    }
    expect(Math.ceil(1000 / out.base!)).toBeGreaterThanOrEqual(8);
    expect(Math.ceil(1000 / out.base!)).toBeLessThanOrEqual(10);
    expect(out.A4!).toBeGreaterThanOrEqual(2 * out.base!);
  });
});
