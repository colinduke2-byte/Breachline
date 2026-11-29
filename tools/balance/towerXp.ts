/**
 * P5-56: the "Tower XP" section of the balance report. How fast does live tower XP unlock T3 and
 * T4 for the towers a bot actually uses? Pure function of the match results and the content.
 *
 * Per tower type, over the runs that used it (any pop or payout):
 *   - XP / match: uncapped tower XP of the whole match (median and p75 = "heavy use"),
 *   - T3 / T4: the lowest `xpRequired` of that tier over both paths,
 *   - T3 in game 1: share of runs whose live XP (start 0, `maxPerMatch` applied) reached the T3
 *     gate, and the median round it happened in,
 *   - games to T4: ceil(T4 / min(XP per match, cap)) at the median and at p75.
 * Bots play with everything unlocked, so their builds are not slowed by the gates: read these
 * numbers as "a player with this build" upper bounds of usage, not as a human's pace.
 */
import type { GameContent } from '@data/schemas';
import type { MatchResult } from './types';

export interface TowerXpRow {
  tower: string;
  runs: number;
  xpMedian: number;
  xpP75: number;
  t3: number;
  t4: number;
  /** Share of runs (0..1) whose capped live XP reached `t3` in that one match. */
  t3InGame1: number;
  /** Median round T3 was reached in the runs that reached it (0 = none). */
  t3Round: number;
  gamesToT4Median: number;
  gamesToT4P75: number;
}

const q = (xs: number[], p: number): number => {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor((s.length - 1) * p)]!;
};

const gate = (def: GameContent['towers'][number], tier: number): number =>
  Math.min(...def.paths.map((p) => p.tiers[tier - 1]?.xpRequired ?? Infinity));

export function towerXpRows(
  results: readonly MatchResult[],
  content: GameContent,
  maxPerMatch: number,
): TowerXpRow[] {
  const rows: TowerXpRow[] = [];
  for (const def of content.towers) {
    const xs: number[] = [];
    const t3 = gate(def, 3);
    const t4 = gate(def, 4);
    let reached = 0;
    const rounds: number[] = [];
    for (const r of results) {
      const row = r.xpByRound?.[def.id];
      if (!row || row.length === 0 || row[row.length - 1]! <= 0) continue;
      xs.push(row[row.length - 1]!);
      const idx = row.findIndex((v) => Math.min(v, maxPerMatch) >= t3);
      if (idx >= 0) {
        reached++;
        rounds.push(idx + 1);
      }
    }
    if (xs.length === 0) continue;
    const med = q(xs, 0.5);
    const p75 = q(xs, 0.75);
    const games = (xp: number): number => {
      const per = Math.min(xp, maxPerMatch);
      return per > 0 ? Math.ceil(t4 / per) : Infinity;
    };
    rows.push({
      tower: def.id,
      runs: xs.length,
      xpMedian: med,
      xpP75: p75,
      t3,
      t4,
      t3InGame1: reached / xs.length,
      t3Round: q(rounds, 0.5),
      gamesToT4Median: games(med),
      gamesToT4P75: games(p75),
    });
  }
  return rows;
}

/** Markdown lines of the section (appended to the report by cli.ts). */
export function renderTowerXp(rows: readonly TowerXpRow[], maxPerMatch: number): string[] {
  const L: string[] = ['## Tower XP (P5-56: live unlocks)', ''];
  L.push(
    `XP per match is uncapped (\`progression.towerXp\` rates, start 0); unlocks apply the cap of ${maxPerMatch} per type per match.`,
    'Runs = runs that used the type. "games to T4" = ceil(T4 / min(XP per match, cap)).',
    '',
    '| tower | runs | XP/match median | XP/match p75 | T3 | T4 | T3 in game 1 | T3 round (median) | games to T4 (median / p75) |',
    '|---|---|---|---|---|---|---|---|---|',
  );
  for (const r of rows)
    L.push(
      `| ${r.tower} | ${r.runs} | ${r.xpMedian} | ${r.xpP75} | ${r.t3} | ${r.t4} | ${Math.round(r.t3InGame1 * 100)}% | ${r.t3Round ? `r${r.t3Round}` : '-'} | ${r.gamesToT4Median} / ${r.gamesToT4P75} |`,
    );
  L.push('');
  return L;
}
