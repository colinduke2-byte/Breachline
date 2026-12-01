/**
 * P7-50 FX spec contract: the TOWER_FX table validates, every tower and every T3–T5 head key
 * resolves to a full entry, patches merge field by field, the schema rejects bad rows, and the
 * per-world cache follows upgrades.
 */
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { createWorld } from '@sim/world';
import { internals } from '@sim/testing';
import { buildMatchContent } from '@game/matchContent';
import { manifestKeys } from '@game/assets/manifest';
import {
  FX_FRAMES,
  FxEntrySchema,
  TowerFxDefSchema,
  TowerFxTableSchema,
  type FxEntry,
} from '@game/render/fx/fxSpec';
import { DAMAGE_IMPACT, DEFAULT_FX, MAP_DUST, TOWER_FX } from '@game/render/fx/towerFx';
import {
  applyFxPatch,
  defaultFxFor,
  fxForWorld,
  fxHeadKey,
  resolvedFxKey,
  resolveTowerFx,
} from '@game/render/fx/resolveFx';
import { tierHeadArtKey } from '@game/input/placement';

const LETTERS = ['a', 'b', 'c'];
const towers = standardContent.towers ?? [];
const maps = standardContent.maps ?? [];

describe('P7-50 TOWER_FX table', () => {
  it('validates against the schema (it is also parsed at load)', () => {
    expect(() => TowerFxTableSchema.parse(TOWER_FX)).not.toThrow();
    expect(() => FxEntrySchema.parse(DEFAULT_FX)).not.toThrow();
  });

  it('has a row for every tower in the content, and no row for an unknown tower', () => {
    const ids = towers.map((t) => t.id).sort();
    expect(Object.keys(TOWER_FX).sort()).toEqual(ids);
  });

  it('every tower and every T3-T5 head key resolves to a full, valid entry', () => {
    let checked = 0;
    for (const t of towers) {
      expect(FxEntrySchema.safeParse(resolveTowerFx(t.id, [0, 0, 0])).success).toBe(true);
      t.paths.forEach((path, p) => {
        for (let tier = 3; tier <= path.tiers.length; tier++) {
          const tiers = [0, 0, 0];
          tiers[p] = tier;
          const head = fxHeadKey(tiers);
          expect(head).toBe(`${LETTERS[p]}${tier}`);
          // the art head key of this tier exists in the data (same convention as the FX key)
          expect(tierHeadArtKey(t.visualKey, p, tier)).toMatch(new RegExp(`-${head}$`));
          const fx = resolveTowerFx(t.id, tiers);
          const ok = FxEntrySchema.safeParse(fx);
          expect(ok.success, `${t.id} ${head}`).toBe(true);
          checked++;
        }
      });
    }
    expect(checked).toBeGreaterThanOrEqual(12 * 6);
  });

  it('every T5 has its own look (a patch on its own path at T3 or above)', () => {
    for (const t of towers) {
      t.paths.forEach((path, p) => {
        if (path.tiers.length < 5) return;
        const tiers = [0, 0, 0];
        tiers[p] = 5;
        const key = resolvedFxKey(t.id, tiers);
        // radar / ore paths may fall back to base on purpose; attack towers must not
        if (['radar', 'ore-extractor', 'gravity-well'].includes(t.id)) return;
        expect(key, `${t.id} path ${LETTERS[p]}`).not.toBeNull();
      });
    }
  });

  it('every sprite key is an fx: frame or a texture in the manifest', () => {
    const known = new Set(manifestKeys);
    const check = (k: string): void => {
      if (k.startsWith('fx:')) expect(FX_FRAMES).toContain(k.slice(3));
      else expect(known.has(k), k).toBe(true);
    };
    for (const def of Object.values(TOWER_FX)) {
      const entries = [def.base, ...Object.values(def.tiers ?? {})];
      for (const e of entries) {
        if (e.muzzle?.sprite) check(e.muzzle.sprite);
        for (const v of Object.values(e.projectile?.sprites ?? {})) check(v);
      }
    }
  });

  it('every map has a placement dust colour', () => {
    for (const m of maps) expect(MAP_DUST[m.id], m.id).toBeTypeOf('number');
  });
});

