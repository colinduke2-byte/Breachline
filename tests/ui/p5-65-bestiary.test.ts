import { describe, expect, it } from 'vitest';
import { standardContent } from '../../src/data/standard';
import { UnitDefSchema, type UnitDef } from '../../src/data/schemas';
import { computeRbe } from '../../src/data/rbe';
import { MIN_TOUCH_TARGET } from '../../src/game/layout';
import { manifest } from '../../src/game/assets/entries';
import { BESTIARY_PAGE_SIZE, BESTIARY_UI } from '../../src/game/ui/bestiary/config';
import {
  UNKNOWN_NAME,
  paginate,
  seenSummary,
  speedLabel,
  towerEntries,
  unitEntries,
  unitTraits,
  type TowerLikeFull,
} from '../../src/game/ui/bestiary/view';

const units: UnitDef[] = (standardContent.units ?? []).map((u) => UnitDefSchema.parse(u));
const towers = (standardContent.towers ?? []) as unknown as TowerLikeFull[];
const keys = new Set(manifest.map((m) => m.key));
const byId = (id: string) => units.find((u) => u.id === id)!;

describe('unit entries', () => {
  it('lists every unit, wave-5 ones included, each with a sprite in the art manifest', () => {
    const all = unitEntries(units, new Set());
    expect(all).toHaveLength(units.length);
    for (const id of ['aegis', 'phantom', 'mender', 'burrower', 'hive-queen'])
      expect(all.map((e) => e.id)).toContain(id);
    for (const e of all) expect(keys.has(e.spriteKey)).toBe(true);
  });

  it('unseen units are silhouettes: no name, no stats, no child names', () => {
    for (const e of unitEntries(units, new Set())) {
      expect(e.seen).toBe(false);
      expect(e.name).toBe(UNKNOWN_NAME);
      expect(e.layers).toBe(0);
      expect(e.immunities).toEqual([]);
      expect(e.children).toEqual([]);
      expect(e.traits).toEqual([]);
    }
  });

  it('a seen unit shows its layers (RBE), speed, immunities and children from the data', () => {
    const rbe = computeRbe(units);
    const all = unitEntries(units, new Set(units.map((u) => u.id)));
    for (const e of all) {
      const u = byId(e.id);
      expect(e.name).toBe(u.name);
      expect(e.layers).toBe(rbe.get(u.id));
      expect(e.speed).toBe(u.speed);
      expect(e.hp).toBe(u.hp);
      expect(e.immunities).toHaveLength(u.immunities.length);
      expect(e.children).toHaveLength(u.children.length);
    }
    const withKids = all.find((e) => e.children.length > 0)!;
    expect(withKids.children[0]).toMatch(/^\d+ x /);
  });

  it('a child that has not been met is shown as ???', () => {
    const parent = units.find((u) => u.children.length > 0)!;
    const e = unitEntries(units, new Set([parent.id])).find((x) => x.id === parent.id)!;
    expect(e.children[0]).toContain(UNKNOWN_NAME);
    const all = unitEntries(units, new Set(units.map((u) => u.id))).find(
      (x) => x.id === parent.id,
    )!;
    expect(all.children[0]).not.toContain(UNKNOWN_NAME);
  });

  it('traits come from the def: shield, phase, heal, spawner, boss', () => {
    expect(unitTraits(byId('aegis')).join(' ')).toMatch(/shield/i);
    expect(unitTraits(byId('phantom')).join(' ')).toMatch(/phase/i);
    expect(unitTraits(byId('burrower')).join(' ')).toMatch(/burrow/i);
    expect(unitTraits(byId('mender')).join(' ')).toMatch(/heals/i);
    expect(unitTraits(byId('hive-queen')).join(' ')).toMatch(/spawns/i);
    expect(unitTraits(byId('hive-queen'))).toContain('Boss');
    expect(unitTraits(byId('spark'))).toEqual([]);
  });

  it('seenSummary counts', () => {
    const e = unitEntries(units, new Set(['spark', 'drone']));
    expect(seenSummary(e)).toBe(`Met 2 of ${units.length}`);
  });

  it('speedLabel words', () => {
    expect(speedLabel(0.6)).toBe('Slow (0.6x)');
    expect(speedLabel(1)).toBe('Normal (1x)');
    expect(speedLabel(1.5)).toBe('Fast (1.5x)');
    expect(speedLabel(2.4)).toBe('Very fast (2.4x)');
  });
});

describe('tower entries', () => {
  it('lists every tower, wave-5 ones included, with role, cost and both paths of four tiers', () => {
    const all = towerEntries(towers);
    expect(all).toHaveLength(towers.length);
    for (const id of ['gravity-well', 'radar', 'inferno'])
      expect(all.map((t) => t.id)).toContain(id);
    for (const t of all) {
      expect(keys.has(t.iconKey)).toBe(true);
      expect(t.role).toMatch(/tower$/);
      expect(t.paths.length).toBeGreaterThanOrEqual(2); // P6-13: paths v2 add path C
      for (const p of t.paths) {
        expect(p.name.length).toBeGreaterThan(0);
        expect(p.tiers.length).toBeGreaterThanOrEqual(4);
      }
    }
    const pulse = all.find((t) => t.id === 'pulse-turret')!;
    expect(pulse.cost).toBe(towers.find((t) => t.id === 'pulse-turret')!.cost);
    expect(all.find((t) => t.id === 'ore-extractor')!.role).toBe('Economy tower');
  });
});

describe('paginate', () => {
  const xs = Array.from({ length: 65 }, (_, i) => i);
  it('splits and clamps', () => {
    expect(paginate(xs, 0, 30)).toMatchObject({ page: 0, pages: 3 });
    expect(paginate(xs, 2, 30).items).toHaveLength(5);
    expect(paginate(xs, 9, 30).page).toBe(2);
    expect(paginate(xs, -4, 30).page).toBe(0);
    expect(paginate([], 0, 30)).toEqual({ items: [], page: 0, pages: 1 });
  });
});

describe('layout', () => {
  it('the grid holds a full page and every button meets the touch minimum', () => {
    const g = BESTIARY_UI.grid;
    const rows = Math.floor((g.h - g.pad) / (g.tile + g.gap));
    expect(g.cols * rows).toBeGreaterThanOrEqual(BESTIARY_PAGE_SIZE);
    expect(g.tile).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    for (const b of [BESTIARY_UI.tabs, BESTIARY_UI.pager, BESTIARY_UI.back]) {
      expect(b.w).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
      expect(b.h).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    }
    expect(g.x + g.w).toBeLessThanOrEqual(BESTIARY_UI.detail.x);
    expect(BESTIARY_UI.detail.x + BESTIARY_UI.detail.w).toBeLessThanOrEqual(1600);
    expect(BESTIARY_UI.back.y + BESTIARY_UI.back.h).toBeLessThanOrEqual(900);
  });
});
