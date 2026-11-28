/**
 * The game's default behavior registry. Each Wave-2.0 primitive adds one `register` line here.
 * Phase 1: `projectile`. P2-01: `burst`, `chain`, `beam`, `rampBeam`, `aura`. P2-02: `drone`,
 * `economy`.
 */
import { auraBehavior } from './aura';
import { beamBehavior } from './beam';
import { burstBehavior } from './burst';
import { chainBehavior } from './chain';
import { droneBehavior } from './drone';
import { economyBehavior } from './economy';
import { projectileBehavior } from './projectile';
import { rampBeamBehavior } from './ramp';
import { BehaviorRegistry } from './registry';

export function createDefaultRegistry(): BehaviorRegistry {
  return new BehaviorRegistry()
    .register(projectileBehavior)
    .register(burstBehavior) // P2-01
    .register(chainBehavior) // P2-01
    .register(beamBehavior) // P2-01
    .register(rampBeamBehavior) // P2-01
    .register(auraBehavior) // P2-01
    .register(droneBehavior) // P2-02
    .register(economyBehavior); // P2-02
}

export { BehaviorRegistry } from './registry';
export type * from './types';
export { NO_UNIT, SIGNAL_COLLECT, SIGNAL_FILL_RAMP } from './types';
export { projectileBehavior, type ProjectileState } from './projectile';
// P2-01
export { auraBehavior } from './aura';
export { beamBehavior, type BeamState } from './beam';
export { burstBehavior, type BurstState } from './burst';
export { chainBehavior, type ChainState } from './chain';
export { rampBeamBehavior, type RampState } from './ramp';
// end P2-01
// P2-02
export { droneBehavior, pickDroneTarget, SIGNAL_STRAFE, type DroneState } from './drone';
export {
  economyBehavior,
  economyCollectable,
  hasCollectable,
  SIGNAL_WITHDRAW,
  type EconomyState,
} from './economy';
export { strikeLine } from './strike';
export { applyToSpawned } from './spawned'; // G2a F2