describe('P7-50 resolution', () => {
  it('head key: the highest path (ties to the earlier path); null at 0-0-0', () => {
    expect(fxHeadKey([0, 0, 0])).toBeNull();
    expect(fxHeadKey([5, 2, 0])).toBe('a5');
    expect(fxHeadKey([2, 0, 4])).toBe('c4');
    expect(fxHeadKey([0, 2, 1])).toBe('b2');
    expect(fxHeadKey([2, 2])).toBe('a2');
    expect(fxHeadKey([7, 0, 0])).toBe('a5');
  });

  it('walks the tier down the head path to the nearest patch, else base', () => {
    // P7-60: the per-tower cards fill every T3-T5, so the walk is checked on whatever gap is left
    // (a tier with no patch uses the nearest lower patch on its path), plus the T1/T2 -> base case.
    for (const [type, def] of Object.entries(TOWER_FX)) {
      for (const letter of LETTERS) {
        for (const tier of [2, 3, 4, 5]) {
          const key = `${letter}${tier}` as keyof typeof def.tiers;
          if (def.tiers?.[key]) continue;
          const lower = `${letter}${tier - 1}` as keyof typeof def.tiers;
          const idx = LETTERS.indexOf(letter);
          const at = (n: number) => [0, 0, 0].map((_, i) => (i === idx ? n : 0));
          if (tier > 1 && def.tiers?.[lower]) {
            expect(resolvedFxKey(type, at(tier))).toBe(lower);
          }
        }
      }
    }
    expect(resolvedFxKey('pulse-turret', [5, 0, 0])).toBe('a5');
    expect(resolvedFxKey('cryo-emitter', [1, 0, 0])).toBeNull();
    expect(resolveTowerFx('cryo-emitter', [1, 1, 0])).toBe(TOWER_FX['cryo-emitter']!.base);
  });

  it('a patch overrides only its fields; trail null removes a trail', () => {
    const base = TOWER_FX['pulse-turret']!.base;
    const a5 = resolveTowerFx('pulse-turret', [5, 0, 0]);
    expect(a5.muzzle.ms).toBe(base.muzzle.ms); // untouched field kept
    expect(a5.muzzle.color).toBe(0xffd54a); // patched field
    expect(a5.beam).toBe(base.beam); // untouched block shared
    const noTrail = applyFxPatch(base, { projectile: { trail: null } });
    expect(noTrail.projectile.trail).toBeNull();
    expect(noTrail.projectile.scale).toBe(base.projectile.scale);
    expect(applyFxPatch(base, undefined)).toBe(base);
  });

  it('memoises per (type, key) and returns the fallback for unknown types', () => {
    expect(resolveTowerFx('pulse-turret', [3, 0, 0])).toBe(
      resolveTowerFx('pulse-turret', [3, 2, 0]),
    );
    const fb: FxEntry = { ...DEFAULT_FX, lights: { intensity: 0 } };
    expect(resolveTowerFx('no-such-tower', [5, 0, 0], fb)).toBe(fb);
    expect(resolveTowerFx('no-such-tower', [0, 0, 0])).toBe(DEFAULT_FX);
  });

  it('defaults by damage type and accent for spec-less towers', () => {
    expect(defaultFxFor(null, null)).toBe(DEFAULT_FX);
    for (const [dt, kind] of Object.entries(DAMAGE_IMPACT)) {
      const f = defaultFxFor(dt, 0x123456);
      expect(f.impact.kind).toBe(kind);
      expect(f.impact.color).toBe(0x123456);
      expect(f.beam.edge).toBe(0x123456);
      expect(FxEntrySchema.safeParse(f).success).toBe(true);
    }
  });
});

describe('P7-50 schema rejects bad rows', () => {
  const base = TOWER_FX['pulse-turret']!.base;
  const bad = (row: unknown): boolean => !TowerFxDefSchema.safeParse(row).success;
  it('unknown fx frame, impact kind, tier key or field; out-of-range numbers', () => {
    expect(bad({ base: { ...base, muzzle: { ...base.muzzle, sprite: 'fx:nope' } } })).toBe(true);
    expect(bad({ base: { ...base, impact: { ...base.impact, kind: 'boom' } } })).toBe(true);
    expect(bad({ base, tiers: { d3: {} } })).toBe(true);
    expect(bad({ base, tiers: { a3: { muzzle: { colour: 1 } } } })).toBe(true);
    expect(bad({ base: { ...base, extra: 1 } })).toBe(true);
    expect(bad({ base: { ...base, muzzle: { ...base.muzzle, color: 0x1000000 } } })).toBe(true);
    expect(bad({ base: { ...base, lights: { intensity: -1 } } })).toBe(true);
    expect(bad({ base, tiers: { a3: { muzzle: { scale: 1.2 } } } })).toBe(false);
  });
});

describe('P7-50 per-world cache', () => {
  const content = buildMatchContent(standardContent, { finalRound: 'authored' });
  it('follows upgrades and keeps a sold tower’s look; heroes get an accent default', () => {
    const w = createWorld({ content, mapId: 'dustfall-mine', difficultyId: 'medium' }, 1);
    internals(w).state.cash = 1e7;
    const cache = fxForWorld(w);
    expect(fxForWorld(w)).toBe(cache);
    w.enqueue({ type: 'placeTower', towerType: 'pulse-turret', x: 300, y: 265 });
    w.tick();
    const id = w.towerList().at(-1)!.state.id;
    expect(cache.forTower(id)).toBe(TOWER_FX['pulse-turret']!.base);
    for (let k = 0; k < 3; k++) w.enqueue({ type: 'upgradeTower', towerId: id, path: 0 });
    w.tick();
    expect(w.getTower(id)!.state.tiers[0]).toBe(3);
    expect(cache.forTower(id)).toBe(resolveTowerFx('pulse-turret', [3, 0, 0]));
    w.enqueue({ type: 'sellTower', towerId: id });
    w.tick();
    expect(w.getTower(id)).toBeUndefined();
    expect(cache.forTower(id)).toBe(resolveTowerFx('pulse-turret', [3, 0, 0])); // in-flight shots
    expect(cache.forTower(999999)).toBe(DEFAULT_FX);
  });
});
