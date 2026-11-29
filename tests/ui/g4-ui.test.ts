import { describe, expect, it, vi } from 'vitest';
import pkg from '../../package.json';
import { CREDITS, GAME_VERSION, creditsLines } from '../../src/data/tutorial';
import { HELP_UI } from '../../src/game/ui/help/helpConfig';
import { HELP_TEXT } from '../../src/game/ui/help/helpContent';
import {
  LOAD_FAILED_RELOAD,
  LOAD_FAILED_TEXT,
  ensureScene,
  lazyHooks,
  startScene,
} from '../../src/game/scenes/lazy';

describe('G4 F8 version', () => {
  it('comes from package.json (1.x) and is shown in Credits', () => {
    expect(pkg.version).toMatch(/^1\.\d+\.\d+$/);
    expect(GAME_VERSION).toBe(`v${pkg.version}`);
    expect(creditsLines()).toContain(GAME_VERSION);
    expect('version' in CREDITS).toBe(false);
  });
});

describe('G4 F2/F6 help', () => {
  it('requires 10% slack and a scale floor', () => {
    expect(HELP_UI.fitSlack).toBeGreaterThanOrEqual(0.1);
    expect(HELP_UI.minScale).toBeLessThan(1);
  });
  it('regen text says a split does not grow back together', () => {
    expect(HELP_TEXT.regen.text).toContain('does not grow back together');
  });
});

const state = vi.hoisted(() => ({
  fail: true,
  buttons: [] as { label?: string; h: number; onClick: () => void }[],
}));
vi.mock('../../src/game/ui/hud/widgets', () => ({
  textStyle: () => ({}),
  makeButton: (_s: unknown, o: { label?: string; h: number; onClick: () => void }) => (
    state.buttons.push(o),
    {}
  ),
}));
vi.mock('../../src/game/ui/hud/theme', () => ({
  T: { yellow: '#ff0' },
  C: { cyan: 1, cyanDark: 2 },
}));
vi.mock('../../src/game/scenes/Research', () => {
  if (state.fail) throw new Error('chunk failed');
  return { ResearchScene: function ResearchScene() {} };
});

describe('G4 F7 lazy scene retry', () => {
  it('a failed load is not cached, shows a toast with Reload, and a retry loads the scene', async () => {
    const added: string[] = [];
    const game = {
      scene: {
        getScene: (k: string) => (added.includes(k) ? {} : undefined),
        add: (k: string) => added.push(k),
      },
    };
    const texts: string[] = [];
    const o: Record<string, unknown> = {};
    for (const m of ['setOrigin', 'setDepth', 'setScrollFactor']) o[m] = () => o;
    const from = {
      sys: { game, isActive: () => true },
      scene: { start: vi.fn() },
      add: {
        text: (_x: number, _y: number, t: string) => (texts.push(t), o),
        container: () => ({ ...o, destroy: vi.fn() }),
      },
      tweens: { add: vi.fn() },
    };
    startScene(from as never, 'Research');
    await new Promise((r) => setTimeout(r, 100));
    expect(texts).toEqual([LOAD_FAILED_TEXT]);
    // tests/e2e/lazy-retry.spec.ts matches on these exact strings
    expect(LOAD_FAILED_TEXT).toBe("Couldn't load. Check your connection, then reload.");
    expect(LOAD_FAILED_RELOAD).toBe('Reload');
    expect(from.scene.start).not.toHaveBeenCalled();
    // Chromium caches the failed module fetch, so the toast offers a page reload (N2).
    expect(state.buttons.map((b) => b.label)).toEqual([LOAD_FAILED_RELOAD]);
    expect(state.buttons[0]!.h).toBeGreaterThanOrEqual(44);
    const reload = vi.spyOn(lazyHooks, 'reload').mockImplementation(() => undefined);
    state.buttons[0]!.onClick();
    expect(reload).toHaveBeenCalledOnce();
    state.fail = false;
    startScene(from as never, 'Research');
    await new Promise((r) => setTimeout(r, 100));
    expect(added).toEqual(['Research']);
    expect(from.scene.start).toHaveBeenCalledOnce();
    await expect(ensureScene(game as never, 'Nope')).rejects.toThrow();
  });
});
