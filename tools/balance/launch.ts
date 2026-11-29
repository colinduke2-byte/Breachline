/**
 * Entry for `npm run balance`. Node cannot resolve the repo's path aliases (`@sim/*`, `@data/*`)
 * or extensionless TS imports, so this bundles tools/balance/cli.ts and worker.ts with Vite (SSR
 * build, aliases from the repo layout, nothing minified) into node_modules/.cache, then runs the
 * bundled CLI with the remaining arguments. The bundle step takes about a second.
 *
 * P5-60: the bundle goes to `.cache/balance` inside THIS checkout, not node_modules/.cache: git
 * worktrees share one symlinked node_modules, and `emptyOutDir` made two worktrees running the
 * balance tool at once delete each other's bundle. Inside the repo root, Node still resolves the
 * bundle's bare imports (zod) through the checkout's node_modules.
 */
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { build } from 'vite';

const root = fileURLToPath(new URL('../..', import.meta.url));
const r = (p: string): string => resolve(root, p);
const outDir = r('.cache/balance');

await build({
  configFile: false,
  root,
  logLevel: 'warn',
  resolve: {
    alias: {
      '@sim': r('src/sim'),
      '@data': r('src/data'),
    },
  },
  build: {
    ssr: true,
    outDir,
    emptyOutDir: true,
    target: 'node22',
    minify: false,
    rollupOptions: {
      input: { cli: r('tools/balance/cli.ts'), worker: r('tools/balance/worker.ts') },
      output: { format: 'es', entryFileNames: '[name].mjs', chunkFileNames: '[name]-[hash].mjs' },
    },
  },
});

const cli = (await import(pathToFileURL(resolve(outDir, 'cli.mjs')).href)) as {
  main: (argv: readonly string[], workerUrl: URL | null) => Promise<void>;
};
try {
  await cli.main(process.argv.slice(2), pathToFileURL(resolve(outDir, 'worker.mjs')));
} catch (e) {
  console.error(`balance: ${e instanceof Error ? e.message : String(e)}`);
  process.exitCode = 1;
}
