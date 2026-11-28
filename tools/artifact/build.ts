/**
 * Artifact build (G4 F5): `npm run build:artifact` (= typecheck, then `node tools/artifact/build.ts`).
 *
 * Builds the game for the claude.ai artifact viewer into `dist-artifact/` with
 * `tools/artifact/vite.artifact.config.ts` (relative `./` base, no service worker, no PWA
 * manifest), then checks the output and prints every file with its size:
 * - no sw.js, workbox-*.js, registerSW.js or manifest.webmanifest;
 * - no root-absolute URL (`src="/…"`, `href="/…"`) in index.html, so the page works from any
 *   sub-path;
 * - the atlas pages and the lazy Research / Profile chunks are present.
 * Exits non-zero if a check fails. Upload the whole folder (index.html + assets/ + icons/).
 *
 * Offline install and persistent saves need the GitHub Pages build (`npm run build`); this build
 * is for quick play in the artifact frame. See docs/PLAYTEST.md.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '../..');
const outDir = join(root, 'dist-artifact');

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
}

/** Returns the list of problems with a built artifact folder (empty = good). */
export function checkArtifact(files: readonly string[], indexHtml: string): string[] {
  const problems: string[] = [];
  const names = files.map((f) => f.split('/').pop() ?? f);
  for (const n of names) {
    if (n === 'sw.js' || /^workbox-.*\.js$/.test(n) || n === 'registerSW.js') {
      problems.push(`service worker file in output: ${n}`);
    }
    if (n.endsWith('.webmanifest')) problems.push(`PWA manifest in output: ${n}`);
  }
  const abs = indexHtml.match(/(?:src|href)="\/[^"]*"/g);
  if (abs) problems.push(`root-absolute URLs in index.html: ${abs.join(', ')}`);
  if (!names.some((n) => /^atlas-0-.*\.png$/.test(n))) problems.push('atlas page 0 missing');
  for (const chunk of ['Research', 'Profile']) {
    if (!names.some((n) => n.startsWith(`${chunk}-`) && n.endsWith('.js'))) {
      problems.push(`lazy chunk missing: ${chunk}`);
    }
  }
  return problems;
}

async function main(): Promise<void> {
  await build({
    root,
    configFile: join(root, 'tools/artifact/vite.artifact.config.ts'),
    logLevel: 'warn',
  });
  const files = walk(outDir).sort();
  const problems = checkArtifact(
    files.map((f) => relative(outDir, f)),
    readFileSync(join(outDir, 'index.html'), 'utf8'),
  );
  let total = 0;
  console.log(`\nArtifact build: ${relative(root, outDir)}/ (${files.length} files)`);
  for (const f of files) {
    const size = statSync(f).size;
    total += size;
    console.log(`  ${relative(outDir, f).padEnd(44)} ${(size / 1024).toFixed(1).padStart(8)} kB`);
  }
  console.log(`  ${'total'.padEnd(44)} ${(total / 1024).toFixed(1).padStart(8)} kB`);
  if (problems.length > 0) {
    for (const p of problems) console.error(`ERROR: ${p}`);
    process.exit(1);
  }
  console.log('OK: no service worker, relative URLs, atlas and lazy chunks present.');
}

await main();
