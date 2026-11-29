/**
 * Aggregation, dominance flags and PLAN §3.5 targets over a set of match results (P4-01).
 * Pure functions of `MatchResult[]`; the thresholds below are the card's numbers.
 *
 * A bot "wins" a map × difficulty when it wins at least half of its seeds (WIN_MAJORITY). In a
 * partial run (`--rounds A-B` with B below the final round) "win" means "alive after round B", and
 * the PLAN targets are not evaluated (they are about full games). Rounds below A are played but
 * left out of the per-round numbers and wall checks.
 */
import type { BotDef, MatchResult } from './types';

/** Flag a tower type above this share of damage across winning runs. */
export const DOMINANCE_SHARE = 0.6;
/** Wall round: at least this share of runs that played the round... */
export const WALL_BOT_SHARE = 0.7;
/** ...lost at least this share of their starting lives in it (or died in it). */
export const WALL_LIVES_SHARE = 0.25;
/** Fewest runs that must play a round before it can be called a wall. */
export const WALL_MIN_RUNS = 3;
/** Share of seeds a bot must win for "the bot wins" this map × difficulty. */
export const WIN_MAJORITY = 0.5;
/** Hard target: the naive bot should be dead by about this round (inclusive window). */
export const NAIVE_DEATH_WINDOW: readonly [number, number] = [24, 36];
/** Hard target: in a winning Hard run no single tower type may deal more than this share. */
export const SOLO_WIN_SHARE = 0.8;

export interface GroupStats {
  map: string;
  difficulty: string;
  bot: string;
  loadout: string;
  runs: number;
  wins: number;
  /** Bot wins this cell (≥ WIN_MAJORITY of seeds). */
  wonCell: boolean;
  /** Median last round played. */
  medianReached: number;
  /** Death rounds of the lost runs, ascending. */
  deaths: number[];
  /** Mean final lives as a share of start lives (0 for dead runs). */
  livesLeft: number;
  /** Round with the highest mean lives lost, and that mean. */
  worstRound: { round: number; lost: number };
  /** Mean damage share by tower type (each run weighted equally). */
  damageShare: Record<string, number>;
  /** Median round each milestone was met (0 = some run never met it). */
  milestones: Record<string, number>;
  /** Mean worth (cash + tower value) at rounds 10, 20, ... (runs alive then). */
  worth: Record<number, number>;
  /** Mean lives lost per round (runs that played it). */
  livesLostByRound: Record<number, number>;
  /** Mean lives lost per lane id. */
  leaksByLane: Record<string, number>;
  /** Heat per lane, summed over runs, normalised so each lane's first bucket = 100. */
  heat: Record<string, number[]>;
  notes: string[];
  /** Most live units at once in any run (and the round). */
  peakUnits: { units: number; round: number };
  /**
   * P5-60: median simulated round time in minutes at 1× (MatchResult.simSeconds) of the winning
   * runs, or of every run when none won; `durationOfWins` says which.
   */
  durationMin: number;
  durationOfWins: boolean;
  ms: number;
  cpuMs: number;
}

export interface Runaway {
  map: string;
  difficulty: string;
  loadout: string;
  bot: string;
  seed: number;
  round: number;
}

export interface WallRound {
  map: string;
  difficulty: string;
  loadout: string;
  round: number;
  hit: number;
  of: number;
}

export interface DominanceFlag {
  scope: string;
  tower: string;
  share: number;
  winningRuns: number;
}

export interface TargetCheck {
  difficulty: string;
  map: string;
  target: string;
  pass: boolean;
  detail: string;
}

export interface Analysis {
  groups: GroupStats[];
  dominance: DominanceFlag[];
  /** Pooled damage share of winning runs per scope ('all', difficulty, map × difficulty). */
  winningShare: { scope: string; runs: number; share: Record<string, number> }[];
  /** Tower types no winning run placed, per scope. */
  unused: { scope: string; towers: string[]; winningRuns: number }[];
  /** Tower type → bots that placed it in any run (winning or not), to read `unused` against. */
  boughtBy: Record<string, string[]>;
  walls: WallRound[];
  /** Runs stopped by the live-unit cap. */
  runaways: Runaway[];
  /** P6-60: per scope, how many winning runs used each 3-path tower's path C and each T5. */
  pathUse: PathUse[];
  /** G6-fix-t5: first T5 purchase per bot × difficulty. */
  firstT5: FirstT5Row[];
  targets: TargetCheck[];
}

