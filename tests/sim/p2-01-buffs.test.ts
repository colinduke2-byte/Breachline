/**
 * P2-01 deliverables 6–8: the buff/aura runtime (tick step 4), the ability runtime (timed buffs,
 * strikes, statuses, signals, cash, point targeting) and runtime loadout variants (pathMods and
 * addBehavior specs interned at compile time). Storm Gatling end to end.
 */
import { describe, expect, it } from 'vitest';
import { exampleAbilityPatterns, exampleArcCoil, exampleAuraPatterns } from '@data/examples';
import type { BehaviorDefInput } from '@data/schemas';
import { TICK_RATE } from '@sim/constants';
import { internals } from '@sim/testing';
import { collect, placeAt, slot, spawn } from './combat-helpers';
import { exec, proj, run } from './helpers';
import { buildPhase, p2Arena, roundPhase, testTower } from './p2-01-helpers';

const gunDef = (id: string, camo = false) =>
  testTower(
    id,
    [
      {
        kind: 'projectile',
        id: 'main',
        interval: 1,
        projectile: {
          speed: 900,
          damage: { amount: 1, type: 'kinetic' },
          pierce: 1,
          lifetime: 0.5,
          visualKey: 'p',
        },
      },
    ],
    { range: 120, camoDetection: camo },
  );

const aura = (stackKey: string, rate: number, priority = 0): BehaviorDefInput => ({
  kind: 'aura',
  id: 'field',
  selector: { scope: 'range', categories: ['attack'] },
  buff: { stackKey, priority, mul: { rate } },
});

describe('aura runtime (tick step 4)', () => {
  it('scope range buffs attack towers within the source loadout range, not itself', () => {
    const w = p2Arena([
      testTower('amp', [aura('amp', 2)], { range: 140, category: 'support' }),
      gunDef('gun'),
    ]);
    const amp = placeAt(w, 'amp', 300, 520);
    const near = placeAt(w, 'gun', 420, 520);
    const far = placeAt(w, 'gun', 700, 520);
    w.tick();
    expect(w.getTower(near)!.buffs.rateMul).toBe(2);
    expect(w.getTower(far)!.buffs.rateMul).toBe(1);
    expect(w.getTower(amp)!.buffs.rateMul).toBe(1);
    // selling the source removes the buff on the next tick
    exec(w, { type: 'sellTower', towerId: amp });
    expect(w.getTower(near)!.buffs.rateMul).toBe(1);
  });

  it('same stackKey from two sources applies once (priority, then lowest id); keys stack', () => {
    const w = p2Arena([
      testTower('amp', [aura('amp', 2)], { range: 300, category: 'support' }),
      testTower('amp-hi', [aura('amp', 3, 5)], { range: 300, category: 'support' }),
      testTower('boost', [aura('boost', 1.5)], { range: 300, category: 'support' }),
      gunDef('gun'),
    ]);
    placeAt(w, 'amp', 300, 520);
    const g = placeAt(w, 'gun', 420, 520);
    w.tick();
    expect(w.getTower(g)!.buffs.rateMul).toBe(2);
    placeAt(w, 'amp-hi', 540, 520);
    expect(w.getTower(g)!.buffs.rateMul).toBe(3); // higher priority wins the key
    placeAt(w, 'boost', 420, 600);
    expect(w.getTower(g)!.buffs.rateMul).toBe(4.5); // a different key stacks
  });

  it('grantCamo lets a tower without detection target camo units (Command Relay)', () => {
    const relay = testTower(
      'relay',
      [
        {
          kind: 'aura',
          id: 'relay',
          selector: { scope: 'radius', radius: 200 },
          buff: { stackKey: 'relay', grantCamo: true },
        },
      ],
      { category: 'support' },
    );
    const w = p2Arena([relay, gunDef('gun')]);
    placeAt(w, 'gun', 300, 520);
    spawn(w, 'tank', 300, ['camo']);
    const shots = collect(w, 'projectileFired');
    run(w, TICK_RATE);
    expect(shots.length).toBe(0);
    placeAt(w, 'relay', 450, 520);
    run(w, TICK_RATE);
    expect(shots.length).toBeGreaterThan(0);
  });

  it('global + towerIds reaches every tower of that type (Overwatch); research buffs too', () => {
    const w = p2Arena(
      [exampleAuraPatterns, gunDef('gun')],
      (raw) => {
        raw.research = [
          {
            id: 'drill',
            name: 'Drill',
            description: 'Range for all.',
            branch: 'kinetic',
            effects: [
              {
                effect: 'towerBuff',
                selector: { scope: 'global' },
                buff: { stackKey: 'drill', add: { range: 10 } },
              },
              { effect: 'startCash', add: 100 },
            ],
          },
        ];
      },
      { research: ['drill'], rules: {} },
    );
    expect(w.state.cash).toBe(w.content.difficulty.startCash + 100);
    internals(w).state.cash = 1e6;
    const a = placeAt(w, 'aura-example', 300, 520);
    const p = placeAt(w, 'pulse-turret', 1200, 800);
    const g = placeAt(w, 'gun', 1200, 600);
    exec(w, { type: 'upgradeTower', towerId: a, path: 0 }); // Doctrine: global, pulse-turret only
    expect(w.getTower(p)!.buffs.rateAdd).toBeCloseTo(0.1, 12);
    expect(w.getTower(g)!.buffs.rateAdd).toBe(0);
    for (const id of [a, p, g]) expect(w.getTower(id)!.buffs.rangeAdd).toBe(10);
  });
});

