import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { COLORS } from './src/game/layout';

const r = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export const aliases = {
  '@sim': r('./src/sim'),
  '@data': r('./src/data'),
  '@game': r('./src/game'),
  '@meta': r('./src/meta'),
  '@audio': r('./src/audio'),
};

const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
const base = process.env.GITHUB_PAGES === '1' ? '/Breachline/' : '/';

export default defineConfig({
  base,
  resolve: { alias: aliases },
  build: {
    target: 'es2022',
    // P4-02: Phaser (~1.2 MB minified, ~330 kB gzip) is its own chunk, so a game-only deploy keeps
    // it cached. The warning limit covers that chunk.
    chunkSizeWarningLimit: 1400,
    rollupOptions: {
      output: {
        manualChunks(id: string): string | undefined {
          if (id.includes('/node_modules/phaser/')) return 'phaser';
          return undefined;
        },
      },
    },
  },
  server: { host: false },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false, // registered from src/pwa.ts
      includeAssets: ['icons/*.png', 'icons/*.svg'],
      manifest: {
        name: 'Breachline',
        short_name: 'Breachline',
        description: 'Sci-fi tower defense',
        display: 'fullscreen',
        orientation: 'landscape',
        start_url: base,
        scope: base,
        theme_color: hex(COLORS.background),
        background_color: hex(COLORS.background),
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,json,ogg,mp3,wav,woff2}'],
        // Phaser chunk is large; allow it into the precache.
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
    }),
  ],
});