// G6 begin
/** G6-fix-t5: when (and whether) a bot bought its first Tier 5, per bot × difficulty. */
export interface FirstT5Row {
  bot: string;
  difficulty: string;
  runs: number;
  /** Runs that bought a T5 at all. */
  withT5: number;
  /** Median / earliest round of the first T5 over those runs (0 = none). */
  median: number;
  earliest: number;
  /** Winning runs, and winning runs that owned a T5. */
  wins: number;
  winsWithT5: number;
  /** Tower types of the first T5s, most common first. */
  towers: string[];
}

/** G6-fix-t5: first-T5 rows (results without `firstT5` count as "none"). */
export function firstT5Rows(results: MatchResult[]): FirstT5Row[] {
  const rows: FirstT5Row[] = [];
  for (const rs of groupBy(results, (r) => `${r.spec.bot}|${r.spec.difficulty}`).values()) {
    const rounds = rs
      .map((r) => r.firstT5 ?? 0)
      .filter((x) => x > 0)
      .sort((a, b) => a - b);
    const count: Record<string, number> = {};
    for (const r of rs)
      if (r.firstT5Tower) count[r.firstT5Tower] = (count[r.firstT5Tower] ?? 0) + 1;
    const wins = rs.filter(success);
    rows.push({
      bot: rs[0]!.spec.bot,
      difficulty: rs[0]!.spec.difficulty,
      runs: rs.length,
      withT5: rounds.length,
      median: rounds.length ? rounds[Math.floor((rounds.length - 1) / 2)]! : 0,
      earliest: rounds[0] ?? 0,
      wins: wins.length,
      winsWithT5: wins.filter((r) => (r.firstT5 ?? 0) > 0).length,
      towers: Object.entries(count)
        .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
        .map(([t]) => t),
    });
  }
  return rows;
}
// G6 end

/** P6-60: path C and T5 use by winning runs (from `MatchResult.builds`). */
export interface PathUse {
  scope: string;
  winningRuns: number;
  /** tower → winning runs that placed it / used its path C (any copy C ≥ 1) / had a T5 per path. */
  towers: Record<string, { runs: number; pathC: number; t5: [number, number, number] }>;
}

/** P6-60: path C / T5 use over `runs` (runs without `builds` count by `maxTiers`). */
export function pathUse(scope: string, runs: MatchResult[]): PathUse {
  const towers: PathUse['towers'] = {};
  for (const r of runs) {
    const builds =
      r.builds ?? Object.fromEntries(Object.entries(r.maxTiers).map(([k, v]) => [k, [v]]));
    for (const [t, list] of Object.entries(builds)) {
      const e = (towers[t] ??= { runs: 0, pathC: 0, t5: [0, 0, 0] });
      e.runs++;
      const tiers = list.map((s) => s.split('/').map(Number));
      if (tiers.some((x) => (x[2] ?? 0) > 0)) e.pathC++;
      for (let p = 0; p < 3; p++) if (tiers.some((x) => x[p] === 5)) e.t5[p]!++;
    }
  }
  return { scope, winningRuns: runs.length, towers };
}

/** Won, or (partial run) survived every round it was asked to play. */
export function success(r: MatchResult): boolean {
  return r.won || (!r.lost && r.reached >= Math.min(r.spec.rounds[1], r.finalRound));
}

/** The run stops before the final round. */
export const partial = (r: MatchResult): boolean => r.spec.rounds[1] < r.finalRound;

const inRange = (r: MatchResult, round: number): boolean => round >= r.spec.rounds[0];

const key = (r: MatchResult): string =>
  `${r.spec.map}|${r.spec.difficulty}|${r.spec.bot}|${r.spec.loadout}`;

