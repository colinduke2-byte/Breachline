import { describe, expect, it } from 'vitest';
import {
  resolveTowerLayers,
  towerBaseKey,
  towerHeadKey,
  towerModKeys,
} from '../../src/game/input/placement';
import { manifest } from '../../src/game/assets/entries';
import { standardContent } from '../../src/data/standard';
import { existsSync } from 'node:fs';

const VK = 'tower-pulse';
const paths = [
  { tiers: [{}, {}, { visualKey: 'tower-pulse-a3' }, { visualKey: 'tower-pulse-a4' }] },
  { tiers: [{}, {}, { visualKey: 'tower-pulse-b3' }, { visualKey: 'tower-pulse-b4' }] },
];
const all = (): boolean => true;
const T = (a: number, b: number): [number, number] => [a, b];

describe('P5-54 key selection for every legal tier combo', () => {
  it('0/0 is the plain tower with no overlays', () => {
    expect(resolveTowerLayers(VK, paths, T(0, 0), all)).toEqual({
      base: VK,
      head: 'tower-pulse-head',
      mods: [],
    });
  });

  it('T1 and T2 add overlays on the plain head', () => {
    expect(towerModKeys(VK, T(1, 0))).toEqual(['tower-pulse-mod-a1']);
    expect(towerModKeys(VK, T(2, 0))).toEqual(['tower-pulse-mod-a1', 'tower-pulse-mod-a2']);
    expect(towerModKeys(VK, T(0, 1))).toEqual(['tower-pulse-mod-b1']);
    expect(towerModKeys(VK, T(0, 2))).toEqual(['tower-pulse-mod-b1', 'tower-pulse-mod-b2']);
    expect(towerModKeys(VK, T(2, 2))).toEqual([
      'tower-pulse-mod-a1',
      'tower-pulse-mod-a2',
      'tower-pulse-mod-b1',
      'tower-pulse-mod-b2',
    ]);
    expect(towerHeadKey(VK, paths, T(2, 0))).toBe('tower-pulse-head');
  });

  it("T3/T4 swap the head and drop that path's own overlays", () => {
    expect(resolveTowerLayers(VK, paths, T(3, 0), all)).toMatchObject({
      head: 'tower-pulse-a3',
      mods: [],
    });
    expect(resolveTowerLayers(VK, paths, T(4, 0), all)).toMatchObject({
      head: 'tower-pulse-a4',
      mods: [],
    });
    expect(resolveTowerLayers(VK, paths, T(0, 3), all)).toMatchObject({
      head: 'tower-pulse-b3',
      mods: [],
    });
    expect(resolveTowerLayers(VK, paths, T(0, 4), all)).toMatchObject({ head: 'tower-pulse-b4' });
  });

  it('4/2 keeps the A4 head plus B1+B2; 2/4 keeps the B4 head plus A1+A2', () => {
    expect(resolveTowerLayers(VK, paths, T(4, 2), all)).toEqual({
      base: 'tower-pulse-base-t2',
      head: 'tower-pulse-a4',
      mods: ['tower-pulse-mod-b1', 'tower-pulse-mod-b2'],
    });
    expect(resolveTowerLayers(VK, paths, T(2, 4), all)).toEqual({
      base: 'tower-pulse-base-t2',
      head: 'tower-pulse-b4',
      mods: ['tower-pulse-mod-a1', 'tower-pulse-mod-a2'],
    });
  });

  it('plated base appears at total tiers >= 4 only', () => {
    const plated = [T(2, 2), T(3, 1), T(4, 0), T(0, 4), T(4, 2), T(2, 4), T(3, 2)];
    const plain = [T(0, 0), T(1, 0), T(2, 0), T(3, 0), T(1, 2), T(0, 3), T(2, 1)];
    for (const t of plated) expect(towerBaseKey(VK, t)).toBe('tower-pulse-base-t2');
    for (const t of plain) expect(towerBaseKey(VK, t)).toBe(VK);
  });

  it('never needs more than 4 overlay sprites', () => {
    for (let a = 0; a <= 4; a++)
      for (let b = 0; b <= 4; b++) {
        if (Math.min(a, b) > 2 || (a > 2 && b > 2)) continue;
        expect(towerModKeys(VK, T(a, b)).length).toBeLessThanOrEqual(4);
      }
  });

  it('every legal combo (one path at most T4, the other capped at T2) has its own look', () => {
    const seen = new Map<string, string>();
    for (let a = 0; a <= 4; a++)
      for (let b = 0; b <= 4; b++) {
        if (Math.min(a, b) > 2) continue;
        const l = resolveTowerLayers(VK, paths, T(a, b), all);
        const sig = `${l.base}|${l.head}|${l.mods.join(',')}`;
        const prev = seen.get(sig);
        // 3/0 vs 3/1 etc. differ by overlay or plating; T3 vs T4 differ by head
        expect(prev, `${a}/${b} looks like ${prev}`).toBeUndefined();
        seen.set(sig, `${a}/${b}`);
      }
  });
});

