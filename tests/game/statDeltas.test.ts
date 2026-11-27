import { describe, expect, it } from 'vitest';
import { resolveLoadout } from '@data/patch';
import { TowerDefSchema } from '@data/schemas';
import { pulseTurret } from '@data/standard';
import { statDeltas } from '@game/ui/statDeltas';

const def = TowerDefSchema.parse(pulseTurret);
const at = (a: number, b: number) => resolveLoadout(def, [a, b]);
const byLabel = (d: ReturnType<typeof statDeltas>) =>
  Object.fromEntries(d.map((x) => [x.label, x]));

describe('statDeltas (real Pulse Turret loadouts)', () => {
  it('A1: fire interval 0.95 → 0.76, lower is better', () => {
    const d = statDeltas(at(0, 0), at(1, 0));
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ label: 'Fire interval', unit: 's', higherIsBetter: false });
    expect(d[0]!.from).toBeCloseTo(0.95);
    expect(d[0]!.to).toBeCloseTo(0.76);
  });
  it('A2: shots 1 → 2', () => {
    expect(byLabel(statDeltas(at(1, 0), at(2, 0))).Shots).toMatchObject({ from: 1, to: 2 });
  });
  it('B1: range 160 → 200 px', () => {
    expect(statDeltas(at(0, 0), at(0, 1))).toEqual([
      { label: 'Range', from: 160, to: 200, unit: 'px', higherIsBetter: true },
    ]);
  });
  it('B4 sets pierce to 100 and damage to 2', () => {
    const d = byLabel(statDeltas(at(2, 3), at(2, 4)));
    expect(d.Pierce).toMatchObject({ from: 7, to: 100 });
    expect(d.Damage).toMatchObject({ from: 1, to: 2 });
  });
  it('omits unchanged stats', () => {
    expect(statDeltas(at(1, 1), at(1, 1))).toEqual([]);
  });
});
