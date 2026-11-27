/**
 * The game's default behavior registry. Each Wave-2.0 primitive adds one `register` line here.
 * Phase 1: `projectile`.
 */
import { projectileBehavior } from './projectile';
import { BehaviorRegistry } from './registry';

export function createDefaultRegistry(): BehaviorRegistry {
  return new BehaviorRegistry().register(projectileBehavior);
}

export { BehaviorRegistry } from './registry';
export type * from './types';
export { NO_UNIT, SIGNAL_COLLECT } from './types';
export { projectileBehavior, type ProjectileState } from './projectile';
