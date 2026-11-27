import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const r = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export const aliases = {
  '@sim': r('./src/sim'),
  '@data': r('./src/data'),
  '@game': r('./src/game'),
  '@meta': r('./src/meta'),
  '@audio': r('./src/audio'),
};

export default defineConfig({
  resolve: { alias: aliases },
  build: {
    target: 'es2022',
    // Phaser alone is ~1.5 MB minified; it is split into its own chunk later (Phase 4 perf pass).
    chunkSizeWarningLimit: 2500,
  },
  server: { host: false },
});
