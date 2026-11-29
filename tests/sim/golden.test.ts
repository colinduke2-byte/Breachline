/**
 * GOLDEN REPLAY (P1-01 deliverable 6): a scripted game on the example map with the example
 * content (plus rounds 4–5 defined here, since the example round set has 3): place 2 Pulse
 * Turrets, upgrade one to A2 between rounds, play rounds 1–5. The snapshot hash and key numbers
 * are pinned.
 *
 * If this test fails after an INTENDED change to sim behavior or to the example content, check
 * the new numbers make sense (cash = start − spend + pops + bonuses), then update GOLDEN and say
 * so in the changelog. An unintended failure is a determinism or behavior regression.
 */
import { describe, expect, it } from 'vitest';
import type { RoundDefInput } from '@data/schemas';
import type { Command } from '@sim/commands';
import { hashString } from '@sim/content';
import { createWorld, type World } from '@sim/world';
import { content } from './helpers';

const EXTRA_ROUNDS: RoundDefInput[] = [
  {
    round: 4,
    groups: [
      { unit: 'drone', count: 20, spacing: 0.5 },
      { unit: 'striker', count: 5, spacing: 1, delay: 3 },
    ],
  },
  {
    round: 5,
    groups: [
      { unit: 'striker', count: 15, spacing: 0.6 },
      { unit: 'drone', count: 10, spacing: 0.8, delay: 2, modifiers: ['flying'] },
    ],
  },
];

/** Commands issued in the build phase before each round (index = round about to start). */
const BEFORE_ROUND: Command[][] = [
  [
    { type: 'placeTower', towerType: 'pulse-turret', x: 560, y: 330 },
    { type: 'placeTower', towerType: 'pulse-turret', x: 760, y: 280 },
  ],
  [{ type: 'upgradeTower', towerId: 1, path: 0 }],
  [{ type: 'upgradeTower', towerId: 1, path: 0 }],
  [{ type: 'setTargeting', towerId: 2, mode: 'strong' }],
  [],
];

interface Result {
  hash: string;
  roundHashes: string[];
  cash: number;
  lives: number;
  pops: number;
  leaked: number;
  fired: number;
  tick: number;
  tiers: number[][];
  towerPops: number[];
  rejected: number;
}

function play(seed: number): Result {
  const c = content((raw) => raw.roundSets![0]!.rounds.push(...EXTRA_ROUNDS));
  const w: World = createWorld(
    { content: c, mapId: 'example-outpost', difficultyId: 'medium' },
    seed,
  );
  let pops = 0;
  let leaked = 0;
  let fired = 0;
  let rejected = 0;
  w.events.on('layerPopped', () => pops++);
  w.events.on('unitLeaked', (e) => (leaked += e.livesLost));
  w.events.on('projectileFired', () => fired++);
  w.events.on('commandResult', (e) => (rejected += e.ok ? 0 : 1));
  const roundHashes: string[] = [];
  for (let r = 0; r < 5; r++) {
    for (const cmd of BEFORE_ROUND[r]!) w.enqueue(cmd);
    w.enqueue({ type: 'startRound' });
    w.tick();
    let guard = 0;
    while (w.state.phase === 'round' && guard++ < 60 * 120) w.tick();
    roundHashes.push(hashString(JSON.stringify(w.snapshot())));
  }
  return {
    hash: hashString(JSON.stringify(w.snapshot())),
    roundHashes,
    cash: w.state.cash,
    lives: w.state.lives,
    pops,
    leaked,
    fired,
    tick: w.state.tick,
    tiers: w.state.towers.map((t) => [...t.tiers]),
    towerPops: w.state.towers.map((t) => t.pops),
    rejected,
  };
}

/**
 * Pinned. See the header before changing.
 * P2-02: hash 0edb730b → e92568a4 with every number unchanged: the snapshot gained the unit
 * `regen` column (SNAPSHOT_VERSION 4) and the content hash changed (example units, map and round
 * set added, `rules.roundgen`). Same pops, leaks, cash and ticks, so no behavior changed.
 */
