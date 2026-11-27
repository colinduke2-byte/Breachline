/**
 * P2-02 deliverable 2: the `economy` behavior (Ore Extractor): pickups + collect, auto-collect,
 * round-end catch-up, no build-phase accrual, vault interest and capacity, Central Reserve
 * withdraw, round-end bonus, sell collects first, and the `towerCash` floating-text event.
 * Base example: 4 payouts × $20 per round, one every 3 s.
 */
import { describe, expect, it } from 'vitest';
import { economyCollectable, hasCollectable, type EconomyState } from '@sim/behaviors/economy';
import { internals } from '@sim/testing';
import type { World } from '@sim/world';
import { collect, placeAt, spawn } from './combat-helpers';
import { exec, run } from './helpers';
import { arenaWith, mainOf, oreDef } from './p2-02-helpers';

const X = 600;
const Y = 300;

/** Arena where round 1 lasts `seconds` (one tanky unit that leaks after it). */
function eco(patch: Record<string, unknown> = {}, seconds = 30): World {
  return arenaWith([oreDef((t) => Object.assign(mainOf(t), patch))], (raw) => {
    // a unit that walks the 1280 px lane at `speed`, so the round lasts ~seconds
    raw.units!.push({
      id: 'walker',
      name: 'Walker',
      layerColor: '#123123',
      speed: 1280 / 60 / seconds,
      size: 10,
      visualKey: 'u-walker',
    });
    raw.roundSets![0]!.rounds = [
      { round: 1, groups: [{ unit: 'walker', count: 1, spacing: 0 }] },
      { round: 2, groups: [{ unit: 'walker', count: 1, spacing: 0 }] },
      { round: 3, groups: [{ unit: 'walker', count: 1, spacing: 0 }] },
    ];
  });
}

const st = (w: World, id: number) =>
  w.getTower(id)!.state.behaviors[0]!.state as unknown as EconomyState;

/** Play one full round (start → end). */
function playRound(w: World): void {
  exec(w, { type: 'startRound' });
  let guard = 0;
  while (w.state.phase === 'round' && guard++ < 60 * 300) w.tick();
}

describe('economy: payouts', () => {
  it('makes pickups during the round, one per interval, and none in the build phase', () => {
    const w = eco();
    const id = placeAt(w, 'ore-extractor', X, Y);
    run(w, 600); // build phase: nothing accrues (rule 7)
    expect(st(w, id)).toMatchObject({ pickups: 0, paid: 0, timer: 0 });
    exec(w, { type: 'startRound' });
    run(w, 3 * 60 - 2); // just before the first interval
    expect(st(w, id).pickups).toBe(0);
    run(w, 2);
    expect(st(w, id)).toMatchObject({ pickups: 1, pickupCash: 20, paid: 1 });
    run(w, 3 * 60 * 3);
    expect(st(w, id)).toMatchObject({ pickups: 4, pickupCash: 80, paid: 4 });
    run(w, 3 * 60 * 2); // capped at `payouts` per round
    expect(st(w, id).pickups).toBe(4);
  });

  it('a short round still pays in full at the round end', () => {
    const w = eco({}, 5); // ~5 s round: only 1 payout in time
    const id = placeAt(w, 'ore-extractor', X, Y);
    playRound(w);
    expect(st(w, id)).toMatchObject({ pickups: 4, pickupCash: 80 });
    playRound(w);
    expect(st(w, id)).toMatchObject({ pickups: 8, pickupCash: 160 });
  });

  it('collect pays every pickup (cashChanged economy + towerCash at the tower)', () => {
    const w = eco();
    const id = placeAt(w, 'ore-extractor', X, Y);
    playRound(w);
    const cash = collect(w, 'cashChanged');
    const floats = collect(w, 'towerCash');
    const before = w.state.cash;
    expect(exec(w, { type: 'collectTower', towerId: id }).ok).toBe(true);
    expect(w.state.cash).toBe(before + 80);
    expect(cash).toEqual([
      { type: 'cashChanged', cash: before + 80, delta: 80, reason: 'economy', towerId: id },
    ]);
    expect(floats).toEqual([{ type: 'towerCash', towerId: id, x: X, y: Y, amount: 80 }]);
    expect(st(w, id)).toMatchObject({ pickups: 0, pickupCash: 0 });
    // nothing left: a second collect is accepted and pays nothing
    exec(w, { type: 'collectTower', towerId: id });
    expect(w.state.cash).toBe(before + 80);
  });

  it('Auto-Collect (B1) pays each payout straight away', () => {
    const w = eco();
    const id = placeAt(w, 'ore-extractor', X, Y);
    exec(w, { type: 'upgradeTower', towerId: id, path: 1 });
    const floats = collect(w, 'towerCash');
    playRound(w);
    expect(floats.map((f) => f.amount)).toEqual([20, 20, 20, 20]);
    expect(st(w, id).pickups).toBe(0);
    expect(hasCollectable(w.getTower(id)!.loadout)).toBe(false);
  });

  it('rate buffs speed payouts up but never past `payouts` per round', () => {
    const w = eco();
    const id = placeAt(w, 'ore-extractor', X, Y);
    // a 3× rate buff (tests write the buff block directly until the buff runtime owns it)
    internals(w).buffs(id).rateMul = 3;
    exec(w, { type: 'startRound' });
    run(w, 60 + 1);
    expect(st(w, id).paid).toBe(1); // after 1 s instead of 3 s
    run(w, 60 * 10);
    expect(st(w, id).paid).toBe(4);
  });

  it('Ore Market (A3) adds a round-end bonus paid directly', () => {
    const w = eco();
    const id = placeAt(w, 'ore-extractor', X, Y);
    for (let i = 0; i < 3; i++) exec(w, { type: 'upgradeTower', towerId: id, path: 0 });
    const floats = collect(w, 'towerCash');
    playRound(w);
    expect(floats.map((f) => f.amount)).toEqual([150]);
    expect(st(w, id)).toMatchObject({ pickups: 6, pickupCash: 6 * 25 });
  });
});

