/**
 * P5-58 integration wiring: the additive contracts (unitSpeedMul, challenge match overrides,
 * Command research effects, the `point` tower selector, map tier `expert`) and their validation.
 */
import { describe, expect, it } from 'vitest';
import { BOSS_RUSH } from '@data/modes/bossRush';
import { DAILY_MODIFIERS } from '@data/modes/dailyPool';
import { research } from '@data/research';
import { ChallengeDefSchema, MapDefSchema, type DifficultyDef } from '@data/schemas';
import { standardContent } from '@data/standard';
import { loadContent, validateAll } from '@data/validate';
import { pickPointTower } from '@sim/abilities';
import { challengeDifficulty } from '@sim/content';
import { createWorld, type World, type WorldConfig } from '@sim/world';
import { copy, exec, run } from './helpers';
import { RANGE_MAP, placeAt } from './combat-helpers';
import { placeHero } from './p3-02-helpers';

const content = loadContent(copy(standardContent), { partial: true });
/** The standard bundle plus the open test range (y = 350 is free of the lanes). */
const rangeContent = (() => {
  const raw = copy(standardContent);
  raw.maps!.push(copy(RANGE_MAP));
  return loadContent(raw, { partial: true });
})();
const onRange = (extra: Partial<WorldConfig>): World =>
  createWorld({ content: rangeContent, mapId: 'range', difficultyId: 'medium', ...extra }, 3);

function std(extra: Partial<WorldConfig> = {}, seed = 5): World {
  return createWorld({ content, mapId: 'dustfall-mine', difficultyId: 'medium', ...extra }, seed);
}

/** Max lane distance of any live unit. */
function lead(w: World): number {
  let m = 0;
  for (let i = 0; i < w.units.count; i++) m = Math.max(m, w.units.distance[i] as number);
  return m;
}

describe('P5-58 rules: unitSpeedMul (Daily "Fast units")', () => {
  it('defaults to 1 and scales how far units travel', () => {
    const a = std();
    const b = std({ rules: { unitSpeedMul: 1.5 } });
    exec(a, { type: 'startRound' });
    exec(b, { type: 'startRound' });
    run(a, 90);
    run(b, 90);
    expect(lead(a)).toBeGreaterThan(0);
    expect(lead(b) / lead(a)).toBeGreaterThan(1.35);
    expect(lead(b) / lead(a)).toBeLessThan(1.65);
  });

  it('is in the Daily pool', () => {
    const m = DAILY_MODIFIERS.find((x) => x.id === 'fast-units')!;
    expect(m.rules.unitSpeedMul).toBeGreaterThan(1);
  });
});

describe('P5-58 rules: difficulty rules and popCashMul', () => {
  it('Breach: research startLives adds nothing (difficulty `noLifeGain`)', () => {
    const lifeNode = research.find((n) => n.effects.some((e) => e.effect === 'startLives'))!;
    const w = createWorld(
      { content, mapId: 'dustfall-mine', difficultyId: 'breach', research: [lifeNode.id] },
      1,
    );
    expect(w.state.lives).toBe(1);
    const m = std({ research: [lifeNode.id] });
    expect(m.state.lives).toBeGreaterThan(150);
  });

  it('popCashMul scales pop income (0 = none, 0.5 = half through the carry)', () => {
    const earn = (popCashMul: number): number => {
      const w = onRange({ rules: { popCashMul } });
      placeAt(w, 'pulse-turret', 300, 370);
      placeAt(w, 'pulse-turret', 600, 370);
      let got = 0;
      w.events.on('cashChanged', (e) => {
        if (e.reason === 'pop') got += e.delta;
      });
      exec(w, { type: 'startRound' });
      let guard = 0;
      while (w.state.phase === 'round' && guard++ < 60 * 300) w.tick();
      return got;
    };
    const full = earn(1);
    expect(full).toBeGreaterThan(4);
    expect(earn(0)).toBe(0);
    expect(Math.abs(earn(0.5) - full / 2)).toBeLessThanOrEqual(1);
  });
});

describe('P5-58 challenge match overrides (Boss Rush)', () => {
  it('Boss Rush plays its own round set, cash, lives and final round on Medium', () => {
    const w = std({ challenge: BOSS_RUSH.challengeId });
    expect(w.content.difficulty.id).toBe('medium');
    expect(w.content.difficulty.roundSet).toBe(BOSS_RUSH.roundSetId);
    expect(w.content.difficulty.finalRound).toBe(BOSS_RUSH.finalRound);
    expect(w.content.rounds).toHaveLength(BOSS_RUSH.finalRound);
    expect(w.state.cash).toBe(BOSS_RUSH.match.startCash);
    expect(w.state.lives).toBe(BOSS_RUSH.match.lives);
  });

  it('challengeDifficulty: no overrides = the same object; lateScaling past the end is dropped', () => {
    const base: DifficultyDef = {
      id: 'x',
      name: 'X',
      lives: 1,
      startCash: 1,
      priceMultiplier: 1,
      finalRound: 80,
      shardMultiplier: 1,
      roundSet: 's',
      lateScaling: { fromRound: 72, hpPerRound: 0.1, speedPerRound: 0 },
    };
    expect(challengeDifficulty(base, null)).toBe(base);
    expect(challengeDifficulty(base, {})).toBe(base);
    const d = challengeDifficulty(base, { finalRound: 30, startCash: 9 });
    expect(d).toMatchObject({ id: 'x', finalRound: 30, startCash: 9, roundSet: 's' });
    expect(d.lateScaling).toBeUndefined();
    expect(base.lateScaling).toBeDefined(); // the input is untouched
  });

  it('validation: an unknown round set or too few rounds is an error', () => {
    const raw = copy(standardContent);
    raw.challenges = [
      ...(raw.challenges ?? []),
      ChallengeDefSchema.parse({
        id: 'bad-set',
        name: 'B',
        description: 'B',
        difficulty: 'medium',
        roundSet: 'nope',
        rules: {},
      }),
      ChallengeDefSchema.parse({
        id: 'too-long',
        name: 'T',
        description: 'T',
        difficulty: 'medium',
        roundSet: BOSS_RUSH.roundSetId,
        finalRound: BOSS_RUSH.finalRound + 1,
        rules: {},
      }),
    ];
    const errs = validateAll(raw).errors.join('\n');
    expect(errs).toContain('challenges.bad-set: unknown round set "nope"');
    expect(errs).toContain('challenges.too-long: finalRound');
  });
});

