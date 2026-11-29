/**
 * Extra game modes (P5-41): Boss Rush (data wired into the standard bundle) and the Daily
 * Challenge (generated per UTC day; see daily.ts).
 */
import type { DifficultyDef, RoundSetInput } from '../schemas';
import { bossRushDifficulty, bossRushRounds } from './bossRush';

export * from './bossRush';
export * from './daily';
export * from './dailyPool';

/** Difficulties that only a mode's Challenge uses (not listed on the Standard difficulty buttons). */
export const modeDifficulties: DifficultyDef[] = [bossRushDifficulty];
export const modeRoundSets: RoundSetInput[] = [bossRushRounds];
