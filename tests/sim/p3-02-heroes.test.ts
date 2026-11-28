/**
 * P3-02 heroes: placing (max 1 per match, the loadout pick, unlocks, placement, cash), XP from
 * rounds / spending / buying, levels applying the level patches (auras, abilities unlocking,
 * added behaviors), selling, buff-target rules, and snapshot round-trips.
 */
import { describe, expect, it } from 'vitest';
import { heroLevelFor, heroXpForRound, heroXpPrice } from '@sim/heroes';
import { internals } from '@sim/testing';
import { createWorld } from '@sim/world';
import { collect, placeAt } from './combat-helpers';
import { exec, run } from './helpers';
import { DAMAGE, SUPPORT, p3Content, p3World, placeHero, runRound, why } from './p3-02-helpers';

describe('placing a hero', () => {
  it('placeHero places the hero like a tower and charges its price', () => {
    const w = p3World();
    const cash0 = w.state.cash;
    const placed = collect(w, 'towerPlaced');
    const cash = collect(w, 'cashChanged');
    const id = placeHero(w, SUPPORT);
    const t = w.getTower(id)!;
    expect(t.state.type).toBe(SUPPORT);
    expect(t.state.hero).toEqual({ level: 1, xp: 0 });
    expect(t.state.tiers).toEqual([0, 0]);
    expect(w.state.heroPlaced).toBe(true);
    expect(w.state.cash).toBe(cash0 - 550);
    expect(placed).toMatchObject([{ towerId: id, towerType: SUPPORT, cost: 550 }]);
    expect(cash).toMatchObject([{ delta: -550, reason: 'heroBought', towerId: id }]);
    expect(t.loadout.behaviors.map((b) => b.id)).toEqual(['main', 'spotter', 'command']);
  });

  it('heroAlreadyPlaced: one hero per match, even after selling it', () => {
    const w = p3World({ rules: { infiniteCash: true } });
    const id = placeHero(w, SUPPORT);
    expect(exec(w, { type: 'placeHero', heroType: DAMAGE, x: 700, y: 350 }).reason).toBe(
      'heroAlreadyPlaced',
    );
    expect(exec(w, { type: 'sellTower', towerId: id }).ok).toBe(true);
    expect(w.state.heroPlaced).toBe(true);
    expect(w.check({ type: 'placeHero', heroType: SUPPORT, x: 400, y: 350 })).toEqual({
      ok: false,
      reason: 'heroAlreadyPlaced',
    });
  });

  it('the loadout pick, player level and heroesDisabled gate it (towerLocked)', () => {
    const at = { type: 'placeHero', x: 400, y: 350 } as const;
    const picked = p3World({ hero: SUPPORT });
    expect(picked.heroChoices).toEqual([SUPPORT]);
    expect(picked.check({ ...at, heroType: DAMAGE }).ok).toBe(false);
    expect(picked.check({ ...at, heroType: SUPPORT }).ok).toBe(true);
    const none = p3World({ hero: null });
    expect(none.check({ ...at, heroType: SUPPORT })).toEqual({ ok: false, reason: 'towerLocked' });
    const off = p3World({ rules: { heroesDisabled: true } });
    expect(off.heroChoices).toEqual([]);
    expect(off.check({ ...at, heroType: SUPPORT })).toEqual({ ok: false, reason: 'towerLocked' });
    const low = p3World({ unlocks: { unlockAll: false, playerLevel: 3, towerXp: {} } });
    expect(low.check({ ...at, heroType: DAMAGE })).toEqual({ ok: false, reason: 'towerLocked' });
    expect(low.check({ ...at, heroType: SUPPORT }).ok).toBe(true);
    expect(low.check({ ...at, heroType: 'nobody' })).toEqual({ ok: false, reason: 'unknownTower' });
    expect(() => p3World({ hero: 'nobody' })).toThrow(/unknown hero/);
  });

  it('placement and cash rules are the tower rules', () => {
    const w = p3World();
    expect(w.check({ type: 'placeHero', heroType: SUPPORT, x: 400, y: 450 })).toEqual({
      ok: false,
      reason: 'invalidPlacement',
      detail: 'onPath',
    });
    internals(w).state.cash = 100;
    expect(why(w.check({ type: 'placeHero', heroType: SUPPORT, x: 400, y: 350 }))).toBe(
      'insufficientCash',
    );
  });

  it('a hero cannot be upgraded; targeting uses its own modes', () => {
    const w = p3World();
    const id = placeHero(w, SUPPORT);
    expect(exec(w, { type: 'upgradeTower', towerId: id, path: 0 }).reason).toBe('invalidCommand');
    expect(exec(w, { type: 'setTargeting', towerId: id, mode: 'strong' }).ok).toBe(true);
    expect(w.getTower(id)!.state.targeting).toBe('strong');
  });
});

