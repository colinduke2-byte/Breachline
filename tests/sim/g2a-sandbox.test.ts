/**
 * G2a: sandbox sim commands (docs/requests.md "Sandbox sim commands"): `sandboxSpawn` and
 * `sandboxSkipToRound`, valid only in sandbox mode. Also F3's multi-HP freeplay scaling, which
 * sandbox applies past the final round.
 */
import { describe, expect, it } from 'vitest';
import { createRoundGenerator } from '@data/roundgen';
import { rules } from '@data/rules';
import type { Command } from '@sim/commands';
import type { WorldConfig } from '@sim/world';
import { arena, collect } from './combat-helpers';
import { content, exec, run } from './helpers';

const sandbox = (extra: Partial<WorldConfig> = {}) =>
  arena(undefined, { mode: 'sandbox', ...extra });
const spawnCmd = (unitType: string, modifiers: string[] = [], lane = 0) =>
  ({ type: 'sandboxSpawn', unitType, modifiers, lane }) as Command;

describe('sandboxSpawn', () => {
  it('is rejected outside sandbox mode', () => {
    const w = arena();
    expect(exec(w, spawnCmd('spark'))).toEqual({ ok: false, reason: 'invalidCommand' });
    expect(exec(w, { type: 'sandboxSkipToRound', round: 5 })).toEqual({
      ok: false,
      reason: 'invalidCommand',
    });
  });

  it('spawns at the lane start as a round would (unitSpawned, entityId = unit id)', () => {
    const w = sandbox();
    const spawned = collect(w, 'unitSpawned');
    const results = collect(w, 'commandResult');
    expect(exec(w, spawnCmd('pair', ['camo', 'regen'])).ok).toBe(true);
    expect(spawned).toHaveLength(1);
    expect(spawned[0]).toMatchObject({ unitType: 'pair', lane: 'ground-0', parentId: -1 });
    expect(results[0]!.entityId).toBe(spawned[0]!.unitId);
    expect(w.units.distance[0]).toBe(0);
    expect(w.units.mods[0]).toBe(1 | 2); // MOD_CAMO | MOD_REGEN
  });

  it('flying uses the air lane and only it; modifier rules match spawn groups', () => {
    const w = sandbox();
    expect(exec(w, spawnCmd('spark', ['flying'], 1)).ok).toBe(true);
    for (const bad of [
      spawnCmd('spark', ['flying'], 0), // flying on a ground lane
      spawnCmd('spark', [], 1), // the air lane without flying
      spawnCmd('boss', ['camo']), // bosses take only fortified
      spawnCmd('spark', ['fortified']), // not fortifiable
      spawnCmd('spark', [], 2), // no lane 2
      spawnCmd('spark', [], 0.5),
      spawnCmd('nope'),
      spawnCmd('spark', ['shiny']),
    ]) {
      expect(exec(w, bad)).toEqual({ ok: false, reason: 'invalidCommand' });
    }
    expect(exec(w, spawnCmd('boss', ['fortified'])).ok).toBe(true);
  });

  it('forceFortifiedBosses applies to sandbox spawns', () => {
    const w = arena(undefined, { mode: 'sandbox', rules: { forceFortifiedBosses: true } });
    exec(w, spawnCmd('boss'));
    expect(w.units.maxHp[0]).toBe(8); // 4 HP × 2
  });

  it('is replayable: a snapshot with a pending sandboxSpawn restores identically', () => {
    const a = sandbox();
    a.enqueue(spawnCmd('quad'));
    const b = sandbox();
    b.restore(JSON.parse(JSON.stringify(a.snapshot())));
    a.tick();
    b.tick();
    expect(JSON.stringify(b.snapshot())).toBe(JSON.stringify(a.snapshot()));
  });
});

describe('sandboxSkipToRound', () => {
  it('build phase only; the next startRound starts the chosen round', () => {
    const w = sandbox();
    const rounds = w.content.rounds.length;
    const target = Math.min(3, rounds);
    expect(exec(w, { type: 'sandboxSkipToRound', round: target }).ok).toBe(true);
    expect(w.state.round).toBe(target - 1);
    exec(w, { type: 'startRound' });
    expect(w.state.round).toBe(target);
    expect(exec(w, { type: 'sandboxSkipToRound', round: 1 })).toEqual({
      ok: false,
      reason: 'roundInProgress',
    });
  });

  it('rejects bad rounds, and rounds past the set without a generator', () => {
    const w = sandbox();
    for (const round of [0, -1, 2.5]) {
      expect(exec(w, { type: 'sandboxSkipToRound', round })).toEqual({
        ok: false,
        reason: 'invalidCommand',
      });
    }
    expect(exec(w, { type: 'sandboxSkipToRound', round: w.content.rounds.length + 1 })).toEqual({
      ok: false,
      reason: 'noMoreRounds',
    });
  });

  it('past the final round, sandbox scales like freeplay: only multi-HP layers get more HP', () => {
    const w = sandbox({ roundGenerator: createRoundGenerator(content().units) });
    const k = 30;
    const round = w.content.difficulty.finalRound + k; // medium: 90
    expect(exec(w, { type: 'sandboxSkipToRound', round }).ok).toBe(true);
    exec(w, { type: 'startRound' });
    expect(w.state.round).toBe(round);
    const mul = 1 + rules.freeplay.hpScalePerRound * k; // 1.6
    exec(w, spawnCmd('spark'));
    exec(w, spawnCmd('shell')); // 3 HP
    exec(w, spawnCmd('boss')); // 4 HP
    const hp = (type: string) => {
      const t = w.content.unitIndex.get(type)!;
      for (let i = 0; i < w.units.count; i++) if (w.units.type[i] === t) return w.units.maxHp[i];
      return -1;
    };
    expect(hp('spark')).toBe(1); // 1-HP layers never scale (F3)
    expect(hp('shell')).toBe(Math.round(3 * mul)); // 5
    expect(hp('boss')).toBe(Math.round(4 * mul)); // 6
    run(w, 1);
  });
});