/** Lower median: always an observed value (round numbers stay integers). */
const median = (xs: number[]): number => {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[(s.length - 1) >> 1]!;
};

/** Damage share of one run (types → share; `(none)` excluded). */
export function runShare(r: MatchResult): Record<string, number> {
  let total = 0;
  for (const [k, v] of Object.entries(r.damage)) if (k !== '(none)') total += v;
  const out: Record<string, number> = {};
  if (total <= 0) return out;
  for (const [k, v] of Object.entries(r.damage)) if (k !== '(none)') out[k] = v / total;
  return out;
}

/** Equal-weight mean of run shares. */
export function pooledShare(runs: MatchResult[]): Record<string, number> {
  const out: Record<string, number> = {};
  if (runs.length === 0) return out;
  for (const r of runs)
    for (const [k, v] of Object.entries(runShare(r))) out[k] = (out[k] ?? 0) + v / runs.length;
  return out;
}

export function groupStats(runs: MatchResult[]): GroupStats {
  const f = runs[0]!;
  const wins = runs.filter(success).length;
  const lostByRound: Record<number, number> = {};
  const played: Record<number, number> = {};
  for (const r of runs)
    for (const s of r.rounds) {
      if (!inRange(r, s.round)) continue;
      lostByRound[s.round] = (lostByRound[s.round] ?? 0) + s.livesLost;
      played[s.round] = (played[s.round] ?? 0) + 1;
    }
  let worst = { round: 0, lost: 0 };
  for (const k of Object.keys(lostByRound)) {
    const rd = Number(k);
    lostByRound[rd] = lostByRound[rd]! / played[rd]!;
    if (lostByRound[rd]! > worst.lost) worst = { round: rd, lost: lostByRound[rd]! };
  }
  const worth: Record<number, number> = {};
  for (let rd = 10; rd <= f.finalRound; rd += 10) {
    const vals = runs
      .map((r) => r.rounds[rd - 1]?.worth)
      .filter((v): v is number => v !== undefined);
    if (vals.length) worth[rd] = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  }
  const milestones: Record<string, number> = {};
  for (const tag of Object.keys(f.milestones)) {
    const vals = runs.map((r) => r.milestones[tag] ?? 0);
    milestones[tag] = vals.includes(0) ? 0 : median(vals);
  }
  const leaksByLane: Record<string, number> = {};
  for (const r of runs)
    for (const [l, v] of Object.entries(r.leaksByLane))
      leaksByLane[l] = (leaksByLane[l] ?? 0) + v / runs.length;
  const heat: Record<string, number[]> = {};
  for (const r of runs)
    for (const [l, arr] of Object.entries(r.heat)) {
      const acc = (heat[l] ??= arr.map(() => 0));
      arr.forEach((v, i) => (acc[i]! += v));
    }
  for (const [l, arr] of Object.entries(heat)) {
    const base = arr[0]! || 1;
    heat[l] = arr.map((v) => Math.round((100 * v) / base));
  }
  return {
    map: f.spec.map,
    difficulty: f.spec.difficulty,
    bot: f.spec.bot,
    loadout: f.spec.loadout,
    runs: runs.length,
    wins,
    wonCell: wins >= runs.length * WIN_MAJORITY && wins > 0,
    medianReached: median(runs.map((r) => r.reached)),
    deaths: runs
      .filter((r) => r.lost)
      .map((r) => r.reached)
      .sort((a, b) => a - b),
    livesLeft:
      runs.reduce((a, r) => a + (r.lost ? 0 : r.finalLives / r.startLives), 0) / runs.length,
    worstRound: worst,
    damageShare: pooledShare(runs),
    milestones,
    worth,
    livesLostByRound: lostByRound,
    leaksByLane,
    heat,
    peakUnits: runs
      .flatMap((r) => r.rounds.map((s) => ({ units: s.peakUnits, round: s.round })))
      .reduce((a, b) => (b.units > a.units ? b : a), { units: 0, round: 0 }),
    notes: [...new Set(runs.flatMap((r) => r.notes.map((n) => n.replace(/^r\d+: /, ''))))],
    ...duration(runs),
    ms: runs.reduce((a, r) => a + r.ms, 0),
    cpuMs: runs.reduce((a, r) => a + r.cpuMs, 0),
  };
}

