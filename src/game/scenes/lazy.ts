/**
 * Lazily loaded scenes (P4-02 bundle split). Research and Profile are not needed to reach a match,
 * so they live in their own chunks: `prefetchLazyScenes(game)` loads and registers them after boot
 * (idle time), and `startScene(from, key)` starts one, waiting for its chunk if a fast tap beats
 * the prefetch. Every other scene is registered up front in src/main.ts.
 *
 * Adding a lazy scene: add a loader below and start it with `startScene`, never `scene.start`.
 */
import type Phaser from 'phaser';
import { T } from '../ui/hud/theme';
import { textStyle } from '../ui/hud/widgets';

type SceneClass = new () => Phaser.Scene;

const LOADERS: Record<string, () => Promise<SceneClass>> = {
  Research: () => import('./Research').then((m) => m.ResearchScene),
  Profile: () => import('./Profile').then((m) => m.ProfileScene),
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

export const LOAD_FAILED_TEXT = "Couldn't load — check your connection";

function showLoadFailedToast(scene: Phaser.Scene): void {
  const t = scene.add
    .text(800, 840, LOAD_FAILED_TEXT, textStyle(30, T.yellow))
    .setOrigin(0.5)
    .setDepth(2000)
    .setScrollFactor(0);
  scene.tweens.add({ targets: t, alpha: 0, delay: 2200, duration: 500, onComplete: () => t.destroy() });
}
