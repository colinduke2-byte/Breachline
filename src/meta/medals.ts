/**
 * Medal records for the P5-64 modes: Breach (black border), every map x {Easy, Medium, Hard,
 * Breach}, and a medal per mode (Boss Rush, Deflation). Pure: reads the profile, the mode records
 * and the tables in src/data/difficulties.ts. The map select and profile render
 * `medalBoard()` (P5-53, see docs/requests.md "P5-64").
 *
 * Standard medals live in `Profile.medals` (`medalKey`, wins > 0 = earned) like the other three
 * difficulties, so nothing in the profile schema changed. Mode medals are scored from the
 * best run in `ModeRecords` (rounds survived, win, sim time), which is per device.
 */
import {
  BREACH,
  DIFFICULTY_MEDAL_STYLE,
  MEDAL_ART_FALLBACK,
  MEDAL_STYLE_ORDER,
  MODE_MEDALS,
  type MedalStyle,
} from '@data/difficulties';
import type { Profile } from './schema';
import type { ModeBest, ModeRecords } from './modeRecords';
import { medalKey } from './progression';

/** Standard difficulties a map shows medal slots for, easiest first. */
export const MEDAL_DIFFICULTIES: readonly string[] = ['easy', 'medium', 'hard', BREACH.id];

/** Breach is open once any map has a Hard win (`BREACH.unlockedByDifficulty`). */
export function breachUnlocked(profile: Pick<Profile, 'medals'>): boolean {
  for (const [key, rec] of Object.entries(profile.medals)) {
    const [, difficultyId, mode] = key.split('/');
    if (rec.wins > 0 && mode === 'standard' && difficultyId === BREACH.unlockedByDifficulty)
      return true;
  }
  return false;
}

export interface StandardMedal {
  difficultyId: string;
  /** The tier earned on this map and difficulty, or null. */
  style: MedalStyle | null;
  /** `medal-<kind>` art to draw (the style, or its fallback while it has no art), or `medal-empty`. */
  textureKey: string;
  /** Round reached on a loss or win (0 when never played). */
  bestRound: number;
}

const artKey = (style: MedalStyle | null): string =>
  style ? `medal-${MEDAL_ART_FALLBACK[style] ?? style}` : 'medal-empty';

/** One slot per difficulty on `mapId` (default: Easy, Medium, Hard, Breach). */
export function standardMedals(
  profile: Pick<Profile, 'medals'>,
  mapId: string,
  difficultyIds: readonly string[] = MEDAL_DIFFICULTIES,
): StandardMedal[] {
  return difficultyIds.map((difficultyId) => {
    const rec = profile.medals[medalKey({ mapId, difficultyId, mode: 'standard' })];
    const tier = DIFFICULTY_MEDAL_STYLE[difficultyId];
    const style = rec && rec.wins > 0 && tier ? tier : null;
    return { difficultyId, style, textureKey: artKey(style), bestRound: rec?.bestRound ?? 0 };
  });
}

/** The highest tier earned on a map (the badge on its card), or null. */
export function mapMedalStyle(profile: Pick<Profile, 'medals'>, mapId: string): MedalStyle | null {
  let best = -1;
  for (const m of standardMedals(profile, mapId))
    if (m.style) best = Math.max(best, MEDAL_STYLE_ORDER.indexOf(m.style));
  return best < 0 ? null : MEDAL_STYLE_ORDER[best]!;
}

/** Tier of a mode's best run: bronze/silver by share of rounds, gold for a win, black for a fast win. */
export function modeMedalStyle(modeId: string, best: ModeBest | null): MedalStyle | null {
  const t = MODE_MEDALS[modeId];
  if (!t || !best) return null;
  if (best.won) return best.seconds <= t.blackSeconds ? 'black' : 'gold';
  const share = best.rounds / t.finalRound;
  if (share >= t.silver) return 'silver';
  if (share >= t.bronze) return 'bronze';
  return null;
}

export interface ModeMedal {
  modeId: string;
  name: string;
  /** The mode's own art key stem (`medal-<kind>`). */
  kind: string;
  style: MedalStyle | null;
  bestRounds: number;
  finalRound: number;
}

/** One medal per mode, from the local records. */
export function modeMedals(records: Readonly<ModeRecords>): ModeMedal[] {
  const bests: Record<string, ModeBest | null> = {
    'boss-rush': records.bossRush,
    deflation: records.deflation,
  };
  return Object.entries(MODE_MEDALS).map(([modeId, t]) => ({
    modeId,
    name: t.name,
    kind: t.kind,
    style: modeMedalStyle(modeId, bests[modeId] ?? null),
    bestRounds: bests[modeId]?.rounds ?? 0,
    finalRound: t.finalRound,
  }));
}

export interface MedalBoard {
  breachUnlocked: boolean;
  maps: { mapId: string; slots: StandardMedal[]; highest: MedalStyle | null }[];
  modes: ModeMedal[];
}

/** Everything the map select / profile medal view draws, as plain data. */
export function medalBoard(
  profile: Pick<Profile, 'medals'>,
  records: Readonly<ModeRecords>,
  mapIds: readonly string[],
): MedalBoard {
  return {
    breachUnlocked: breachUnlocked(profile),
    maps: mapIds.map((mapId) => ({
      mapId,
      slots: standardMedals(profile, mapId),
      highest: mapMedalStyle(profile, mapId),
    })),
    modes: modeMedals(records),
  };
}
