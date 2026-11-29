/**
 * P2-28: Cryo Emitter data (src/data/towers/cryo.ts). validateAll, every tier combination
 * resolves, manifest keys, base tower pops units on Dustfall, one behavioral test per T4 and per
 * signature upgrade, and the PLAN §1.3 hard-counter table (ground-only, cryo-immune skipped).
 * G2a F2 (whole splits inherit freeze) landed: the last block re-checks the tier numbers against
 * rounds 20-30 so the Emitter cannot trivialise them (P2-41).
 */
import { describe, expect, it } from 'vitest';
import { resolveLoadout } from '@data/patch';
import { TowerDefSchema } from '@data/schemas';
import { standardContent } from '@data/standard';
import { cryoEmitter } from '@data/towers/cryo';
import { validateAll } from '@data/validate';
import { STATUS_FREEZE, STATUS_SLOW, STATUS_VULNERABLE } from '@sim/status';
import { internals } from '@sim/testing';
import { createRoundGenerator } from '@data/roundgen';
import { loadContent } from '@data/validate';
import type { Command } from '@sim/commands';
import { createWorld, type World } from '@sim/world';
import { playRounds, SPOTS } from './standard-harness';
import { manifest } from '../../src/game/assets/manifest';
import { collect, slot, spawn } from './combat-helpers';
import { exec, run } from './helpers';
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
  const r = exec(w, { type: 'placeTower', towerType: 'cryo-emitter', ...SPOT });
  off();
  expect(r.ok).toBe(true);
  for (const p of [0, 1] as const)
    for (let i = 0; i < tiers[p]!; i++)
      expect(exec(w, { type: 'upgradeTower', towerId: id, path: p }).ok).toBe(true);
  return id;
}

/** Path distance (ground lane) at which a unit sits `lo..hi` px from the tower spot. */
function distanceAt(lo: number, hi: number): number {
  const w = world();
  for (let d = 0; d < 6000; d += 2) {
    const id = spawn(w, 'spark', d);
    const s = slot(w, id);
    const r = Math.hypot(w.units.x[s]! - SPOT.x, w.units.y[s]! - SPOT.y);
    if (r >= lo && r <= hi) return d;
  }
  throw new Error(`no path point ${lo}..${hi} px from the tower`);
}

const mask = (w: World, id: number) => w.statusMask[slot(w, id)]!;
const hp = (w: World, id: number) => w.units.hp[slot(w, id)]!;
const isAlive = (w: World, id: number) => slot(w, id) >= 0 && w.units.alive[slot(w, id)] === 1;
const NEAR = () => distanceAt(0, 105);

describe('P2-28 Cryo Emitter data', () => {
  it('validates inside the standard bundle', () => {
    expect(validateAll(copyJson(standardContent), { partial: true }).errors).toEqual([]);
  });

  it('matches PLAN §1.4: cost, ground-only, tier names, unlock level', () => {
    expect(cryoEmitter.cost).toBe(400);
    expect(cryoEmitter.unlockLevel).toBe(3);
    expect(cryoEmitter.base.targets).toBe('ground');
    expect(
      cryoEmitter.paths.slice(0, 2).map((p) => p.tiers.slice(0, 4).map((t) => t.name)),
    ).toEqual([
      ['Longer Freeze', 'Deep Freeze', 'Permafrost', 'Absolute Zero'],
      ['Wide Field', 'Shatter', 'Cryo Lance', 'Glacier Core'],
    ]);
  });

  it('every legal tier combination resolves, freeze stays shorter than the pulse interval', () => {
    const def = TowerDefSchema.parse(copyJson(cryoEmitter));
    let n = 0;
    for (let a = 0; a <= 4; a++)
      for (let b = 0; b <= 4; b++) {
        if (a > 2 && b > 2) continue;
        const l = resolveLoadout(def, [a, b]);
        const main = l.behaviors.find((x) => x.id === 'main')!;
        expect(main.kind).toBe('burst');
        if (main.kind === 'burst') {
          for (const s of [main.status, ...(main.statuses ?? [])])
            if (s && s.status === 'freeze') expect(s.duration).toBeLessThan(main.interval);
        }
        n++;
      }
    expect(n).toBe(21);
  });

  it('all visual and icon keys exist in the asset manifest', () => {
    const keys = new Set(manifest.map((m) => m.key));
    const want = ['tower-cryo', 'tower-cryo-head', 'proj-cryo', 'ability-absolute-zero'];
    const b = cryoEmitter.base.behaviors![0]!;
    if (b.kind === 'burst') want.push(b.visualKey);
    for (const t of cryoEmitter.paths.flatMap((p) => p.tiers)) {
      if (t.visualKey) want.push(t.visualKey);
      for (const bh of t.patch.addBehavior ?? [])
        if (bh.kind === 'projectile') want.push(bh.projectile.visualKey);
      for (const a of t.patch.addAbility ?? []) want.push(a.iconKey);
    }
    for (const k of want) expect(keys.has(k), k).toBe(true);
  });
});

