/**
 * G0 regression tests for the upgrade patch format (F1), buff validation (F3) and validateAll
 * holes (F9). Each case reproduces a situation Fable verified at G0.
 */
import { describe, expect, it } from 'vitest';
import { examplePatchPatterns, examplePulseTurret } from '@data/examples';
import { PatchError, applyPathMods, resolveLoadout } from '@data/patch';
import {
  TowerDefSchema,
  TowerSelectorSchema,
  type BehaviorDefInput,
  type GameContentInput,
  type TowerDefInput,
  type UpgradePatchInput,
} from '@data/schemas';
import { validateAll } from '@data/validate';
import { copy, rawContent, P } from './helpers';

const errorsOf = (mutate: (c: GameContentInput) => void): string[] => {
  const c = rawContent();
  mutate(c);
  return validateAll(c, { partial: true }).errors;
};
const pulse = (c: GameContentInput): TowerDefInput => c.towers![0]!;
const tier = (t: TowerDefInput, path: 0 | 1, i: number) => t.paths[path].tiers[i]!;
const main = (t: TowerDefInput): BehaviorDefInput => t.base.behaviors![0]!;

/** "Replace main": the remove + re-add idiom, with a marker in visualKey. */
const replaceMain = (t: TowerDefInput, marker: string): UpgradePatchInput => {
  const b = copy(main(t)) as BehaviorDefInput & { projectile: { visualKey: string } };
  b.projectile.visualKey = marker;
  return { removeBehavior: ['main'], addBehavior: [b] };
};

describe('F1.1 cross-path structural conflicts', () => {
  it('A4 and B2 both replacing `main` is an error (was: [4,2] silently resolved to B2)', () => {
    const errs = errorsOf((c) => {
      const t = pulse(c);
      tier(t, 0, 3).patch = replaceMain(t, 'proj-a4');
      tier(t, 1, 1).patch = replaceMain(t, 'proj-b2');
    });
    expect(errs).toContainEqual(
      expect.stringMatching(
        /pulse-turret\[4,2\]: behavior "main" is added\/removed by both upgrade paths/,
      ),
    );
  });

  it('the same for abilities', () => {
    const t = TowerDefSchema.parse(examplePulseTurret);
    const storm = t.paths[0].tiers[3].patch.addAbility[0]!;
    t.paths[1].tiers[0].patch.addAbility = [copy(storm)];
    expect(() => resolveLoadout(t, [4, 1])).toThrow(/ability "storm" is added\/removed by both/);
  });

  it('one path replacing a behavior is still fine, and the other path mods the replacement', () => {
    const errs = errorsOf((c) => {
      const t = pulse(c);
      tier(t, 0, 3).patch = replaceMain(t, 'proj-a4');
    });
    expect(errs).toEqual([]);
    const c = rawContent();
    const t = pulse(c);
    tier(t, 0, 3).patch = replaceMain(t, 'proj-a4');
    const l = resolveLoadout(TowerDefSchema.parse(t), [4, 1]);
    const m = P(l.behaviors.find((b) => b.id === 'main')!);
    expect(m.projectile.visualKey).toBe('proj-a4');
    expect(l.range).toBe(200); // B1 still applies
  });
});

