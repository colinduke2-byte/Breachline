/** P5-12: Inferno Projector data (cone + burn), tiers, art keys and the solo-clear guardrail. */
import { describe, expect, it } from 'vitest';
import { resolveLoadout } from '@data/patch';
import { TowerDefSchema } from '@data/schemas';
import { standardContent } from '@data/standard';
import { infernoProjector } from '@data/towers/inferno';
import { validateAll, loadContent } from '@data/validate';
import { priceOf } from '@sim/economy';
import type { Command } from '@sim/commands';
import { STATUS_BURN, STATUS_VULNERABLE } from '@sim/status';
import { createWorld, type World } from '@sim/world';
import { manifestKeys } from '../../src/game/assets/manifest';
import { placeAt, slot, spawn } from './combat-helpers';
import { copy, exec, run } from './helpers';
import { p2Arena, roundPhase } from './p2-01-helpers';
import { candidateSpots, copyJson, playRounds } from './standard-harness';

const keys = new Set(manifestKeys);
const def = TowerDefSchema.parse(infernoProjector);

/** Arena (units barely move) with an inferno at (300, 400) at tiers [a, b]. */
function flame(a = 0, b = 0) {
  const w = p2Arena([copy(infernoProjector)], (raw) => {
    raw.units!.push({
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
  const id = placeAt(w, 'inferno', 300, 400);
  for (let i = 0; i < a; i++)
    expect(exec(w, { type: 'upgradeTower', towerId: id, path: 0 }).ok).toBe(true);
  for (let i = 0; i < b; i++)
    expect(exec(w, { type: 'upgradeTower', towerId: id, path: 1 }).ok).toBe(true);
  roundPhase(w);
  return { w, id };
}
const hp = (w: World, u: number) => w.units.hp[slot(w, u)]!;

describe('P5-12 Inferno Projector data', () => {
  it('validateAll passes with the standard bundle', () => {
    expect(validateAll(copy(standardContent), { partial: true }).errors).toEqual([]);
  });

  it('matches the card: 550, energy cone, ground only, no camo, 4/2 paths', () => {
    expect(infernoProjector.cost).toBe(550);
    expect(infernoProjector.category).toBe('attack');
    expect(infernoProjector.base.targets).toBe('ground');
    expect(infernoProjector.base.camoDetection ?? false).toBe(false);
    expect(infernoProjector.base.behaviors?.[0]?.kind).toBe('cone');
    expect(
      infernoProjector.paths.slice(0, 2).map((p) => p.tiers.slice(0, 4).map((t) => t.name)),
    ).toEqual([
      // P6-13: additive
      ['Hotter Mix', 'Long Nozzle', 'White Flame', 'Phoenix Furnace'],
      ['Wide Spray', 'Slag', 'Thermite', 'Meltdown Lance'],
    ]);
  });

  it('every legal tier combination resolves (4/2 and 2/4, never 3/3)', () => {
    for (let a = 0; a <= 4; a++)
      for (let b = 0; b <= 4; b++) {
        if (a > 2 && b > 2) continue;
        expect(resolveLoadout(def, [a, b]).behaviors[0]!.kind).toBe('cone');
      }
  });

  it('visual keys exist in the asset manifest', () => {
    const used = [
      infernoProjector.visualKey,
      ...infernoProjector.paths.flatMap((p) => p.tiers.map((t) => t.visualKey)),
      'tower-inferno-head',
      'fx-inferno-cone',
      'fx-inferno-ring',
      'ability-phoenix-furnace',
      ...['a1', 'a2', 'b1', 'b2'].map((m) => `tower-inferno-mod-${m}`),
      'tower-inferno-base-t2',
    ].filter((k): k is string => !!k);
    for (const k of used) expect(keys.has(k), k).toBe(true);
  });
});

describe('P5-12 Inferno Projector behavior', () => {
  it('burns every unit in the arc, pierce-limited, and cannot see camo', () => {
    const { w } = flame();
    const near = spawn(w, 'tank', 300);
    const mid = spawn(w, 'tank', 310);
    const camo = spawn(w, 'tank', 320, ['camo']);
    run(w, 40);
    expect(hp(w, near)).toBeLessThan(1000);
    expect(w.statusMask[slot(w, mid)]! & STATUS_BURN).toBe(STATUS_BURN);
    expect(hp(w, camo)).toBe(1000);
  });

  it('Hotter Mix (A1): the burn hurts more', () => {
    const dmg = (a: number) => {
      const { w } = flame(a);
      const u = spawn(w, 'tank', 300);
      run(w, 150);
      return 1000 - hp(w, u);
    };
    expect(dmg(1)).toBeGreaterThan(dmg(0));
  });

  it('Long Nozzle (A2): the loadout reaches further', () => {
    const l0 = resolveLoadout(def, [0, 0]);
    const l2 = resolveLoadout(def, [2, 0]);
    expect(l2.range).toBeGreaterThan(l0.range);
    expect((l2.behaviors[0] as { length: number }).length).toBeGreaterThan(
      (l0.behaviors[0] as { length: number }).length,
    );
  });

  it('White Flame (A3): burning units are marked vulnerable with the immunities removed', () => {
    const l = resolveLoadout(def, [3, 0]);
    const statuses = (
      l.behaviors[0] as { statuses: { status: string; removeImmunity?: string[] }[] }
    ).statuses;
    expect(statuses.find((s) => s.status === 'vulnerable')?.removeImmunity).toEqual([
      'cryo',
      'blast',
    ]);
    const { w } = flame(3);
    const u = spawn(w, 'tank', 300);
    run(w, 40);
    expect(w.statusMask[slot(w, u)]! & STATUS_VULNERABLE).toBe(STATUS_VULNERABLE);
  });

  it('Phoenix Furnace (A4): the ability is usable and fires a full ring of fire for 8 s', () => {
    const { w, id } = flame(4);
    // one unit on each side of the tower: the 45 degree cone only reaches one of them
    const front = spawn(w, 'tank', 260);
    const back = spawn(w, 'tank', 340);
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'phoenix-furnace' }).ok).toBe(
      true,
    );
    run(w, 20);
    expect(hp(w, front)).toBeLessThan(1000);
    expect(hp(w, back)).toBeLessThan(1000);
    expect(w.statusMask[slot(w, back)]! & STATUS_BURN).toBe(STATUS_BURN);
    const cd = exec(w, { type: 'useAbility', towerId: id, abilityId: 'phoenix-furnace' });
    expect(cd.ok).toBe(false);
  });

  it('Wide Spray (B1) widens the arc', () => {
    const angle = (b: number) =>
      (resolveLoadout(def, [0, b]).behaviors[0] as { angle: number }).angle;
    expect(angle(1)).toBeGreaterThan(angle(0));
  });

  it('Slag (B2) and Thermite (B3) add damage on top of the base burn', () => {
    const dmg = (b: number) => {
      const { w } = flame(0, b);
      const u = spawn(w, 'tank', 300);
      run(w, 180);
      return 1000 - hp(w, u);
    };
    const d0 = dmg(0);
    const d2 = dmg(2);
    const d3 = dmg(3);
    expect(d2).toBeGreaterThan(d0);
    expect(d3).toBeGreaterThan(d2);
  });

  it('Meltdown Lance (B4): a narrow long jet with x3 against bosses', () => {
    const l0 = resolveLoadout(def, [0, 0]).behaviors[0] as { angle: number; length: number };
    const l4 = resolveLoadout(def, [0, 4]).behaviors[0] as { angle: number; length: number };
    expect(l4.angle).toBeLessThan(l0.angle);
    expect(l4.length).toBeGreaterThan(l0.length);
    // 2/4 keeps the Long Nozzle reach
    const l24 = resolveLoadout(def, [2, 4]).behaviors[0] as { length: number };
    expect(l24.length).toBeGreaterThan(l4.length);
    const ratio = (b: number) => {
      const { w } = flame(0, b);
      const boss = spawn(w, 'boss-tank', 300);
      run(w, 120);
      const bossLoss = 5000 - hp(w, boss);
      const f2 = flame(0, b);
      const t = spawn(f2.w, 'tank', 300);
      run(f2.w, 120);
      return bossLoss / (1000 - hp(f2.w, t));
    };
    expect(ratio(4)).toBeGreaterThan(ratio(0) * 2);
  });
});

describe('P5-12 balance guardrail', () => {
  // Solo bot: buy Inferno, then spend all cash on more Infernos and their cheap Pyre/Torch tiers.
  // Inferno is ground only, short ranged and weak against bosses: it must NOT clear Medium r30
  // alone (PLAN: no one-tower solution before r40). Dustfall Mine, the same bot as g2b-single.
  it('a solo Inferno bot cannot clear Medium r30', { timeout: 600_000 }, () => {
    const content = loadContent(copyJson(standardContent), { partial: true });
    const w = createWorld({ content, mapId: 'dustfall-mine', difficultyId: 'medium' }, 2026);
    const tdef = content.towers.find((t) => t.id === 'inferno')!;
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
    const spots = candidateSpots()
      .map((p) => ({
        ...p,
        c: samples.filter((s) => Math.hypot(s.x - p.x, s.y - p.y) <= tdef.base.range).length,
      }))
      .sort((a, b) => b.c - a.c);
    const mult = content.difficulties.find((d) => d.id === 'medium')!.priceMultiplier;
    const price = (c: number) => priceOf(c, mult, content.rules);
    const taken: { x: number; y: number }[] = [];
    const plan: [0 | 1, number][] = [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
      [0, 2],
      [1, 2],
    ];
    const before = (world: World): Command[] => {
      const cmds: Command[] = [];
      let cash = world.state.cash;
      const planned = new Map<number, [number, number]>();
      for (const t of world.towerList())
        if (t.state.type === 'inferno')
          planned.set(t.state.id, [t.state.tiers[0] ?? 0, t.state.tiers[1] ?? 0]);
      let copies = planned.size;
      for (let guard = 0; guard < 60; guard++) {
        let acted = false;
        if (copies < 4 || guard % 2 === 0) {
          for (const p of spots) {
            if (cash < price(tdef.cost)) break;
            if (taken.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 40)) continue;
            const cmd: Command = { type: 'placeTower', towerType: 'inferno', x: p.x, y: p.y };
            if (!world.check(cmd).ok) continue;
            taken.push({ x: p.x, y: p.y });
            cmds.push(cmd);
            cash -= price(tdef.cost);
            copies++;
            acted = true;
            break;
          }
        }
        if (!acted)
          for (const [path, idx] of plan) {
            for (const [tid, tiers] of planned) {
              if (tiers[path] !== idx) continue;
              const cmd: Command = { type: 'upgradeTower', towerId: tid, path };
              if (!world.check(cmd).ok) continue;
              const cost = price(tdef.paths[path]!.tiers[idx]!.cost);
              if (cost > cash) continue;
              cmds.push(cmd);
              cash -= cost;
              tiers[path] = idx + 1;
              acted = true;
              break;
            }
            if (acted) break;
          }
        if (!acted) break;
      }
      return cmds;
    };
    const res = playRounds(w, 30, before);
    console.info(
      `solo inferno medium: lost=${res.lost} rounds=${res.rows.length} lives=${res.lives}`,
    );
    expect(res.lost).toBe(true);
  });
});
