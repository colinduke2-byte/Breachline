/**
 * G7-D4: `UiViewModel.roundHasBoss` comes from the ACTIVE round set (standard, Boss Rush, any
 * challenge), so the round splash never calls a boss on a boss-less round or misses a real one.
 */
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { buildMatchContent, worldConfigFor } from '@game/matchContent';
import { SimUiPort } from '@game/ui/simPort';
import { createWorld, type World } from '@sim/world';
import { internals } from '@sim/testing';
import { BOSS_RUSH } from '@data/modes/bossRush';

const content = buildMatchContent(standardContent, { finalRound: 'authored' });

function portFor(make: () => World) {
  const port = new SimUiPort({
    createWorld: make,
    toastMs: 1000,
    softRefreshMs: 100,
    popsRefreshMs: 500,
  });
  return port;
}

/** Expected boss name of every authored round of `w`, straight from the round data. */
function expected(w: World): (string | null)[] {
  return w.content.rounds.map((r) => {
    for (const g of r.groups) {
      const u = w.content.units[w.content.unitIndex.get(g.unit)!]!;
      if (u.def.boss) return u.def.name;
    }
    return null;
  });
}

function walk(port: SimUiPort, rounds: number): ({ name: string } | null | undefined)[] {
  const out: ({ name: string } | null | undefined)[] = [];
  for (let r = 1; r <= rounds; r++) {
    // the VM's round in the build phase is the NEXT round (what the splash will announce)
    internals(port.world).state.round = r - 1;
    port.afterTicks();
    port.update(16);
    const vm = port.getViewModel() as { round: number; roundHasBoss?: { name: string } | null };
    expect(vm.round).toBe(r);
    out.push(vm.roundHasBoss);
  }
  return out;
}

describe('G7-D4 roundHasBoss', () => {
  it('standard: matches the standard round set, round by round', () => {
    const port = portFor(() =>
      createWorld({ content, mapId: 'dustfall-mine', difficultyId: 'medium' }, 1),
    );
    const want = expected(port.world).slice(0, port.world.content.difficulty.finalRound);
    const got = walk(port, want.length);
    expect(got.map((g) => (g ? g.name : g))).toEqual(want);
    expect(want.some((n) => n !== null)).toBe(true);
    expect(got[0]).toBeNull(); // round 1 has no boss
  });

  it('Boss Rush: every round is a boss round (the standard set would say otherwise)', () => {
    const cfg = {
      mapId: 'dustfall-mine',
      difficultyId: BOSS_RUSH.difficultyId,
      mode: 'challenge' as const,
      challengeId: BOSS_RUSH.challengeId,
    };
    const port = portFor(() => createWorld(worldConfigFor(content, cfg), 1));
    const want = expected(port.world);
    expect(want.length).toBeGreaterThan(5);
    const got = walk(port, Math.min(want.length, 10));
    for (let k = 0; k < got.length; k++) expect(got[k]?.name).toBe(want[k]);
    expect(got.every((g) => g !== null && g !== undefined)).toBe(true);
  });
});
