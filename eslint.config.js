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
 * Math is an ALLOW-LIST in src/sim and src/data (G0 delta D5). Transcendental functions are not
 * specified bit-exact across JS engines, and the `**` operator has the same latitude as
 * Math.pow. Use + - * / and the exact functions below, literal constant tables, or the
 * arithmetic-only helpers in sim/trig.ts (and x * x instead of Math.pow / Math.hypot).
 */
export const MATH_ALLOWED = [
  'abs',
  'floor',
  'ceil',
  'round',
  'trunc',
  'min',
  'max',
  'sqrt',
  'sign',
  'imul',
  'fround',
  'clz32',
  'PI',
];
const MATH_MESSAGE =
  'Only exact Math functions are allowed here (Math.abs/floor/ceil/round/trunc/min/max/sqrt/sign/imul/fround/clz32/PI): other Math members are not bit-exact across JS engines (or, for random, not seeded). Use + - * /, a literal constant table, or sim/trig.ts.';
const POW_MESSAGE =
  'The ** operator is not bit-exact across JS engines (same as Math.pow). Use repeated multiplication (x * x) or a literal table.';

/** Allow-list Math members, ban `**` / `**=`, and ban destructuring members off Math. */
const MATH_SYNTAX_BANS = [
  {
    selector: `MemberExpression[object.name='Math']:not([property.name=/^(${MATH_ALLOWED.join('|')})$/])`,
    message: MATH_MESSAGE,
  },
  {
    selector: `VariableDeclarator[init.name='Math'][id.type='ObjectPattern']`,
    message: 'Do not destructure Math; call the allowed members directly.',
  },
  { selector: `BinaryExpression[operator='**']`, message: POW_MESSAGE },
  { selector: `AssignmentExpression[operator='**=']`, message: POW_MESSAGE },
];

/** Render/meta/audio layers must not reach the sim's escape hatch (G0 delta D6). */
export const RENDER_LAYER_GUARD_RULES = /** @type {const} */ ({
  'no-restricted-imports': [
    'error',
    {
      patterns: [
        {
          group: ['@sim/testing', '**/sim/testing', '**/sim/testing.ts'],
          message:
            'src/game, src/meta and src/audio must not import the sim testing escape hatch (@sim/testing).',
        },
        {
          group: ['@sim/world', '**/sim/world', '**/sim/world.ts'],
          importNames: ['WORLD_INTERNALS'],
          message: 'WORLD_INTERNALS is the sim escape hatch; the render layer must never use it.',
        },
      ],
    },
  ],
});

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
  'no-restricted-properties': ['error', ...NONDETERMINISM_BANS],
  'no-restricted-syntax': ['error', ...MATH_SYNTAX_BANS],
});

/** Also applied to `src/data/**`, which runs inside the sim (patch, validate, generators). */
export const DATA_GUARD_RULES = /** @type {const} */ ({
  'no-restricted-properties': ['error', ...NONDETERMINISM_BANS],
  'no-restricted-syntax': ['error', ...MATH_SYNTAX_BANS],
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
      'dist-artifact/**',
      'node_modules/**',
      '.cache/**',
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
    files: ['src/game/**/*.ts', 'src/meta/**/*.ts', 'src/audio/**/*.ts'],
    rules: RENDER_LAYER_GUARD_RULES,
  },
  {
    files: ['tests/**/*.ts', '*.config.ts', '*.config.js', 'tools/**/*.ts'],
    languageOptions: { globals: { ...globals.node } },
    rules: { 'no-console': 'off' },
  },
  prettier,
);
