/**
 * Map-select medal slots and the Challenges lock (P3-22). Pure: reads the profile through
 * `medalEarned` / `challengesUnlocked`, the medal kinds from `src/data/progression.ts`.
 */
import type { Profile } from '@meta/schema';
import { challengesUnlocked, medalEarned } from '@meta/progression';

export interface MedalSlot {
  difficultyId: string;
  /** `bronze` / `silver` / `gold`, or null when not earned yet. */
  kind: string | null;
  /** Texture key: `medal-<kind>` or `medal-empty`. */
  textureKey: string;
}

/** One slot per difficulty (Standard mode) of `mapId`, in the order given. */
export function medalSlots(
  profile: Pick<Profile, 'medals'>,
  mapId: string,
  difficultyIds: readonly string[],
): MedalSlot[] {
  return difficultyIds.map((difficultyId) => {
    const kind = medalEarned(profile, { mapId, difficultyId, mode: 'standard' });
    return { difficultyId, kind, textureKey: kind ? `medal-${kind}` : 'medal-empty' };
  });
}

export interface ChallengeEntry {
  unlocked: boolean;
  /** One line for the blurb area. */
  text: string;
}

/**
 * The Challenges entry for a map. `available` = how many Challenges the content defines (the
 * list itself comes from P3-02 / P3-23); 0 shows "coming soon" once unlocked.
 */
export function challengeEntry(
  profile: Pick<Profile, 'medals'>,
  mapId: string,
  mapName: string,
  difficultyName: string,
  available: number,
): ChallengeEntry {
  if (!challengesUnlocked(profile, mapId)) {
    return {
      unlocked: false,
      text: `Locked. Win ${mapName} on ${difficultyName} to unlock its Challenges.`,
    };
  }
  return {
    unlocked: true,
    text:
      available > 0
        ? `${available} Challenges available on ${mapName}.`
        : 'Challenges unlocked. They arrive in a later update.',
  };
}
