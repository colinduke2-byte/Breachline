/**
 * P5-00 tower primitives: `pull` (Gravity Well), `cone` behavior + `cone` ability area (Inferno),
 * `reveal` with `strip` (Radar). Range arena: ground lane y = 450 with x = distance, air lane
 * y = 150 (tests/sim/combat-helpers.ts).
 */
import { describe, expect, it } from 'vitest';
import {
  exampleContentP5,
  exampleGravityWell,
  exampleInfernoCone,
  exampleP5Units,
  exampleRadarArray,
} from '@data/examples';
import type { BehaviorDefInput, DamageSpec, TowerDefInput } from '@data/schemas';
import { validateAll } from '@data/validate';
import { MOD_CAMO } from '@sim/masks';
import { STATUS_BURN } from '@sim/status';
import { internals } from '@sim/testing';
import type { World } from '@sim/world';
import { collect, placeAt, slot, spawn } from './combat-helpers';
import { copy, exec, run } from './helpers';
import { p2Arena, roundPhase, testTower } from './p2-01-helpers';

const KINETIC: DamageSpec = {
  amount: 1,
  type: 'kinetic',
  bypassImmunity: [],
  vsBoss: 1,
  vsFlying: 1,
  ignoreFortified: false,
};

function arena5(towers: TowerDefInput[]): World {
  return p2Arena(
    [copy(exampleGravityWell), copy(exampleInfernoCone), copy(exampleRadarArray), ...towers],
    (raw) => raw.units!.push(...copy(exampleP5Units)),
  );
}

const pullDef = (o: Partial<Record<string, unknown>> = {}): BehaviorDefInput =>
  ({
    kind: 'pull',
    id: 'main',
    interval: 1,
    distance: 50,
    regrabCooldown: 3,
    visualKey: 'fx-pull',
    ...o,
  }) as BehaviorDefInput;

describe('P5-00 example towers', () => {
  it('validate with every tier combination', () => {
    const r = validateAll(copy(exampleContentP5), { partial: true });
    expect(r.errors).toEqual([]);
  });

  it('run every legal tier combination without throwing', () => {
    for (const t of ['gravity-example', 'inferno-example', 'radar-example']) {
      for (const [a, b] of [
        [4, 2],
        [2, 4],
      ] as const) {
        const w = arena5([]);
        const id = placeAt(w, t, 400, 380);
        for (let i = 0; i < a; i++) exec(w, { type: 'upgradeTower', towerId: id, path: 0 });
        for (let i = 0; i < b; i++) exec(w, { type: 'upgradeTower', towerId: id, path: 1 });
        expect(w.getTower(id)!.state.tiers).toEqual([a, b]);
        for (let i = 0; i < 6; i++)
          spawn(w, i % 2 ? 'ex-aegis' : 'striker', 300 + i * 25, ['camo']);
        roundPhase(w);
        run(w, 240);
      }
    }
  });
});

