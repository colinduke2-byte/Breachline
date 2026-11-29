/** P5-40: Juno, the third hero: data validity, aura levels, Overclock, Deploy Sentry, camo. */
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { validateAll, loadContent } from '@data/validate';
import { manifestKeys } from '../../src/game/assets/manifest';
import { createWorld, type World } from '@sim/world';
import { EXTRA_UNITS, RANGE_MAP, placeAt, slot, spawn } from './combat-helpers';
import { copy, exec, run } from './helpers';
import { placeHero } from './p3-02-helpers';

const JUNO = 'juno';

function hw(seed = 1): World {
  const raw = copy(standardContent);
  raw.units!.push(...copy(EXTRA_UNITS.filter((u) => u.id === 'boss' || u.id === 'dummy')));
  raw.maps!.push(copy(RANGE_MAP));
  return createWorld(
    {
      content: loadContent(raw, { partial: true }),
      mapId: 'range',
      difficultyId: 'medium',
      rules: { infiniteCash: true },
    },
    seed,
  );
}
const levelTo = (w: World, id: number, level: number) => {
  while (w.getTower(id)!.state.hero!.level < level) exec(w, { type: 'buyHeroXp', towerId: id });
};
const hero = () =>
  validateAll(copy(standardContent), { partial: true }).content!.heroes.find((h) => h.id === JUNO)!;

describe('P5-40 Juno data', () => {
  it('validates and is in the standard bundle with 9 ascending levels', () => {
    const r = validateAll(copy(standardContent), { partial: true });
    expect(r.errors).toEqual([]);
    expect(r.content!.heroes.map((h) => h.id)).toContain(JUNO);
    const h = hero();
    expect(h.levels).toHaveLength(9);
    for (let i = 1; i < h.levels.length; i++)
      expect(h.levels[i]!.xp).toBeGreaterThan(h.levels[i - 1]!.xp);
  });

  it('art keys are in the manifest', () => {
    const h = hero();
    for (const k of [
      h.visualKey,
      h.portraitKey,
      'hero-juno-head',
      'hero-juno-l4',
      'hero-juno-l7',
      'hero-juno-l10',
      'ability-overclock',
      'ability-deploy-sentry',
    ])
      expect(manifestKeys).toContain(k);
  });
});

describe('Juno behavior', () => {
  it('L1 aura: a nearby Pulse gets +1 pierce, a far one does not', () => {
    const w = hw();
    placeHero(w, JUNO);
    const near = placeAt(w, 'pulse-turret', 480, 350);
    const far = placeAt(w, 'pulse-turret', 1100, 350);
    w.tick();
    expect(w.getTower(near)!.buffs.pierceAdd).toBe(1);
    expect(w.getTower(far)!.buffs.pierceAdd).toBe(0);
  });

  it('L3 Overclock doubles ONE chosen tower rate (P5-58: point-targeted)', () => {
    const w = hw();
    const id = placeHero(w, JUNO);
    const gun = placeAt(w, 'pulse-turret', 480, 350);
    const other = placeAt(w, 'pulse-turret', 560, 350);
    levelTo(w, id, 3);
    w.tick();
    const before = w.getTower(gun)!.buffs.rateMul;
    const otherBefore = w.getTower(other)!.buffs.rateMul;
    // no point / no tower near the point: rejected, nothing spent
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'overclock' }).ok).toBe(false);
    expect(
      exec(w, { type: 'useAbility', towerId: id, abilityId: 'overclock', x: 1100, y: 800 }).ok,
    ).toBe(false);
    expect(
      exec(w, { type: 'useAbility', towerId: id, abilityId: 'overclock', x: 486, y: 352 }).ok,
    ).toBe(true);
    w.tick();
    expect(w.getTower(gun)!.buffs.rateMul).toBeCloseTo(before * 2, 9);
    expect(w.getTower(other)!.buffs.rateMul).toBeCloseTo(otherBefore, 9);
    exec(w, { type: 'startRound' }); // buff timers only run in the round phase
    run(w, 60 * 11);
    expect(w.getTower(gun)!.buffs.rateMul).toBeCloseTo(before, 9);
  });

  it('L5 the aura also extends range by 10%', () => {
    const w = hw();
    const id = placeHero(w, JUNO);
    const gun = placeAt(w, 'pulse-turret', 480, 350);
    w.tick();
    expect(w.getTower(gun)!.buffs.rangeMul).toBe(1);
    levelTo(w, id, 5);
    w.tick();
    expect(w.getTower(gun)!.buffs.rangeMul).toBeCloseTo(1.1, 9);
  });

  it('L7 Deploy Sentry sends drones that damage units', () => {
    const w = hw();
    const id = placeHero(w, JUNO, 440, 350);
    levelTo(w, id, 7);
    const target = spawn(w, 'dummy', 480);
    const hp0 = w.units.hp[slot(w, target)]!;
    expect(w.getTower(id)!.loadout.abilities.map((a) => a.id)).toEqual([
      'overclock',
      'deploy-sentry',
    ]);
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'deploy-sentry' }).ok).toBe(true);
    run(w, 120);
    expect(w.units.hp[slot(w, target)]!).toBeLessThan(hp0);
  });

  it('L10 the aura grants camo detection to nearby towers and to Juno', () => {
    const w = hw();
    const id = placeHero(w, JUNO);
    const gun = placeAt(w, 'pulse-turret', 480, 350);
    w.tick();
    expect(w.getTower(gun)!.buffs.grantCamo).toBe(false);
    levelTo(w, id, 10);
    w.tick();
    expect(w.getTower(gun)!.buffs.grantCamo).toBe(true);
    expect(w.getTower(id)!.buffs.grantCamo).toBe(true);
  });
});