describe('hero XP and levels', () => {
  it('pure level math: thresholds, round XP, buy price', () => {
    const h = p3Content().heroes.find((x) => x.id === SUPPORT)!;
    expect(heroLevelFor(h, 0)).toBe(1);
    expect(heroLevelFor(h, 179)).toBe(1);
    expect(heroLevelFor(h, 180)).toBe(2);
    expect(heroLevelFor(h, 1e9)).toBe(10);
    const rules = p3Content().rules;
    expect(heroXpForRound(rules, 10)).toBe(20 + 4 * 10);
    // 180 XP × $1.5 = $270 on medium (×1)
    expect(heroXpPrice(h, { level: 1, xp: 0 }, rules, 1)).toBe(270);
    expect(heroXpPrice(h, { level: 10, xp: 9000 }, rules, 1)).toBeNull();
  });

  it('surviving a round grants round XP', () => {
    const w = p3World();
    const id = placeHero(w, SUPPORT);
    exec(w, { type: 'startRound' });
    runRound(w);
    expect(w.state.phase).toBe('build');
    expect(w.getTower(id)!.state.hero!.xp).toBe(20 + 4 * 1);
  });

  it('cash spent on towers and upgrades trains the hero (not with infinite cash)', () => {
    const w = p3World();
    internals(w).state.cash = 10_000;
    const id = placeHero(w, SUPPORT);
    const t = placeAt(w, 'pulse-turret', 700, 350);
    const spent = w.getTower(t)!.state.spent;
    expect(w.getTower(id)!.state.hero!.xp).toBeCloseTo(spent * 0.1, 9);
    const free = p3World({ rules: { infiniteCash: true } });
    const fid = placeHero(free, SUPPORT);
    placeAt(free, 'pulse-turret', 700, 350);
    expect(free.getTower(fid)!.state.hero!.xp).toBe(0);
  });

  it('buyHeroXp buys exactly to the next level; level patches apply; maxTier at 10', () => {
    const w = p3World();
    internals(w).state.cash = 1_000_000;
    const id = placeHero(w, SUPPORT);
    const lv = collect(w, 'heroLeveled');
    const cash = w.state.cash;
    expect(w.heroXpPrice(id)).toBe(270);
    expect(exec(w, { type: 'buyHeroXp', towerId: id }).ok).toBe(true);
    const t = w.getTower(id)!;
    expect(t.state.hero).toEqual({ level: 2, xp: 180 });
    expect(w.state.cash).toBe(cash - 270);
    expect(t.loadout.range).toBe(170); // L2: +20 range
    expect(lv).toMatchObject([{ towerId: id, heroType: SUPPORT, level: 2, xp: 180 }]);
    for (let i = 0; i < 8; i++) expect(exec(w, { type: 'buyHeroXp', towerId: id }).ok).toBe(true);
    expect(w.getTower(id)!.state.hero!.level).toBe(10);
    expect(lv).toHaveLength(9);
    expect(w.heroXpPrice(id)).toBeNull();
    expect(exec(w, { type: 'buyHeroXp', towerId: id }).reason).toBe('maxTier');
    expect(exec(w, { type: 'buyHeroXp', towerId: 999 }).reason).toBe('towerNotFound');
  });

  it('one big grant levels up several times (one event per level, in order)', () => {
    // 10 XP per $1 spent: one Pulse Turret is worth several levels at once
    const w = p3World({}, (raw) => (raw.rules!.hero!.xpPerCashSpent = 10));
    internals(w).state.cash = 10_000;
    const id = placeHero(w, SUPPORT);
    const lv = collect(w, 'heroLeveled');
    const t = placeAt(w, 'pulse-turret', 700, 350);
    const xp = w.getTower(t)!.state.spent * 10;
    const level = w.getTower(id)!.state.hero!.level;
    expect(level).toBe(
      heroLevelFor(
        p3Content().heroes.find((h) => h.id === SUPPORT)!,
        xp,
      ),
    );
    expect(level).toBeGreaterThan(2);
    expect(lv.map((e) => e.level)).toEqual(Array.from({ length: level - 1 }, (_, i) => i + 2));
    expect(w.getTower(id)!.loadout.abilities.map((a) => a.id)).toContain('rally');
  });

  it('abilities unlock at their level and run (Rally buffs nearby towers)', () => {
    const w = p3World({ rules: { infiniteCash: true } });
    const id = placeHero(w, SUPPORT);
    const gun = placeAt(w, 'pulse-turret', 480, 350);
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'rally' }).reason).toBe(
      'abilityNotFound',
    );
    exec(w, { type: 'buyHeroXp', towerId: id });
    exec(w, { type: 'buyHeroXp', towerId: id });
    expect(w.getTower(id)!.loadout.abilities.map((a) => a.id)).toEqual(['rally']);
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'rally' }).ok).toBe(true);
    w.tick();
    // command aura (×1.1, attack only) and Rally (×1.5) stack on the gun
    expect(w.getTower(gun)!.buffs.rateMul).toBeCloseTo(1.1 * 1.5, 9);
    // the hero itself: Rally includes self; the command aura (categories attack) never does
    expect(w.getTower(id)!.buffs.rateMul).toBeCloseTo(1.5, 9);
  });

  it('auras: camo detection for towers in range; heroes never match a categories filter', () => {
    const w = p3World({ rules: { infiniteCash: true } });
    const id = placeHero(w, SUPPORT);
    const near = placeAt(w, 'pulse-turret', 480, 350);
    const far = placeAt(w, 'pulse-turret', 1000, 350);
    placeAt(w, 'aura-example', 400, 250); // field: rate ×1.1 on ATTACK towers in range 140
    w.tick();
    expect(w.getTower(near)!.buffs.grantCamo).toBe(true);
    expect(w.getTower(far)!.buffs.grantCamo).toBe(false);
    expect(w.getTower(id)!.buffs.grantCamo).toBe(true); // includeSelf
    expect(w.getTower(id)!.buffs.rateMul).toBe(1); // not 'attack'
  });

  it('a level can add a behavior (Focus Lens beam) and multiply vsBoss', () => {
    const w = p3World({ rules: { infiniteCash: true } });
    const id = placeHero(w, DAMAGE);
    for (let i = 0; i < 4; i++) exec(w, { type: 'buyHeroXp', towerId: id });
    const l5 = w.getTower(id)!.loadout;
    expect(l5.behaviors.map((b) => b.kind)).toEqual(['projectile', 'beam']);
    expect(w.getTower(id)!.state.behaviors.map((b) => b.id)).toEqual(['main', 'lens']);
    for (let i = 0; i < 2; i++) exec(w, { type: 'buyHeroXp', towerId: id });
    const l7 = w.getTower(id)!.loadout;
    const main = l7.behaviors[0]!;
    const lens = l7.behaviors[1]!;
    expect(main.kind === 'projectile' && main.projectile.damage.vsBoss).toBe(2);
    expect(lens.kind === 'beam' && lens.damage.vsBoss).toBe(2);
  });

  it('the hero shoots, pops are credited to it', () => {
    const w = p3World();
    const id = placeHero(w, DAMAGE, 300, 400);
    for (let i = 0; i < 5; i++) internals(w).spawn('drone', 260 + i * 5, []);
    run(w, 120);
    expect(w.getTower(id)!.state.pops).toBeGreaterThan(0);
  });
});

