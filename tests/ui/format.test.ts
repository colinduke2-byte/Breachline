import { describe, expect, it } from 'vitest';
import {
  deltaTone,
  formatCash,
  formatCashCompact,
  formatCount,
  formatDelta,
  formatRound,
  formatStatValue,
  lockReasonText,
  pipStates,
  speedGlyph,
} from '../../src/game/ui/hud/format';
import type { StatDeltaVM, UpgradeSlotVM } from '../../src/game/ui/port';

const delta = (over: Partial<StatDeltaVM>): StatDeltaVM => ({
  label: 'x',
  from: 1,
  to: 2,
  unit: '',
  higherIsBetter: true,
  ...over,
});

describe('cash formatting', () => {
  it('groups thousands and floors', () => {
    expect(formatCash(0)).toBe('$0');
    expect(formatCash(650)).toBe('$650');
    expect(formatCash(12345.9)).toBe('$12,345');
    expect(formatCash(-1200)).toBe('-$1,200');
    expect(formatCash(Number.NaN)).toBe('$0');
  });
  it('compacts large values only', () => {
    expect(formatCashCompact(9999)).toBe('$9,999');
    expect(formatCashCompact(12500)).toBe('$12.5K');
    expect(formatCashCompact(3_200_000)).toBe('$3.2M');
  });
  it('formats counts and rounds', () => {
    expect(formatCount(1234567)).toBe('1,234,567');
    expect(formatCount(-4)).toBe('0');
    expect(formatRound(23, 60)).toBe('23/60');
    expect(formatRound(41, 40)).toBe('41'); // hotfix 1.0.1: freeplay
  });
});

describe('stat deltas', () => {
  it('formats by unit', () => {
    expect(formatStatValue(0.95, 's')).toBe('0.95s');
    expect(formatStatValue(0.8, 's')).toBe('0.8s');
    expect(formatStatValue(160, 'px')).toBe('160');
    expect(formatStatValue(3, '')).toBe('3');
    expect(formatStatValue(1.5, '')).toBe('1.5');
  });
  it('renders from → to', () => {
    expect(formatDelta(delta({ from: 0.95, to: 0.76, unit: 's', higherIsBetter: false }))).toBe(
      '0.95s → 0.76s',
    );
  });
  it('colors by direction and higherIsBetter', () => {
    expect(deltaTone(delta({ from: 160, to: 200 }))).toBe('good');
    expect(deltaTone(delta({ from: 0.95, to: 0.76, higherIsBetter: false }))).toBe('good');
    expect(deltaTone(delta({ from: 0.5, to: 0.7, higherIsBetter: false }))).toBe('bad');
    expect(deltaTone(delta({ from: 3, to: 2 }))).toBe('bad');
    expect(deltaTone(delta({ from: 2, to: 2 }))).toBe('neutral');
  });
});

describe('upgrade helpers', () => {
  const next = (r: NonNullable<UpgradeSlotVM['next']>['lockReason'], detail?: string) => ({
    name: 'n',
    description: 'd',
    cost: 1,
    affordable: true,
    lockReason: r,
    lockDetail: detail,
    deltas: [],
  });
  it('lock reasons', () => {
    expect(lockReasonText(next(null))).toBeNull();
    expect(lockReasonText(next('pathCapped'))).toBe('Path capped');
    expect(lockReasonText(next('needsXp', 'Needs 300 tower XP'))).toBe('Needs 300 tower XP');
    expect(lockReasonText(next('needsXp'))).toBe('Needs XP');
    expect(lockReasonText(next('locked'))).toBe('Locked');
    expect(lockReasonText(next('maxed'))).toBe('Maxed');
  });
  it('pips always 4 long', () => {
    expect(pipStates(0)).toEqual([false, false, false, false]);
    expect(pipStates(3)).toEqual([true, true, true, false]);
    expect(pipStates(9)).toEqual([true, true, true, true]);
  });
  it('speed glyph repeats', () => {
    expect(speedGlyph(1)).toBe('▶');
    expect(speedGlyph(3)).toBe('▶▶▶');
  });
});
