/**
 * The example content bundle: rules + difficulties + the reference examples.
 * Validated with `validateAll(exampleContent, { partial: true })` in tests/sim/schemas.test.ts.
 */
import { difficulties } from '../difficulties';
import { rules } from '../rules';
import type { GameContentInput } from '../schemas';
import { exampleMap } from './map-example';
import { examplePulseTurret } from './pulse-turret';
import { exampleRoundSet } from './rounds-example';
import { exampleUnits } from './units-basic';

export { exampleMap, examplePulseTurret, exampleRoundSet, exampleUnits };

export const exampleContent: GameContentInput = {
  rules,
  difficulties,
  units: exampleUnits,
  towers: [examplePulseTurret],
  roundSets: [exampleRoundSet],
  maps: [exampleMap],
};
