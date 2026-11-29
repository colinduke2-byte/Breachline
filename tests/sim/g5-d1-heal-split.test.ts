/**
 * G5-D1: Hard r78 ran away to 10,211 live units (furnace, Dustfall Hard, seed 3). Root cause:
 * healAura growth followed the unit's `origin` (the round spawn type), and P4-03 resets `origin`
 * at splits of REGEN units only, so a non-regen Mender's two Prism children (origin = mender) were
 * healed by the other Menders back up into full Menders: a packed Mender group replicated itself
 * (1,400 → 2,700 live units in one second). Fix: a heal never grows a unit into a SPLIT layer
 * (`buildSplitTable`, src/sim/modifiers.ts). Range arena: ground lane y = 450, x = distance.
 */
import { describe, expect, it } from 'vitest';
import type { DamageSpec, UnitDefInput } from '@data/schemas';
import { buildSplitTable } from '@sim/modifiers';
import { internals } from '@sim/testing';
import type { World } from '@sim/world';
import { collect, slot, spawn } from './combat-helpers';
import { run } from './helpers';
import { p2Arena, roundPhase } from './p2-01-helpers';

const KINETIC: DamageSpec = {
  amount: 1,
  type: 'kinetic',
  bypassImmunity: [],
  vsBoss: 1,
  vsFlying: 1,
  ignoreFortified: false,
};
const hit = (w: World, unitId: number, amount = 1) =>
  internals(w).hit(slot(w, unitId), KINETIC, amount, -1);
const typeIndex = (w: World, id: string) => w.content.unitIndex.get(id)!;

/** A healer that splits into two Drones (the real Mender splits into two Prisms), plus a twin. */
const UNITS: UnitDefInput[] = [
  {
    id: 'medic',
    name: 'Medic',
    layerColor: '#5fe08a',
    speed: 0.01, // held in place, like a Gravity Well pull holding the pack
    size: 12,
    healAura: { radius: 90, interval: 1, layers: 1 },
    children: [{ unit: 'drone', count: 2 }],
    visualKey: 'u-medic',
  },
  {
    id: 'twin',
    name: 'Twin',
    layerColor: '#336699',
    speed: 0.01,
    size: 12,
    children: [{ unit: 'slow2', count: 2 }],
    visualKey: 'u-twin',
  },
  // a slow single-child chain (slow2 → slow1), so the children stay inside the aura
  {
    id: 'slow2',
    name: 'Slow 2',
    layerColor: '#446688',
    speed: 0.01,
    size: 10,
    children: [{ unit: 'slow1', count: 1 }],
    visualKey: 'u-slow2',
  },
  {
    id: 'slow1',
    name: 'Slow 1',
    layerColor: '#5577aa',
    speed: 0.01,
    size: 10,
    visualKey: 'u-slow1',
  },
];

const world = (): World => p2Arena([], (raw) => raw.units!.push(...structuredClone(UNITS)));

const liveCount = (w: World): number => {
  let n = 0;
  for (let i = 0; i < w.units.count; i++) if (w.units.alive[i] === 1) n++;
  return n;
};

describe('G5-D1 split table', () => {
  it('marks exactly the layers whose pop yields 2+ children', () => {
    const w = world();
    const t = buildSplitTable(w.content.units);
    expect(t[typeIndex(w, 'medic')]).toBe(1);
    expect(t[typeIndex(w, 'twin')]).toBe(1);
    expect(t[typeIndex(w, 'slow2')]).toBe(0); // single child
    expect(t[typeIndex(w, 'spark')]).toBe(0); // no children
  });
});

describe('G5-D1 healAura never undoes a split', () => {
  it('a split child stays split; its own single-child layers still regrow', () => {
    const w = world();
    spawn(w, 'medic', 400);
    const tw = spawn(w, 'twin', 420);
    hit(w, tw); // twin → 2 × slow2 (origin twin)
    const kids: number[] = [];
    for (let i = 0; i < w.units.count; i++)
      if (w.units.alive[i] === 1 && w.units.type[i] === typeIndex(w, 'slow2'))
        kids.push(w.units.id[i]!);
    expect(kids).toHaveLength(2);
    hit(w, kids[0]!); // slow2 → slow1 (single child): heal may restore this one
    const regrew = collect(w, 'unitRegrew');
    roundPhase(w);
    run(w, 61 * 3); // three pulses
    // slow1 grew back to slow2, then stopped: neither child re-merged into a twin
    expect(regrew.map((e) => e.unitType)).toEqual(['slow2']);
    for (const id of kids) expect(w.units.type[slot(w, id)]).toBe(typeIndex(w, 'slow2'));
  });

  it('a packed healer group popped one by one never grows past its leaf count (was exponential)', () => {
    const w = world();
    for (let k = 0; k < 4; k++) spawn(w, 'medic', 400 + k * 4);
    // bound: 4 medics × 2 leaves each (medic → 2 drones → spark each)
    const bound = 8;
    roundPhase(w);
    let peak = 0;
    for (let t = 0; t < 60 * 40; t++) {
      // every 0.5 s pop the first live medic in store order (the defence never touches drones)
      if (t % 30 === 0) {
        for (let i = 0; i < w.units.count; i++) {
          if (w.units.alive[i] === 1 && w.units.type[i] === typeIndex(w, 'medic')) {
            hit(w, w.units.id[i]!);
            break;
          }
        }
      }
      w.tick();
      const n = liveCount(w);
      if (n > peak) peak = n;
    }
    // before G5-D1 every pop's two drones were healed back into medics: +1 unit per pop forever
    expect(peak).toBeLessThanOrEqual(bound);
    let medics = 0;
    for (let i = 0; i < w.units.count; i++)
      if (w.units.alive[i] === 1 && w.units.type[i] === typeIndex(w, 'medic')) medics++;
    expect(medics).toBe(0);
  });
});
