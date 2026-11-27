/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />
import { registerSW } from 'virtual:pwa-register';

// Service worker (offline precache, auto-update) + ask the browser not to evict saves.
if (import.meta.env.PROD) {
  registerSW({ immediate: true });
}

if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
  void navigator.storage.persist().catch(() => undefined);
}
