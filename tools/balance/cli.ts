/**
 * `npm run balance -- [options]`: headless balance runner (P4-01).
 *
 *   --map <id|all|a,b>          maps (default all)
 *   --difficulty <id|all|a,b>   difficulties (default all)
 *   --challenge <id|all|a,b>    P4-24: play Challenges instead of Standard difficulties (replaces
 *                               --difficulty; reports group by challenge id)
 *   --bots <id,id|all>          bots (default all; ids in tools/balance/bots/index.ts)
 *   --seeds N                   seeds 1..N per cell (default 3)
 *   --rounds A-B                report rounds A..B; the sim plays 1..min(B, final) (default 1-80)
 *   --loadout none|default|none,default   none: no hero, no research (default). default: each
 *                               bot's own hero + research preset. A list runs each loadout
 *   --hero none|<hero id>       override the hero for every bot
 *   --research none|<preset>|<id,id>   override research (presets: tools/balance/loadouts.ts)
 *   --out <path.md|path.json>   write the report (both formats if the path has no extension)
 *   --json <path.json>          also write the raw JSON (results + analysis) there
 *   --title <text>              report title (default: the out file name)
 *   --workers N                 worker processes (default: available cores; 0 = in-process)
 *   --merge a.json,b.json       P5-60: play nothing; combine the results of earlier runs (their
 *                               --json / .json outputs) into one report (--out). Lets a big
 *                               matrix run in chunks (one process per map) on a busy machine.
 *
 * Runs on Node through tools/balance/launch.ts, which bundles this file (path aliases, JSON
 * imports) with Vite first. Deterministic per seed: the same arguments give the same report
 * apart from the timing lines.
 */
import { fork } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { basename, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashString } from '@sim/content';
import { analyze } from './analyze';
import { BOTS, botById } from './bots';
import { RESEARCH_PRESETS } from './loadouts';
import { runMatch, standardGameContent } from './match';
import { renderJson, renderMarkdown, type RunMeta } from './report';
import type { MatchResult, MatchSpec } from './types';
import { renderTowerXp, towerXpRows } from './towerXp'; // P5-56
import { progression } from '@data/progression'; // P5-56

export interface CliOptions {
  maps: string[];
  difficulties: string[];
  /** P4-24: Challenge ids; when set they replace `difficulties` (each runs on its own difficulty). */
  challenges: string[];
  bots: string[];
  seeds: number;
  rounds: [number, number];
  loadouts: ('none' | 'default')[];
  hero?: string | null;
  research?: string[];
  researchLabel?: string;
  out?: string;
  json?: string;
  title?: string;
  workers: number;
  /** P5-60: JSON files of earlier runs to combine instead of playing. */
  merge?: string[];
}

const list = (v: string, all: readonly string[], what: string): string[] => {
  if (v === 'all') return [...all];
  const xs = v
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const x of xs)
    if (!all.includes(x)) throw new Error(`unknown ${what} "${x}" (known: ${all.join(', ')})`);
  return xs;
};

