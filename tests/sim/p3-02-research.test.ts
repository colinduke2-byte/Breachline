/**
 * P3-02 research runtime: every `ResearchEffect` (towerBuff by family / category, startCash,
 * startLives, livesPerRound, roundBonus), stacking, and the Zero Tolerance interactions.
 */
import { describe, expect, it } from 'vitest';
import type { GameContentInput } from '@data/schemas';
import { buffedRange } from '@sim/buffs';
import { collect, placeAt } from './combat-helpers';
import { exec } from './helpers';
import { SUPPORT, p3World, placeHero, runRound } from './p3-02-helpers';

const ALL = [
  'kinetic-1',
  'kinetic-2',
  'ordnance-1',
  'tech-1',
  'logistics-1',
  'logistics-2',
  'logistics-3',
];

describe('research effects', () => {
  it('startCash and startLives add to the difficulty', () => {
    const base = p3World();
    const r = p3World({ research: ['logistics-1', 'logistics-3'] });
    expect(r.state.cash).toBe(base.state.cash + 50);
    expect(r.state.lives).toBe(base.state.lives + 10);
  });

  it('livesPerRound and roundBonus pay at every round end', () => {
    const w = p3World({ research: ['logistics-2', 'logistics-3'] });
    const lives = collect(w, 'livesChanged');
    const ends = collect(w, 'roundEnded');
    exec(w, { type: 'startRound' });
    runRound(w);
    expect(ends).toMatchObject([{ round: 1, bonus: 100 + 1 + 10 }]);
    expect(lives.filter((e) => e.reason === 'research')).toMatchObject([{ delta: 1 }]);
  });

  it('towerBuff: a tower family (towerIds) and a category, stacking by stackKey', () => {
    const w = p3World({
      research: ['kinetic-1', 'kinetic-2', 'tech-1'],
      rules: { infiniteCash: true },
    });
    const pulse = placeAt(w, 'pulse-turret', 400, 350);
    const aura = placeAt(w, 'aura-example', 700, 350); // support: not 'attack'
    w.tick();
    const p = w.getTower(pulse)!;
    // (range + 10) × 1.05, pierce +1
    expect(buffedRange(p.loadout.range, p.buffs)).toBeCloseTo((p.loadout.range + 10) * 1.05, 9);
    expect(p.buffs.pierceAdd).toBe(1);
    expect(w.getTower(aura)!.buffs.rangeAdd).toBe(0);
  });

  it('heroes: a categories filter never picks them, a towerIds entry does', () => {
    const addDrill = (raw: GameContentInput): void => {
      raw.research!.push({
        id: 'hero-drill',
        name: 'Hero Drill',
        description: 'The support hero gets +20 range.',
        branch: 'tech',
        effects: [
          {
            effect: 'towerBuff',
            selector: { scope: 'global', towerIds: [SUPPORT] },
            buff: { stackKey: 'research-hero', add: { range: 20 } },
          },
        ],
      });
    };
    const byCategory = p3World({ research: ['tech-1'] }, addDrill);
    const a = placeHero(byCategory, SUPPORT);
    byCategory.tick();
    expect(byCategory.getTower(a)!.buffs.rangeAdd).toBe(0);
    const byId = p3World({ research: ['hero-drill'] }, addDrill);
    const b = placeHero(byId, SUPPORT);
    byId.tick();
    expect(byId.getTower(b)!.buffs.rangeAdd).toBe(20);
  });

  it('every example node at once builds a world (any order); unknown ids throw', () => {
    expect(() => p3World({ research: [...ALL].reverse() })).not.toThrow();
    expect(() => p3World({ research: ['nope'] })).toThrow(/unknown research node/);
  });

  it('livesOverride beats startLives; noLifeGain drops every life effect', () => {
    const o = p3World({ research: ['logistics-3'], rules: { livesOverride: 5 } });
    expect(o.state.lives).toBe(5);
    const z = p3World({ research: ['logistics-2', 'logistics-3'], rules: { noLifeGain: true } });
    const base = p3World();
    expect(z.state.lives).toBe(base.state.lives);
    const lives = collect(z, 'livesChanged');
    exec(z, { type: 'startRound' });
    runRound(z);
    expect(lives.filter((e) => (e.delta as number) > 0)).toEqual([]);
  });
});
