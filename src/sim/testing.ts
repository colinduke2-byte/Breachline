/**
 * Explicit escape hatch for TESTS and dev/sandbox tooling (G0 F12): mutable access to a world's
 * state and unit store, plus internal hooks. `world.state` / `world.units` are read-only views;
 * anything that needs to cheat (set cash, force a phase) must come through here so it is
 * greppable. The render layer (src/game) must never import this module.
 *
 *   internals(w).state.cash = 10_000;
 */
import { WORLD_INTERNALS, type World, type WorldInternals } from './world';

export function internals(world: World): WorldInternals {
  return world[WORLD_INTERNALS]();
}
