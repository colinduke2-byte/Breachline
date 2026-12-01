/**
 * P8-00: the read-only buff queries (`World.buffBreakdown`, `auraRecipients`, `previewBuffsAt`,
 * `previewAuraRecipients`). Properties over the STANDARD content (every content aura, both
 * aura heroes, all research): the breakdown combines to exactly the tower's `buffs`, the preview
 * at a point equals the breakdown after placing there, the recipients preview equals the real
 * recipients after placing. Plus stacking keys, research and timed entries, and purity.
 */
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { loadContent } from '@data/validate';
import { combineBuffs, neutralBuffs, type BuffBreakdownEntry } from '@sim/buffs';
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

/** Deterministic test RNG (LCG). */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Free cells off the track (y = 450) and away from the air lane. */
function cells(): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (const y of [250, 320, 390, 520, 590, 660, 730])
    for (let x = 60; x <= 1220; x += 64) out.push({ x, y });
  return out;
}

const key = (e: BuffBreakdownEntry) => ({ sourceId: e.sourceId, kind: e.kind, buff: e.buff });

/** A busy random board: every tower type with random upgrades, one hero (levelled), research. */
function board(
  seed: number,
  withHero = true,
): { w: World; rnd: () => number; free: { x: number; y: number }[] } {
  const w = sw(seed);
  const rnd = lcg(seed * 7919 + 1);
  const free = cells();
  const take = () => free.splice(Math.floor(rnd() * free.length), 1)[0]!;
  const hero = seed % 2 === 0 ? 'commander-rook' : 'juno';
  if (withHero) {
    const c = take();
    const h = placeHero(w, hero, c.x, c.y);
    for (let i = 0; i < 1 + Math.floor(rnd() * 8); i++) exec(w, { type: 'buyHeroXp', towerId: h });
  }
  for (let i = 0; i < 18; i++) {
    const type = TOWERS[Math.floor(rnd() * TOWERS.length)]!;
    const p = take();
    let id: number;
    try {
      id = placeAt(w, type, p.x, p.y);
    } catch {
      continue;
    }
    const ups = Math.floor(rnd() * 7);
    for (let u = 0; u < ups; u++)
      exec(w, { type: 'upgradeTower', towerId: id, path: Math.floor(rnd() * 3) as 0 | 1 | 2 });
  }
  w.tick();
  return { w, rnd, free };
}

describe('buffBreakdown', () => {
  it('combines to exactly each tower’s buffs (property over random standard boards)', () => {
    let auraEntries = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const { w } = board(seed);
      for (const t of w.towerList()) {
        const entries = w.buffBreakdown(t.state.id);
        auraEntries += entries.filter((e) => e.kind === 'aura').length;
        expect(combineBuffs(entries, neutralBuffs())).toEqual({ ...t.buffs });
        // one entry per stackKey (losers are left out)
        const keys = entries.map((e) => e.buff.stackKey);
        expect(new Set(keys).size).toBe(keys.length);
      }
    }
    expect(auraEntries).toBeGreaterThan(20); // the boards really exercise auras
  });

  it('auraRecipients = towers holding a winning aura entry from that source', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const { w } = board(seed);
      for (const s of w.towerList()) {
        const expected = w
          .towerList()
          .filter(
            (t) =>
              t.state.id !== s.state.id &&
              w
                .buffBreakdown(t.state.id)
                .some((e) => e.kind === 'aura' && e.sourceId === s.state.id),
          )
          .map((t) => t.state.id);
        expect(w.auraRecipients(s.state.id)).toEqual(expected);
      }
    }
  });
});

