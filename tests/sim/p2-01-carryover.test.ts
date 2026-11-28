/**
 * P2-01 deliverables 8–9 (CARRYOVER-G1): the homing D1 fix, the hit ring sized for buffed
 * pierce, runtime projectile specs (variants, hero levels) interned at compile time, and the
 * P2-01 example bundle (validates, every tier combination compiles, every tower runs).
 */
import { describe, expect, it } from 'vitest';
import { exampleContentP2, exampleTowersP2 } from '@data/examples';
import { isLegalTiers } from '@data/patch';
import type { BehaviorDefOf, DamageSpecInput, HeroDef } from '@data/schemas';
import { loadContent, validateAll } from '@data/validate';
import { BehaviorRegistry } from '@sim/behaviors/registry';
import { NO_UNIT, type BehaviorModule, type BehaviorState } from '@sim/behaviors/types';
import { TICK_RATE } from '@sim/constants';
import { DamageSpecSchema } from '@data/schemas';
import { internals } from '@sim/testing';
import { createWorld } from '@sim/world';
import { arena, gun, placeAt, slot, spawn } from './combat-helpers';
import { copy, exec, proj, run } from './helpers';
import { P2_UNITS, p2Arena, roundPhase, testTower } from './p2-01-helpers';

describe('G1-delta D1: homing lets go of a target it can no longer hit', () => {
  /** Fires one homing kinetic shot at the first unit, from the tower along +x. */
  const once: BehaviorModule<'projectile', BehaviorState> = {
    kind: 'projectile',
    init: () => ({ shots: 0 }),
    update(def: BehaviorDefOf<'projectile'>, s, self, ctx) {
      if ((s.shots as number) > 0) return;
      const t = ctx.findTarget(self, self.x, self.y, 10000, 'first', null);
      if (t === NO_UNIT) return;
      s.shots = 1;
      ctx.fireProjectile(
        self,
        def.id,
        def.projectile,
        self.x,
        450,
        1,
        0,
        ctx.units.id[t] as number,
      );
    },
  };

  it('popped into a kinetic-immune layer mid-flight: homing clears, the shot flies straight on', () => {
    const w = arena(
      (raw) =>
        raw.towers!.push(
          gun('gun', (t) =>
            Object.assign(proj(t.base.behaviors![0]).projectile, {
              homing: true,
              speed: 120,
              lifetime: 4,
            }),
          ),
        ),
      { behaviors: new BehaviorRegistry().register(once) },
    );
    placeAt(w, 'gun', 100, 520);
    const cage = spawn(w, 'cage', 600); // cage → plated (kinetic-immune)
    w.tick();
    const p = internals(w).projectiles;
    expect(p.homing[0]).toBe(cage);
    // move the shot off-axis so steering would be visible, then pop the cage with blast
    p.dirX[0] = 0.6;
    p.dirY[0] = 0.8;
    const blast = DamageSpecSchema.parse({ amount: 1, type: 'blast' } satisfies DamageSpecInput);
    internals(w).hit(slot(w, cage), blast, 1, -1);
    w.tick();
    expect(w.content.units[w.units.type[slot(w, cage)]!]!.def.id).toBe('plated');
    expect(p.homing[0]).toBe(-1);
    expect([p.dirX[0], p.dirY[0]]).toEqual([0.6, 0.8]); // no steering toward the cage
  });
});

describe('G1 F4 carry-over: the hit ring counts the largest buffed pierce', () => {
  it('(largest spec pierce + Σ pierce adds) × Π pierce muls feeds the ring size', () => {
    const amp = testTower(
      'amp',
      [
        {
          kind: 'aura',
          id: 'field',
          selector: { scope: 'global' },
          buff: { stackKey: 'pierce-amp', mul: { pierce: 4 }, add: { pierce: 2 } },
        },
      ],
      { category: 'support' },
    );
    const plain = p2Arena([]);
    const w = p2Arena([amp]);
    let max = 1;
    for (const s of w.content.projectileSpecs) max = Math.max(max, s.pierce);
    expect(w.content.variants.pierceBound).toBe((max + 2) * 4);
    expect(plain.content.variants.pierceBound).toBe(max);
    // the leaf fan-out here is 4 (quad): the ring grows with the bound, up to HIT_LIST_MAX
    expect(w.content.hitListCap).toBe(Math.min(256, (max + 2) * 4 * 4));
    expect(w.content.hitListCap).toBeGreaterThan(plain.content.hitListCap - 1);
  });
});

