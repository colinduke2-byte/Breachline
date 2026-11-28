/**
 * P3-02 Challenges: `WorldConfig.challenge` wiring and each v1.0 challenge from
 * src/data/examples/challenges.ts (Restricted Arsenal, Double Plating, Nonstop, Zero Tolerance,
 * Austerity) as rule modifiers.
 */
import { describe, expect, it } from 'vitest';
import { collect, gun } from './combat-helpers';
import { exec, run } from './helpers';
import { p3Content, p3World, why } from './p3-02-helpers';

const ON = (id: string, difficultyId = 'medium') => ({ challenge: id, difficultyId });

describe('challenge config', () => {
  it('sets mode, applies its rules under config.rules, exposes the def', () => {
    const w = p3World(ON('austerity'));
    expect(w.mode).toBe('challenge');
    expect(w.challenge?.name).toBe('Austerity');
    expect(w.ruleMods.sellingDisabled).toBe(true);
    expect(w.ruleMods.bannedCategories).toEqual(['economy']);
    const over = p3World({ ...ON('austerity'), rules: { sellingDisabled: false } });
    expect(over.ruleMods.sellingDisabled).toBe(false);
    expect(over.ruleMods.bannedCategories).toEqual(['economy']);
    expect(p3World().challenge).toBeNull();
  });

  it('throws on an unknown id, a wrong difficulty or another mode', () => {
    expect(() => p3World(ON('nope'))).toThrow(/unknown challenge/);
    expect(() => p3World(ON('zero-tolerance', 'medium'))).toThrow(/played on "hard"/);
    expect(() => p3World({ ...ON('austerity'), mode: 'standard' })).toThrow(/needs mode/);
  });
});

describe('the five challenges', () => {
  it('Restricted Arsenal: 3 seeded picks among unlocked towers, at least one attack', () => {
    const cfg = { ...ON('restricted-arsenal') };
    const a = p3World(cfg, undefined, 11).state.allowedTowers;
    expect(a).toEqual(p3World(cfg, undefined, 11).state.allowedTowers);
    expect(a).toHaveLength(3);
    const c = p3Content();
    const cat = (id: string) => c.towers.find((t) => t.id === id)!.category;
    for (let seed = 1; seed < 30; seed++) {
      const picks = p3World(cfg, undefined, seed).state.allowedTowers!;
      expect(picks.some((id) => cat(id) === 'attack')).toBe(true);
    }
    // only towers the player has unlocked: at player level 1 every pick has unlockLevel 1
    const locked = p3World(
      { ...cfg, unlocks: { unlockAll: false, playerLevel: 1, towerXp: {} } },
      (raw) => {
        for (const t of raw.towers!) if (t.id !== 'pulse-turret') t.unlockLevel = 5;
      },
    );
    expect(locked.state.allowedTowers).toEqual(['pulse-turret']);
    expect(
      locked.check({ type: 'placeTower', towerType: 'arc-example', x: 300, y: 300 }),
    ).toMatchObject({ ok: false });
  });

  it('Double Plating: layer HP × 2 and bosses fortified', () => {
    const w = p3World(ON('double-plating'), (raw) => {
      raw.roundSets![0]!.rounds[0]!.groups = [
        { unit: 'spark', count: 1, spacing: 0 },
        { unit: 'boss', count: 1, spacing: 0 },
      ];
    });
    exec(w, { type: 'startRound' });
    w.tick();
    const u = w.units;
    const types = Array.from({ length: u.count }, (_, i) => w.content.units[u.type[i]!]!.def.id);
    const spark = types.indexOf('spark');
    const boss = types.indexOf('boss');
    expect(u.maxHp[spark]).toBe(2);
    expect(u.maxHp[boss]).toBe(4 * 2 * 2); // fortified × unitHpMul
  });

  it('Nonstop: the next round starts once the current one has spawned, units still alive', () => {
    const w = p3World(ON('nonstop'));
    expect(exec(w, { type: 'setAutoStart', enabled: false }).reason).toBe('forcedByRules');
    const started = collect(w, 'roundStarted');
    const ended = collect(w, 'roundEnded');
    let aliveAtChain = -1;
    w.events.on('roundStarted', (e) => {
      if (e.round === 2) aliveAtChain = w.units.count;
    });
    exec(w, { type: 'startRound' });
    const phases = new Set<string>();
    let n = 0;
    while (started.length < 3 && n++ < 60 * 120) {
      w.tick();
      phases.add(w.state.phase);
    }
    expect(started.map((e) => e.round)).toEqual([1, 2, 3]);
    expect(ended.map((e) => e.round)).toEqual([1, 2]);
    expect(phases.has('build')).toBe(false);
    expect(aliveAtChain).toBeGreaterThan(0);
    // round 3 is the last authored one (no generator): it must be cleared, then build
    n = 0;
    while (w.state.phase === 'round' && n++ < 60 * 300) w.tick();
    expect(w.state.phase === 'build' || w.state.phase === 'lost').toBe(true);
  });

  it('Zero Tolerance: 1 life on Hard, one leak loses, no life gain', () => {
    const w = p3World({
      ...ON('zero-tolerance', 'hard'),
      supportDropInventory: { 'shield-patch': 3 },
    });
    expect(w.state.lives).toBe(1);
    expect(w.content.difficulty.id).toBe('hard');
    expect(w.check({ type: 'useSupportDrop', dropId: 'shield-patch' }).ok).toBe(false);
    exec(w, { type: 'startRound' });
    let n = 0;
    while (w.state.phase === 'round' && n++ < 60 * 120) w.tick();
    expect(w.state.phase).toBe('lost');
  });

  it('Austerity: no economy towers, no selling', () => {
    const w = p3World({ ...ON('austerity'), rules: { infiniteCash: true } }, (raw) => {
      raw.towers!.push(gun('bank', (t) => (t.category = 'economy')));
    });
    expect(why(w.check({ type: 'placeTower', towerType: 'bank', x: 300, y: 300 }))).toBe(
      'towerLocked',
    );
    expect(exec(w, { type: 'placeTower', towerType: 'pulse-turret', x: 300, y: 300 }).ok).toBe(
      true,
    );
    const id = w.towerList()[0]!.state.id;
    expect(exec(w, { type: 'sellTower', towerId: id }).reason).toBe('sellingDisabled');
    run(w, 1);
  });
});
