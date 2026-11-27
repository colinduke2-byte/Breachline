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
const NONDETERMINISM_BANS = [
  { object: 'Math', property: 'random', message: 'Use the seeded Rng from src/sim/rng.ts.' },
  { object: 'Date', property: 'now', message: 'Use world.tick, never wall-clock time.' },
  { object: 'performance', property: 'now', message: 'Use world.tick, never wall-clock time.' },
];

/**
 * Transcendental Math functions are not specified bit-exact across JS engines, so they would
 * break cross-engine determinism. A lookup table built with them at runtime has the same
 * problem; use literal constant tables or an arithmetic-only approximation (sim/trig.ts).
 */
const MATH_BANS = ['sin', 'cos', 'tan', 'atan2', 'asin', 'acos', 'exp', 'log', 'pow', 'hypot'].map(
  (property) => ({
    object: 'Math',
    property,
    message: `Math.${property} is not bit-exact across JS engines. Use + - * / and Math.sqrt, a literal constant table, or the arithmetic-only helpers in sim/trig.ts (and x * x instead of Math.pow / Math.hypot).`,
  }),
);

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
  'no-restricted-properties': ['error', ...NONDETERMINISM_BANS, ...MATH_BANS],
});

/** Also applied to `src/data/**`, which runs inside the sim (patch, validate, generators). */
export const DATA_GUARD_RULES = /** @type {const} */ ({
  'no-restricted-properties': ['error', ...NONDETERMINISM_BANS],
  'no-restricted-globals': [
    'error',
    { name: 'Date', message: 'src/data must not use Date; it runs inside the sim.' },
    { name: 'performance', message: 'src/data must not use performance; it runs inside the sim.' },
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
    files: ['src/data/**/*.ts'],
    rules: DATA_GUARD_RULES,
  },
  {
    files: ['tests/**/*.ts', '*.config.ts', '*.config.js', 'tools/**/*.ts'],
    languageOptions: { globals: { ...globals.node } },
    rules: { 'no-console': 'off' },
  },
  prettier,
);
