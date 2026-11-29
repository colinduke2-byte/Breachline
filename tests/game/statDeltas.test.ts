import { describe, expect, it } from 'vitest';
import { resolveLoadout } from '@data/patch';
import { TowerDefSchema } from '@data/schemas';
import { pulseTurret, standardContent } from '@data/standard';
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

// ── G6-D (G6 delta D2): every behavior kind, on the real 3-path towers ─────────────────────
const tower = (id: string) => {
  const t = (standardContent.towers ?? []).find((x) => x.id === id);
  if (!t) throw new Error(id);
  return TowerDefSchema.parse(t);
};
/** Deltas of buying `path`'s tier `tier` (1-based) from 0-0-0 + the earlier tiers of that path. */
const buy = (id: string, path: number, tier: number) => {
  const def = tower(id);
  const a = def.paths.map(() => 0);
  a[path] = tier - 1;
  const b = [...a];
  b[path] = tier;
  return byLabel(statDeltas(resolveLoadout(def, a), resolveLoadout(def, b)));
};

describe('statDeltas G6-D: non-projectile kinds', () => {
  it('chain (Rail Sniper hitscan): A1 damage 1 → 2, B2 volley, C1 jumps', () => {
    expect(buy('rail-sniper', 0, 1).Damage).toMatchObject({ from: 1, to: 2, unit: '' });
    expect(buy('rail-sniper', 1, 2)['Shots per volley']).toMatchObject({ from: 1, to: 2 });
    expect(buy('rail-sniper', 2, 1).Jumps).toMatchObject({ from: 0, to: 1 });
    expect(buy('rail-sniper', 0, 4)['Damage vs bosses']).toMatchObject({ from: 100, to: 200 });
  });
  it('a NEW aura reads from zero (Overwatch +30% rate); auras stack per behavior id', () => {
    expect(buy('rail-sniper', 1, 4)['Rate buff']).toMatchObject({ from: 0, to: 30, unit: '%' });
    const c5 = buy('pulse-turret', 2, 5);
    expect(c5['uplink rate buff']).toMatchObject({ from: 25, to: 40 });
    expect(c5['nexus rate buff']).toMatchObject({ from: 0, to: 10 });
  });
  it('rampBeam (Laser Lance): ramp time, max ramp, beams', () => {
    expect(buy('laser-lance', 0, 1)['Ramp time']).toMatchObject({
      unit: 's',
      higherIsBetter: false,
    });
    expect(buy('laser-lance', 0, 2)['Max ramp ×']).toMatchObject({ from: 8, to: 12 });
    expect(buy('laser-lance', 1, 1).Beams).toMatchObject({ from: 1, to: 2 });
  });
  it('beam, cone, pull, reveal, burst + statuses', () => {
    expect(buy('laser-lance', 2, 2)['Beam width']).toMatchObject({ from: 14, to: 24 });
    expect(buy('inferno', 1, 1)['Cone angle']).toMatchObject({ from: 45, to: 70 });
    expect(buy('inferno', 0, 1)['Burn damage']).toMatchObject({ from: 1, to: 2 });
    expect(buy('gravity-well', 0, 1)['Pull distance']).toMatchObject({ from: 70, to: 105 });
    expect(buy('gravity-well', 2, 2)['Slow strength']).toMatchObject({ from: 20, to: 36 });
    expect(buy('drone-bay', 2, 4)['Reveal radius']).toMatchObject({ from: 200, to: 280 });
    expect(buy('cryo-emitter', 0, 3)['Slow duration']).toMatchObject({ from: 0, to: 3 });
  });
  it('projectile extras: splash, fragments, added statuses', () => {
    expect(buy('missile-battery', 0, 1)['Splash radius']).toMatchObject({ from: 45, to: 60 });
    expect(buy('missile-battery', 1, 3)['Stun duration']).toMatchObject({ from: 0, to: 0.8 });
    expect(buy('scatter-node', 2, 2).Fragments).toMatchObject({ from: 2, to: 4 });
  });
  it('abilities owned on both sides: cooldown named after the ability', () => {
    expect(buy('scatter-node', 1, 5)['Maelstrom cooldown']).toMatchObject({
      from: 50,
      to: 30,
      higherIsBetter: false,
    });
  });
  it('a label two behaviors share is prefixed on the behavior line, not the tower range', () => {
    const b5 = buy('cryo-emitter', 1, 5);
    expect(b5.Range).toMatchObject({ from: 140, to: 180 });
    expect(b5['lance range']).toMatchObject({ from: 170, to: 250 });
  });
  it('coverage: at least 148 of the 180 tier cards show a delta line (was 64 before G6-D)', () => {
    let withDelta = 0;
    let total = 0;
    for (const t of standardContent.towers ?? []) {
      const def = TowerDefSchema.parse(t);
      for (let p = 0; p < def.paths.length; p++) {
        for (let tier = 1; tier <= def.paths[p]!.tiers.length; tier++) {
          total++;
          if (Object.keys(buy(def.id, p, tier)).length > 0) withDelta++;
        }
      }
    }
    expect(total).toBeGreaterThanOrEqual(180);
    expect(withDelta).toBeGreaterThanOrEqual(148);
  });
});
