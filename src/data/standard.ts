/**
 * The standard content bundle (Phase 2): rules + difficulties + units + all 9 towers + rounds +
 * 4 maps, ready for `loadContent(standardContent, { partial: true })` and `createWorld`.
 * Rounds 1-10 are hand-authored (rounds/standard.ts); rounds 11-80 are the committed output of
 * tools/round-gen.ts (11-14 frozen, milestone/boss rounds hand-placed inside the generator). Keep the
 * `partial` flag in tests until every difficulty's `finalRound` has a round.
 * Same shape as `./examples/index.ts`.
 */
import { challenges } from './challenges';
// challenges (P5-61) imports
import { graveyardShiftDifficulty, graveyardShiftRounds } from './challenges';
// end challenges (P5-61) imports
import { difficulties } from './difficulties';
// maps (P5) imports
import cinderRiftJson from './maps/cinder-rift.json';
// end maps (P5) imports
import dustfallMineJson from './maps/dustfall-mine.json';
import rimeholmColonyJson from './maps/rimeholm-colony.json';
import verdantHollowJson from './maps/verdant-hollow.json';
// maps (P5-21) imports
import orbitNineJson from './maps/orbit-nine.json';
// end maps (P5-21) imports
// maps (P5-23) imports
import crystalCavernsJson from './maps/crystal-caverns.json';
// end maps (P5-23) imports
// maps (P5-22) imports
import tidewaterDocksJson from './maps/tidewater-docks.json';
// end maps (P5-22) imports
import { supportDrops } from './supportDrops';
import { standardRounds } from './rounds/standard';
import { research } from './research';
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
// towers (P5) imports
import { infernoProjector } from './towers/inferno';
// towers (P5) imports: append only
import { radarArray } from './towers/radar';
import { gravityWell } from './towers/gravity';
// end towers (P5) imports
import { units } from './units';
// modes (P5-41) imports
import { modeDifficulties, modeRoundSets } from './modes';
// end modes (P5-41) imports
// modes (P5-64) imports
import { modes2Difficulties, modes2RoundSets } from './difficulties';
// end modes (P5-64) imports
// heroes (P3-30) imports
import { commanderRook } from './heroes/rook';
import { vega } from './heroes/vega';
import { juno } from './heroes/juno';
// end heroes (P3-30) imports

/** Parsed (not cast) so a malformed map JSON fails loudly at import. */
export const dustfallMine = MapDefSchema.parse(dustfallMineJson);

export const verdantHollow = MapDefSchema.parse(verdantHollowJson);
export const rimeholmColony = MapDefSchema.parse(rimeholmColonyJson);
// maps (P5)
export const cinderRift = MapDefSchema.parse(cinderRiftJson);
// end maps (P5)
// maps (P5-21)
export const orbitNine = MapDefSchema.parse(orbitNineJson);
// end maps (P5-21)
// maps (P5-23)
export const crystalCaverns = MapDefSchema.parse(crystalCavernsJson);
// end maps (P5-23)
// maps (P5-22)
export const tidewaterDocks = MapDefSchema.parse(tidewaterDocksJson);
// end maps (P5-22)

export { pulseTurret, standardRounds, units };

export const standardContent: GameContentInput = {
  rules,
  // modes (P5-41): the Boss Rush difficulty
  difficulties: [...difficulties, ...modeDifficulties, ...modes2Difficulties, graveyardShiftDifficulty], // P5-61
  // end modes (P5-41)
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
    // towers (P5): append only
    infernoProjector,
    radarArray,
    // towers (P5)
    gravityWell,
    // end towers (P5)
  ],
  // heroes (P3-30)
  heroes: [commanderRook, vega, juno],
  // end heroes (P3-30)
  // modes (P5-41): the Boss Rush round set
  roundSets: [standardRounds, ...modeRoundSets, ...modes2RoundSets, graveyardShiftRounds], // P5-61
  // end modes (P5-41)
  research, // P3-21
  // support drops (P3-31)
  supportDrops,
  // end support drops (P3-31)
  // challenges (P3-31)
  challenges,
  // end challenges (P3-31)
  maps: [
    dustfallMine,
    verdantHollow,
    rimeholmColony,
    // maps (P5): append only
    cinderRift,
    // end maps (P5)
    // maps (P5-21)
    orbitNine,
    // end maps (P5-21)
    // maps (P5-23)
    crystalCaverns,
    // end maps (P5-23)
    // maps (P5-22)
    tidewaterDocks,
    // end maps (P5-22)
  ],
};
