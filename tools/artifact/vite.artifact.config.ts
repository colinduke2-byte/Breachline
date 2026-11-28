/**
 * Vite config for the claude.ai artifact build (G4 F5): `npm run build:artifact`.
 *
 * The artifact viewer serves the game from an unknown sub-path inside a sandboxed iframe, where a
 * service worker can't register. This config is the normal `vite.config.ts` with two changes:
 * - `base: './'`: every chunk, the atlas PNGs and the lazy Research / Profile chunks resolve
 *   relative to index.html, so any sub-path works.
 * - the PWA plugins are removed and `virtual:pwa-register` (imported by src/pwa.ts) resolves to a
 *   no-op `registerSW`, so no sw.js / workbox-*.js / manifest is emitted and nothing tries to
 *   register one (no console error). src/ is unchanged; the Pages build keeps the PWA.
 */
import { defineConfig, type Plugin, type PluginOption, type UserConfig } from 'vite';
import baseConfig from '../../vite.config.ts';

const STUB_ID = 'virtual:pwa-register';
const RESOLVED_STUB_ID = '\0breachline-artifact-pwa-stub';

/** Same exports as vite-plugin-pwa's `virtual:pwa-register`, doing nothing. */
const STUB_SOURCE = [
  '// Artifact build: no service worker (tools/artifact/vite.artifact.config.ts).',
  'export function registerSW() {',
  '  return () => Promise.resolve();',
  '}',
].join('\n');

export const pwaStub: Plugin = {
  name: 'breachline-artifact-pwa-stub',
  enforce: 'pre',
  resolveId(id) {
    return id === STUB_ID ? RESOLVED_STUB_ID : null;
  },
  load(id) {
    return id === RESOLVED_STUB_ID ? STUB_SOURCE : null;
  },
};

const isPwaPlugin = (p: PluginOption): boolean =>
  !!p && typeof p === 'object' && 'name' in p && String(p.name).startsWith('vite-plugin-pwa');

const base = baseConfig as UserConfig;
const plugins = (base.plugins ?? []).flat(Infinity as 1).filter((p) => !isPwaPlugin(p));

export const ARTIFACT_OUT_DIR = 'dist-artifact';

export default defineConfig({
  ...base,
  base: './',
  plugins: [pwaStub, ...plugins],
  build: { ...base.build, outDir: ARTIFACT_OUT_DIR, emptyOutDir: true },
});