describe('F1.2 append extends object arrays order-independently', () => {
  const t = TowerDefSchema.parse(examplePatchPatterns);
  const onHit = (a: number, b: number) =>
    resolveLoadout(t, [a, b])
      .behaviors.map(P)
      .find((x) => x.id === 'main')!.projectile.onHit;

  it('each path appends its own status; both apply at [2,2]', () => {
    expect(onHit(0, 0)).toEqual([]);
    expect(onHit(2, 0).map((s) => s.status)).toEqual(['slow']);
    expect(onHit(0, 2).map((s) => s.status)).toEqual(['vulnerable']);
    expect(onHit(2, 2).map((s) => s.status)).toEqual(['slow', 'vulnerable']);
  });

  it('appended elements are re-parsed (defaults filled, bad shapes rejected)', () => {
    expect(onHit(2, 0)[0]).toMatchObject({ status: 'slow', appliesTo: 'all' });
    const errs = errorsOf((c) => {
      tier(c.towers![1]!, 0, 1).patch = {
        append: { 'behaviors.main.projectile.onHit': [{ status: 'slow', factor: 7, duration: 1 }] },
      };
    });
    expect(errs).toContainEqual(expect.stringMatching(/onHit\.0\.factor/));
  });

  it('append onto a non-array is an error', () => {
    const errs = errorsOf((c) => {
      tier(pulse(c), 0, 0).patch = { append: { range: [1] } };
    });
    expect(errs).toContainEqual(expect.stringMatching(/append "range": target is number/));
  });
});

describe('F1.3 set may create optional fields; `optional` skips absent targets', () => {
  it('set creates an optional field the base lacks (was: "no field" error)', () => {
    const errs = errorsOf((c) => {
      tier(pulse(c), 0, 0).patch = { set: { 'behaviors.main.range': 300 } };
    });
    expect(errs).toEqual([]);
    const t = TowerDefSchema.parse(examplePatchPatterns);
    expect(resolveLoadout(t, [0, 1]).behaviors[0]).toMatchObject({ range: 220 });
  });

  it('set creates a whole optional object; a later-tier add on its field applies', () => {
    const t = TowerDefSchema.parse(examplePatchPatterns);
    const splash = (a: number, b: number) =>
      resolveLoadout(t, [a, b])
        .behaviors.map(P)
        .find((x) => x.id === 'main')!.projectile.splash;
    expect(splash(2, 2)).toBeUndefined(); // B2's optional add skipped, no error
    expect(splash(3, 0)).toMatchObject({ radius: 40, pierce: 6 });
    expect(splash(3, 2)).toMatchObject({ radius: 50, pierce: 6 });
    expect(validateAll(rawContent(), { partial: true }).errors).toEqual([]);
  });

  it('without `optional`, an absent target still fails (strict by default)', () => {
    const errs = errorsOf((c) => {
      tier(c.towers![1]!, 1, 1).patch.optional = [];
    });
    expect(errs).toContainEqual(expect.stringMatching(/\[0,2\]: .*"splash" is not an object/));
  });

  it('typos created by set are unknown fields, not silently stripped', () => {
    const errs = errorsOf((c) => {
      tier(pulse(c), 0, 0).patch = { set: { 'behaviors.main.rnage': 300 } };
    });
    expect(errs).toContainEqual(expect.stringMatching(/behaviors\.main\.rnage: unknown field/));
  });

  it('an `optional` entry must be used by its patch and must apply somewhere', () => {
    const unused = errorsOf((c) => {
      tier(pulse(c), 0, 0).patch.optional = ['behaviors.main.count'];
    });
    expect(unused).toContainEqual(
      expect.stringMatching(/optional "behaviors\.main\.count" is not used/),
    );
    const never = errorsOf((c) => {
      tier(pulse(c), 0, 0).patch = {
        add: { 'behaviors.main.projectile.splash.radius': 5 },
        optional: ['behaviors.main.projectile.splash.radius'],
      };
    });
    expect(never).toContainEqual(
      expect.stringMatching(/optional ".*splash\.radius" never applies/),
    );
  });
});