describe('selling and snapshots', () => {
  it('sells for sellValue of its price; XP bought is not refunded; sellable false blocks it', () => {
    const w = p3World();
    internals(w).state.cash = 10_000;
    const id = placeHero(w, SUPPORT);
    exec(w, { type: 'buyHeroXp', towerId: id });
    const before = w.state.cash;
    const sold = collect(w, 'towerSold');
    expect(exec(w, { type: 'sellTower', towerId: id }).ok).toBe(true);
    // unused + same build phase → undo refund (100%) of the 550 placement price only
    expect(w.state.cash).toBe(before + 550);
    expect(sold).toMatchObject([{ towerId: id, towerType: SUPPORT, refund: 550 }]);

    const locked = p3World({}, (raw) => {
      raw.heroes!.find((h) => h.id === SUPPORT)!.sellable = false;
    });
    const lid = placeHero(locked, SUPPORT);
    expect(exec(locked, { type: 'sellTower', towerId: lid }).reason).toBe('sellingDisabled');
  });

  it('snapshot → restore keeps the hero (level, variant, behaviors) and stays in lockstep', () => {
    const make = () => p3World({ rules: { infiniteCash: true } }, undefined, 7);
    const a = make();
    const id = placeHero(a, SUPPORT);
    placeAt(a, 'pulse-turret', 480, 350);
    for (let i = 0; i < 2; i++) exec(a, { type: 'buyHeroXp', towerId: id });
    exec(a, { type: 'useAbility', towerId: id, abilityId: 'rally' });
    exec(a, { type: 'startRound' });
    run(a, 200);
    const snap = JSON.parse(JSON.stringify(a.snapshot()));
    const b = make();
    b.restore(snap);
    expect(b.getTower(id)!.state.hero).toEqual(a.getTower(id)!.state.hero);
    expect(b.getTower(id)!.loadout).toEqual(a.getTower(id)!.loadout);
    expect(b.getTower(id)!.state.variant).toBe(a.getTower(id)!.state.variant);
    run(a, 300);
    run(b, 300);
    expect(JSON.stringify(b.snapshot())).toBe(JSON.stringify(a.snapshot()));
  });

  it('a world without rules.hero: no XP, buyHeroXp invalid', () => {
    const c = p3Content((raw) => delete (raw.rules as { hero?: unknown }).hero);
    const w = createWorld({ content: c, mapId: 'range', difficultyId: 'medium' }, 1);
    const id = placeHero(w, SUPPORT);
    expect(exec(w, { type: 'buyHeroXp', towerId: id }).reason).toBe('invalidCommand');
    expect(w.heroXpPrice(id)).toBeNull();
  });
});
