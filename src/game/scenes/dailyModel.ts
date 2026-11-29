/**
 * Daily Challenge / Boss Rush card model (P5-41). Pure: no Phaser, no DOM, no clock. The UI layer
 * reads the clock once (`Date.now()` in DailyCard.ts) and passes `now` in; the day key and the
 * seed are computed here from it and handed to the match, so the sim never sees a date.
 */
import type { MatchConfig } from '@game/matchContent';
import {
  BOSS_RUSH,
  dailyAvailOf,
  dailyFor,
  withDailyChallenge,
  type DailyChallenge,
} from '@data/modes';
import type { GameContentInput } from '@data/schemas';
import type { ModeBest, ModeRecords } from '@meta/modeRecords';

/** The UTC day of a timestamp (ms). The caller passes the clock in; src/data has no Date. */
export const utcDateKey = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

const DAY_MS = 24 * 60 * 60 * 1000;

/** `Nh Mm` until the next UTC midnight. */
export function untilNextDaily(now: number): string {
  const left = Math.max(0, DAY_MS - (now % DAY_MS));
  const mins = Math.ceil(left / 60000);
  const h = Math.floor(mins / 60);
  return h > 0 ? `${h}h ${mins % 60}m` : `${mins}m`;
}

/** "12 rounds, 4:05 (score 12,894)" or "Won in 18:20 (score 25,979)". */
export function bestText(best: ModeBest | null | undefined): string {
  if (!best) return 'Not played yet';
  const m = Math.floor(best.seconds / 60);
  const s = String(Math.floor(best.seconds % 60)).padStart(2, '0');
  const score = best.score.toLocaleString('en-US');
  return best.won
    ? `Cleared in ${m}:${s} (score ${score})`
    : `Best: ${best.rounds} rounds, ${m}:${s} (score ${score})`;
}

export interface DailyCardModel {
  key: string;
  title: string;
  description: string;
  mapName: string;
  difficultyName: string;
  best: string;
  resets: string;
  daily: DailyChallenge;
}

/** Everything the "Today's challenge" card shows for the UTC day of `now` (ms). */
export function dailyCardModel(
  content: GameContentInput,
  now: number,
  records: Readonly<ModeRecords>,
): DailyCardModel {
  const key = utcDateKey(now);
  const avail = dailyAvailOf(content);
  const daily = dailyFor(key, avail);
  return {
    key,
    title: "Today's Challenge",
    description: daily.challenge.description,
    mapName: avail.maps.find((m) => m.id === daily.mapId)?.name ?? daily.mapId,
    difficultyName:
      avail.difficulties.find((d) => d.id === daily.difficultyId)?.name ?? daily.difficultyId,
    best: bestText(records.daily[key]),
    resets: `New challenge in ${untilNextDaily(now)}`,
    daily,
  };
}

/** The match config that plays `daily` (its map, its difficulty, mode 'challenge'). */
export function dailyMatchConfig(daily: DailyChallenge): MatchConfig {
  return {
    mapId: daily.mapId,
    difficultyId: daily.difficultyId,
    mode: 'challenge',
    challengeId: daily.challenge.id,
  };
}

/**
 * What to start the Loadout with for the daily: the config, the content that contains the day's
 * challenge and the seed the match should run on (`dailySeed`).
 */
export function dailyStart(
  content: GameContentInput,
  daily: DailyChallenge,
): { config: MatchConfig; content: GameContentInput; seed: number } {
  return {
    config: dailyMatchConfig(daily),
    content: withDailyChallenge(content, daily.challenge.id),
    seed: daily.seed,
  };
}

/** Boss Rush's best, for a line under its row in the Challenge list. */
export const bossRushBestText = (records: Readonly<ModeRecords>): string =>
  `${BOSS_RUSH.finalRound} rounds. ${bestText(records.bossRush)}`;
