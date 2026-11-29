/**
 * Hotfix 1.0.1: "Continue (Freeplay)" did nothing. The game loop pauses on `world.isOver`, so a
 * queued `continueFreeplay` was never applied. The loop now steps while `hasPendingCommands`.
 */
import { describe, expect, it } from 'vitest';
import { TICK_RATE } from '@sim/constants';
import { createWorld } from '@sim/world';
import { content, exec, run } from './helpers';

describe('hotfix 1.0.1: freeplay continue from an ended match', () => {
  it('a queued continueFreeplay after a win is pending, and one tick applies it', () => {
    const w = createWorld(
      {
        content: content((raw) => {
          raw.difficulties![1]!.finalRound = 1;
        }),
        mapId: 'example-outpost',
        difficultyId: 'medium',
        allowMissingBehaviors: true,
        roundGenerator: (round: number) => ({
          round,
          groups: [
            { unit: 'spark', count: 1, spacing: 0.5, delay: 0, modifiers: [], lane: 'auto' },
          ],
        }),
      },
      3,
    );
    exec(w, { type: 'startRound' });
    run(w, 90 * TICK_RATE);
    expect(w.state.phase).toBe('won');
    expect(w.isOver).toBe(true);
    expect(w.hasPendingCommands).toBe(false);
    expect(w.check({ type: 'continueFreeplay' }).ok).toBe(true);
    w.enqueue({ type: 'continueFreeplay' });
    expect(w.hasPendingCommands).toBe(true);
    // Game.ts steps while isOver && hasPendingCommands: one tick applies the command.
    w.tick();
    expect(w.hasPendingCommands).toBe(false);
    expect(w.isOver).toBe(false);
    expect(w.state).toMatchObject({ phase: 'build', freeplay: true });
  });
});
