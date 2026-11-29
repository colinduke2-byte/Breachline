/**
 * P5-64: Breach (difficulty), Deflation and Half Cash (difficulty + round set + Challenge),
 * Double HP. Acceptance: the bundle validates; each mode's rules hold in a headless world.
 */
import { describe, expect, it } from 'vitest';
import { challenges } from '@data/challenges';
import {
  BREACH,
  DEFLATION,
  HALF_CASH,
  breachDifficulty,
  deflationRounds,
  difficulties,
  halfCashRounds,
} from '@data/difficulties';
import { standardContent, standardRounds } from '@data/standard';
import { loadContent, validateAll } from '@data/validate';
import { createWorld } from '@sim/world';
import { roundBonus } from '@sim/economy';
import { copy, exec } from './helpers';
import { candidateSpots } from './standard-harness';

const content = loadContent(copy(standardContent), { partial: true });
const hard = difficulties.find((d) => d.id === 'hard')!;
const diff = (id: string) => content.difficulties.find((d) => d.id === id)!;
/** P5-58: the difficulty a challenge actually plays (its match-level overrides applied). */
const played = (challenge: string) =>
  createWorld({ content, mapId: 'dustfall-mine', difficultyId: 'medium', challenge }, 1).content
    .difficulty;

describe('P5-64 data', () => {
  it('the bundle validates with the new difficulties, round sets and challenges', () => {
    const r = validateAll(copy(standardContent), { partial: true });
    expect(r.errors).toEqual([]);
    // P5-58: Deflation and Half Cash are Challenge overrides on Medium, not difficulties
    for (const id of [BREACH.id, DEFLATION.difficultyId, HALF_CASH.difficultyId])
      expect(diff(id), id).toBeDefined();
    expect(content.difficulties.map((d) => d.id)).not.toContain('deflation');
    expect(content.difficulties.map((d) => d.id)).not.toContain('half-cash');
    for (const id of ['deflation', 'half-cash', 'double-hp'])
      expect(
        content.challenges.some((c) => c.id === id),
        id,
      ).toBe(true);
  });

  it('the Standard difficulty row is untouched (map select lays out three buttons)', () => {
    expect(difficulties.map((d) => d.id)).toEqual(['easy', 'medium', 'hard']);
  });
});

describe('Breach', () => {
  const b = diff(BREACH.id);

  it('1 life, x1.2 prices (above Hard 1.08), Hard rounds, shards x2 of Hard', () => {
    expect(b.lives).toBe(1);
    expect(b.priceMultiplier).toBe(1.2);
    expect(b.priceMultiplier).toBeGreaterThan(hard.priceMultiplier);
    expect(b.roundSet).toBe('standard');
    expect(b.finalRound).toBe(hard.finalRound);
    expect(b.startCash).toBe(hard.startCash);
    expect(b.shardMultiplier).toBe(hard.shardMultiplier * 2);
  });

  it('late scaling starts at r60 and builds smoothly: no cliff, never below Hard', () => {
    const ls = b.lateScaling!;
    expect(ls.fromRound).toBe(60);
    expect(ls.popCashMul).toBeUndefined(); // no extra pop-cash cut
    const hardMul = (r: number): number =>
      1 + hard.lateScaling!.hpPerRound * Math.max(0, r - hard.lateScaling!.fromRound);
    const mul = (r: number): number => 1 + ls.hpPerRound * Math.max(0, r - ls.fromRound);
    for (let r = 60; r <= 80; r++) {
      expect(mul(r), `r${r}`).toBeGreaterThanOrEqual(hardMul(r));
      // the round-to-round step never exceeds 3% of the previous multiplier
      if (r > 60) expect(mul(r) / mul(r - 1) - 1).toBeLessThan(0.03);
    }
    // the r70s carry real pressure already (Colin's playtest: the 70s felt easy), r80 is not a spike
    expect(mul(72)).toBeGreaterThan(1.15);
    expect(mul(80)).toBeLessThan(1.6);
    expect(mul(80) - mul(79)).toBeLessThanOrEqual(ls.hpPerRound + 1e-9);
  });

  it('a headless Breach world has 1 life and a leak ends the match', () => {
    const w = createWorld({ content, mapId: 'dustfall-mine', difficultyId: BREACH.id }, 3);
    expect(w.mode).toBe('standard');
    expect(w.state.lives).toBe(1);
    exec(w, { type: 'startRound' });
    let guard = 0;
    while (w.state.phase === 'round' && guard++ < 60 * 120) w.tick();
    expect(w.state.phase).toBe('lost');
  });

  it('towers cost 1.2x list, about 11% over Hard', () => {
    const wb = createWorld({ content, mapId: 'dustfall-mine', difficultyId: BREACH.id }, 3);
    const wh = createWorld({ content, mapId: 'dustfall-mine', difficultyId: 'hard' }, 3);
    const spot = candidateSpots().find(
      (p) => wb.check({ type: 'placeTower', towerType: 'pulse-turret', ...p }).ok,
    )!;
    exec(wb, { type: 'placeTower', towerType: 'pulse-turret', ...spot });
    exec(wh, { type: 'placeTower', towerType: 'pulse-turret', ...spot });
    const spentB = diff(BREACH.id).startCash - wb.state.cash;
    const spentH = hard.startCash - wh.state.cash;
    expect(spentB / spentH).toBeGreaterThan(1.08);
    expect(spentB / spentH).toBeLessThan(1.14);
    expect(breachDifficulty.priceMultiplier).toBe(b.priceMultiplier);
  });
});