describe('P5-00 pull', () => {
  it('moves units in range back along the lane, bosses × bossMul, clamped at the start', () => {
    const w = arena5([testTower('well', [pullDef({ bossMul: 0.5 })], { targets: 'ground' })]);
    placeAt(w, 'well', 100, 380);
    const a = spawn(w, 'striker', 120);
    const b = spawn(w, 'striker', 20);
    const boss = spawn(w, 'boss', 160);
    const air = spawn(w, 'striker', 100, ['flying']);
    const fx = collect(w, 'towerFx');
    w.tick();
    expect(w.units.distance[slot(w, a)]).toBeCloseTo(70);
    expect(w.units.x[slot(w, a)]).toBeCloseTo(70);
    expect(w.units.distance[slot(w, b)]).toBe(0);
    expect(w.units.distance[slot(w, boss)]).toBeCloseTo(135);
    expect(w.units.distance[slot(w, air)]).toBe(100); // ground-only well
    expect(fx).toEqual([expect.objectContaining({ fx: 'pull', value: 200 })]);
  });

  it('a grabbed unit is immune to every pull for regrabCooldown s of round time', () => {
    const w = arena5([testTower('well', [pullDef()], { targets: 'ground' })]);
    placeAt(w, 'well', 300, 380);
    placeAt(w, 'well', 360, 380);
    const a = spawn(w, 'spark', 330);
    w.tick(); // first well grabs; the second (same tick) sees it immune
    expect(w.units.distance[slot(w, a)]).toBeCloseTo(280);
    run(w, 120); // build phase: the cooldown does not run
    expect(w.units.distance[slot(w, a)]).toBeCloseTo(280);
    expect(w.units.pullCd[slot(w, a)]).toBe(3);
    roundPhase(w);
    const d0 = w.units.distance[slot(w, a)]!;
    run(w, 179); // still immune: it only walks forward
    expect(w.units.distance[slot(w, a)]!).toBeGreaterThan(d0);
    expect(w.units.pullCd[slot(w, a)]!).toBeGreaterThan(0);
    run(w, 62); // immunity over: the next pulse re-grabs it
    expect(w.units.pullCd[slot(w, a)]!).toBeGreaterThan(2);
  });

  it('crush damage and statuses hit only grabbed units; pierce caps grabs', () => {
    const w = arena5([
      testTower(
        'crusher',
        [
          pullDef({
            pierce: 2,
            damage: { amount: 1, type: 'blast' },
            statuses: [{ status: 'slow', factor: 0.5, duration: 2 }],
          }),
        ],
        { targets: 'ground' },
      ),
    ]);
    placeAt(w, 'crusher', 300, 380);
    const ids = [280, 300, 320].map((d) => spawn(w, 'striker', d));
    const pops = collect(w, 'layerPopped');
    w.tick();
    expect(pops.map((p) => p.unitId)).toEqual([ids[0], ids[1]]);
    expect(w.units.pullCd[slot(w, ids[2]!)]).toBe(0);
    expect(w.statusMask[slot(w, ids[0]!)]! & 2).toBe(2); // slowed
  });

  it('never grabs a phased unit', () => {
    const w = arena5([testTower('well', [pullDef()], { targets: 'ground' })]);
    const len = w.content.lanes[0]!.length;
    placeAt(w, 'well', len * 0.3, 380);
    const b = spawn(w, 'ex-burrower', len * 0.3);
    w.tick();
    expect(w.units.distance[slot(w, b)]).toBeCloseTo(len * 0.3);
  });
});

