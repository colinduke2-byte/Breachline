/**
 * P2-02 deliverable 3: modifier runtime. camo (targeting), regen (growth to the origin, timer
 * reset on pop, branching chains, `unitRegrew`), flying (air lane, domain, inherited by
 * children), fortified (2× HP, not inherited) and the multi-layer boss bar data.
 */
import { describe, expect, it } from 'vitest';
import { buildRegenTable, regenParent } from '@sim/modifiers';
import { MOD_CAMO, MOD_FLYING, MOD_FORTIFIED, MOD_REGEN } from '@sim/masks';
import { internals } from '@sim/testing';
import type { UnitDefInput } from '@data/schemas';
import { compileContent } from '@sim/content';
import { arena, collect, gun, placeAt, slot, spawn } from './combat-helpers';
import { content, exec, run } from './helpers';

/** A plain kinetic damage spec for `internals(w).hit` (the amount is passed separately). */
const KIN = {
  amount: 1,
  type: 'kinetic' as const,
  bypassImmunity: [],
  vsBoss: 1,
  vsFlying: 1,
  ignoreFortified: false,
};

const typeOf = (w: ReturnType<typeof arena>, id: number) =>
  w.content.units[w.units.type[slot(w, id)]!]!.def.id;

/** Start a round that never ends by itself (a tanky unit far down the lane, spawned an hour in). */
function inRound(w: ReturnType<typeof arena>): void {
  internals(w).state.round = 0;
  exec(w, { type: 'startRound' });
}

const BRANCHY: UnitDefInput[] = [
  { id: 'leaf', name: 'Leaf', layerColor: '#000001', speed: 1, size: 5, visualKey: 'u' },
  {
    id: 'left',
    name: 'Left',
    layerColor: '#000002',
    speed: 1,
    size: 5,
    visualKey: 'u',
    children: [{ unit: 'leaf', count: 2 }],
  },
  {
    id: 'right',
    name: 'Right',
    layerColor: '#000003',
    speed: 1,
    size: 5,
    visualKey: 'u',
    children: [{ unit: 'leaf', count: 2 }],
  },
  {
    id: 'top',
    name: 'Top',
    layerColor: '#000004',
    speed: 1,
    size: 5,
    visualKey: 'u',
    children: [
      { unit: 'left', count: 1 },
      { unit: 'right', count: 1 },
    ],
  },
  // two nested bosses for the boss-bar data
  {
    id: 'minor',
    name: 'Minor',
    layerColor: '#000005',
    speed: 0.3,
    size: 20,
    hp: 10,
    boss: true,
    fortifiable: true,
    visualKey: 'u',
    children: [{ unit: 'leaf', count: 3 }],
  },
  {
    id: 'major',
    name: 'Major',
    layerColor: '#000006',
    speed: 0.2,
    size: 26,
    hp: 30,
    boss: true,
    fortifiable: true,
    visualKey: 'u',
    children: [{ unit: 'minor', count: 2 }],
  },
];

const world = (seed = 1) =>
  arena(
    (raw) => {
      raw.units!.push(...JSON.parse(JSON.stringify(BRANCHY)));
      raw.roundSets![0]!.rounds[0] = {
        round: 1,
        groups: [{ unit: 'dummy', count: 1, spacing: 0, delay: 3600 }],
      };
    },
    {},
    seed,
  );

