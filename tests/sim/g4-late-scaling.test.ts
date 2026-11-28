/**
 * G4-fix-balance-2: `DifficultyDef.lateScaling` (src/data/schemas.ts), applied by
 * src/sim/rounds.ts `roundScaling` and the world's `updateScaling`. Late HP / speed pressure for one
 * difficulty without extra pop income, plus an optional late pop-cash cut.
 */
import { describe, expect, it } from 'vitest';
import { difficulties } from '@data/difficulties';
import { rules } from '@data/rules';
import { DifficultyDefSchema } from '@data/schemas';
import { neutralScaling, roundScaling } from '@sim/rounds';
import { internals } from '@sim/testing';
import { createWorld, type World } from '@sim/world';
import { content, exec } from './helpers';

const late = { fromRound: 50, hpPerRound: 0.04, speedPerRound: 0.01, popCashMul: 0.5 };

describe('roundScaling with lateScaling', () => {
  it('is neutral up to fromRound and linear after it', () => {
    const out = neutralScaling(rules);
    expect(roundScaling(rules, 50, 80, false, out, late)).toEqual({
      hpMul: 1,
      speedMul: 1,
      popCash: 1,
    });
    const r = roundScaling(rules, 60, 80, false, out, late);
    expect(r.hpMul).toBeCloseTo(1.4, 12);
    expect(r.speedMul).toBeCloseTo(1.1, 12);
    expect(r.popCash).toBe(0.5);
  });

  it('holds at its finalRound value in freeplay, with freeplay scaling added on top', () => {
    const out = neutralScaling(rules);
    const at80 = { ...roundScaling(rules, 80, 80, false, out, late) };
    expect(at80.hpMul).toBeCloseTo(1 + 0.04 * 30, 12);
    const r = roundScaling(rules, 90, 80, true, out, late);
    expect(r.hpMul).toBeCloseTo(at80.hpMul + rules.freeplay.hpScalePerRound * 10, 12);
    expect(r.speedMul).toBeCloseTo(at80.speedMul + rules.freeplay.speedScalePerRound * 10, 12);
    // freeplay's own income drop multiplies with the late cut
    expect(r.popCash).toBeCloseTo(rules.freeplay.popIncomeMul * 0.5, 12);
  });

  it('popCashMul defaults to 1, and no lateScaling is the old behaviour', () => {
    const out = neutralScaling(rules);
    const { popCashMul: _drop, ...noCut } = late;
    expect(roundScaling(rules, 70, 80, false, out, noCut).popCash).toBe(1);
    expect(roundScaling(rules, 70, 80, false, out)).toEqual({ hpMul: 1, speedMul: 1, popCash: 1 });
    expect(roundScaling(rules, 70, 80, false, out, undefined)).toEqual({
      hpMul: 1,
      speedMul: 1,
      popCash: 1,
    });
  });
});

describe('lateScaling data', () => {
  it('is optional in the schema and rejects bad values', () => {
    const base = difficulties.find((d) => d.id === 'easy')!;
    expect(DifficultyDefSchema.parse(base).lateScaling).toBeUndefined();
    expect(() =>
      DifficultyDefSchema.parse({ ...base, lateScaling: { ...late, hpPerRound: -1 } }),
    ).toThrow();
    expect(() =>
      DifficultyDefSchema.parse({ ...base, lateScaling: { ...late, popCashMul: 1.5 } }),
    ).toThrow();
  });

  it('rejects a fromRound at or past finalRound', () => {
    const base = difficulties.find((d) => d.id === 'hard')!;
    const mk = (fromRound: number) => ({
      ...base,
      lateScaling: { ...base.lateScaling!, fromRound },
    });
    expect(() => DifficultyDefSchema.parse(mk(base.finalRound))).toThrow();
    expect(() => DifficultyDefSchema.parse(mk(base.finalRound + 5))).toThrow();
    expect(DifficultyDefSchema.parse(mk(base.finalRound - 1)).lateScaling?.fromRound).toBe(
      base.finalRound - 1,
    );
  });

  it('only Hard has it (Easy and Medium are unchanged)', () => {
    for (const d of difficulties) {
      if (d.id === 'hard') expect(d.lateScaling).toBeDefined();
      else expect(d.lateScaling, d.id).toBeUndefined();
    }
  });
});

describe('lateScaling in the world', () => {
  function worldAt(round: number): World {
    const c = content((raw) => {
      raw.roundSets![0]!.rounds = Array.from({ length: 70 }, (_, i) => ({
        round: i + 1,
        groups: [{ unit: 'striker', count: 1, spacing: 0, delay: 3600 }],
      }));
      const med = raw.difficulties!.find((d) => d.id === 'medium')!;
      med.finalRound = 70;
      med.lateScaling = late;
    });
    const w = createWorld({ content: c, mapId: 'example-outpost', difficultyId: 'medium' }, 3);
    internals(w).state.round = round - 1;
    exec(w, { type: 'startRound' });
    expect(w.state.round).toBe(round);
    return w;
  }

  it('scales multi-HP layers and speed past fromRound; 1-HP layers stay 1 HP', () => {
    const w = worldAt(60); // j = 10: hp × 1.4, speed × 1.1
    const b = internals(w).spawn('bastion', 100);
    expect(w.units.maxHp[w.units.indexOf(b)]).toBe(Math.round(4 * 1.4));
    const s = internals(w).spawn('striker', 100);
    const i = w.units.indexOf(s);
    expect(w.units.maxHp[i]).toBe(1);
    const d0 = w.units.distance[i]!;
    w.tick();
    const v = (w.units.distance[w.units.indexOf(s)]! - d0) * 60;
    expect(v).toBeCloseTo(1.8 * rules.baseUnitSpeed * 1.1, 6);
  });

  it('is neutral at fromRound', () => {
    const w = worldAt(50);
    const b = internals(w).spawn('bastion', 100);
    expect(w.units.maxHp[w.units.indexOf(b)]).toBe(4);
  });

  it('a restored match scales the same', () => {
    const w = worldAt(65);
    const snap = JSON.parse(JSON.stringify(w.snapshot()));
    const b = worldAt(51);
    b.restore(snap);
    const id = internals(b).spawn('bastion', 100);
    expect(b.units.maxHp[b.units.indexOf(id)]).toBe(Math.round(4 * (1 + 0.04 * 15)));
  });
});