/** Median round time (minutes at 1×) of the winning runs, else of all runs (P5-60). */
function duration(runs: MatchResult[]): { durationMin: number; durationOfWins: boolean } {
  const wins = runs.filter(success);
  const pool = wins.length > 0 ? wins : runs;
  const secs = pool.map((r) => r.simSeconds ?? 0).sort((a, b) => a - b);
  const mid = secs.length >> 1;
  const med = secs.length % 2 ? secs[mid]! : (secs[mid - 1]! + secs[mid]!) / 2;
  return { durationMin: Math.round((med / 60) * 10) / 10, durationOfWins: wins.length > 0 };
}

/** Wall rounds for one map × difficulty × loadout. */
export function wallRounds(runs: MatchResult[]): WallRound[] {
  if (runs.length === 0) return [];
  const f = runs[0]!;
  const out: WallRound[] = [];
  const maxRound = Math.max(...runs.map((r) => r.reached));
  for (let rd = 1; rd <= maxRound; rd++) {
    let of = 0;
    let hit = 0;
    for (const r of runs) {
      const s = r.rounds[rd - 1];
      if (!s || !inRange(r, rd)) continue;
      of++;
      const died = r.lost && r.reached === rd;
      if (died || s.livesLost >= WALL_LIVES_SHARE * r.startLives) hit++;
    }
    if (of >= WALL_MIN_RUNS && hit >= WALL_BOT_SHARE * of)
      out.push({
        map: f.spec.map,
        difficulty: f.spec.difficulty,
        loadout: f.spec.loadout,
        round: rd,
        hit,
        of,
      });
  }
  return out;
}

function groupBy<T>(xs: T[], k: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of xs) {
    const kk = k(x);
    const arr = m.get(kk);
    if (arr) arr.push(x);
    else m.set(kk, [x]);
  }
  return m;
}

/** Full analysis. `towers` = every tower type id in the content; `bots` = bot defs used. */
export function analyze(
  results: MatchResult[],
  towers: readonly string[],
  bots: readonly BotDef[],
): Analysis {
  const groups = [...groupBy(results, key).values()].map(groupStats);
  const winners = results.filter(success);

  // Dominance and unused towers, per scope.
  const scopes: { scope: string; runs: MatchResult[] }[] = [{ scope: 'all', runs: winners }];
  for (const [d, rs] of groupBy(winners, (r) => r.spec.difficulty))
    scopes.push({ scope: d, runs: rs });
  for (const [md, rs] of groupBy(winners, (r) => `${r.spec.map} ${r.spec.difficulty}`))
    scopes.push({ scope: md, runs: rs });
  const winningShare = scopes.map((s) => ({
    scope: s.scope,
    runs: s.runs.length,
    share: pooledShare(s.runs),
  }));
  const dominance: DominanceFlag[] = [];
  for (const s of winningShare)
    for (const [t, v] of Object.entries(s.share))
      if (v > DOMINANCE_SHARE)
        dominance.push({ scope: s.scope, tower: t, share: v, winningRuns: s.runs });
  const unused = scopes
    .filter((s) => s.scope === 'all' || !s.scope.includes(' '))
    .map((s) => {
      const used = new Set(s.runs.flatMap((r) => Object.keys(r.placed)));
      return {
        scope: s.scope,
        towers: towers.filter((t) => !used.has(t)),
        winningRuns: s.runs.length,
      };
    });

  const walls = [
    ...groupBy(results, (r) => `${r.spec.map}|${r.spec.difficulty}|${r.spec.loadout}`).values(),
  ].flatMap(wallRounds);

  const runaways = results
    .filter((r) => r.aborted)
    .map((r) => ({
      map: r.spec.map,
      difficulty: r.spec.difficulty,
      loadout: r.spec.loadout,
      bot: r.spec.bot,
      seed: r.spec.seed,
      round: r.reached,
    }));

  const boughtBy: Record<string, string[]> = {};
  for (const t of towers) boughtBy[t] = [];
  for (const r of results)
    for (const t of Object.keys(r.placed))
      if (boughtBy[t] && !boughtBy[t].includes(r.spec.bot)) boughtBy[t].push(r.spec.bot);

  const pathUses = scopes
    .filter((s) => s.scope === 'all' || !s.scope.includes(' '))
    .map((s) => pathUse(s.scope, s.runs));

  return {
    boughtBy,
    runaways,
    pathUse: pathUses,
    firstT5: firstT5Rows(results), // G6
    groups,
    dominance,
    winningShare,
    unused,
    walls,
    targets: targets(groups, bots, results),
  };
}

