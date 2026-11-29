/**
 * P3-30: Commander Rook and Vega (src/data/heroes/): validate, levels 1-10 resolve, Rook's camo
 * aura and Rally, Vega's Overload Beam and ×2 vs bosses, XP leveling and buyHeroXp.
 */
import { describe, expect, it } from 'vitest';
import { resolveLoadout } from '@data/patch';
import { standardContent } from '@data/standard';
import { validateAll, loadContent } from '@data/validate';
import { internals } from '@sim/testing';
import { createWorld, type World } from '@sim/world';
import { EXTRA_UNITS, RANGE_MAP, collect, placeAt, slot, spawn } from './combat-helpers';
import { copy, exec, run } from './helpers';
import { placeHero, runRound } from './p3-02-helpers';

const ROOK = 'commander-rook';
const VEGA = 'vega';

function hw(extra: Record<string, unknown> = {}, seed = 1): World {
  const raw = copy(standardContent);
  raw.units!.push(...copy(EXTRA_UNITS.filter((u) => u.id === 'boss' || u.id === 'dummy')));
  raw.maps!.push(copy(RANGE_MAP));
  return createWorld(
    {
      content: loadContent(raw, { partial: true }),
      mapId: 'range',
      difficultyId: 'medium',
      rules: { infiniteCash: true },
      ...extra,
    },
    seed,
  );
}

const validated = () => validateAll(copy(standardContent), { partial: true }).content!;
const hero = (id: string) => validated().heroes.find((h) => h.id === id)!;

describe('P3-30 hero data', () => {
  it('validateAll passes with both heroes in the standard bundle', () => {
    const r = validateAll(copy(standardContent), { partial: true });
    expect(r.errors).toEqual([]);
    expect(r.content!.heroes.map((h) => h.id)).toEqual([ROOK, VEGA, 'juno']); // P5-40 added Juno
  });

  it('unlock levels: Rook from the start, Vega at player level 4', () => {
    expect(hero(ROOK).unlockLevel).toBe(1);
    expect(hero(VEGA).unlockLevel).toBe(4);
    const low = hw({ unlocks: { unlockAll: false, playerLevel: 3, towerXp: {} } });
    const at = { type: 'placeHero', x: 400, y: 350 } as const;
    expect(low.check({ ...at, heroType: VEGA })).toEqual({ ok: false, reason: 'towerLocked' });
    expect(low.check({ ...at, heroType: ROOK }).ok).toBe(true);
  });

  it.each([ROOK, VEGA])('%s: levels 1-10 resolve and XP ascends', (id) => {
    const h = hero(id);
    expect(h.levels).toHaveLength(9);
    for (let i = 1; i < h.levels.length; i++)
      expect(h.levels[i]!.xp).toBeGreaterThan(h.levels[i - 1]!.xp);
    const w = hw();
    const t = placeHero(w, id);
    for (let lvl = 1; lvl <= 10; lvl++) {
      expect(w.getTower(t)!.state.hero!.level).toBe(lvl);
      if (lvl < 10) expect(exec(w, { type: 'buyHeroXp', towerId: t }).ok).toBe(true);
    }
    expect(resolveLoadout).toBeDefined();
  });

  it('visual keys exist in the manifest', async () => {
    const { manifestKeys } = await import('../../src/game/assets/manifest');
    for (const n of ['rook', 'vega']) {
      const h = hero(n === 'rook' ? ROOK : VEGA);
      expect(manifestKeys).toContain(h.visualKey);
      expect(manifestKeys).toContain(h.portraitKey);
      for (const s of ['head', 'l4', 'l7', 'l10']) expect(manifestKeys).toContain(`hero-${n}-${s}`);
    }
    for (const a of ['rally', 'airstrike', 'overload-beam', 'orbital-lance'])
      expect(manifestKeys).toContain(`ability-${a}`);
  });
});

