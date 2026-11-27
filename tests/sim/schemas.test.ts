import { describe, expect, it } from 'vitest';
import {
  exampleContent,
  exampleMap,
  examplePulseTurret,
  exampleRoundSet,
  exampleUnits,
} from '@data/examples';
import { PatchError, resolveLoadout } from '@data/patch';
import { computeRbe } from '@data/rbe';
import {
  MapDefSchema,
  RoundSetSchema,
  TowerDefSchema,
  UnitDefSchema,
  type GameContentInput,
  type TowerDefInput,
} from '@data/schemas';
import { validateAll } from '@data/validate';
import { copy, rawContent } from './helpers';

const errorsOf = (mutate: (c: GameContentInput) => void, partial = true): string[] => {
  const c = rawContent();
  mutate(c);
  return validateAll(c, { partial }).errors;
};
const pulse = (c: GameContentInput): TowerDefInput => c.towers![0]!;

describe('reference examples', () => {
  it('each example parses against its schema', () => {
    expect(TowerDefSchema.safeParse(examplePulseTurret).success).toBe(true);
    for (const u of exampleUnits) expect(UnitDefSchema.safeParse(u).success).toBe(true);
    expect(RoundSetSchema.safeParse(exampleRoundSet).success).toBe(true);
    expect(MapDefSchema.safeParse(exampleMap).success).toBe(true);
  });

  it('the example bundle passes validateAll (partial)', () => {
    const r = validateAll(exampleContent, { partial: true });
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
  });

  it('partial: false demands full round coverage for each difficulty', () => {
    const r = validateAll(exampleContent, { partial: false });
    expect(r.ok).toBe(false);
    expect(r.errors.join('\n')).toMatch(/finalRound 60 > 3 rounds/);
  });

  it('RBE is derived: spark 1, drone 2, striker 3', () => {
    const units = exampleUnits.map((u) => UnitDefSchema.parse(u));
    const rbe = computeRbe(units);
    expect(Object.fromEntries(rbe)).toEqual({ spark: 1, drone: 2, striker: 3 });
  });
});

describe('upgrade patch resolution', () => {
  const tower = TowerDefSchema.parse(examplePulseTurret);
  const main = (a: number, b: number) => {
    const l = resolveLoadout(tower, [a, b]);
    const m = l.behaviors.find((x) => x.id === 'main')!;
    return { l, m };
  };

  it('[0,0] is the base loadout', () => {
    const { l, m } = main(0, 0);
    expect(l.range).toBe(160);
    expect(m.interval).toBe(0.8);
    expect(m.projectile.pierce).toBe(1);
  });

  it('mul stacks multiplicatively, add sums, set replaces', () => {
    const { l, m } = main(4, 2);
    expect(m.interval).toBeCloseTo(0.8 * 0.8 * 0.5 * 0.8);
    expect(m.count).toBe(2);
    expect(l.range).toBe(200);
    expect(m.projectile.pierce).toBe(2);
    expect(m.projectile.damage.bypassImmunity).toEqual(['kinetic']);
    expect(l.abilities.map((a) => a.id)).toEqual(['storm']);
  });

  it('path B to T4', () => {
    const { m } = main(2, 4);
    expect(m.projectile.pierce).toBe(100);
    expect(m.projectile.damage.amount).toBe(4);
    expect(m.projectile.speed).toBeCloseTo(1350);
  });

  it('result is independent of purchase order (pure function of tiers)', () => {
    expect(resolveLoadout(tower, [2, 1])).toEqual(resolveLoadout(tower, [2, 1]));
  });

  it('rejects illegal tiers', () => {
    expect(() => resolveLoadout(tower, [3, 3])).toThrow(PatchError);
  });

  it('does not mutate the TowerDef', () => {
    const before = copy(tower);
    resolveLoadout(tower, [4, 2]);
    expect(tower).toEqual(before);
  });
});

