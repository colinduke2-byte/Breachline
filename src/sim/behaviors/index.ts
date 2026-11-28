/**
 * The game's default behavior registry. Each Wave-2.0 primitive adds one `register` line here.
 * Phase 1: `projectile`. P2-01: `burst`, `chain`, `beam`, `rampBeam`, `aura`.
 */
import { auraBehavior } from './aura';
import { beamBehavior } from './beam';
import { burstBehavior } from './burst';
import { chainBehavior } from './chain';
import { projectileBehavior } from './projectile';
import { rampBeamBehavior } from './ramp';
import { BehaviorRegistry } from './registry';

export function createDefaultRegistry(): BehaviorRegistry {
  return (
    new BehaviorRegistry()
      .register(projectileBehavior)
      // P2-01
      .register(burstBehavior)
      .register(chainBehavior)
      .register(beamBehavior)
      .register(rampBeamBehavior)
      .register(auraBehavior)
    // end P2-01
  );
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