/** Parse argv (without node + script). Throws on bad input. */
export function parseArgs(argv: readonly string[]): CliOptions {
  const c = standardGameContent();
  const maps = c.maps.map((m) => m.id);
  const diffs = c.difficulties.map((d) => d.id);
  const opts: CliOptions = {
    maps,
    difficulties: diffs,
    challenges: [],
    bots: BOTS.map((b) => b.id),
    seeds: 3,
    rounds: [1, 80],
    loadouts: ['none'],
    workers: Math.max(1, availableParallelism()),
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i]!;
    const val = (): string => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${flag} needs a value`);
      return v;
    };
    switch (flag) {
      case '--map':
      case '--maps':
        opts.maps = list(val(), maps, 'map');
        break;
      case '--difficulty':
      case '--difficulties':
        opts.difficulties = list(val(), diffs, 'difficulty');
        break;
      case '--challenge':
      case '--challenges':
        opts.challenges = list(
          val(),
          c.challenges.map((x) => x.id),
          'challenge',
        );
        break;
      case '--bots':
      case '--bot':
        opts.bots = list(
          val(),
          BOTS.map((b) => b.id),
          'bot',
        );
        break;
      case '--seeds': {
        const n = Number(val());
        if (!Number.isInteger(n) || n < 1) throw new Error('--seeds must be a positive integer');
        opts.seeds = n;
        break;
      }
      case '--rounds': {
        const m = /^(\d+)(?:-(\d+))?$/.exec(val());
        if (!m) throw new Error('--rounds must look like A-B');
        const a = Number(m[1]);
        const b = m[2] ? Number(m[2]) : a;
        if (a < 1 || b < a) throw new Error('--rounds needs 1 <= A <= B');
        opts.rounds = [a, b];
        break;
      }
      case '--loadout': {
        opts.loadouts = list(val(), ['none', 'default'], 'loadout') as ('none' | 'default')[];
        break;
      }
      case '--hero': {
        const v = val();
        if (v === 'none') opts.hero = null;
        else if (c.heroes.some((h) => h.id === v)) opts.hero = v;
        else
          throw new Error(`unknown hero "${v}" (known: ${c.heroes.map((h) => h.id).join(', ')})`);
        break;
      }
      case '--research': {
        const v = val();
        const preset = RESEARCH_PRESETS[v];
        if (preset) opts.research = [...preset];
        else
          opts.research = list(
            v,
            c.research.map((r) => r.id),
            'research node',
          );
        opts.researchLabel = v;
        break;
      }
      case '--out':
        opts.out = val();
        break;
      case '--json':
        opts.json = val();
        break;
      case '--title':
        opts.title = val();
        break;
      case '--merge':
        opts.merge = val()
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean);
        break;
      case '--workers': {
        const n = Number(val());
        if (!Number.isInteger(n) || n < 0) throw new Error('--workers must be an integer >= 0');
        opts.workers = n;
        break;
      }
      default:
        throw new Error(`unknown option "${flag}" (see the header of tools/balance/cli.ts)`);
    }
  }
  return opts;
}

/** Loadout label for the report. */
export function loadoutLabel(o: CliOptions, loadout: 'none' | 'default'): string {
  const parts: string[] = [loadout];
  if (o.hero !== undefined) parts.push(`hero=${o.hero ?? 'none'}`);
  if (o.research) parts.push(`research=${o.researchLabel ?? 'custom'}`);
  return parts.join(',');
}

/** Every match of a run, in a stable order (loadout, map, difficulty, bot, seed). */
export function buildSpecs(o: CliOptions): MatchSpec[] {
  const out: MatchSpec[] = [];
  for (const loadout of o.loadouts) {
    const label = loadoutLabel(o, loadout);
    for (const map of o.maps)
      for (const difficulty of o.challenges.length > 0 ? o.challenges : o.difficulties)
        for (const botId of o.bots) {
          const bot = botById(botId);
          const hero = o.hero !== undefined ? o.hero : loadout === 'default' ? bot.hero : null;
          const research =
            o.research ??
            (loadout === 'default' ? [...(RESEARCH_PRESETS[bot.research] ?? [])] : []);
          for (let seed = 1; seed <= o.seeds; seed++)
            out.push({
              map,
              difficulty,
              ...(o.challenges.length > 0 ? { challenge: difficulty } : {}),
              bot: botId,
              seed,
              rounds: o.rounds,
              hero,
              research,
              loadout: label,
            });
        }
  }
  return out;
}

/** Run specs on a pool of child processes (or in-process when workers = 0). Spec order kept. */
export async function runAll(
  specs: MatchSpec[],
  workers: number,
  workerUrl: URL | null,
  onDone?: (r: MatchResult, done: number) => void,
): Promise<MatchResult[]> {
  const results: MatchResult[] = new Array(specs.length);
  let done = 0;
  if (workers === 0 || !workerUrl) {
    specs.forEach((s, i) => {
      results[i] = runMatch(s);
      onDone?.(results[i]!, ++done);
    });
    return results;
  }
  // Longest jobs first (Hard, then Medium) so the pool drains evenly.
  const weight = (s: MatchSpec): number =>
    s.difficulty === 'hard' ? 3 : s.difficulty === 'medium' ? 2 : 1;
  const queue = specs
    .map((s, i) => i)
    .sort((a, b) => weight(specs[b]!) - weight(specs[a]!) || a - b);
  const n = Math.min(workers, specs.length);
  await Promise.all(
    Array.from(
      { length: n },
      () =>
        new Promise<void>((resolve, reject) => {
          const w = fork(fileURLToPath(workerUrl), [], {
            stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
          });
          let current = -1;
          const next = (): void => {
            const i = queue.shift();
            if (i === undefined) {
              w.disconnect();
              resolve();
              return;
            }
            current = i;
            w.send(specs[i]!);
          };
          w.on('message', (r: MatchResult) => {
            results[current] = r;
            onDone?.(r, ++done);
            next();
          });
          w.on('error', reject);
          w.on('exit', (code) => {
            if (code && current >= 0 && results[current] === undefined)
              reject(new Error(`worker exited with code ${code} during match ${current}`));
          });
          next();
        }),
    ),
  );
  return results;
}

export async function main(argv: readonly string[], workerUrl: URL | null): Promise<void> {
  const o = parseArgs(argv);
  if (o.merge) {
    mergeRuns(o, argv);
    return;
  }
  const specs = buildSpecs(o);
  const t0 = performance.now();
  console.log(
    `balance: ${specs.length} matches (${o.loadouts.length} loadouts × ${o.maps.length} maps × ${o.challenges.length > 0 ? o.challenges.length : o.difficulties.length} difficulties × ${o.bots.length} bots × ${o.seeds} seeds) on ${o.workers} worker(s)`,
  );
  const results = await runAll(specs, o.workers, workerUrl, (r, n) => {
    const s = r.spec;
    const res = r.won
      ? `WIN ${r.finalLives}/${r.startLives}`
      : r.lost
        ? `lost r${r.reached}`
        : `alive r${r.reached}`;
    console.log(
      `  [${n}/${specs.length}] ${s.loadout} ${s.map} ${s.difficulty} ${s.bot} s${s.seed}: ${res} (${r.ms} ms)`,
    );
  });
  const wallMs = performance.now() - t0;
  const c = standardGameContent();
  const towers = c.towers.map((t) => t.id);
  const bots = o.bots.map(botById);
  const sections = o.loadouts.map((l) => {
    const label = loadoutLabel(o, l);
    const rs = results.filter((r) => r.spec.loadout === label);
    return { loadout: label, analysis: analyze(rs, towers, bots) };
  });
  const title = o.title ?? (o.out ? basename(o.out, extname(o.out)) : 'balance run');
  const meta: RunMeta = {
    title,
    command: `npm run balance -- ${shownArgs(argv).join(' ')}`.trim(),
    contentHash: hashOfContent(),
    maps: o.maps,
    difficulties: o.challenges.length > 0 ? o.challenges : o.difficulties,
    bots: o.bots,
    seeds: Array.from({ length: o.seeds }, (_, i) => i + 1),
    rounds: o.rounds,
    loadouts: o.loadouts.map((l) => loadoutLabel(o, l)),
    workers: o.workers,
    wallMs,
    matches: specs.length,
  };
  // P5-56: the Tower XP section goes before the details (so the stdout summary shows it too)
  const cap = progression.towerXp.maxPerMatch;
  const xpMd = renderTowerXp(towerXpRows(results, c, cap), cap).join('\n');
  const raw = renderMarkdown(meta, sections, BOTS);
  const at = raw.indexOf('\n## Details');
  const md = at > 0 ? `${raw.slice(0, at)}\n${xpMd}${raw.slice(at)}` : `${raw}\n${xpMd}`;
  if (o.out) {
    mkdirSync(dirname(o.out), { recursive: true });
    const ext = extname(o.out);
    if (ext === '.json') writeFileSync(o.out, renderJson(meta, sections, results));
    else if (ext === '.md') writeFileSync(o.out, md);
    else {
      writeFileSync(`${o.out}.md`, md);
      writeFileSync(`${o.out}.json`, renderJson(meta, sections, results));
    }
    console.log(
      `balance: wrote ${o.out}${ext ? '' : '.md/.json'} in ${(wallMs / 1000).toFixed(1)} s`,
    );
  }
  if (o.json) {
    mkdirSync(dirname(o.json), { recursive: true });
    writeFileSync(o.json, renderJson(meta, sections, results));
  }
  if (!o.out) {
    // No --out: print the summary and targets only.
    const cut = md.indexOf('\n## Details');
    console.log(cut > 0 ? md.slice(0, cut) : md);
  }
}

/**
 * P5-60 `--merge`: re-analyse the results of several earlier runs as one. Maps, difficulties,
 * bots, seeds and loadouts are the union of the inputs (in first-seen order); the wall time is
 * the sum of theirs. A result present in two inputs (same spec) is kept once (the later one).
 */
function mergeRuns(o: CliOptions, argv: readonly string[]): void {
  const metas: RunMeta[] = [];
  const bySpec = new Map<string, MatchResult>();
  for (const f of o.merge ?? []) {
    const j = JSON.parse(readFileSync(f, 'utf8')) as { meta: RunMeta; results: MatchResult[] };
    metas.push(j.meta);
    for (const r of j.results) bySpec.set(JSON.stringify(r.spec), r);
  }
  const results = [...bySpec.values()];
  const uniq = (xs: (string | number)[]): never[] => [...new Set(xs)] as never[];
  const loadouts: string[] = uniq(results.map((r) => r.spec.loadout));
  const c = standardGameContent();
  const towers = c.towers.map((t) => t.id);
  const botIds: string[] = uniq(results.map((r) => r.spec.bot));
  const bots = BOTS.filter((b) => botIds.includes(b.id));
  const sections = loadouts.map((label) => ({
    loadout: label,
    analysis: analyze(
      results.filter((r) => r.spec.loadout === label),
      towers,
      bots,
    ),
  }));
  const hashes: string[] = uniq(metas.map((m) => m.contentHash));
  const meta: RunMeta = {
    title: o.title ?? (o.out ? basename(o.out, extname(o.out)) : 'merged balance run'),
    command: `npm run balance -- ${shownArgs(argv).join(' ')}`.trim(),
    contentHash: hashes.join('+'),
    maps: uniq(results.map((r) => r.spec.map)),
    difficulties: uniq(results.map((r) => r.spec.difficulty)),
    bots: BOTS.map((b) => b.id).filter((id) => botIds.includes(id)),
    seeds: (uniq(results.map((r) => r.spec.seed)) as number[]).sort((a, b) => a - b),
    rounds: metas[0]?.rounds ?? [1, 80],
    loadouts,
    workers: Math.max(0, ...metas.map((m) => m.workers)),
    wallMs: metas.reduce((a, m) => a + m.wallMs, 0),
    matches: results.length,
  };
  const md = renderMarkdown(meta, sections, BOTS);
  if (o.out) {
    mkdirSync(dirname(o.out), { recursive: true });
    if (extname(o.out) === '.json') writeFileSync(o.out, renderJson(meta, sections, results));
    else writeFileSync(o.out, md);
  }
  if (o.json) writeFileSync(o.json, renderJson(meta, sections, results));
  console.log(`balance: merged ${results.length} matches from ${metas.length} file(s)`);
  if (!o.out) {
    const cut = md.indexOf('\n## Details');
    console.log(cut > 0 ? md.slice(0, cut) : md);
  }
}

/** argv for the report header, without the scratch `--json <path>`. */
function shownArgs(argv: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--json') i++;
    else out.push(argv[i]!);
  }
  return out;
}

function hashOfContent(): string {
  return hashString(JSON.stringify(standardGameContent()));
}
