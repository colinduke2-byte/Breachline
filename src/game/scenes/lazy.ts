/**
 * Lazily loaded scenes (P4-02 bundle split). Research and Profile are not needed to reach a match,
 * so they live in their own chunks: `prefetchLazyScenes(game)` loads and registers them after boot
 * (idle time), and `startScene(from, key)` starts one, waiting for its chunk if a fast tap beats
 * the prefetch. Every other scene is registered up front in src/main.ts.
 *
 * Adding a lazy scene: add a loader below and start it with `startScene`, never `scene.start`.
 *
 * Failed loads (G4-fix-2 N2): Chromium keeps a failed module fetch in its module map, so a second
 * `import()` of the same chunk URL rejects without touching the network; only a new document can
 * load it. So a failure shows a toast with a Reload button (`LOAD_FAILED_RELOAD`). Our own promise
 * cache is still cleared, so engines that do refetch (and the unit tests) can retry by tapping again.
 */
import type Phaser from 'phaser';
import { C, T } from '../ui/hud/theme';
import { makeButton, textStyle } from '../ui/hud/widgets';

type SceneClass = new () => Phaser.Scene;

const LOADERS: Record<string, () => Promise<SceneClass>> = {
  Research: () => import('./Research').then((m) => m.ResearchScene),
  Profile: () => import('./Profile').then((m) => m.ProfileScene),
  Labs: () => import('./Labs').then((m) => m.LabsScene), // P5-63
  // P5-65
  Stats: () => import('./Stats').then((m) => m.StatsScene),
  Bestiary: () => import('./Bestiary').then((m) => m.BestiaryScene),
};

export const LAZY_SCENE_KEYS: readonly string[] = Object.keys(LOADERS);

const pending = new Map<string, Promise<void>>();

/** Loads `key`'s chunk (once) and adds the scene to the game (not started). */
export function ensureScene(game: Phaser.Game, key: string): Promise<void> {
  if (game.scene.getScene(key)) return Promise.resolve();
  const load = LOADERS[key];
  if (!load) return Promise.reject(new Error(`unknown lazy scene ${key}`));
  let p = pending.get(key);
  if (!p) {
    p = load().then(
      (cls) => {
        if (!game.scene.getScene(key)) game.scene.add(key, cls, false);
      },
      (err: unknown) => {
        // a failed import must not stay cached: drop it so the next tap retries
        pending.delete(key);
        throw err;
      },
    );
    pending.set(key, p);
  }
  return p;
}

/** Registers every lazy scene in the background (call once after the game boots). */
export function prefetchLazyScenes(game: Phaser.Game): void {
  for (const key of LAZY_SCENE_KEYS) void ensureScene(game, key).catch(() => undefined);
}

/**
 * `from.scene.start(key, data)` for a lazy scene: immediate when loaded, otherwise once the chunk
 * arrives (skipped if `from` stopped meanwhile, e.g. the player went elsewhere).
 */
export function startScene(from: Phaser.Scene, key: string, data?: object): void {
  const game = from.sys.game;
  if (game.scene.getScene(key)) {
    from.scene.start(key, data);
    return;
  }
  void ensureScene(game, key).then(
    () => {
      if (from.sys.isActive()) from.scene.start(key, data);
    },
    () => {
      if (from.sys.isActive()) showLoadFailedToast(from);
    },
  );
}

export const LOAD_FAILED_TEXT = "Couldn't load. Check your connection, then reload.";
export const LOAD_FAILED_RELOAD = 'Reload';

/** Replaceable for tests: what the toast's Reload button does. */
export const lazyHooks = { reload: (): void => window.location.reload() };

/** Layout of the failure toast (logical px): message above a ≥44 px Reload button. */
const TOAST = { x: 800, textY: 772, btnW: 240, btnH: 64, btnY: 806, showMs: 6000, fadeMs: 500 };
const toasts = new WeakMap<Phaser.Scene, Phaser.GameObjects.Container>();

function showLoadFailedToast(scene: Phaser.Scene): void {
  toasts.get(scene)?.destroy(); // one toast at a time
  const t = scene.add
    .text(TOAST.x, TOAST.textY, LOAD_FAILED_TEXT, textStyle(30, T.yellow))
    .setOrigin(0.5);
  const btn = makeButton(scene, {
    x: TOAST.x - TOAST.btnW / 2,
    y: TOAST.btnY,
    w: TOAST.btnW,
    h: TOAST.btnH,
    label: LOAD_FAILED_RELOAD,
    fill: C.cyan,
    shade: C.cyanDark,
    onClick: () => lazyHooks.reload(),
  });
  const box = scene.add.container(0, 0, [t, btn]).setDepth(2000).setScrollFactor(0);
  toasts.set(scene, box);
  scene.tweens.add({
    targets: box,
    alpha: 0,
    delay: TOAST.showMs,
    duration: TOAST.fadeMs,
    onComplete: () => {
      if (toasts.get(scene) === box) toasts.delete(scene);
      box.destroy();
    },
  });
}
