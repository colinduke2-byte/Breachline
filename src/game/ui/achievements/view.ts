/**
 * Achievements list view model (P5-66): pure rows for the Stats screen. No Phaser.
 * Locked rows show progress (e.g. "640 / 1,000"), unlocked rows show the unlock date.
 */
import type { AchievementDef } from '@data/progression';
import { achievementProgress } from '@meta/achievements';
import type { Extras } from '@meta/extras';
import { ACH_PAGE_SIZE } from './config';

export interface AchievementRow {
  id: string;
  name: string;
  description: string;
  shards: number;
  unlocked: boolean;
  /** UTC day key it unlocked on ('' while locked). */
  date: string;
  current: number;
  target: number;
  /** 0..1 */
  frac: number;
  /** "640 / 1,000" for counters, "" for yes-or-no kinds. */
  progressText: string;
}

const fmt = (n: number): string => Math.floor(n).toLocaleString('en-US');

export function achievementRows(
  ex: Readonly<Extras>,
  defs: readonly AchievementDef[],
): AchievementRow[] {
  return defs.map((d) => {
    const date = ex.achievements[d.id] ?? '';
    const unlocked = date !== '';
    const p = achievementProgress(d, ex);
    const counter = d.condition.kind === 'popUnit' || d.condition.kind === 'dailyStreak';
    const current = unlocked ? p.target : p.current;
    return {
      id: d.id,
      name: d.name,
      description: d.description,
      shards: d.shards,
      unlocked,
      date,
      current,
      target: p.target,
      frac: p.target > 0 ? Math.min(1, current / p.target) : 0,
      progressText: counter ? `${fmt(current)} / ${fmt(p.target)}` : '',
    };
  });
}

/** "3 / 12" header. */
export function unlockedCount(rows: readonly AchievementRow[]): { done: number; total: number } {
  return { done: rows.filter((r) => r.unlocked).length, total: rows.length };
}

export function pageCount(total: number, pageSize = ACH_PAGE_SIZE): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

export function pageSlice<T>(rows: readonly T[], page: number, pageSize = ACH_PAGE_SIZE): T[] {
  const p = Math.min(Math.max(0, page), pageCount(rows.length, pageSize) - 1);
  return rows.slice(p * pageSize, (p + 1) * pageSize);
}

/** The match-end line for one unlock. */
export const unlockLine = (name: string): string => `Achievement unlocked: ${name}`;