describe('previewBuffsAt / previewAuraRecipients', () => {
  it('the preview equals the breakdown after placing there and ticking (property)', () => {
    let nonEmpty = 0;
    let recipientsSeen = 0;
    for (let seed = 1; seed <= 12; seed++) {
      // odd seeds: no hero yet, so the first ghost is a hero (T0 auras: the support ghosts)
      const heroGhost = seed % 4 === 1 ? 'commander-rook' : seed % 4 === 3 ? 'juno' : null;
      const { w, rnd, free } = board(seed, heroGhost === null);
      for (let k = 0; k < 4 && free.length > 0; k++) {
        const type = k === 0 && heroGhost ? heroGhost : TOWERS[Math.floor(rnd() * TOWERS.length)]!;
        // heroes: try the cells next to the most towers first, so the ghost covers some
        if (k === 0 && heroGhost) free.sort((a, b) => Math.abs(a.x - 640) - Math.abs(b.x - 640));
        const p = free.splice(k === 0 && heroGhost ? 0 : Math.floor(rnd() * free.length), 1)[0]!;
        const preview = w.previewBuffsAt(type, p.x, p.y).map(key);
        const rec = w
          .previewAuraRecipients(type, p.x, p.y)
          .map((r) => ({ id: r.towerId, buffs: r.buffs.map(key) }));
        let id: number;
        try {
          id = type === heroGhost ? placeHero(w, type, p.x, p.y) : placeAt(w, type, p.x, p.y);
        } catch {
          continue;
        }
        w.tick();
        if (preview.length > 0) nonEmpty++;
        recipientsSeen += rec.length;
        expect(w.buffBreakdown(id).map(key)).toEqual(preview);
        const real = w.auraRecipients(id).map((rid) => ({
          id: rid,
          buffs: w
            .buffBreakdown(rid)
            .filter((e) => e.kind === 'aura' && e.sourceId === id)
            .map(key),
        }));
        expect(real).toEqual(rec);
      }
    }
    expect(nonEmpty).toBeGreaterThan(10);
    expect(recipientsSeen).toBeGreaterThan(0);
  });

  it('includes the ghost’s own self-scope auras and a hero ghost', () => {
    const w = sw(1, []);
    const gun = placeAt(w, 'pulse-turret', 480, 350);
    w.tick();
    // Juno at level 1: +1 pierce on the nearby Pulse
    const rec = w.previewAuraRecipients('juno', 400, 350);
    expect(rec.map((r) => r.towerId)).toEqual([gun]);
    expect(rec[0]!.buffs[0]!.buff.add.pierce).toBe(1);
    expect(w.previewBuffsAt('nope', 1, 1)).toEqual([]);
    expect(w.previewAuraRecipients('pulse-turret', 400, 350)).toEqual([]);
  });

  it('is pure: queries change no state (snapshot identical)', () => {
    const { w } = board(3);
    const before = JSON.stringify(w.snapshot());
    for (const t of TOWERS) {
      w.previewBuffsAt(t, 500, 300);
      w.previewAuraRecipients(t, 500, 300);
    }
    for (const t of w.towerList()) {
      w.buffBreakdown(t.state.id);
      w.auraRecipients(t.state.id);
    }
    expect(JSON.stringify(w.snapshot())).toBe(before);
  });
});

describe('stacking, research, timed', () => {
  it('two Radars with Signal Boost: one radar-signal entry, from the lower id', () => {
    const w = sw(1, []);
    const r1 = placeAt(w, 'radar', 400, 350);
    const r2 = placeAt(w, 'radar', 560, 350);
    exec(w, { type: 'upgradeTower', towerId: r1, path: 1 });
    exec(w, { type: 'upgradeTower', towerId: r2, path: 1 });
    const gun = placeAt(w, 'pulse-turret', 480, 350);
    w.tick();
    const e = w.buffBreakdown(gun).filter((x) => x.buff.stackKey === 'radar-signal');
    expect(e.map((x) => x.sourceId)).toEqual([r1]);
    expect(w.auraRecipients(r1)).toEqual([gun]);
    expect(w.auraRecipients(r2)).toEqual([]); // its only buff loses the key contest
    // a third Radar ghost would add nothing to that Pulse
    expect(w.previewAuraRecipients('radar', 480, 280)).toEqual([]);
  });

  it('research entries: source -1, kind research', () => {
    const w = sw(1, ['kinetic-1', 'kinetic-2']);
    const gun = placeAt(w, 'pulse-turret', 480, 350);
    w.tick();
    const e = w.buffBreakdown(gun);
    expect(e.map((x) => [x.sourceId, x.kind, x.buff.stackKey])).toEqual([
      [-1, 'research', 'research-kinetic-1'],
      [-1, 'research', 'research-kinetic-2'],
    ]);
    expect(w.previewBuffsAt('pulse-turret', 700, 700).map((x) => x.buff.stackKey)).toEqual([
      'research-kinetic-1',
      'research-kinetic-2',
    ]);
    expect(w.previewBuffsAt('scatter-node', 700, 700)).toEqual([]);
  });

  it('timed ability buffs: kind timed with a countdown, never in the preview', () => {
    const w = sw(1, []);
    const juno = placeHero(w, 'juno', 400, 350);
    const gun = placeAt(w, 'pulse-turret', 480, 350);
    while (w.getTower(juno)!.state.hero!.level < 3) exec(w, { type: 'buyHeroXp', towerId: juno });
    exec(w, { type: 'useAbility', towerId: juno, abilityId: 'overclock', x: 486, y: 352 });
    w.tick();
    const t0 = w.buffBreakdown(gun).find((x) => x.kind === 'timed')!;
    expect(t0.sourceId).toBe(juno);
    expect(t0.remaining).toBeGreaterThan(0);
    exec(w, { type: 'startRound' });
    run(w, 60);
    const t1 = w.buffBreakdown(gun).find((x) => x.kind === 'timed')!;
    expect(t1.remaining).toBeCloseTo(t0.remaining - 1, 1);
    expect(w.previewBuffsAt('pulse-turret', 486, 300).some((x) => x.kind === 'timed')).toBe(false);
    run(w, 60 * 30);
    expect(w.buffBreakdown(gun).some((x) => x.kind === 'timed')).toBe(false);
  });
});