describe('P5-58 Command research', () => {
  const kind = (k: string) =>
    research.find((n) => n.branch === 'command' && n.effects.some((e) => e.effect === k))!.id;

  it('heroXpMul multiplies hero XP earned at a round end', () => {
    const gain = (ids: string[]): number => {
      const w = onRange({ research: ids });
      const h = placeHero(w, 'commander-rook', 400, 350);
      const xp0 = w.getTower(h)!.state.hero!.xp;
      exec(w, { type: 'startRound' });
      let guard = 0;
      while (w.state.phase === 'round' && guard++ < 60 * 300) w.tick();
      expect(w.state.phase).toBe('build');
      return w.getTower(h)!.state.hero!.xp - xp0;
    };
    const base = gain([]);
    expect(base).toBeGreaterThan(0);
    expect(gain([kind('heroXpMul')]) / base).toBeCloseTo(1.1, 9);
  });

  it('abilityCooldownMul shortens the cooldown an ability goes on', () => {
    const cd = (ids: string[]): number => {
      const w = onRange({ research: ids, rules: { infiniteCash: true } });
      const h = placeHero(w, 'juno', 400, 350);
      const g = placeAt(w, 'pulse-turret', 480, 350);
      while (w.getTower(h)!.loadout.abilities.length === 0)
        exec(w, { type: 'buyHeroXp', towerId: h });
      const t = w.getTower(g)!;
      expect(
        exec(w, { type: 'useAbility', towerId: h, abilityId: 'overclock', x: t.x, y: t.y }).ok,
      ).toBe(true);
      return w.getTower(h)!.state.abilityCooldowns[0]!;
    };
    expect(cd([kind('abilityCooldownMul')]) / cd([])).toBeCloseTo(0.92, 9);
  });

  it('supportDropPowerMul adds Spike Strip pops (rounded)', () => {
    const pops = (ids: string[]): number => {
      const w = std({ research: ids, supportDropInventory: { 'spike-strip': 1 } });
      const lane = w.content.lanes[w.content.groundLanes[0]!]!;
      const seg = lane.locate(300, 0);
      const x = lane.xAt(300, seg);
      const y = lane.yAt(300, seg);
      expect(exec(w, { type: 'useSupportDrop', dropId: 'spike-strip', x, y }).ok).toBe(true);
      return w.state.hazards[0]!.popsLeft;
    };
    expect(pops([])).toBe(20);
    expect(pops([kind('supportDropPowerMul')])).toBe(22);
  });
});

describe('P5-58 point tower selector', () => {
  const sel = { scope: 'point' as const, radius: 50, includeSelf: false };
  const towers = [
    { id: 1, type: 'a', x: 0, y: 0, category: 'attack' as const },
    { id: 2, type: 'b', x: 30, y: 0, category: 'support' as const },
    { id: 3, type: 'a', x: 40, y: 0, category: 'attack' as const },
  ];

  it('picks the nearest qualifying tower within the radius, or null', () => {
    expect(pickPointTower(sel, null, towers, 28, 0)?.id).toBe(2);
    expect(pickPointTower({ ...sel, categories: ['attack'] }, null, towers, 28, 0)?.id).toBe(3);
    expect(pickPointTower(sel, towers[1]!, towers, 28, 0)?.id).toBe(3); // the source is skipped
    expect(pickPointTower(sel, null, towers, 500, 0)).toBeNull();
    expect(pickPointTower(sel, null, towers, NaN, 0)).toBeNull();
    expect(pickPointTower({ ...sel, scope: 'radius' }, null, towers, 0, 0)).toBeNull();
  });

  it('validation: needs a radius, point targeting, and is never an aura', () => {
    const raw = copy(standardContent);
    const juno = raw.heroes!.find((h) => h.id === 'juno')!;
    const ab = juno.levels
      .flatMap((l) => l.patch.addAbility ?? [])
      .find((a) => a.id === 'overclock')!;
    ab.targeting = 'none';
    expect(validateAll(raw, { partial: true }).errors.join('\n')).toContain(
      'has a point-area effect but targeting is "none"',
    );
    const raw2 = copy(standardContent);
    const rook = raw2.heroes!.find((h) => h.id === 'commander-rook')!;
    const aura = rook.base.behaviors!.find((b) => b.kind === 'aura') as {
      selector: { scope: string; radius?: number };
    };
    aura.selector = { scope: 'point', radius: 40 };
    expect(validateAll(raw2, { partial: true }).errors.join('\n')).toContain(
      'scope "point" is not allowed on an aura',
    );
    expect(
      () => ChallengeDefSchema.shape.rules.parse({}) && MapDefSchema.shape.tier.parse('expert'),
    ).not.toThrow();
  });
});

describe('P5-58 data', () => {
  it('the standard bundle validates fully', () => {
    expect(validateAll(copy(standardContent)).errors).toEqual([]);
  });

  it('Orbit Nine is an expert map', () => {
    expect(content.maps.find((m) => m.id === 'orbit-nine')?.tier).toBe('expert');
  });
});