const GOLDEN = {
  // P2-01 on top: the snapshot gained `state.timed` and `statuses` (both empty here); with
  // those stripped the hash equals P2-02's 'e92568a4'. Every number is unchanged.
  // G2a: 95e17799 → 6050b4e6, shape only: SNAPSHOT_VERSION 5, `state.popCarry` (0), the unit
  // column `regrown` (empty), projectile behavior states `shotsLeft` / `shotTimer` (0). With
  // those stripped (and v = 4) the hash is exactly '95e17799'. Every number is unchanged.
  // P3-02: 6050b4e6 → cb2d81e8, shape only: `state.hazards` ([]) and `state.nextHazardId` (1),
  // and the content hash (rules gained the `hero` XP block). With those two fields stripped and
  // the content hash taken without `rules.hero`, the hash is exactly '6050b4e6'.
  // P4-03: cb2d81e8 → b27995dc, content hash only: rules gained `livesRegenCap`. With that one
  // field removed from src/data/rules.ts the hash is exactly 'cb2d81e8' (the regen fix does not
  // touch this run: no regen units). Every number is unchanged.
  // G4-fix-balance-2: b27995dc → 84865b76, content hash only: the Hard difficulty gained
  // `lateScaling`. With that field removed from src/data/difficulties.ts the hash is exactly
  // 'b27995dc' (this run is Medium, rounds 1–5). Every number is unchanged.
  // P5-56: 84865b76 → 79869c64, shape only: the snapshot gained the live tower-XP counters
  // `state.towerXpPops` ({ 'pulse-turret': 153 }, = the run's 153 pops) and `towerXpCash` ({}).
  // With those two fields stripped the hash is exactly '84865b76'. Every number is unchanged.
  // P5-60: 79869c64 → c24c6ebc, content hash only: `rules.roundgen` gained the freeplay
  // `specialUnits` / `specialShare` and Hard's `lateScaling` numbers changed (this run is Medium,
  // no freeplay). Cash, lives, pops, leaks and ticks are unchanged.
  // G5-D1: c24c6ebc → dca10523, content hash only: rules gained `liveUnitSoftCap` (2500). With
  // that one field removed from src/data/rules.ts the hash is exactly 'c24c6ebc' (the heal-split
  // fix does not touch this run: no healers; the cap is never reached). Every number is unchanged.
  // G6-fix-t5: dca10523 → cd671f92, content hash only: rules gained `maxT5PerType` (1) and
  // `roundgen.bossSpacingMax` (4). This run owns no T5 and plays no freeplay. Every number is
  // unchanged.
  hash: 'cd671f92',
  cash: 468,
  lives: 136,
  pops: 153,
  leaked: 14,
  tick: 5989,
};
/** Total RBE of rounds 1–5: 12 + 18 + 17 + 55 + 65. Every layer is either popped or leaked. */
const TOTAL_RBE = 167;

describe('golden replay: example map, 2 Pulse Turrets, one to A2, rounds 1–5', () => {
  const runs = [play(2026), play(2026), play(2026)];

  it('is identical across 3 runs (snapshot hash after every round)', () => {
    expect(runs[1]).toEqual(runs[0]);
    expect(runs[2]).toEqual(runs[0]);
  });

  it('matches the pinned numbers', () => {
    const r = runs[0]!;
    expect(r.rejected).toBe(0);
    expect(r.tiers).toEqual([
      [2, 0],
      [0, 0],
    ]);
    expect(r.towerPops.reduce((a, b) => a + b, 0)).toBe(r.pops);
    expect(r.pops + r.leaked).toBe(TOTAL_RBE);
    expect(r.lives).toBe(150 - r.leaked);
    // cash = start − (2 × 200 + 150 + 300) + pops + Σ round bonuses (101..105)
    expect(r.cash).toBe(650 - 850 + r.pops + (101 + 102 + 103 + 104 + 105));
    expect({
      hash: r.hash,
      cash: r.cash,
      lives: r.lives,
      pops: r.pops,
      leaked: r.leaked,
      tick: r.tick,
    }).toEqual(GOLDEN);
  });

  it('a different seed gives the same result here (no RNG is consumed by this content)', () => {
    expect(play(7).hash).not.toBe(runs[0]!.hash); // the seed is stored in the snapshot
    expect({ ...play(7), hash: '', roundHashes: [] }).toEqual({
      ...runs[0]!,
      hash: '',
      roundHashes: [],
    });
  });
});