describe('Commander Rook', () => {
  it('gives camo detection to a nearby Pulse, not a far one', () => {
    const w = hw();
    placeHero(w, ROOK);
    const near = placeAt(w, 'pulse-turret', 480, 350);
    const far = placeAt(w, 'pulse-turret', 1100, 350);
    w.tick();
    expect(w.getTower(near)!.buffs.grantCamo).toBe(true);
    expect(w.getTower(far)!.buffs.grantCamo).toBe(false);
    // and it really shoots a camo unit
    const camo = spawn(w, 'dummy', 480, ['camo']);
    run(w, 90);
    expect(w.units.hp[slot(w, camo)]).toBeLessThan(1000000);
  });

  it('Rally (L3) raises a nearby tower fire rate', () => {
    const w = hw();
    const id = placeHero(w, ROOK);
    const gun = placeAt(w, 'pulse-turret', 480, 350);
    w.tick();
    const before = w.getTower(gun)!.buffs.rateMul;
    exec(w, { type: 'buyHeroXp', towerId: id });
    exec(w, { type: 'buyHeroXp', towerId: id });
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'rally' }).ok).toBe(true);
    w.tick();
    expect(w.getTower(gun)!.buffs.rateMul).toBeCloseTo(before * 1.5, 9);
  });

  it('Airstrike unlocks at L7 and is restated at L10', () => {
    const w = hw();
    const id = placeHero(w, ROOK);
    for (let i = 0; i < 5; i++) exec(w, { type: 'buyHeroXp', towerId: id });
    expect(w.getTower(id)!.loadout.abilities.map((a) => a.id)).toEqual(['rally']);
    exec(w, { type: 'buyHeroXp', towerId: id });
    expect(w.getTower(id)!.loadout.abilities.map((a) => a.id)).toEqual(['rally', 'airstrike']);
    for (let i = 0; i < 3; i++) exec(w, { type: 'buyHeroXp', towerId: id });
    expect(w.getTower(id)!.loadout.abilities.map((a) => a.id)).toEqual(['rally', 'airstrike']);
  });
});

describe('Vega', () => {
  function levelTo(w: World, id: number, level: number) {
    while (w.getTower(id)!.state.hero!.level < level) exec(w, { type: 'buyHeroXp', towerId: id });
  }

  it('Overload Beam pierces a line of units', () => {
    const w = hw();
    const id = placeHero(w, VEGA, 100, 150); // under the air lane (y = 150): units line up with the beam
    levelTo(w, id, 3);
    const a = spawn(w, 'dummy', 300, ['flying']);
    const b = spawn(w, 'dummy', 500, ['flying']);
    const c = spawn(w, 'dummy', 700, ['flying']);
    expect(
      exec(w, { type: 'useAbility', towerId: id, abilityId: 'overload-beam', x: 900, y: 150 }).ok,
    ).toBe(true);
    for (const u of [a, b, c]) expect(w.units.hp[slot(w, u)]).toBeLessThan(1000000);
  });

  it('twin pistols fire two projectiles per shot', () => {
    const main = hero(VEGA).base.behaviors[0]!;
    expect(main.kind === 'projectile' && main.count).toBe(2);
  });

  it('×2 vs bosses arrives at L7 on both attacks', () => {
    const w = hw();
    const id = placeHero(w, VEGA);
    levelTo(w, id, 6);
    const l6 = w.getTower(id)!.loadout.behaviors;
    expect(l6.every((b) => b.kind !== 'projectile' || b.projectile.damage.vsBoss === 1)).toBe(true);
    levelTo(w, id, 7);
    const l7 = w.getTower(id)!.loadout.behaviors;
    const main = l7.find((b) => b.id === 'main')!;
    const lens = l7.find((b) => b.id === 'lens')!;
    expect(main.kind === 'projectile' && main.projectile.damage.vsBoss).toBe(2);
    expect(lens.kind === 'beam' && lens.damage.vsBoss).toBe(2);
  });

  it('Orbital Lance unlocks at L10', () => {
    const w = hw();
    const id = placeHero(w, VEGA);
    levelTo(w, id, 9);
    expect(w.getTower(id)!.loadout.abilities.map((a) => a.id)).not.toContain('orbital-lance');
    levelTo(w, id, 10);
    expect(w.getTower(id)!.loadout.abilities.map((a) => a.id)).toContain('orbital-lance');
  });
});

describe('XP and buyHeroXp', () => {
  it('surviving rounds levels the hero up', () => {
    const w = hw({ rules: {} });
    const id = placeHero(w, ROOK);
    const lv = collect(w, 'heroLeveled');
    internals(w).state.cash = 1e6;
    for (let r = 0; r < 3; r++) {
      exec(w, { type: 'startRound' });
      runRound(w);
    }
    expect(w.getTower(id)!.state.hero!.xp).toBeGreaterThanOrEqual(20 * 3);
    expect(w.getTower(id)!.state.hero!.level).toBeGreaterThanOrEqual(1);
    expect(lv.length).toBe(w.getTower(id)!.state.hero!.level - 1);
  });

  it('buyHeroXp buys exactly to the next level and charges the price', () => {
    const w = hw({ rules: {} });
    internals(w).state.cash = 1_000_000;
    const id = placeHero(w, VEGA);
    const price = w.heroXpPrice(id)!;
    const cash = w.state.cash;
    expect(exec(w, { type: 'buyHeroXp', towerId: id }).ok).toBe(true);
    expect(w.state.cash).toBe(cash - price);
    expect(w.getTower(id)!.state.hero).toEqual({ level: 2, xp: hero(VEGA).levels[0]!.xp });
  });
});
