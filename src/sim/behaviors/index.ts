/**
 * The game's default behavior registry. Each Wave-2.0 primitive adds one `register` line here.
 * Phase 0: empty. Phase 1 registers `projectile`.
 */
import { BehaviorRegistry } from './registry';

export function createDefaultRegistry(): BehaviorRegistry {
  return new BehaviorRegistry();
}

export { BehaviorRegistry } from './registry';
export type * from './types';
export { NO_UNIT, SIGNAL_COLLECT } from './types';
