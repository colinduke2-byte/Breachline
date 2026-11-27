import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { manifest } from '../../src/game/assets/manifest';

const root = resolve(__dirname, '../..');
const read = (p: string): string => readFileSync(resolve(root, p), 'utf8');

describe('asset manifest', () => {
  it('has unique keys', () => {
    expect(new Set(manifest.map((m) => m.key)).size).toBe(manifest.length);
  });

  describe.each(manifest.map((m) => [m.key, m] as const))('%s', (_key, m) => {
    it('file exists and is well-formed SVG with a viewBox matching width/height', () => {
      expect(existsSync(resolve(root, m.path))).toBe(true);
      const svg = read(m.path);
      expect(svg.trimStart().startsWith('<svg')).toBe(true);
      expect(svg.trimEnd().endsWith('</svg>')).toBe(true);
      const vb = /viewBox="0 0 (\d+) (\d+)"/.exec(svg);
      expect(vb).not.toBeNull();
      expect([Number(vb![1]), Number(vb![2])]).toEqual([m.width, m.height]);
      // balanced tags (self-closing aware): cheap well-formedness check without an XML dep
      const tags = svg.match(/<\/?[a-zA-Z][^>]*>/g) ?? [];
      const stack: string[] = [];
      for (const t of tags) {
        const name = /^<\/?([a-zA-Z]+)/.exec(t)![1]!;
        if (t.endsWith('/>')) continue;
        if (t.startsWith('</')) expect(stack.pop()).toBe(name);
        else stack.push(name);
      }
      expect(stack).toEqual([]);
    });

    it('has no script, event handlers or external references', () => {
      const svg = read(m.path);
      expect(svg).not.toMatch(/<script/i);
      expect(svg).not.toMatch(/\son[a-z]+\s*=/i);
      expect(svg).not.toMatch(/(href|src)\s*=\s*"(?!#)/i);
      expect(svg).not.toMatch(/url\(\s*['"]?(?!#)/i);
      expect(svg).not.toMatch(/https?:\/\/(?!www\.w3\.org\/2000\/svg)/i);
    });
  });
});

describe('visual keys in standard content', () => {
  const keys = new Set(manifest.map((m) => m.key));

  function collect(node: unknown, out: Set<string>): void {
    if (Array.isArray(node)) node.forEach((n) => collect(n, out));
    else if (node && typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) {
        if (
          (k === 'visualKey' || k === 'iconKey' || k === 'backgroundKey') &&
          typeof v === 'string'
        )
          out.add(v);
        else collect(v, out);
      }
    }
  }

  it('every visualKey / iconKey / backgroundKey has a manifest entry', () => {
    const used = new Set<string>();
    collect(standardContent, used);
    expect(used.size).toBeGreaterThan(5);
    for (const k of used) expect(keys.has(k), `missing manifest entry for "${k}"`).toBe(true);
  });

  it('every unit has pop-debris frames', () => {
    for (const u of standardContent.units ?? []) {
      expect(keys.has(`${u.visualKey}-pop-0`)).toBe(true);
      expect(keys.has(`${u.visualKey}-pop-1`)).toBe(true);
    }
  });
});

describe('dustfall background', () => {
  it('is in sync with the map JSON (regenerating changes nothing)', async () => {
    const map = JSON.parse(read('src/data/maps/dustfall-mine.json')) as {
      size: { w: number; h: number };
      lanes: { kind: string; halfWidth?: number; points: number[][] }[];
      blocked: number[][][];
    };
    const svg = read('assets/svg/maps/bg-dustfall-mine.svg');
    expect(svg).toContain(`viewBox="0 0 ${map.size.w} ${map.size.h}"`);
    const lane = map.lanes.find((l) => l.kind === 'ground')!;
    const d = `M${lane.points.map(([x, y]) => `${x} ${y}`).join(' L')}`;
    expect(svg).toContain(`d="${d}"`);
    // the visible path surface is wider than the sim lane
    const widths = [...svg.matchAll(new RegExp(`d="${d}"[^>]*stroke-width="([\\d.]+)"`, 'g'))].map(
      (m) => Number(m[1]),
    );
    expect(Math.max(...widths)).toBeGreaterThanOrEqual(2 * lane.halfWidth! + 8);
    for (const poly of map.blocked) {
      expect(svg).toContain(`points="${poly.map(([x, y]) => `${x},${y}`).join(' ')}"`);
    }
  });
});
