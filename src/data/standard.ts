/**
 * The standard content bundle (Phase 1 slice): rules + difficulties + units + towers + rounds +
 * maps, ready for `loadContent(standardContent, { partial: true })` and `createWorld`.
 * It is `partial` until Phase 2 fills rounds up to each difficulty's `finalRound`.
 * Same shape as `./examples/index.ts`.
 */
import { difficulties } from './difficulties';
import dustfallMineJson from './maps/dustfall-mine.json';
import rimeholmColonyJson from './maps/rimeholm-colony.json';
import verdantHollowJson from './maps/verdant-hollow.json';
import { standardRounds } from './rounds/standard';
import { rules } from './rules';
import { MapDefSchema, type GameContentInput } from './schemas';
import { pulseTurret } from './towers/pulse';
// towers (Wave 2.1) imports: one line per tower, keep sorted
import { cryoEmitter } from './towers/cryo';
import { arcCoil } from './towers/arc';
import { droneBay } from './towers/drone';
import { missileBattery } from './towers/missile';
import { laserLance } from './towers/laser';
import { oreExtractor } from './towers/ore';
import { scatterNode } from './towers/scatter';
import { railSniper } from './towers/sniper';
// end towers (Wave 2.1) imports
import { units } from './units';

/** Parsed (not cast) so a malformed map JSON fails loudly at import. */
export const dustfallMine = MapDefSchema.parse(dustfallMineJson);

export const verdantHollow = MapDefSchema.parse(verdantHollowJson);
export const rimeholmColony = MapDefSchema.parse(rimeholmColonyJson);

export { pulseTurret, standardRounds, units };

export const standardContent: GameContentInput = {
  rules,
  difficulties,
  units,
  towers: [
    pulseTurret,
    // towers (Wave 2.1): one line per tower, in PLAN §1.4 order
    scatterNode,
    railSniper,
    missileBattery,
    cryoEmitter,
    arcCoil,
    droneBay,
    oreExtractor,
    laserLance,
    // end towers (Wave 2.1)
  ],
  roundSets: [standardRounds],
  maps: [dustfallMine, verdantHollow, rimeholmColony],
};
