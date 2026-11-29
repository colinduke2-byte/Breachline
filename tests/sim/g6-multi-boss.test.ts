/**
 * G6 (Colin, 2026-11-29): "there should be able to have multiple of the big bosses on the screen
 * at once; the lance makes it easy to take down one boss at a time". From r60 every late boss
 * round puts two or more big bosses (Dreadnought, Titan, Hive Queen) on the lane together, and
 * freeplay boss packs arrive within `rules.roundgen.bossSpacingMax` seconds. Rounds come from
 * tools/round-gen.ts (BOSSES / HAND tables) and src/data/roundgen.ts.
 */
import { describe, expect, it } from 'vitest';
import { createRoundGenerator } from '@data/roundgen';
import { rules } from '@data/rules';
import { standardContent } from '@data/standard';
import { loadContent } from '@data/validate';
import { internals } from '@sim/testing';
import { createWorld } from '@sim/world';
import { copyJson } from './standard-harness';

const BIG = new Set(['dreadnought', 'titan', 'hive-queen']);

/** Most big bosses alive at once in `round` on Hard with no towers (nothing is popped). */
function peakBosses(round: number, map = 'dustfall-mine'): number {
  const content = loadContent(copyJson(standardContent), { partial: true });
  const w = createWorld({ content, mapId: map, difficultyId: 'hard' }, 2026);
  const s = internals(w).state;
  s.round = round - 1;
  s.lives = 1e9;
  const types = w.content.units;
  w.enqueue({ type: 'startRound' });
  w.tick();
  let peak = 0;
  let guard = 0;
  while (w.state.phase === 'round' && guard++ < 60 * 600) {
    const u = w.units;
    let n = 0;
    for (let i = 0; i < u.count; i++) if (u.alive[i] && BIG.has(types[u.type[i]!]!.def.id)) n++;
    if (n > peak) peak = n;
    w.tick();
  }
  return peak;
}

describe('G6: several big bosses on screen at once', () => {
  it.each([60, 70, 76, 78, 80])(
    'Hard r%i has 2+ big bosses alive together',
    { timeout: 600_000 },
    (r) => {
      expect(peakBosses(r)).toBeGreaterThanOrEqual(2);
    },
  );

  it('freeplay boss packs spawn at most bossSpacingMax apart', () => {
    const units = loadContent(copyJson(standardContent), { partial: true }).units;
    const gen = createRoundGenerator(units);
    const max = rules.roundgen!.bossSpacingMax!;
    expect(max).toBeGreaterThan(0);
    let packs = 0;
    for (let r = 81; r <= 140; r++)
      for (const g of gen(r, rules, 7).groups) {
        const u = units.find((x) => x.id === g.unit)!;
        if (!u.boss || g.count < 2) continue;
        packs++;
        expect(g.spacing, `r${r} ${g.unit} x${g.count}`).toBeLessThanOrEqual(max);
      }
    expect(packs).toBeGreaterThan(0);
  });
});