function targets(
  groups: GroupStats[],
  bots: readonly BotDef[],
  results: MatchResult[],
): TargetCheck[] {
  const out: TargetCheck[] = [];
  const byBot = new Map(bots.map((b) => [b.id, b]));
  for (const [md, gs] of groupBy(groups, (g) => `${g.map}|${g.difficulty}|${g.loadout}`)) {
    const [map, difficulty] = md.split('|') as [string, string];
    const cellRuns = results.filter(
      (r) => `${r.spec.map}|${r.spec.difficulty}|${r.spec.loadout}` === md,
    );
    if (cellRuns.some(partial)) continue;
    const winners = gs.filter((g) => g.wonCell);
    const names = winners.map((g) => g.bot).join(', ') || 'none';
    if (difficulty === 'easy') {
      out.push({
        difficulty,
        map,
        target: 'Easy: beatable by most bots (> half)',
        pass: winners.length > gs.length / 2,
        detail: `${winners.length}/${gs.length} bots win (${names})`,
      });
    } else if (difficulty === 'medium') {
      const strategies = winners.filter((g) => !byBot.get(g.bot)?.control);
      out.push({
        difficulty,
        map,
        target: 'Medium: beatable by ≥ 2 strategies',
        pass: strategies.length >= 2,
        detail: `${strategies.length} strategies win (${names})`,
      });
    } else if (difficulty === 'hard') {
      const naive = gs.filter((g) => byBot.get(g.bot)?.control);
      for (const g of naive) {
        const d = g.medianReached;
        const pass = !g.wonCell && d >= NAIVE_DEATH_WINDOW[0] && d <= NAIVE_DEATH_WINDOW[1];
        out.push({
          difficulty,
          map,
          target: `Hard: naive bot dies by ~r30 (r${NAIVE_DEATH_WINDOW[0]}–r${NAIVE_DEATH_WINDOW[1]})`,
          pass,
          detail: g.wonCell ? 'naive bot WINS' : `median death r${d}`,
        });
      }
      const mixed = gs.filter((g) => g.bot === 'generalist');
      for (const g of mixed)
        out.push({
          difficulty,
          map,
          target: 'Hard: a good mixed strategy (generalist) wins',
          pass: g.wonCell,
          detail: g.wonCell
            ? `${g.wins}/${g.runs} seeds`
            : `median death r${g.medianReached}, ${g.wins}/${g.runs} wins`,
        });
      const solo = gs.filter((g) => byBot.get(g.bot)?.singleTower && g.wonCell);
      const hardWins = results.filter(
        (r) =>
          r.won &&
          r.spec.map === map &&
          r.spec.difficulty === 'hard' &&
          r.spec.loadout === gs[0]!.loadout,
      );
      const soloRuns = hardWins.filter((r) =>
        Object.values(runShare(r)).some((v) => v > SOLO_WIN_SHARE),
      );
      out.push({
        difficulty,
        map,
        target: `Hard: no single tower type wins alone (no single-tower bot wins; no win with one type > ${Math.round(SOLO_WIN_SHARE * 100)}%)`,
        pass: solo.length === 0 && soloRuns.length === 0,
        detail:
          solo.length || soloRuns.length
            ? `single-tower winners: ${solo.map((g) => g.bot).join(', ') || '-'}; one-type wins: ${soloRuns.length}`
            : `${hardWins.length} winning runs, none one-type`,
      });
    }
  }
  return out;
}
