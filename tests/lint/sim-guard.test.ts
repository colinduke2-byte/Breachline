/**
 * Proves the sim lint guard (eslint.config.js → SIM_GUARD_RULES) actually fires.
 * Lints in-memory snippets as if they lived in src/sim/ (and, as a control, in src/game/).
 */
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const eslint = new ESLint({ cwd: process.cwd() });

async function ruleIds(code: string, filePath = 'src/sim/__guard_fixture__.ts'): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).map((m) => m.ruleId ?? m.message);
}

describe('sim lint guard', () => {
  it('forbids importing phaser', async () => {
    expect(await ruleIds(`import Phaser from 'phaser';\nexport const p = Phaser;\n`)).toContain(
      'no-restricted-imports',
    );
  });

  it('forbids importing the game/meta/audio layers', async () => {
    expect(
      await ruleIds(`import { GAME_WIDTH } from '@game/layout';\nexport const w = GAME_WIDTH;\n`),
    ).toContain('no-restricted-imports');
  });

  it('forbids Math.random', async () => {
    expect(await ruleIds(`export const r = Math.random();\n`)).toContain(
      'no-restricted-properties',
    );
  });

  it('forbids Date.now and Date', async () => {
    const ids = await ruleIds(`export const t = Date.now();\nexport const d = new Date();\n`);
    expect(ids).toContain('no-restricted-properties');
    expect(ids).toContain('no-restricted-globals');
  });

  it('forbids DOM globals', async () => {
    expect(await ruleIds(`export const w = window.innerWidth;\n`)).toContain(
      'no-restricted-globals',
    );
    expect(await ruleIds(`export const d = document.body;\n`)).toContain('no-restricted-globals');
  });

  it.each([
    'sin',
    'cos',
    'tan',
    'atan',
    'atan2',
    'asin',
    'acos',
    'sinh',
    'cosh',
    'tanh',
    'exp',
    'expm1',
    'log',
    'log2',
    'log10',
    'log1p',
    'pow',
    'hypot',
    'cbrt',
    'random',
  ])('forbids Math.%s in src/sim (allow-list)', async (fn) => {
    const code = `export const v = Math.${fn}(1, 2);\n`;
    expect(await ruleIds(code)).toContain('no-restricted-syntax');
    const [result] = await eslint.lintText(code, { filePath: 'src/sim/__guard_fixture__.ts' });
    expect(result?.messages.map((m) => m.message).join('\n')).toMatch(/bit-exact|seeded/);
  });

  it('forbids computed and destructured Math access', async () => {
    expect(await ruleIds(`export const v = Math['sin'](1);\n`)).toContain('no-restricted-syntax');
    expect(await ruleIds(`const { sin } = Math;\nexport const v = sin(1);\n`)).toContain(
      'no-restricted-syntax',
    );
  });

  it('forbids the ** and **= operators', async () => {
    expect(await ruleIds(`export const v = 2 ** 3;\n`)).toContain('no-restricted-syntax');
    expect(await ruleIds(`let v = 2;\nv **= 3;\nexport { v };\n`)).toContain(
      'no-restricted-syntax',
    );
  });

  it('allows the exact Math functions and PI', async () => {
    expect(
      await ruleIds(
        `export const v = Math.sqrt(4) + Math.floor(1.5) + Math.ceil(1.2) + Math.round(1.5) + Math.trunc(1.5) + Math.abs(-1) + Math.min(1, 2) + Math.max(1, 2) + Math.sign(-3) + Math.imul(2, 3) + Math.fround(1.1) + Math.clz32(8) + Math.PI;\n`,
      ),
    ).toEqual([]);
  });

  it('allows clean sim code', async () => {
    expect(await ruleIds(`export const add = (a: number, b: number): number => a + b;\n`)).toEqual(
      [],
    );
  });

  it('does not apply outside src/sim (control)', async () => {
    expect(
      await ruleIds(`export const r = Math.random();\n`, 'src/game/__guard_fixture__.ts'),
    ).toEqual([]);
  });
});

describe('data lint guard (src/data runs inside the sim)', () => {
  const data = 'src/data/__guard_fixture__.ts';

  it('forbids Math.random, Date and performance', async () => {
    expect(await ruleIds(`export const r = Math.random();\n`, data)).toContain(
      'no-restricted-properties',
    );
    expect(await ruleIds(`export const t = Date.now();\n`, data)).toContain(
      'no-restricted-properties',
    );
    expect(await ruleIds(`export const d = new Date();\n`, data)).toContain(
      'no-restricted-globals',
    );
    expect(await ruleIds(`export const p = performance.now();\n`, data)).toContain(
      'no-restricted-properties',
    );
  });

  it.each(['sin', 'atan', 'pow', 'log2', 'cbrt', 'hypot'])(
    'forbids Math.%s in src/data (same allow-list as the sim)',
    async (fn) => {
      expect(await ruleIds(`export const s = Math.${fn}(1);\n`, data)).toContain(
        'no-restricted-syntax',
      );
    },
  );

  it('forbids ** in src/data', async () => {
    expect(await ruleIds(`export const s = 2 ** 3;\n`, data)).toContain('no-restricted-syntax');
  });

  it('allows the exact Math functions in src/data', async () => {
    expect(await ruleIds(`export const s = Math.floor(Math.sqrt(2)) + Math.PI;\n`, data)).toEqual(
      [],
    );
  });
});

describe('render-layer guard (src/game, src/meta, src/audio must not reach the sim escape hatch)', () => {
  const layers = [
    'src/game/__guard_fixture__.ts',
    'src/meta/__guard_fixture__.ts',
    'src/audio/__guard_fixture__.ts',
  ];

  it.each(layers)('forbids importing @sim/testing from %s', async (file) => {
    expect(
      await ruleIds(
        `import { internals } from '@sim/testing';\nexport const i = internals;\n`,
        file,
      ),
    ).toContain('no-restricted-imports');
    expect(
      await ruleIds(
        `import { internals } from '../sim/testing';\nexport const i = internals;\n`,
        file,
      ),
    ).toContain('no-restricted-imports');
  });

  it.each(layers)('forbids importing WORLD_INTERNALS from %s', async (file) => {
    expect(
      await ruleIds(
        `import { WORLD_INTERNALS } from '@sim/world';\nexport const i = WORLD_INTERNALS;\n`,
        file,
      ),
    ).toContain('no-restricted-imports');
    expect(
      await ruleIds(`import * as W from '@sim/world';\nexport const i = W;\n`, file),
    ).toContain('no-restricted-imports');
  });

  it('still allows the normal sim API from the render layer', async () => {
    expect(
      await ruleIds(
        `import { createWorld } from '@sim/world';\nexport const c = createWorld;\n`,
        'src/game/__guard_fixture__.ts',
      ),
    ).toEqual([]);
  });

  it('does not restrict the sim or tests themselves (control)', async () => {
    expect(
      await ruleIds(
        `import { internals } from '@sim/testing';\nexport const i = internals;\n`,
        'tests/sim/__guard_fixture__.ts',
      ),
    ).toEqual([]);
  });
});
