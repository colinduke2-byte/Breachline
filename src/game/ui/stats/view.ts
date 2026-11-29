/**
 * Stats screen view models (P5-65). Pure functions over the Profile, the extras and the content
 * lists, so the Phaser scene only draws. Nothing is invented here: every number comes from the
 * profile (lifetime pops, matches) or the extras (src/meta/extras.ts).
 */
import {
  favouriteHero,
  favouriteTower,
  statKey,
  type Extras,
  type ResultRecord,
} from '@meta/extras';
import { canClaim, cycleDay, streakIfClaimed } from '@meta/dailyReward';
import type { Profile } from '@meta/schema';
import { dailyReward } from '@data/dailyReward';

export interface NamedLike {
  id: string;
  name: string;
}
export interface TowerNamed extends NamedLike {
  visualKey: string;
}
export interface StatsContent {
  towers: readonly TowerNamed[];
  heroes: readonly NamedLike[];
  maps: readonly NamedLike[];
  difficulties: readonly NamedLike[];
}

export const fmtInt = (n: number): string =>
  String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** "42m", "3h 05m", "12h 00m"; under a minute shows seconds. */
export function fmtPlayTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

const nameOf = (list: readonly NamedLike[], id: string | null): string =>
  id === null ? '-' : (list.find((x) => x.id === id)?.name ?? id);

/** Left panel rows: label, value. */
export function lifetimeRows(
  profile: Pick<Profile, 'stats'>,
  ex: Pick<Extras, 'stats'>,
  content: Pick<StatsContent, 'towers' | 'heroes'>,
): [string, string][] {
  const s = profile.stats;
  return [
    ['Swarm popped', fmtInt(s.pops)],
    ['Matches', fmtInt(s.matches)],
    ['Won / lost', `${fmtInt(s.wins)} / ${fmtInt(s.losses)}`],
    ['Best round', fmtInt(s.bestRound)],
    ['Play time', fmtPlayTime(ex.stats.playSeconds)],
    ['Boss kills', fmtInt(ex.stats.bossKills)],
    ['Favourite tower', nameOf(content.towers, favouriteTower(ex.stats))],
    ['Favourite hero', nameOf(content.heroes, favouriteHero(ex.stats))],
  ];
}

export interface TowerPopRow {
  id: string;
  name: string;
  iconKey: string;
  pops: number;
  /** 0..1 of the biggest row. */
  frac: number;
}

/** Pops per tower type, biggest first (towers with no pops are left out), at most `limit`. */
export function towerPopRows(
  ex: Pick<Extras, 'stats'>,
  towers: readonly TowerNamed[],
  limit = 10,
): TowerPopRow[] {
  const rows = towers
    .map((t) => ({
      id: t.id,
      name: t.name,
      iconKey: t.visualKey,
      pops: ex.stats.popsByTower[t.id] ?? 0,
    }))
    .filter((r) => r.pops > 0)
    .sort((a, b) => b.pops - a.pops);
  const top = rows[0]?.pops ?? 0;
  return rows.slice(0, limit).map((r) => ({ ...r, frac: top > 0 ? r.pops / top : 0 }));
}

export interface ResultCell {
  difficultyId: string;
  /** "3W 1L" or "-" when never played. */
  text: string;
  /** Best round, 0 when never played. */
  bestRound: number;
  played: boolean;
}
export interface ResultRow {
  mapId: string;
  mapName: string;
  cells: ResultCell[];
}
export interface ResultsGrid {
  columns: { id: string; name: string }[];
  rows: ResultRow[];
}

/**
 * Wins / losses per map and difficulty. Columns: the first `minColumns` difficulties of the content
 * plus any later one that has a result, so a new difficulty appears once it has been played.
 */
export function resultsGrid(
  ex: Pick<Extras, 'stats'>,
  content: Pick<StatsContent, 'maps' | 'difficulties'>,
  minColumns = 3,
): ResultsGrid {
  const played = (d: string): boolean =>
    content.maps.some((m) => ex.stats.results[statKey(m.id, d)] !== undefined);
  const columns = content.difficulties
    .filter((d, i) => i < minColumns || played(d.id))
    .map((d) => ({ id: d.id, name: d.name }));
  const rows = content.maps.map((m) => ({
    mapId: m.id,
    mapName: m.name,
    cells: columns.map((c): ResultCell => {
      const r: ResultRecord | undefined = ex.stats.results[statKey(m.id, c.id)];
      if (!r) return { difficultyId: c.id, text: '-', bestRound: 0, played: false };
      return {
        difficultyId: c.id,
        text: `${r.won}W ${r.lost}L`,
        bestRound: r.bestRound,
        played: true,
      };
    }),
  }));
  return { columns, rows };
}

export interface DailyView {
  /** True while today's crate is unclaimed. */
  claimable: boolean;
  streak: number;
  /** Text under the streak, e.g. "Day 3 of 14: bonus crate today". */
  text: string;
  boost: string | null;
}

/** The daily crate line of the left panel. `now` is the UI layer's one clock read. */
export function dailyView(ex: Pick<Extras, 'daily'>, now: number): DailyView {
  const claimable = canClaim(ex.daily, now);
  const streak = claimable ? streakIfClaimed(ex.daily, now) : ex.daily.streak;
  const day = cycleDay(Math.max(1, streak));
  const bonus = dailyReward.streakBonuses[String(day)] !== undefined;
  const text = claimable
    ? `Crate ready: day ${day} of ${dailyReward.cycleDays}${bonus ? ', streak bonus!' : ''}`
    : `Streak: ${streak} day${streak === 1 ? '' : 's'}. Next crate tomorrow.`;
  const n = ex.daily.boostMatches;
  return {
    claimable,
    streak,
    text,
    boost:
      n > 0
        ? `XP boost: +${Math.round(dailyReward.xpBoost.bonus * 100)}% for ${n} match${n === 1 ? '' : 'es'}`
        : null,
  };
}