describe('validateAll catches bad data', () => {
  it('missing child unit', () => {
    const errs = errorsOf((c) => {
      c.units![0]!.children = [{ unit: 'ghost', count: 1 }];
    });
    expect(errs).toContainEqual(expect.stringMatching(/units\.spark: unknown child "ghost"/));
  });

  it('cycle in the child graph', () => {
    const errs = errorsOf((c) => {
      c.units![0]!.children = [{ unit: 'striker', count: 1 }];
    });
    expect(errs).toContainEqual(
      expect.stringMatching(/cycle: .*spark.*striker|cycle: .*striker.*spark/),
    );
  });

  it('wrong number of upgrade paths', () => {
    const errs = errorsOf((c) => {
      (pulse(c).paths as unknown[]).pop();
    });
    expect(errs).toContainEqual(expect.stringMatching(/^towers\.0\.paths/));
  });

  it('wrong number of tiers in a path', () => {
    const errs = errorsOf((c) => {
      (pulse(c).paths[1].tiers as unknown[]).pop();
    });
    expect(errs).toContainEqual(expect.stringMatching(/^towers\.0\.paths\.1\.tiers/));
  });

  it('a stat path that does not exist', () => {
    const errs = errorsOf((c) => {
      pulse(c).paths[0].tiers[0].patch = { add: { 'behaviors.main.intervall': -0.1 } };
    });
    expect(errs).toContainEqual(expect.stringMatching(/no field "intervall"/));
  });

  it('a stat path to an unknown behavior', () => {
    const errs = errorsOf((c) => {
      pulse(c).paths[0].tiers[0].patch = { mul: { 'behaviors.nope.interval': 0.5 } };
    });
    expect(errs).toContainEqual(expect.stringMatching(/no behaviors entry "nope"/));
  });

  it('a set whose value type does not match', () => {
    const errs = errorsOf((c) => {
      pulse(c).paths[0].tiers[0].patch = { set: { range: 'far' } };
    });
    expect(errs).toContainEqual(expect.stringMatching(/type string does not match number/));
  });

  it('a patch that produces an invalid behavior (non-integer pierce)', () => {
    const errs = errorsOf((c) => {
      pulse(c).paths[0].tiers[0].patch = { mul: { 'behaviors.main.projectile.pierce': 1.5 } };
    });
    expect(errs).toContainEqual(expect.stringMatching(/projectile\.pierce/));
  });

  it('a patch that sets an invalid enum (damage type)', () => {
    const errs = errorsOf((c) => {
      pulse(c).paths[0].tiers[0].patch = {
        set: { 'behaviors.main.projectile.damage.type': 'fire' },
      };
    });
    expect(errs).toContainEqual(expect.stringMatching(/damage\.type/));
  });

  it('the same stat set from both paths', () => {
    const errs = errorsOf((c) => {
      pulse(c).paths[1].tiers[0].patch = { set: { 'behaviors.main.count': 3 } };
    });
    expect(errs).toContainEqual(
      expect.stringMatching(/set "behaviors\.main\.count" from both upgrade paths/),
    );
  });

  it('a numeric stat both set and add/mul-ed in one tree', () => {
    const errs = errorsOf((c) => {
      pulse(c).paths[0].tiers[0].patch = { add: { 'behaviors.main.projectile.damage.amount': 1 } };
    });
    expect(errs).toContainEqual(
      expect.stringMatching(/"behaviors\.main\.projectile\.damage\.amount" is both set and add/),
    );
  });

  it('duplicate behavior ids from addBehavior', () => {
    const errs = errorsOf((c) => {
      const t = pulse(c);
      t.paths[0].tiers[0].patch = { addBehavior: [copy(t.base.behaviors![0]!)] };
    });
    expect(errs).toContainEqual(expect.stringMatching(/duplicate behavior id "main"/));
  });

  it('point-area effect on a non-point ability', () => {
    const errs = errorsOf((c) => {
      pulse(c).base.abilities = [
        {
          id: 'strike',
          name: 'Strike',
          description: 'Boom.',
          cooldown: 30,
          iconKey: 'x',
          effects: [
            {
              effect: 'strike',
              area: { area: 'point', radius: 50 },
              damage: { amount: 5, type: 'blast' },
            },
          ],
        },
      ];
    });
    expect(errs).toContainEqual(expect.stringMatching(/point-area effect but targeting is "none"/));
  });

  it('rounds referencing unknown units', () => {
    const errs = errorsOf((c) => {
      c.roundSets![0]!.rounds[0]!.groups[0]!.unit = 'titan';
    });
    expect(errs).toContainEqual(expect.stringMatching(/unknown unit "titan"/));
  });

  it('non-contiguous round numbers', () => {
    const errs = errorsOf((c) => {
      c.roundSets![0]!.rounds[1]!.round = 5;
    });
    expect(errs).toContainEqual(expect.stringMatching(/expected 2/));
  });

  it('fortified on a non-fortifiable unit', () => {
    const errs = errorsOf((c) => {
      c.roundSets![0]!.rounds[0]!.groups[0]!.modifiers = ['fortified'];
    });
    expect(errs).toContainEqual(expect.stringMatching(/"spark" cannot be fortified/));
  });

  it('camo on a boss', () => {
    const errs = errorsOf((c) => {
      c.units!.push({
        id: 'carrier',
        name: 'Carrier',
        layerColor: '#888888',
        speed: 1,
        size: 40,
        hp: 200,
        boss: true,
        fortifiable: true,
        visualKey: 'unit-carrier',
      });
      c.roundSets![0]!.rounds[0]!.groups.push({
        unit: 'carrier',
        count: 1,
        spacing: 0,
        modifiers: ['camo'],
      });
    });
    expect(errs).toContainEqual(expect.stringMatching(/boss "carrier" cannot have "camo"/));
  });

  it('air lane without the flying modifier, and flying forced onto a ground lane', () => {
    const errs = errorsOf((c) => {
      c.roundSets![0]!.rounds[0]!.groups[0]!.lane = 'air';
      c.roundSets![0]!.rounds[2]!.groups[1]!.lane = 'ground-0';
    });
    expect(errs).toContainEqual(expect.stringMatching(/lane "air" requires the flying modifier/));
    expect(errs).toContainEqual(expect.stringMatching(/flying units cannot use "ground-0"/));
  });

  it('a map without an air lane', () => {
    const errs = errorsOf((c) => {
      c.maps![0]!.lanes = c.maps![0]!.lanes.filter((l) => l.kind !== 'air');
      c.maps![0]!.lanes.push({
        id: 'ground-1',
        kind: 'ground',
        halfWidth: 20,
        points: [
          [0, 0],
          [10, 10],
        ],
      });
    });
    expect(errs).toContainEqual(expect.stringMatching(/exactly one air lane/));
  });

  it('duplicate ids and unknown round set', () => {
    const errs = errorsOf((c) => {
      c.units!.push(copy(c.units![0]!));
      c.difficulties![0]!.roundSet = 'missing';
    });
    expect(errs).toContainEqual('units: duplicate id "spark"');
    expect(errs).toContainEqual(expect.stringMatching(/unknown roundSet "missing"/));
  });

  it('shape errors carry their path (typo in a field value)', () => {
    const errs = errorsOf((c) => {
      (c.units![0] as { layerColor: string }).layerColor = 'red';
    });
    expect(errs).toContainEqual(expect.stringMatching(/^units\.0\.layerColor/));
  });
});