describe('regen', () => {
  it('table: grows toward the origin, first parent in data order on a branch', () => {
    const c = compileContent(
      content((raw) => raw.units!.push(...JSON.parse(JSON.stringify(BRANCHY)))),
      'example-outpost',
      'medium',
    );
    const n = c.units.length;
    const t = buildRegenTable(c.units);
    const ix = (id: string) => c.unitIndex.get(id)!;
    const up = (o: string, ty: string) => {
      const r = regenParent(t, n, ix(o), ix(ty));
      return r < 0 ? null : c.units[r]!.def.id;
    };
    expect(up('striker', 'spark')).toBe('drone');
    expect(up('striker', 'drone')).toBe('striker');
    expect(up('striker', 'striker')).toBeNull(); // at the origin: no growth
    expect(up('drone', 'striker')).toBeNull(); // not inside the origin
    expect(up('top', 'leaf')).toBe('left'); // both left and right make leaves: data order
    expect(up('top', 'right')).toBe('top');
    expect(up('right', 'leaf')).toBe('right'); // a different origin, its own path
  });

  it('a regen unit grows one layer per regenInterval up to its origin (unitRegrew)', () => {
    const w = world();
    inRound(w);
    const id = spawn(w, 'striker', 200, ['regen']);
    // knock it down to a spark by hand (no tower in range of x = 200)
    internals(w).hit(slot(w, id), KIN, 2, -1);
    expect(typeOf(w, id)).toBe('spark');
    const grew = collect(w, 'unitRegrew');
    const interval = w.content.rules.regenInterval * 60;
    run(w, interval - 1);
    expect(grew).toEqual([]);
    run(w, 1);
    expect(grew).toEqual([{ type: 'unitRegrew', unitId: id, unitType: 'drone' }]);
    expect(w.units.hp[slot(w, id)]).toBe(1);
    run(w, interval);
    expect(typeOf(w, id)).toBe('striker');
    run(w, interval * 3);
    expect(typeOf(w, id)).toBe('striker'); // never past the origin
    expect(grew).toHaveLength(2);
    expect(w.units.mods[slot(w, id)]! & MOD_REGEN).toBe(MOD_REGEN);
  });

  it('every pop restarts the countdown; growth pauses in the build phase', () => {
    const w = world();
    inRound(w);
    const id = spawn(w, 'striker', 200, ['regen']);
    internals(w).hit(slot(w, id), KIN, 1, -1); // → drone
    const interval = w.content.rules.regenInterval * 60;
    run(w, interval - 10);
    internals(w).hit(slot(w, id), KIN, 1, -1); // → spark: restart
    run(w, interval - 1);
    expect(typeOf(w, id)).toBe('spark');
    run(w, 1);
    expect(typeOf(w, id)).toBe('drone');
  });

  it('children of a regen unit inherit regen; a split resets their ceiling (P4-03)', () => {
    const w = world();
    inRound(w);
    const id = spawn(w, 'top', 400, ['regen']);
    const spawned = collect(w, 'unitSpawned');
    internals(w).hit(slot(w, id), KIN, 1, -1);
    w.tick(); // events flush at the end of a tick
    const extra = spawned.find((e) => e.parentId === id)!.unitId as number;
    expect(typeOf(w, extra)).toBe('right');
    expect(w.units.mods[slot(w, extra)]! & MOD_REGEN).toBe(MOD_REGEN);
    // P4-03: before, both regrew into their own copy of 'top' (the runaway); now each half's
    // ceiling is its own type, so neither grows back past the split
    expect(w.units.origin[slot(w, extra)]).toBe(w.content.unitIndex.get('right'));
    expect(w.units.origin[slot(w, id)]).toBe(w.content.unitIndex.get(typeOf(w, id)));
    run(w, w.content.rules.regenInterval * 60 * 3);
    expect(typeOf(w, extra)).toBe('right');
    expect(typeOf(w, id)).not.toBe('top');
  });
});