describe('P2-28 Cryo Emitter behavior on Dustfall', () => {
  it('the base tower pops units and freezes them', () => {
    const w = world();
    const popped = collect(w, 'layerPopped');
    place(w);
    const id = spawn(w, 'spark', NEAR());
    const other = spawn(w, 'spark', NEAR());
    run(w, 5);
    expect(popped.length).toBeGreaterThan(0);
    // frozen or popped: either way the pulse touched both
    for (const u of [id, other]) expect(!isAlive(w, u) || mask(w, u) & STATUS_FREEZE).toBeTruthy();
  });

  it('A2 Deep Freeze pops two layers per pulse instead of one', () => {
    const dmg = (tiers: [number, number]) => {
      const w = world();
      place(w, tiers);
      const id = spawn(w, 'bulwark', NEAR());
      const before = hp(w, id);
      run(w, 5);
      return before - hp(w, id);
    };
    expect(dmg([0, 0])).toBeGreaterThan(0);
    expect(dmg([2, 0])).toBe(2 * dmg([0, 0]));
  });

  it('A3 Permafrost leaves units slowed after the freeze ends', () => {
    const w = world();
    place(w, [3, 0]);
    const id = spawn(w, 'bulwark', NEAR());
    run(w, 5);
    expect(mask(w, id) & STATUS_FREEZE).toBe(STATUS_FREEZE);
    expect(mask(w, id) & STATUS_SLOW).toBe(STATUS_SLOW);
    // the base tower applies no slow at all
    const w0 = world();
    place(w0);
    const id0 = spawn(w0, 'bulwark', NEAR());
    run(w0, 5);
    expect(mask(w0, id0) & STATUS_SLOW).toBe(0);
  });

  it('A4 Absolute Zero freezes every ground unit on screen and only slows bosses', () => {
    const w = world();
    const tower = place(w, [4, 0]);
    // far outside the field's own range
    const far = distanceAt(600, 900);
    const grunts = [spawn(w, 'bulwark', far), spawn(w, 'bulwark', far + 40)];
    const boss = spawn(w, 'titan', far + 80);
    const r = exec(w, { type: 'useAbility', towerId: tower, abilityId: 'absolute-zero' });
    expect(r).toEqual({ ok: true, reason: null });
    for (const g of grunts) expect(mask(w, g) & STATUS_FREEZE).toBe(STATUS_FREEZE);
    // a boss carries the freeze entry but is slowed, not stopped: it still advances
    const d0 = w.units.distance[slot(w, boss)]!;
    const g0 = w.units.distance[slot(w, grunts[0]!)]!;
    internals(w).state.phase = 'round';
    run(w, 30);
    expect(w.units.distance[slot(w, boss)]!).toBeGreaterThan(d0);
    expect(w.units.distance[slot(w, grunts[0]!)]!).toBe(g0);
    // on cooldown right after
    expect(exec(w, { type: 'useAbility', towerId: tower, abilityId: 'absolute-zero' }).ok).toBe(
      false,
    );
  });

  it('B2 Shatter makes frozen units vulnerable; the base tower does not', () => {
    const w = world();
    place(w, [0, 2]);
    const id = spawn(w, 'plated', NEAR());
    run(w, 5);
    expect(mask(w, id) & STATUS_VULNERABLE).toBe(STATUS_VULNERABLE);
    const w0 = world();
    place(w0);
    const id0 = spawn(w0, 'plated', NEAR());
    run(w0, 5);
    expect(mask(w0, id0) & STATUS_VULNERABLE).toBe(0);
  });

  it('B3 Cryo Lance slows a unit beyond the field range', () => {
    const w = world();
    place(w, [0, 3]);
    // outside the wide field (140) but inside the lance range (170)
    const id = spawn(w, 'bulwark', distanceAt(150, 165));
    run(w, 90);
    expect(mask(w, id) & STATUS_SLOW).toBe(STATUS_SLOW);
    expect(mask(w, id) & STATUS_FREEZE).toBe(0);
  });

  it('B4 Glacier Core freezes cryo-immune units; lower tiers skip them', () => {
    const w = world();
    place(w, [0, 4]);
    const id = spawn(w, 'cryo', NEAR());
    run(w, 5);
    expect(mask(w, id) & STATUS_FREEZE).toBe(STATUS_FREEZE);
    const w0 = world();
    place(w0, [0, 3]);
    const id0 = spawn(w0, 'cryo', NEAR());
    run(w0, 5);
    expect(mask(w0, id0) & STATUS_FREEZE).toBe(0);
  });
});