describe('F1.4 / decision 2: a set discards the same path’s earlier add/mul', () => {
  const pierce = (t: TowerDefInput, a: number, b: number) =>
    resolveLoadout(TowerDefSchema.parse(t), [a, b]).behaviors.map(P)[0]!.projectile.pierce;

  it('Hyperrail is `set pierce 100` and B2/B3 tuning no longer changes it', () => {
    expect(pierce(examplePulseTurret, 2, 4)).toBe(100);
    expect(pierce(examplePulseTurret, 2, 3)).toBe(1 + 1 + 4);
    const tuned = copy(examplePulseTurret);
    tier(tuned, 1, 1).patch.add = { 'behaviors.main.projectile.pierce': 3 };
    tier(tuned, 1, 2).patch.add = { 'behaviors.main.projectile.pierce': 9 };
    expect(pierce(tuned, 2, 4)).toBe(100);
  });

  it('the other path’s add/mul still stack on top of the set', () => {
    const t = copy(examplePulseTurret);
    tier(t, 0, 0).patch.add = { 'behaviors.main.projectile.pierce': 2 };
    tier(t, 0, 1).patch.mul = { 'behaviors.main.projectile.pierce': 2 };
    expect(pierce(t, 2, 4)).toBe((100 + 2) * 2);
    expect(validateAll({ ...rawContent(), towers: [t] }, { partial: true }).errors).toEqual([]);
  });

  it('later tiers of the same path stack on top of its set', () => {
    const t = copy(examplePulseTurret);
    tier(t, 1, 2).patch = { set: { 'behaviors.main.projectile.pierce': 10 } };
    tier(t, 1, 3).patch = { add: { 'behaviors.main.projectile.pierce': 5 } };
    expect(pierce(t, 0, 4)).toBe(15);
  });

  it('cross-path set/set on one stat is still an error', () => {
    const t = TowerDefSchema.parse(examplePulseTurret);
    t.paths[0].tiers[0].patch.set = { 'behaviors.main.projectile.pierce': 3 };
    expect(() => resolveLoadout(t, [1, 4])).toThrow(PatchError);
    expect(() => resolveLoadout(t, [1, 4])).toThrow(/from both upgrade paths/);
  });
});

describe('F3 buffs: generic stats, validated paths, lenient runtime', () => {
  it('Storm Gatling uses the generic `rate` stat', () => {
    const l = resolveLoadout(TowerDefSchema.parse(examplePulseTurret), [4, 0]);
    const fx = l.abilities[0]!.effects[0]!;
    expect(fx).toMatchObject({ effect: 'buffTowers', buff: { mul: { rate: 3 } } });
  });

  it('a typo in a generic buff stat fails (was: passed validateAll)', () => {
    const errs = errorsOf((c) => {
      const fx = tier(pulse(c), 0, 3).patch.addAbility![0]!.effects[0] as {
        buff: { mul: Record<string, number> };
      };
      fx.buff.mul = { rat: 3 };
    });
    expect(errs.join('\n')).toMatch(/rat/);
  });

  it('self-buff pathMods are checked against the owning tower’s loadouts', () => {
    const errs = errorsOf((c) => {
      const fx = tier(pulse(c), 0, 3).patch.addAbility![0]!.effects[0] as {
        buff: Record<string, unknown>;
      };
      fx.buff.pathMods = { mul: { 'behaviors.main.intervall': 0.5 } };
    });
    expect(errs).toContainEqual(
      expect.stringMatching(/storm\.effects\.0: buff path "behaviors\.main\.intervall"/),
    );
  });

  it('pathMods are only legal with scope self', () => {
    const errs = errorsOf((c) => {
      const fx = tier(pulse(c), 0, 3).patch.addAbility![0]!.effects[0] as {
        selector: Record<string, unknown>;
        buff: Record<string, unknown>;
      };
      fx.selector = { scope: 'range' };
      fx.buff.pathMods = { mul: { 'behaviors.main.interval': 0.5 } };
    });
    expect(errs.join('\n')).toMatch(/pathMods.*only allowed with selector scope "self"/);
  });

  it('research buffs must be global and path-free', () => {
    const errs = errorsOf((c) => {
      c.research = [
        {
          id: 'kinetic-1',
          name: 'Calibrated Optics',
          description: 'More range.',
          branch: 'kinetic',
          effects: [
            {
              effect: 'towerBuff',
              selector: { scope: 'self' },
              buff: { stackKey: 'r', add: { range: 8 } },
            },
          ],
        },
      ];
    });
    expect(errs).toContainEqual(expect.stringMatching(/scope must be "global"/));
  });

  it('applyPathMods skips a missing path instead of throwing mid-tick', () => {
    const l = resolveLoadout(TowerDefSchema.parse(examplePulseTurret), [0, 0]);
    const m = copy(l);
    expect(() =>
      applyPathMods(m, [{ add: { 'behaviors.nope.interval': 1 }, mul: { range: 2 } }]),
    ).not.toThrow();
    expect(m.range).toBe(320);
  });
});

