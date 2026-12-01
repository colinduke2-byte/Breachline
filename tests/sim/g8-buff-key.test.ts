/**
 * G8 F5: `World.buffKeyOf` (the UI's per-frame "did the selected tower's buffs change?" key).
 * Property over random standard boards: two towers' keys are equal exactly when their
 * breakdowns are equal (source, kind, buff content, whole seconds left). Plus the cases the old
 * UI key missed (same source id, different buff), timed seconds, purity and no allocation.
 */
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { loadContent } from '@data/validate';
import type { BuffBreakdownEntry } from '@sim/buffs';
import { createWorld, type World } from '@sim/world';
import { EXTRA_UNITS, RANGE_MAP, placeAt } from './combat-helpers';
import { copy, exec, run } from './helpers';
import { placeHero } from './p3-02-helpers';

const RESEARCH = standardContent.research!.map((r) => r.id);
const TOWERS = standardContent.towers!.map((t) => t.id);

function sw(seed = 1, research: string[] = RESEARCH): World {
  const raw = copy(standardContent);
  raw.units!.push(...copy(EXTRA_UNITS.filter((u) => u.id === 'boss' || u.id === 'dummy')));
  raw.maps!.push(copy(RANGE_MAP));
  return createWorld(
    {
      content: loadContent(raw, { partial: true }),
      mapId: 'range',
      difficultyId: 'medium',
      rules: { infiniteCash: true },
      research,
    },
    seed,
  );
}

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** A busy random board: random towers with random upgrades, a levelled hero, research. */
function board(seed: number): World {
  const w = sw(seed, seed % 3 === 0 ? [] : RESEARCH);
  const rnd = lcg(seed * 7919 + 1);
  const free: { x: number; y: number }[] = [];
  for (const y of [250, 320, 390, 520, 590, 660, 730])
    for (let x = 60; x <= 1220; x += 64) free.push({ x, y });
  const take = () => free.splice(Math.floor(rnd() * free.length), 1)[0]!;
  const c = take();
  const h = placeHero(w, seed % 2 === 0 ? 'commander-rook' : 'juno', c.x, c.y);
  for (let i = 0; i < 1 + Math.floor(rnd() * 8); i++) exec(w, { type: 'buyHeroXp', towerId: h });
  for (let i = 0; i < 18; i++) {
    const p = take();
    let id: number;
    try {
      id = placeAt(w, TOWERS[Math.floor(rnd() * TOWERS.length)]!, p.x, p.y);
    } catch {
      continue;
    }
    for (let u = Math.floor(rnd() * 7); u > 0; u--)
      exec(w, { type: 'upgradeTower', towerId: id, path: Math.floor(rnd() * 3) as 0 | 1 | 2 });
  }
  w.tick();
  return w;
}

/** The breakdown as the key promises to see it. */
const canon = (es: BuffBreakdownEntry[]): string =>
  JSON.stringify(
    es.map((e) => [
      e.sourceId,
      e.kind,
      e.buff.stackKey,
      e.buff.priority,
      e.buff.add,
      e.buff.mul,
      e.buff.grantCamo,
      !!e.buff.pathMods,
      e.kind === 'timed' ? Math.ceil(e.remaining) : -1,
    ]),
  );

describe('World.buffKeyOf (G8 F5)', () => {
  it('equal keys exactly for equal breakdowns (property over random standard boards)', () => {
    const byCanon = new Map<string, number>();
    const byKey = new Map<number, string>();
    for (let seed = 1; seed <= 12; seed++) {
      const w = board(seed);
      for (const t of w.towerList()) {
        const c = canon(w.buffBreakdown(t.state.id));
        const k = w.buffKeyOf(t.state.id);
        if (byCanon.has(c)) expect(byCanon.get(c)).toBe(k);
        else byCanon.set(c, k);
        if (byKey.has(k)) expect(byKey.get(k)).toBe(c);
        else byKey.set(k, c);
      }
    }
    expect(byCanon.size).toBeGreaterThan(15); // the boards produce many distinct breakdowns
  });

  it('changes when the same source swaps to a different buff (upgrade), and with the source', () => {
    const w = sw(1, []);
    const r1 = placeAt(w, 'radar', 400, 350);
    const gun = placeAt(w, 'pulse-turret', 480, 350);
    w.tick();
    const k0 = w.buffKeyOf(gun);
    exec(w, { type: 'upgradeTower', towerId: r1, path: 1 });
    w.tick();
    const k1 = w.buffKeyOf(gun);
    expect(w.buffBreakdown(gun).map((e) => e.sourceId)).toContain(r1);
    expect(k1).not.toBe(k0);
    // a second Radar's identical buff loses the contest: nothing applied changes
    const r2 = placeAt(w, 'radar', 560, 350);
    exec(w, { type: 'upgradeTower', towerId: r2, path: 1 });
    w.tick();
    expect(w.buffKeyOf(gun)).toBe(k1);
    // sell the first: the same buff now comes from r2 → a different key
    exec(w, { type: 'sellTower', towerId: r1 });
    w.tick();
    expect(w.buffBreakdown(gun).map((e) => e.sourceId)).toContain(r2);
    expect(w.buffKeyOf(gun)).not.toBe(k1);
    expect(w.buffKeyOf(9999)).toBe(0);
  });

  it('timed buffs: the key changes once per whole second left, and when they end', () => {
    const w = sw(1, []);
    const juno = placeHero(w, 'juno', 400, 350);
    const gun = placeAt(w, 'pulse-turret', 480, 350);
    while (w.getTower(juno)!.state.hero!.level < 3) exec(w, { type: 'buyHeroXp', towerId: juno });
    w.tick();
    const base = w.buffKeyOf(gun);
    exec(w, { type: 'useAbility', towerId: juno, abilityId: 'overclock', x: 486, y: 352 });
    exec(w, { type: 'startRound' });
    let changes = 0;
    let last = w.buffKeyOf(gun);
    expect(last).not.toBe(base);
    for (let i = 0; i < 60 * 4; i++) {
      w.tick();
      const k = w.buffKeyOf(gun);
      if (k !== last) changes++;
      last = k;
    }
    expect(changes).toBe(4);
    run(w, 60 * 30);
    expect(w.buffBreakdown(gun).some((e) => e.kind === 'timed')).toBe(false);
  });

  it('is pure (snapshot identical)', () => {
    const w = board(5);
    const before = JSON.stringify(w.snapshot());
    for (const t of w.towerList()) w.buffKeyOf(t.state.id);
    expect(JSON.stringify(w.snapshot())).toBe(before);
  });
});