describe('abilities: timed buffs, variants, Storm Gatling', () => {
  /** Shots fired by tower `id` in `ticks` round ticks with a tank in range. */
  function shotsOver(w: ReturnType<typeof p2Arena>, id: number, ticks: number) {
    let n = 0;
    const off = w.events.on('projectileFired', (e) => {
      if (e.towerId === id) n++;
    });
    run(w, ticks);
    off();
    return n;
  }

  it('Storm Gatling end to end: 3× fire rate for 10 s of round time, then normal', () => {
    const w = p2Arena([]);
    const t = placeAt(w, 'pulse-turret', 300, 520);
    for (let i = 0; i < 4; i++) exec(w, { type: 'upgradeTower', towerId: t, path: 0 });
    spawn(w, 'dummy', 300);
    roundPhase(w);
    const normal = shotsOver(w, t, 2 * TICK_RATE);
    expect(exec(w, { type: 'useAbility', towerId: t, abilityId: 'storm' }).ok).toBe(true);
    const boosted = shotsOver(w, t, 2 * TICK_RATE);
    expect(boosted / normal).toBeCloseTo(3, 0);
    expect(w.getTower(t)!.buffs.rateMul).toBe(3);
    buildPhase(w); // paused in build
    run(w, 20 * TICK_RATE);
    expect(w.getTower(t)!.buffs.rateMul).toBe(3);
    roundPhase(w);
    run(w, 8 * TICK_RATE + 2);
    expect(w.getTower(t)!.buffs.rateMul).toBe(1);
    expect(w.state.timed).toEqual([]);
  });

  it('re-using a buff ability refreshes its time instead of stacking a second copy', () => {
    const w = p2Arena([exampleAbilityPatterns]);
    const t = placeAt(w, 'ability-example', 300, 520);
    roundPhase(w);
    exec(w, { type: 'useAbility', towerId: t, abilityId: 'overdrive' });
    run(w, 60);
    internals(w).state.towers[0]!.abilityCooldowns[0] = 0;
    exec(w, { type: 'useAbility', towerId: t, abilityId: 'overdrive' });
    expect(w.state.timed.length).toBe(1);
    expect(w.state.timed[0]!.left).toBeCloseTo(10 - 1 / TICK_RATE, 9);
  });

  it('pathMods: the tower switches to a precomputed variant while the buff lasts', () => {
    const w = p2Arena([exampleAbilityPatterns]);
    const t = placeAt(w, 'ability-example', 300, 520);
    spawn(w, 'dummy', 300);
    roundPhase(w);
    const pierce = () => proj(w.getTower(t)!.loadout.behaviors[0]).projectile.pierce;
    expect(pierce()).toBe(1);
    exec(w, { type: 'useAbility', towerId: t, abilityId: 'hot-rounds' });
    expect(pierce()).toBe(3);
    expect(w.getTower(t)!.state.variant).not.toBe(0);
    run(w, TICK_RATE); // fires with the variant spec: interned, no throw
    expect(w.projectiles.count).toBeGreaterThan(0);
    run(w, 8 * TICK_RATE);
    expect(pierce()).toBe(1);
    expect(w.getTower(t)!.state.variant).toBe(0);
  });

  it('addBehavior (Maelstrom): the tower gains a behavior for the duration', () => {
    const w = p2Arena([exampleAbilityPatterns]);
    const t = placeAt(w, 'ability-example', 300, 520);
    spawn(w, 'dummy', 300);
    roundPhase(w);
    const fired = collect(w, 'projectileFired');
    exec(w, { type: 'useAbility', towerId: t, abilityId: 'maelstrom' });
    expect(w.getTower(t)!.loadout.behaviors.map((b) => b.id)).toEqual(['main', 'storm']);
    run(w, TICK_RATE);
    expect(fired.filter((e) => e.behaviorId === 'storm').length).toBeGreaterThanOrEqual(80);
    run(w, 8 * TICK_RATE);
    expect(w.getTower(t)!.loadout.behaviors.map((b) => b.id)).toEqual(['main']);
  });

  it('timed buffs and variants survive snapshot/restore', () => {
    const w = p2Arena([exampleAbilityPatterns]);
    const t = placeAt(w, 'ability-example', 300, 520);
    spawn(w, 'dummy', 300);
    roundPhase(w);
    exec(w, { type: 'useAbility', towerId: t, abilityId: 'maelstrom' });
    exec(w, { type: 'useAbility', towerId: t, abilityId: 'overdrive' });
    run(w, 30);
    const snap = JSON.parse(JSON.stringify(w.snapshot()));
    const b = p2Arena([exampleAbilityPatterns]);
    b.restore(snap);
    run(w, 3 * TICK_RATE);
    run(b, 3 * TICK_RATE);
    expect(JSON.stringify(b.snapshot())).toBe(JSON.stringify(w.snapshot()));
  });
});