describe('economy: vault', () => {
  function vault(tiers: number, patch: Record<string, unknown> = {}) {
    const w = eco(patch);
    const id = placeAt(w, 'ore-extractor', X, Y);
    for (let i = 0; i < tiers; i++) exec(w, { type: 'upgradeTower', towerId: id, path: 1 });
    return { w, id };
  }

  it('Vault (B2): payouts are deposited and earn floor(stored × interest) at round end', () => {
    const { w, id } = vault(2);
    playRound(w);
    // 80 deposited, then 5% interest: floor(4) = 4
    expect(st(w, id)).toMatchObject({ stored: 84, pickups: 0 });
    playRound(w);
    expect(st(w, id).stored).toBe(84 + 80 + Math.floor(164 * 0.05));
    expect(economyCollectable(w.getTower(id)!.loadout, w.getTower(id)!.state.behaviors)).toEqual({
      cash: 172,
      pickups: 0,
      stored: 172,
    });
    const before = w.state.cash;
    exec(w, { type: 'collectTower', towerId: id });
    expect(w.state.cash).toBe(before + 172);
    expect(st(w, id).stored).toBe(0);
  });

  it('the vault is capped at its capacity, interest included', () => {
    const { w, id } = vault(2);
    const s = st(w, id);
    s.stored = 2990;
    playRound(w);
    expect(s.stored).toBe(3000);
  });

  it('Central Reserve (B4) withdraws the vault × (1 + withdrawBonus) via its ability', () => {
    const { w, id } = vault(4);
    playRound(w);
    const stored = st(w, id).stored;
    expect(stored).toBe(80 + Math.floor(80 * 0.1));
    const before = w.state.cash;
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'withdraw' }).ok).toBe(true);
    expect(w.state.cash).toBe(before + Math.floor(stored * 1.5));
    expect(st(w, id).stored).toBe(0);
  });

  it('selling collects pickups and the vault first', () => {
    const w = eco();
    const id = placeAt(w, 'ore-extractor', X, Y);
    playRound(w);
    const spent = w.getTower(id)!.state.spent;
    const before = w.state.cash;
    exec(w, { type: 'sellTower', towerId: id });
    expect(w.state.cash).toBe(before + 80 + Math.floor(spent * 0.7));
  });
});

describe('economy: world integration', () => {
  it('collectTower is accepted only by towers with an economy behavior', () => {
    const w = eco();
    const ore = placeAt(w, 'ore-extractor', X, Y);
    const gun = placeAt(w, 'pulse-turret', 900, 300);
    expect(exec(w, { type: 'collectTower', towerId: ore }).ok).toBe(true);
    expect(exec(w, { type: 'collectTower', towerId: gun })).toEqual({
      ok: false,
      reason: 'notInteractive',
    });
  });

  it('is deterministic through snapshot → restore mid-round', () => {
    const mk = () => {
      const w = eco();
      placeAt(w, 'ore-extractor', X, Y);
      exec(w, { type: 'startRound' });
      return w;
    };
    const a = mk();
    run(a, 400);
    const b = mk();
    b.restore(JSON.parse(JSON.stringify(a.snapshot())));
    run(a, 900);
    run(b, 900);
    expect(JSON.stringify(b.snapshot())).toBe(JSON.stringify(a.snapshot()));
  });

  it('pickups do not mark the tower used; a cash payout does', () => {
    const w = eco();
    const id = placeAt(w, 'ore-extractor', X, Y);
    spawn(w, 'spark', 100);
    exec(w, { type: 'startRound' });
    run(w, 200);
    expect(w.getTower(id)!.state.used).toBe(false);
    exec(w, { type: 'collectTower', towerId: id });
    expect(w.getTower(id)!.state.used).toBe(true);
  });
});
