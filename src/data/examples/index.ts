/**
 * The example content bundle: rules + difficulties + the reference examples.
 * Validated with `validateAll(exampleContent, { partial: true })` in tests/sim/schemas.test.ts.
 */
import { difficulties } from '../difficulties';
import { rules } from '../rules';
import type { GameContentInput } from '../schemas';
import { exampleMap } from './map-example';
import { examplePatchPatterns } from './patch-patterns';
import { exampleProjectilePatterns } from './projectile-patterns';
import { examplePulseTurret } from './pulse-turret';
import { exampleRoundSet } from './rounds-example';
import { exampleUnits } from './units-basic';
// P2-01
import { exampleAbilityPatterns } from './ability-patterns';
import { exampleArcCoil } from './arc-coil';
import { exampleAuraPatterns } from './aura-patterns';
import { exampleCryoEmitter } from './cryo-emitter';
import { exampleLaserLance } from './laser-lance';
import { exampleRailBeam } from './rail-beam';
import { exampleStatusPatterns } from './status-patterns';
// end P2-01
// P2-02
import { exampleDroneBay } from './drone-bay';
import { exampleFreeplayGenerator, exampleFreeplayRound } from './freeplay-example';
import { exampleTwinLaneMap } from './map-two-lanes';
import { exampleOreExtractor } from './ore-extractor';
import { exampleModifierRounds } from './rounds-modifiers';
import { exampleModifierUnits } from './units-modifiers';
// G2a
import { exampleMissileBattery } from './missile-battery';
import { exampleRailHitscan } from './rail-hitscan';
import { exampleVolleyPatterns } from './volley-patterns';

export {
  exampleMap,
  examplePatchPatterns,
  exampleProjectilePatterns,
  examplePulseTurret,
  exampleRoundSet,
  exampleUnits,
  // P2-01
  exampleAbilityPatterns,
  exampleArcCoil,
  exampleAuraPatterns,
  exampleCryoEmitter,
  exampleLaserLance,
  exampleRailBeam,
  exampleStatusPatterns,
  // end P2-01
  // P2-02
  exampleDroneBay,
  exampleFreeplayGenerator,
  exampleFreeplayRound,
  exampleModifierRounds,
  exampleModifierUnits,
  exampleOreExtractor,
  exampleTwinLaneMap,
  // G2a
  exampleMissileBattery,
  exampleRailHitscan,
  exampleVolleyPatterns,
};

export const exampleContent: GameContentInput = {
  rules,
  difficulties,
  units: [...exampleUnits, ...exampleModifierUnits],
  towers: [examplePulseTurret, examplePatchPatterns, exampleProjectilePatterns],
  roundSets: [exampleRoundSet, exampleModifierRounds],
  maps: [exampleMap, exampleTwinLaneMap],
};

/**
 * P2-02: `exampleContent` plus the Wave 2.0 example towers (Drone Bay, Ore Extractor). Kept
 * separate so tests that build worlds from `exampleContent` with a partial behavior registry
 * don't need the new modules. Validated in tests/sim/p2-02-examples.test.ts.
 */
export const exampleContentWave2: GameContentInput = {
  ...exampleContent,
  towers: [...(exampleContent.towers ?? []), exampleDroneBay, exampleOreExtractor],
};

// P2-01
/**
 * The Wave 2.0 primitive examples (P2-01). Kept out of `exampleContent` so worlds built from it
 * with a projectile-only registry stay valid. Validated in tests/sim/p2-01-carryover.test.ts.
 */
export const exampleTowersP2 = [
  exampleCryoEmitter,
  exampleArcCoil,
  exampleLaserLance,
  exampleRailBeam,
  exampleAbilityPatterns,
  exampleAuraPatterns,
  exampleStatusPatterns,
];

/** `exampleContent` plus the P2-01 examples (needs the default registry). */
export const exampleContentP2: GameContentInput = {
  ...exampleContent,
  towers: [...(exampleContent.towers ?? []), ...exampleTowersP2],
};
// end P2-01

// G2a
/**
 * The G2a F4 primitive examples: Missile Battery (splash `onHit`, `onImpact` sub-munitions,
 * Fragmentation), Rail Sniper (hitscan `chain`, `volley` Burst Fire), volley + `onExpire`
 * patterns. Validated and exercised in tests/sim/g2a-f4.test.ts.
 */
export const exampleTowersG2a = [exampleMissileBattery, exampleRailHitscan, exampleVolleyPatterns];

/** `exampleContentP2` plus the G2a examples (needs the default registry). */
export const exampleContentG2a: GameContentInput = {
  ...exampleContentP2,
  towers: [...(exampleContentP2.towers ?? []), ...exampleTowersG2a],
};
// end G2a
