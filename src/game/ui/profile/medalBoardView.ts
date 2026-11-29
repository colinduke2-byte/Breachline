/**
 * P5-67: view models for the Profile medal board and the mode medals on challenge rows. Pure:
 * reads `medalBoard()` (src/meta/medals.ts); the scenes only draw. Names come from content and
 * the tables in src/data/difficulties.ts, nothing is invented here.
 */
import { MODE_MEDALS, type MedalStyle } from '@data/difficulties';
import {
  medalBoard,
  modeMedals,
  type MedalBoard,
  type ModeMedal,
  type StandardMedal,
} from '@meta/medals';
import type { ModeRecords } from '@meta/modeRecords';
import type { Profile } from '@meta/schema';

export const DIFFICULTY_LABELS: Readonly<Record<string, string>> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  breach: 'Breach',
};

export const styleLabel = (s: MedalStyle | null): string =>
  s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}` : 'None';

export interface BoardSlot {
  difficultyId: string;
  label: string;
  textureKey: string;
  style: MedalStyle | null;
  /** Greyed out: an unearned slot, or Breach before it is unlocked. */
  dim: boolean;
  /** Breach slot while Breach is still locked (draw a lock hint instead of a round count). */
  locked: boolean;
  /** Small caption under the medal: best round reached, or empty. */
  caption: string;
}

export interface BoardRow {
  mapId: string;
  name: string;
  slots: BoardSlot[];
  highest: MedalStyle | null;
}

export interface ModeCard {
  modeId: string;
  name: string;
  textureKey: string;
  style: MedalStyle | null;
  label: string;
  progress: string;
}

export interface MedalBoardView {
  headers: string[];
  rows: BoardRow[];
  modes: ModeCard[];
  /** Earned / possible Standard medals, for the title line. */
  earned: number;
  total: number;
}

function slotView(m: StandardMedal, breachOpen: boolean): BoardSlot {
  const locked = m.difficultyId === 'breach' && !breachOpen && m.style === null;
  return {
    difficultyId: m.difficultyId,
    label: DIFFICULTY_LABELS[m.difficultyId] ?? m.difficultyId,
    textureKey: m.textureKey,
    style: m.style,
    dim: m.style === null,
    locked,
    caption: m.style ? 'Won' : m.bestRound > 0 ? `Best: r${m.bestRound}` : '',
  };
}

export function modeCard(m: ModeMedal): ModeCard {
  return {
    modeId: m.modeId,
    name: m.name,
    textureKey: `medal-${m.kind}`,
    style: m.style,
    label: m.style ? `${styleLabel(m.style)} medal` : 'No medal yet',
    progress: m.bestRounds > 0 ? `Best: round ${m.bestRounds} of ${m.finalRound}` : 'Not played',
  };
}

/** Everything the medal board draws. `mapNames` is id -> display name in map order. */
export function medalBoardView(
  profile: Pick<Profile, 'medals'>,
  records: Readonly<ModeRecords>,
  maps: readonly { id: string; name: string }[],
): MedalBoardView {
  const board: MedalBoard = medalBoard(
    profile,
    records,
    maps.map((m) => m.id),
  );
  const names = new Map(maps.map((m) => [m.id, m.name]));
  const rows = board.maps.map((m) => ({
    mapId: m.mapId,
    name: names.get(m.mapId) ?? m.mapId,
    slots: m.slots.map((s) => slotView(s, board.breachUnlocked)),
    highest: m.highest,
  }));
  const all = rows.flatMap((r) => r.slots);
  return {
    headers: all.length ? rows[0]!.slots.map((s) => s.label) : [],
    rows,
    modes: board.modes.map(modeCard),
    earned: all.filter((s) => s.style !== null).length,
    total: all.length,
  };
}

/** The mode medal for a challenge row (Boss Rush, Deflation), or null for other challenges. */
export function challengeModeMedal(
  challengeId: string,
  records: Readonly<ModeRecords>,
): ModeCard | null {
  if (!(challengeId in MODE_MEDALS)) return null;
  const m = modeMedals(records).find((x) => x.modeId === challengeId);
  return m ? modeCard(m) : null;
}