describe('P2-28 hard counters (PLAN §1.3)', () => {
  it('ignores flying units entirely (ground-only)', () => {
    const w = world();
    place(w);
    const id = spawn(w, 'spark', NEAR(), ['flying']);
    run(w, 5);
    expect(mask(w, id)).toBe(0);
    expect(isAlive(w, id)).toBe(true);
  });

  it('cryo-immune units take no damage at base', () => {
    const w = world();
    place(w);
    const id = spawn(w, 'cryo', NEAR());
    const before = hp(w, id);
    run(w, 5);
    expect(hp(w, id)).toBe(before);
    expect(mask(w, id)).toBe(0);
  });

  it('hurts Plated (kinetic-immune) and Void (blast-immune)', () => {
    for (const type of ['plated', 'void']) {
      const w = world();
      place(w);
      const popped = collect(w, 'layerPopped');
      spawn(w, type, NEAR());
      run(w, 5);
      expect(popped.length, type).toBeGreaterThan(0);
    }
  });
});

describe('P2-41 F2 re-check: one Cryo plus 2 Pulse on Dustfall, Medium, rounds 20-30', () => {
  /** Sandbox from round 20 with infinite cash and lives: leaked layers are counted, never fatal. */
  function leaksOver(cryoTiers: [number, number] | null): { leaks: number; pops: number } {
    const content = loadContent(copyJson(standardContent), { partial: true });
    const w = createWorld(
      {
        content,
        mapId: 'dustfall-mine',
        difficultyId: 'medium',
        mode: 'sandbox',
        rules: { infiniteCash: true, infiniteLives: true },
        roundGenerator: createRoundGenerator(content.units),
      },
      2026,
    );
    exec(w, { type: 'sandboxSkipToRound', round: 20 });
    let id = -1;
    const off = w.events.on('commandResult', (e) => {
      if (e.command === 'placeTower' && e.entityId > id) id = e.entityId;
    });
    const cmds: Command[] = [
      { type: 'placeTower', towerType: 'pulse-turret', ...SPOTS[1] },
      { type: 'placeTower', towerType: 'pulse-turret', ...SPOTS[2] },
    ];
    if (cryoTiers) cmds.push({ type: 'placeTower', towerType: 'cryo-emitter', ...SPOT });
    for (const c of cmds) expect(exec(w, c).ok).toBe(true);
    off();
    if (cryoTiers)
      for (const p of [0, 1] as const)
        for (let i = 0; i < cryoTiers[p]!; i++)
          expect(exec(w, { type: 'upgradeTower', towerId: id, path: p }).ok).toBe(true);
    const r = playRounds(w, 11, () => []);
    return { leaks: r.rows.reduce((a, x) => a + x.leaks, 0), pops: r.pops };
  }

  it('helps a lot, but a single A2 or B2 Cryo does not make rounds 20-30 trivial', () => {
    // Measured (seed 2026): 2 Pulse leak 2,519 lives over rounds 20-30; + A2 1,747; + B2 1,256.
    const none = leaksOver(null);
    const a2 = leaksOver([2, 0]);
    const b2 = leaksOver([0, 2]);
    expect(a2.leaks).toBeLessThan(none.leaks);
    expect(b2.leaks).toBeLessThan(a2.leaks);
    // the floor guards against a retune that makes one Emitter hold the rounds on its own
    expect(b2.leaks).toBeGreaterThan(0.4 * none.leaks);
    expect(a2.leaks).toBeGreaterThan(0.4 * none.leaks);
  });
});
