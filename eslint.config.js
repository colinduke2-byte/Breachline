// @ts-check
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * SIM GUARD (CLAUDE.md golden rule 1): `src/sim/**` must stay pure and deterministic.
 * Proven by tests/lint/sim-guard.test.ts. A second guard, tsconfig.sim.json, typechecks
 * src/sim + src/data without DOM/Node types.
 */
export const SIM_GUARD_RULES = /** @type {const} */ ({
  'no-restricted-imports': [
    'error',
    {
      paths: [{ name: 'phaser', message: 'src/sim must not import Phaser (render layer only).' }],
      patterns: [
        { group: ['phaser/*'], message: 'src/sim must not import Phaser.' },
        {
          group: [
            '@game',
            '@game/*',
            '@meta',
            '@meta/*',
            '@audio',
            '@audio/*',
            '**/game/**',
            '**/meta/**',
            '**/audio/**',
          ],
          message: 'src/sim may only import from src/sim and src/data.',
        },
        {
          group: ['node:*', 'fs', 'path', 'os', 'crypto'],
          message: 'src/sim must not use Node APIs.',
        },
      ],
    },
  ],
  'no-restricted-globals': [
    'error',
    ...[
      'window',
      'document',
      'navigator',
      'location',
      'localStorage',
      'sessionStorage',
      'indexedDB',
      'performance',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'setTimeout',
      'setInterval',
      'clearTimeout',
      'clearInterval',
      'fetch',
      'crypto',
      'process',
      'globalThis',
      'self',
    ].map((name) => ({
      name,
      message: `src/sim must not use "${name}" (pure, deterministic sim).`,
    })),
    { name: 'Date', message: 'src/sim must not use Date; use world.tick.' },
  ],
  'no-restricted-properties': [
    'error',
    { object: 'Math', property: 'random', message: 'Use the seeded Rng from src/sim/rng.ts.' },
    { object: 'Date', property: 'now', message: 'Use world.tick, never wall-clock time.' },
    { object: 'performance', property: 'now', message: 'Use world.tick, never wall-clock time.' },
  ],
});

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
      'docs/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.browser },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-non-null-assertion': 'off',
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
  {
    files: ['src/sim/**/*.ts'],
    languageOptions: { globals: {} },
    rules: SIM_GUARD_RULES,
  },
  {
    files: ['tests/**/*.ts', '*.config.ts', '*.config.js', 'tools/**/*.ts'],
    languageOptions: { globals: { ...globals.node } },
    rules: { 'no-console': 'off' },
  },
  prettier,
);