describe('abilities: strikes, statuses, cash, point targeting', () => {
  const setup = () => {
    const w = p2Arena([exampleAbilityPatterns]);
    const t = placeAt(w, 'ability-example', 300, 520);
    return { w, t };
  };
  const use = (w: ReturnType<typeof p2Arena>, t: number, id: string, x?: number, y?: number) =>
    exec(w, {
      type: 'useAbility',
      towerId: t,
      abilityId: id,
      ...(x !== undefined ? { x, y: y as number } : {}),
    });

  it('point strike: needs a point, hits units within the radius of it', () => {
    const { w, t } = setup();
    const ids = [600, 640, 900].map((d) => spawn(w, 'tank', d));
    expect(use(w, t, 'orbital').reason).toBe('targetRequired');
    expect(use(w, t, 'orbital', 620, 450).ok).toBe(true);
    expect(ids.map((id) => w.units.hp[slot(w, id)])).toEqual([995, 995, 1000]);
  });

  it('strongest + bossOnly hits the boss in range, not the bigger tank', () => {
    const { w, t } = setup();
    const tank = spawn(w, 'tank', 320);
    const boss = spawn(w, 'boss', 280);
    const pops = collect(w, 'layerPopped');
    expect(use(w, t, 'bunker').ok).toBe(true);
    expect(w.units.hp[slot(w, tank)]).toBe(1000);
    expect(pops.some((e) => e.unitId === boss && e.unitType === 'boss')).toBe(true);
  });

  it('line strike goes from the tower toward the point, ordered along the line', () => {
    const { w, t } = setup();
    const onLine = spawn(w, 'tank', 300);
    const air = spawn(w, 'tank', 300, ['flying']);
    const off = spawn(w, 'tank', 500);
    expect(use(w, t, 'overload', 300, 0).ok).toBe(true);
    expect([onLine, air, off].map((id) => w.units.hp[slot(w, id)])).toEqual([990, 990, 1000]);
  });

  it('applyStatus on a self area stuns units around the tower; grantCash pays', () => {
    const { w, t } = setup();
    const near = spawn(w, 'tank', 300);
    roundPhase(w);
    expect(use(w, t, 'shockwave').ok).toBe(true);
    run(w, 30);
    expect(w.units.distance[slot(w, near)]).toBe(300);
    const cash = w.state.cash;
    expect(use(w, t, 'supply').ok).toBe(true);
    expect(w.state.cash).toBe(cash + 300);
  });

  it('requiresCamoDetection: Tempest skips camo unless the tower sees camo', () => {
    const w = p2Arena([exampleArcCoil]);
    const t = placeAt(w, 'arc-example', 300, 520);
    for (let i = 0; i < 4; i++) exec(w, { type: 'upgradeTower', towerId: t, path: 0 });
    const camo = spawn(w, 'tank', 900, ['camo']);
    const plain = spawn(w, 'tank', 1000);
    expect(use(w, t, 'tempest').ok).toBe(true);
    expect(w.units.hp[slot(w, camo)]).toBe(1000);
    expect(w.units.hp[slot(w, plain)]).toBe(997);
    internals(w).state.towers[0]!.abilityCooldowns[0] = 0;
    exec(w, { type: 'upgradeTower', towerId: t, path: 1 }); // Signal Scanner: sees camo
    expect(use(w, t, 'tempest').ok).toBe(true);
    expect(w.units.hp[slot(w, camo)]).toBe(997);
  });
});