describe('runtime specs are interned at compile time (G1 note)', () => {
  it('pathMods / addBehavior variants: every spec they can fire is interned', () => {
    const w = p2Arena(exampleTowersP2);
    for (const v of w.content.variants.towers.values())
      for (const row of v.table)
        for (const l of row ?? [])
          for (const b of l.behaviors)
            if (b.kind === 'projectile') expect(w.content.specIndex.has(b.projectile)).toBe(true);
  });

  it('hero level loadouts (cumulative patches) are resolved and their specs interned', () => {
    const c = loadContent(
      {
        ...copy(exampleContentP2),
        heroes: [
          {
            id: 'vega-test',
            name: 'Vega',
            flavor: 'Test.',
            cost: 500,
            footprint: 20,
            visualKey: 'h',
            base: {
              range: 150,
              targets: 'both',
              behaviors: [
                {
                  kind: 'projectile',
                  id: 'main',
                  interval: 0.5,
                  projectile: {
                    speed: 800,
                    damage: { amount: 1, type: 'energy' },
                    pierce: 1,
                    lifetime: 0.5,
                    visualKey: 'p',
                  },
                },
              ],
            },
            levels: [
              {
                xp: 100,
                description: 'Faster shots.',
                patch: { set: { 'behaviors.main.projectile.speed': 1200 } },
              },
            ],
          },
        ],
      },
      { partial: true },
    );
    const w = createWorld({ content: c, mapId: 'example-outpost', difficultyId: 'medium' }, 1);
    const levels = w.content.variants.heroLevels.get('vega-test')!;
    expect(levels.length).toBe(2);
    const lvl2 = proj(levels[1]!.behaviors[0]).projectile;
    expect(lvl2.speed).toBe(1200);
    expect(w.content.specIndex.has(lvl2)).toBe(true);
    expect((c.heroes[0] as HeroDef).base).toBeDefined();
  });
});

describe('P2-01 example bundle', () => {
  it('validates, and every legal tier combination of every example resolves', () => {
    expect(validateAll(exampleContentP2, { partial: true }).errors).toEqual([]);
    const w = p2Arena(exampleTowersP2);
    for (const t of exampleTowersP2) {
      const v = w.content.variants.towers.get(t.id)!;
      for (let a = 0; a <= 4; a++)
        for (let b = 0; b <= 4; b++) expect(v.table[a * 5 + b] !== null).toBe(isLegalTiers([a, b]));
    }
  });

  it('every example tower fights at every max tier pair without throwing', () => {
    for (const t of exampleTowersP2) {
      for (const [pa, pb] of [
        [4, 2],
        [2, 4],
      ] as const) {
        const w = p2Arena(exampleTowersP2);
        const id = placeAt(w, t.id, 300, 520);
        for (let i = 0; i < pa; i++) exec(w, { type: 'upgradeTower', towerId: id, path: 0 });
        for (let i = 0; i < pb; i++) exec(w, { type: 'upgradeTower', towerId: id, path: 1 });
        expect(w.getTower(id)!.state.tiers).toEqual([pa, pb]);
        for (let i = 0; i < 8; i++) spawn(w, i % 2 ? 'striker' : 'tank', 240 + i * 15);
        spawn(w, 'boss', 300);
        roundPhase(w);
        for (const ab of w.getTower(id)!.loadout.abilities) {
          const point = ab.targeting === 'point' ? { x: 300, y: 450 } : {};
          expect(exec(w, { type: 'useAbility', towerId: id, abilityId: ab.id, ...point }).ok).toBe(
            true,
          );
        }
        run(w, 3 * TICK_RATE);
      }
    }
    expect(P2_UNITS.length).toBe(3);
  });
});
