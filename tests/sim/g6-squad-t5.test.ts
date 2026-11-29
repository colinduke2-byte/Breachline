/**
 * G6-fix-t5 (G6 F3): T5 SQUAD guardrails. P6-60 proved "no lone T5 solos Hard r70+"; Fable found
 * that stacks did: two Sniper 5-2-0, or one T4 Sniper under every support T5 (two Radar T5s among
 * them), held Hard r70–80 at 100/100 lives. With one T5 per tower type (rules.maxT5PerType) those
 * exact squads are illegal, and the realistic maximum (one carry plus one T5 of each support
 * type) must still lose. Harness: tests/sim/g6-squad-harness.ts (Dustfall Mine, Hard, from r70,
 * infinite cash, best-coverage spots, abilities fired). Numbers: docs/balance/g6-final.md.
 *
 * Not pinned here, on purpose (see the report): concentrated DAMAGE squads at Hard r70 net worth
 * (~$78k) hold r70–80 with or without T5s (a $72k T4-only squad does too), so "flawless at that
 * budget" is a property of Hard's late rounds, not of T5 stacking.
 */
import { describe, expect, it } from 'vitest';
import { playSquad, type Member } from './g6-squad-harness';

const m = (tower: string, a: number, b: number, c: number): Member => ({
  tower,
  tiers: [a, b, c],
});
const SNIPER_A5 = m('rail-sniper', 5, 2, 0);
const T = { timeout: 600_000 };

describe('G6 F3: T5 squads on Hard r70–80', () => {
  it('2x Sniper 5-2-0: the second T5 is rejected, and the squad leaks', T, () => {
    const r = playSquad([SNIPER_A5, SNIPER_A5], 70, 80);
    expect(r.rejected).toEqual(['rail-sniper 5-2-0: tierLimit']);
    expect(r.leaked).toBeGreaterThan(25);
  });

  it('sandbox still allows 2x Sniper 5-2-0 (the rule is what stops it)', T, () => {
    const r = playSquad([SNIPER_A5, SNIPER_A5], 70, 70, { sandbox: true });
    expect(r.rejected).toEqual([]);
  });

  it("Fable's support stack (T4 Sniper + Pulse C5, Arc B5, two Radar T5s) loses by r72", T, () => {
    const r = playSquad(
      [
        m('rail-sniper', 4, 2, 0),
        m('pulse-turret', 2, 0, 5),
        m('arc-coil', 2, 5, 0),
        m('radar', 5, 2, 0),
        m('radar', 2, 5, 0),
      ],
      70,
      80,
    );
    expect(r.rejected).toEqual(['radar 2-5-0: tierLimit']);
    expect(r.lost).toBe(true);
    expect(r.last).toBeLessThanOrEqual(72);
  });

  it('one T5 carry under every global support T5 (Arc B5, Radar A5, Pulse C5) loses', T, () => {
    const r = playSquad(
      [SNIPER_A5, m('arc-coil', 2, 5, 0), m('radar', 5, 2, 0), m('pulse-turret', 2, 0, 5)],
      70,
      80,
    );
    expect(r.rejected).toEqual([]);
    expect(r.lost).toBe(true);
    expect(r.last).toBeLessThanOrEqual(74);
  });

  it('one T5 carry with both global rate auras (Arc B5 + Radar B5) loses', T, () => {
    const r = playSquad([SNIPER_A5, m('arc-coil', 2, 5, 0), m('radar', 2, 5, 0)], 70, 80);
    expect(r.lost).toBe(true);
    expect(r.last).toBeLessThanOrEqual(74);
  });

  it(
    'carry + support T5s + a second T4 carry and Radar T4 ($86k) does not hold flawless',
    T,
    () => {
      const r = playSquad(
        [
          SNIPER_A5,
          m('arc-coil', 2, 5, 0),
          m('radar', 5, 2, 0),
          m('pulse-turret', 2, 0, 5),
          m('rail-sniper', 4, 2, 0),
          m('radar', 2, 4, 0),
        ],
        70,
        80,
      );
      expect(r.rejected).toEqual([]);
      expect(r.leaked).toBeGreaterThan(10);
    },
  );
});