describe('camo, flying, fortified', () => {
  it('camo: a tower without detection ignores it; with detection it shoots', () => {
    const w = arena((raw) => {
      raw.towers!.push(
        gun('blind'),
        gun('seer', (t) => (t.base.camoDetection = true)),
      );
    });
    const blind = placeAt(w, 'blind', 600, 380);
    const id = spawn(w, 'striker', 600, ['camo']);
    run(w, 60);
    expect(w.getTower(blind)!.state.used).toBe(false);
    placeAt(w, 'seer', 700, 380);
    run(w, 240);
    expect(slot(w, id)).toBe(-1);
  });

  it('flying: spawns on the air lane; children fly too; ground-only towers cannot hit them', () => {
    const w = arena((raw) => {
      raw.towers!.push(gun('flak', (t) => (t.base.targets = 'air')));
      raw.towers!.push(gun('mortar', (t) => (t.base.targets = 'ground')));
    });
    const mortar = placeAt(w, 'mortar', 600, 220);
    const id = spawn(w, 'quad', 600, ['flying', 'regen']);
    expect(w.content.lanes[w.units.lane[slot(w, id)]!]!.id).toBe('air');
    run(w, 60);
    expect(w.getTower(mortar)!.state.used).toBe(false);
    const spawned = collect(w, 'unitSpawned');
    internals(w).hit(slot(w, id), KIN, 1, -1);
    w.tick();
    const kids = spawned.filter((e) => e.parentId === id);
    expect(kids).toHaveLength(3);
    for (const s of kids) {
      const k = slot(w, s.unitId as number);
      expect(w.units.mods[k]! & (MOD_FLYING | MOD_REGEN | MOD_CAMO)).toBe(MOD_FLYING | MOD_REGEN);
      expect(s.lane).toBe('air');
      expect(w.units.y[k]).toBe(150);
    }
  });

  it('round groups with flying go to the air lane whatever the selector', () => {
    const w = arena((raw) => {
      raw.roundSets![0]!.rounds[0] = {
        round: 1,
        groups: [{ unit: 'drone', count: 2, spacing: 0.1, modifiers: ['flying'], lane: 'air' }],
      };
    });
    const spawned = collect(w, 'unitSpawned');
    exec(w, { type: 'startRound' });
    run(w, 10);
    expect(spawned.map((s) => s.lane)).toEqual(['air', 'air']);
  });

  it('fortified doubles layer HP and is not inherited', () => {
    const w = world();
    inRound(w);
    const id = spawn(w, 'shell', 600, ['fortified']);
    const k = slot(w, id);
    expect(w.units.hp[k]).toBe(6);
    expect(w.units.maxHp[k]).toBe(6);
    internals(w).hit(k, KIN, 6, -1);
    expect(typeOf(w, id)).toBe('spark');
    expect(w.units.mods[slot(w, id)]! & MOD_FORTIFIED).toBe(0);
  });
});

describe('boss bar data', () => {
  it('bossDamaged carries the layer type and the HP of every boss layer still inside', () => {
    const w = world();
    inRound(w);
    const id = spawn(w, 'major', 600, ['fortified']);
    const ev = collect(w, 'bossDamaged');
    internals(w).hit(slot(w, id), KIN, 5, -1);
    w.tick();
    expect(ev).toEqual([
      // fortified major: 60 HP; its two minors (not fortified): 2 × 10
      { type: 'bossDamaged', unitId: id, hp: 55, maxHp: 60, unitType: 'major', belowHp: 20 },
    ]);
    ev.length = 0;
    internals(w).hit(slot(w, id), KIN, 57, -1); // pops major (55) and deals 2 to each minor
    w.tick();
    const last = ev.filter((e) => e.unitId === id).at(-1)!;
    expect(last).toMatchObject({ unitType: 'minor', hp: 8, maxHp: 10, belowHp: 0 });
  });

  it('belowHp follows rules.unitHpMul (and freeplay scaling, see p2-02-rounds)', () => {
    const w = arena((raw) => raw.units!.push(...JSON.parse(JSON.stringify(BRANCHY))), {
      rules: { infiniteCash: true, unitHpMul: 2 },
    });
    const ev = collect(w, 'bossDamaged');
    const id = spawn(w, 'major', 600);
    internals(w).hit(slot(w, id), KIN, 1, -1);
    w.tick();
    expect(ev[0]).toMatchObject({ hp: 59, maxHp: 60, belowHp: 40 });
  });
});