describe('Deflation', () => {
  const d = played(DEFLATION.challengeId);
  const rs = content.roundSets.find((r) => r.id === DEFLATION.roundSetId)!;

  it('is standard rounds 31-60 renumbered 1-30, with no round bonus anywhere', () => {
    expect(rs.rounds).toHaveLength(DEFLATION.finalRound);
    expect(deflationRounds.rounds).toHaveLength(30);
    rs.rounds.forEach((r, i) => {
      const src = standardRounds.rounds.find((x) => x.round === 31 + i)!;
      expect(r.round).toBe(i + 1);
      expect(r.groups).toEqual(
        src.groups.map((g) => expect.objectContaining({ unit: g.unit, count: g.count })),
      );
      expect(r.bonusOverride).toBe(0);
    });
    expect(d.finalRound).toBe(30);
    expect(d.roundSet).toBe(DEFLATION.roundSetId);
  });

  it('has the fixed war chest and no pop cash at all (P5-58: `popCashMul` 0)', () => {
    expect(d.startCash).toBe(20000);
    const c = challenges.find((x) => x.id === DEFLATION.challengeId)!;
    expect(c.rules.popCashMul).toBe(0);
    expect(d.lateScaling).toBeUndefined();
  });

  it('the challenge bans economy towers and support drops; the Ore Extractor is locked', () => {
    const c = challenges.find((x) => x.id === DEFLATION.challengeId)!;
    expect(c.rules.bannedCategories).toContain('economy');
    expect(c.rules.supportDropsDisabled).toBe(true);
    const w = createWorld(
      {
        content,
        mapId: 'dustfall-mine',
        difficultyId: DEFLATION.difficultyId,
        challenge: DEFLATION.challengeId,
      },
      5,
    );
    expect(w.state.cash).toBe(20000);
    const r = exec(w, { type: 'placeTower', towerType: 'ore-extractor', x: 10, y: 10 });
    expect(r.ok ? 'ok' : r.reason).toBe('towerLocked');
  });

  it('plays a round with towers and earns (almost) no money: no pop cash, no round bonus', () => {
    const w = createWorld(
      {
        content,
        mapId: 'dustfall-mine',
        difficultyId: DEFLATION.difficultyId,
        challenge: DEFLATION.challengeId,
        rules: { infiniteLives: true },
      },
      5,
    );
    let placed = 0;
    for (const p of candidateSpots()) {
      if (placed >= 12) break;
      const cmd = { type: 'placeTower', towerType: 'pulse-turret', ...p } as const;
      if (w.check(cmd).ok) {
        exec(w, cmd);
        placed++;
      }
    }
    expect(placed).toBeGreaterThan(5);
    let pops = 0;
    let earned = 0;
    w.events.on('layerPopped', () => pops++);
    w.events.on('cashChanged', (e) => {
      if (e.delta > 0) earned += e.delta;
    });
    const play = (): void => {
      exec(w, { type: 'startRound' });
      let guard = 0;
      while (w.state.phase === 'round' && guard++ < 60 * 400) w.tick();
    };
    // P5-58: exact, from round 1 (`popCashMul` 0)
    const before = w.state.cash;
    play();
    play();
    expect(w.state.round).toBe(2);
    expect(pops).toBeGreaterThan(50); // the towers really fought
    expect(earned).toBe(0); // no pop cash and no round bonus
    expect(w.state.cash).toBe(before);
    expect(roundBonus(1, content.rules, 0)).toBe(0);
  });
});

describe('Half Cash', () => {
  const d = played(HALF_CASH.challengeId);
  const rs = content.roundSets.find((r) => r.id === HALF_CASH.roundSetId)!;
  const medium = difficulties.find((x) => x.id === 'medium')!;

  it('halves start cash, pop cash and every round bonus; otherwise Medium', () => {
    expect(d.startCash).toBe(Math.floor(medium.startCash / 2));
    expect(challenges.find((x) => x.id === HALF_CASH.challengeId)!.rules.popCashMul).toBe(0.5);
    expect(d.lives).toBe(medium.lives);
    expect(d.finalRound).toBe(medium.finalRound);
    expect(d.priceMultiplier).toBe(medium.priceMultiplier);
    expect(halfCashRounds.rounds).toHaveLength(60);
    for (const r of rs.rounds) {
      const full = standardRounds.rounds.find((x) => x.round === r.round)!;
      const bonus =
        full.bonusOverride ??
        content.rules.roundBonusBase + content.rules.roundBonusPerRound * r.round;
      expect(r.bonusOverride, `r${r.round}`).toBe(Math.floor(bonus / 2));
      expect(r.groups).toEqual(
        full.groups.map((g) => expect.objectContaining({ unit: g.unit, count: g.count })),
      );
    }
  });

  it('the Half Cash rules in the bundle match the rules table it was derived from', () => {
    expect(content.rules.roundBonusBase).toBe(HALF_CASH.roundBonusBase);
    expect(content.rules.roundBonusPerRound).toBe(HALF_CASH.roundBonusPerRound);
  });

  it('a headless world starts at $325', () => {
    const w = createWorld(
      {
        content,
        mapId: 'dustfall-mine',
        difficultyId: HALF_CASH.difficultyId,
        challenge: HALF_CASH.challengeId,
      },
      9,
    );
    expect(w.state.cash).toBe(325);
  });
});

describe('Double HP', () => {
  it('doubles unit HP and leaves bosses unfortified (that is Double Plating)', () => {
    const c = challenges.find((x) => x.id === 'double-hp')!;
    expect(c.rules.unitHpMul).toBe(2);
    expect(c.rules.forceFortifiedBosses).toBeUndefined();
    const dp = challenges.find((x) => x.id === 'double-plating')!;
    expect(dp.rules.forceFortifiedBosses).toBe(true);
    expect(challenges.filter((x) => x.id === 'double-hp')).toHaveLength(1);
  });
});
