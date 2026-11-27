/**
 * The game's default behavior registry. Each Wave-2.0 primitive adds one `register` line here.
 * Phase 1: `projectile`. P2-02: `drone`, `economy`.
 */
import { droneBehavior } from './drone';
import { economyBehavior } from './economy';
import { projectileBehavior } from './projectile';
import { BehaviorRegistry } from './registry';

export function createDefaultRegistry(): BehaviorRegistry {
  return new BehaviorRegistry()
    .register(projectileBehavior)
    .register(droneBehavior) // P2-02
    .register(economyBehavior); // P2-02
}

export { BehaviorRegistry } from './registry';
export type * from './types';
export { NO_UNIT, SIGNAL_COLLECT } from './types';
export { projectileBehavior, type ProjectileState } from './projectile';
// P2-02
export { droneBehavior, pickDroneTarget, SIGNAL_STRAFE, type DroneState } from './drone';
export {
  economyBehavior,
  economyCollectable,
  hasCollectable,
  SIGNAL_WITHDRAW,
  type EconomyState,
} from './economy';
export { strikeCircle, strikeLine } from './strike';