describe('P5-54 missing art falls back silently', () => {
  it('skips missing overlays, falls back to plain base and head', () => {
    const none = (): boolean => false;
    expect(resolveTowerLayers(VK, paths, T(2, 2), none)).toEqual({
      base: VK,
      head: 'tower-pulse-head',
      mods: [],
    });
    expect(resolveTowerLayers(VK, paths, T(4, 2), none).head).toBe('tower-pulse-head');
  });

  it('keeps the overlays that do exist', () => {
    const only = (k: string): boolean => k === 'tower-pulse-mod-b2';
    expect(resolveTowerLayers(VK, paths, T(2, 2), only).mods).toEqual(['tower-pulse-mod-b2']);
  });

  it('a tower with no mod art at all still resolves (new towers before their art lands)', () => {
    const l = resolveTowerLayers('tower-future', [], T(2, 1), (k) => k === 'tower-future');
    expect(l).toEqual({ base: 'tower-future', head: 'tower-future-head', mods: [] });
  });
});

describe('P5-54 art for the five towers', () => {
  const ids = ['pulse', 'scatter', 'sniper', 'missile', 'cryo'];
  it('has 4 mods and a plated base per tower, registered and on disk', () => {
    const keys = new Map(manifest.map((m) => [m.key, m.path]));
    for (const id of ids) {
      for (const k of ['mod-a1', 'mod-a2', 'mod-b1', 'mod-b2', 'base-t2']) {
        const path = keys.get(`tower-${id}-${k}`);
        expect(path, `tower-${id}-${k}`).toBeDefined();
        expect(existsSync(path as string)).toBe(true);
      }
    }
  });

  it('standard towers resolve a distinct layer set for each of the 9 sheet combos', () => {
    const exists = (k: string): boolean => manifest.some((m) => m.key === k);
    for (const id of ids) {
      const def = (standardContent.towers ?? []).find((t) => t.visualKey === `tower-${id}`);
      expect(def, id).toBeDefined();
      const combos: [number, number][] = [
        T(0, 0),
        T(1, 0),
        T(2, 0),
        T(3, 0),
        T(4, 0),
        T(0, 1),
        T(0, 2),
        T(4, 2),
        T(2, 4),
      ];
      const sigs = new Set(
        combos.map((c) => {
          const l = resolveTowerLayers(def!.visualKey, def!.paths, c, exists);
          return `${l.base}|${l.head}|${l.mods.join(',')}`;
        }),
      );
      expect(sigs.size).toBe(combos.length);
    }
  });
});

describe('P5-54 helpers extend to a third path', () => {
  it('emits c1/c2 overlays and counts all paths for plating', () => {
    expect(towerModKeys(VK, [0, 0, 2])).toEqual(['tower-pulse-mod-c1', 'tower-pulse-mod-c2']);
    expect(towerBaseKey(VK, [1, 1, 2])).toBe('tower-pulse-base-t2');
  });
});