describe('F9 validateAll holes', () => {
  it('top-level loadout stats are re-parsed: bad enum and negative range fail', () => {
    const bad = errorsOf((c) => {
      tier(pulse(c), 0, 0).patch = { set: { targets: 'sideways' } };
    });
    expect(bad).toContainEqual(expect.stringMatching(/\[1,0\]\.targets/));
    const neg = errorsOf((c) => {
      tier(pulse(c), 1, 0).patch = { add: { range: -9999 } };
    });
    expect(neg).toContainEqual(expect.stringMatching(/\[0,1\]\.range/));
  });

  it('scope radius requires radius (and only radius takes one)', () => {
    expect(TowerSelectorSchema.safeParse({ scope: 'radius' }).success).toBe(false);
    expect(TowerSelectorSchema.safeParse({ scope: 'radius', radius: 120 }).success).toBe(true);
    expect(TowerSelectorSchema.safeParse({ scope: 'global', radius: 120 }).success).toBe(false);
    expect(TowerSelectorSchema.safeParse({ scope: 'range' }).success).toBe(true);
  });

  it('a timed addBehavior effect may not collide with the owner’s behavior ids', () => {
    const errs = errorsOf((c) => {
      const t = pulse(c);
      tier(t, 0, 3).patch.addAbility![0]!.effects = [
        { effect: 'addBehavior', behavior: copy(main(t)) as never, duration: 5 },
      ];
    });
    expect(errs).toContainEqual(expect.stringMatching(/addBehavior id "main" collides/));
  });

  it('heroes get the same loadout checks and patch rules', () => {
    const hero =
      (levels: { xp: number; description: string; patch: UpgradePatchInput }[]) =>
      (c: GameContentInput) => {
        c.heroes = [
          {
            id: 'rook',
            name: 'Commander Rook',
            flavor: 'Leads from the front.',
            cost: 500,
            footprint: 24,
            base: copy(pulse(c).base),
            levels,
            visualKey: 'hero-rook',
          },
        ];
      };
    const bad = errorsOf(hero([{ xp: 100, description: 'x', patch: { set: { targets: 'up' } } }]));
    expect(bad).toContainEqual(expect.stringMatching(/heroes\.rook\[lvl 2\]\.targets/));
    const ok = errorsOf(
      hero([
        { xp: 100, description: 'a', patch: { add: { range: 10 } } },
        { xp: 200, description: 'b', patch: { set: { range: 250 } } },
      ]),
    );
    expect(ok).toEqual([]);
  });

  it('support drops cannot use source-tower effects', () => {
    const errs = errorsOf((c) => {
      c.supportDrops = [
        {
          id: 'overdrive',
          name: 'Overdrive',
          description: 'x',
          shardCost: 5,
          maxPerMatch: 1,
          iconKey: 'x',
          effects: [{ effect: 'signalBehavior', behaviorId: 'main', signal: 'fill-ramp' }],
        },
      ];
    });
    expect(errs).toContainEqual(expect.stringMatching(/"signalBehavior" needs a source tower/));
  });

  it('signalBehavior must target an existing behavior of the owner', () => {
    const errs = errorsOf((c) => {
      tier(pulse(c), 0, 3).patch.addAbility![0]!.effects = [
        { effect: 'signalBehavior', behaviorId: 'ramp', signal: 'fill-ramp' },
      ];
    });
    expect(errs).toContainEqual(
      expect.stringMatching(/signalBehavior targets unknown behavior "ramp"/),
    );
  });
});
