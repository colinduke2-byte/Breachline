/**
 * Extra game modes (P5-41): Boss Rush (data wired into the standard bundle) and the Daily
 * Challenge (generated per UTC day; see daily.ts).
 */
import type { DifficultyDef, RoundSetInput } from '../schemas';
import { bossRushRounds } from './bossRush';

export * from './bossRush';
export * from './daily';
export * from './dailyPool';

/**
 * Difficulties that only a mode's Challenge uses (not listed on the Standard difficulty buttons).
 * P5-58: empty; Boss Rush uses challenge-level overrides on Medium instead.
 */
export const modeDifficulties: DifficultyDef[] = [];
export const modeRoundSets: RoundSetInput[] = [bossRushRounds];