describe('P5-00 cone', () => {
  const cone = (o: Partial<Record<string, unknown>> = {}): BehaviorDefInput =>
    ({
      kind: 'cone',
      id: 'main',
      interval: 1,
      angle: 60,
      length: 200,
      damage: { amount: 1, type: 'energy' },
      status: {
        status: 'burn',
        duration: 2,
        tickInterval: 0.5,
        damage: { amount: 1, type: 'energy' },
      },
      visualKey: 'fx-cone',
      ...o,
    }) as BehaviorDefInput;

  it('hits every unit in the arc toward the target, nearest first, with its statuses', () => {
    const w = arena5([testTower('flame', [cone()], { defaultTargeting: 'close' })]);
    placeAt(w, 'flame', 300, 390);
    // the close target is straight below (dir (0, 1)); 330 is inside the 30° half-arc,
    // 400 is outside it, 560 is beyond reach
    const ids = [300, 330, 400, 560].map((d) => spawn(w, 'tank', d));
    const fx = collect(w, 'towerFx');
    w.tick();
    const hp = ids.map((id) => w.units.hp[slot(w, id)]);
    expect(hp).toEqual([999, 999, 1000, 1000]);
    expect(w.statusMask[slot(w, ids[1]!)]! & STATUS_BURN).toBe(STATUS_BURN);
    expect(w.statusMask[slot(w, ids[2]!)]! & STATUS_BURN).toBe(0);
    expect(fx[0]).toMatchObject({ fx: 'cone', value: 60, unitId: ids[0] });
    const t = w.towerList()[0]!.state;
    expect(t.aimX).toBeCloseTo(0);
    expect(t.aimY).toBeCloseTo(1);
  });

  it('pierce keeps the nearest units; a burn hits a shield first', () => {
    const w = arena5([testTower('flame', [cone({ pierce: 1 })], { defaultTargeting: 'close' })]);
    placeAt(w, 'flame', 300, 390);
    const near = spawn(w, 'ex-aegis', 300);
    const far = spawn(w, 'tank', 320);
    roundPhase(w);
    w.tick();
    expect(w.units.shield[slot(w, near)]).toBe(5);
    expect(w.units.hp[slot(w, far)]).toBe(1000);
    run(w, 30); // one burn tick
    expect(w.units.shield[slot(w, near)]).toBe(4);
    expect(w.units.type[slot(w, near)]).toBe(w.content.unitIndex.get('ex-aegis'));
  });

  it('the cone ability area strikes the arc toward the chosen point', () => {
    const t = testTower('flame-ab', [], {
      abilities: [
        {
          id: 'blast',
          name: 'Blast',
          description: 'Cone strike.',
          cooldown: 10,
          targeting: 'point',
          iconKey: 'i',
          effects: [
            {
              effect: 'strike',
              area: { area: 'cone', angle: 40, length: 300 },
              damage: { amount: 5, type: 'energy' },
            },
          ],
        },
      ],
    });
    const w = arena5([t]);
    const id = placeAt(w, 'flame-ab', 300, 380);
    const ids = [300, 340, 500, 600, 700].map((d) => spawn(w, 'tank', d));
    // aim at (500, 450), 19° below the horizontal: the 20° half-arc covers 500 and 600 (edge
    // of reach); 300 and 340 are too steep, 700 is beyond 300 px
    expect(
      exec(w, { type: 'useAbility', towerId: id, abilityId: 'blast', x: 500, y: 450 }).ok,
    ).toBe(true);
    expect(ids.map((u) => w.units.hp[slot(w, u)])).toEqual([1000, 1000, 995, 995, 1000]);
  });
});

describe('P5-00 reveal', () => {
  it('camo units inside the radar radius are targetable by every tower while inside', () => {
    const w = arena5([]);
    const a = spawn(w, 'tank', 400, ['camo']);
    const fired = collect(w, 'projectileFired');
    placeAt(w, 'pulse-turret', 400, 380); // no camo detection
    run(w, 30);
    expect(fired).toHaveLength(0);
    placeAt(w, 'radar-example', 640, 380); // radius 140: 400 is outside
    run(w, 30);
    expect(fired).toHaveLength(0);
    expect(w.units.revealed[slot(w, a)]).toBe(0);
    const radar = placeAt(w, 'radar-example', 480, 380);
    run(w, 30);
    expect(w.units.revealed[slot(w, a)]).toBe(1);
    expect(fired.length).toBeGreaterThan(0);
    expect(w.units.mods[slot(w, a)]! & MOD_CAMO).toBe(MOD_CAMO); // not stripped
    exec(w, { type: 'sellTower', towerId: radar });
    w.tick();
    expect(w.units.revealed[slot(w, a)]).toBe(0);
  });

  it('Deep Scan strips camo for good; the children stay non-camo', () => {
    const w = arena5([]);
    const id = placeAt(w, 'radar-example', 400, 380);
    for (let i = 0; i < 4; i++) exec(w, { type: 'upgradeTower', towerId: id, path: 0 });
    const s = spawn(w, 'striker', 420, ['camo']);
    w.tick();
    expect(w.units.mods[slot(w, s)]! & MOD_CAMO).toBe(0);
    internals(w).hit(slot(w, s), KINETIC, 1, -1);
    w.tick();
    expect(w.units.mods[slot(w, s)]! & MOD_CAMO).toBe(0);
  });
});
