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
// P2-02
import { exampleDroneBay } from './drone-bay';
import { exampleFreeplayGenerator, exampleFreeplayRound } from './freeplay-example';
import { exampleTwinLaneMap } from './map-two-lanes';
import { exampleOreExtractor } from './ore-extractor';
import { exampleModifierRounds } from './rounds-modifiers';
import { exampleModifierUnits } from './units-modifiers';

export {
  exampleMap,
  examplePatchPatterns,
  exampleProjectilePatterns,
  examplePulseTurret,
  exampleRoundSet,
  exampleUnits,
  // P2-02
  exampleDroneBay,
  exampleFreeplayGenerator,
  exampleFreeplayRound,
  exampleModifierRounds,
  exampleModifierUnits,
  exampleOreExtractor,
  exampleTwinLaneMap,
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
