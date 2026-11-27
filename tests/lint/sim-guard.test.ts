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

  it.each(['sin', 'cos', 'tan', 'atan2', 'asin', 'acos', 'exp', 'log', 'pow', 'hypot'])(
    'forbids Math.%s in src/sim',
    async (fn) => {
      const ids = await ruleIds(`export const v = Math.${fn}(1, 2);\n`);
      expect(ids).toContain('no-restricted-properties');
      const [result] = await eslint.lintText(`export const v = Math.${fn}(1, 2);\n`, {
        filePath: 'src/sim/__guard_fixture__.ts',
      });
      expect(result?.messages[0]?.message).toMatch(/bit-exact|trig/);
    },
  );

  it('allows the exact Math functions', async () => {
    expect(
      await ruleIds(
        `export const v = Math.sqrt(4) + Math.floor(1.5) + Math.abs(-1) + Math.min(1, 2) + Math.imul(2, 3);\n`,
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

  it('does not ban Math trig in src/data (sim-only rule)', async () => {
    expect(await ruleIds(`export const s = Math.sin(1);\n`, data)).toEqual([]);
  });
});
