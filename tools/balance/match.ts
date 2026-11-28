/**
 * One headless match: a bot plays a map × difficulty from round 1 (P4-01). Pure Node, no DOM, no
 * Phaser; deterministic for a given (content, spec): the only randomness is the planner's seeded
 * noise and the sim's own seeded RNG. Wall-clock timings (`ms`) are the only non-deterministic
 * fields and are excluded from `hash`.
 *
 * Measurements (all read from sim events, never from sim internals):
 *   - lives lost per round: Σ `unitLeaked.livesLost` (capped at the lives left)
 *   - damage by tower type: every `layerPopped` credits the popped layer's HP (× 2 if the unit
 *     spawned fortified) to the popping tower's type. Overkill into children is counted by the
 *     children's own pops, so the total equals the RBE destroyed. Pops by support drops or with
 *     no tower are credited to `(none)`.
 *   - peak live units per round (perf signal; see UNIT_CAP)
 *   - heatmap: every HEAT_EVERY ticks, each live unit adds (its remaining RBE × HEAT_EVERY / 60)
 *     to the bucket of its lane it is in (distance / lane length).
 */
import { loadContent } from '@data/validate';
import { standardContent } from '@data/standard';
import type { GameContent } from '@data/schemas';
import { hashString } from '@sim/content';
import { MOD_FORTIFIED } from '@sim/masks';
import { createWorld } from '@sim/world';
import { botById } from './bots';
import { Planner } from './planner';
import { ABILITY_EVERY, BotRunner } from './policy';
import { HEAT_BUCKETS, type MatchResult, type MatchSpec, type RoundStat } from './types';

/** Heatmap sample interval, ticks. */
export const HEAT_EVERY = 30;
/** Hard cap on one round's length, ticks (15 min of round time). */
export const ROUND_TICK_CAP = 60 * 900;
/**
 * Live-unit cap. Above it the match is stopped and counted as lost: regen children inherit their
 * round's origin type, so a regen round the defence cannot pop faster than it regrows grows
 * exponentially (seen: 100k+ units in one round, minutes of CPU and GBs of memory).
 */
export const UNIT_CAP = 10000;

let cached: GameContent | null = null;

/** The standard content bundle, validated once per process. */
export function standardGameContent(): GameContent {
  cached ??= loadContent(JSON.parse(JSON.stringify(standardContent)), { partial: true });
  return cached;
}

const now = (): number => performance.now();

export function runMatch(
  spec: MatchSpec,
  content: GameContent = standardGameContent(),
): MatchResult {
  const t0 = now();
  const cpu0 = process.cpuUsage();
  const bot = botById(spec.bot);
  const world = createWorld(
    {
      content,
      mapId: spec.map,
      difficultyId: spec.difficulty,
      hero: spec.hero,
      research: spec.research,
    },
    spec.seed,
  );
  const c = world.content;
  const planner = new Planner(world, spec.seed);
  const runner = new BotRunner(world, bot, spec.hero, planner);

  // ── event taps ──────────────────────────────────────────────────────────────────────────
  const typeOf = new Map<number, string>();
  const placed: Record<string, number> = {};
  const damage: Record<string, number> = {};
  const abilities: Record<string, number> = {};
  const leaksByLane: Record<string, number> = {};
  const fortified = new Set<number>();
  const unitHp = new Map<string, number>();
  for (const u of c.units) unitHp.set(u.def.id, u.def.hp);
  let roundLeak = 0;

  world.events.on('towerPlaced', (e) => {
    const key = c.heroes.has(e.towerType) ? `hero:${e.towerType}` : e.towerType;
    typeOf.set(e.towerId, key);
    placed[key] = (placed[key] ?? 0) + 1;
  });
  world.events.on('unitSpawned', (e) => {
    if (e.modifiers & MOD_FORTIFIED) fortified.add(e.unitId);
  });
  world.events.on('layerPopped', (e) => {
    let hp = unitHp.get(e.unitType) ?? 1;
    if (fortified.delete(e.unitId)) hp *= 2;
    const key = e.towerId >= 0 ? (typeOf.get(e.towerId) ?? '(unknown)') : '(none)';
    damage[key] = (damage[key] ?? 0) + hp;
  });
  world.events.on('unitLeaked', (e) => {
    roundLeak += e.livesLost;
    leaksByLane[e.lane] = (leaksByLane[e.lane] ?? 0) + e.livesLost;
  });

  const heatArr = c.lanes.map(() => new Float64Array(HEAT_BUCKETS));
  const sampleHeat = (): void => {
    const u = world.units;
    for (let i = 0; i < u.count; i++) {
      if (!u.alive[i]) continue;
      const lane = c.lanes[u.lane[i]!]!;
      const cu = c.units[u.type[i]!]!;
      let b = Math.floor((u.distance[i]! / lane.length) * HEAT_BUCKETS);
      if (b >= HEAT_BUCKETS) b = HEAT_BUCKETS - 1;
      if (b < 0) b = 0;
      heatArr[u.lane[i]!]![b]! += ((cu.childRbe + u.hp[i]!) * HEAT_EVERY) / 60;
    }
  };

  // ── play ───────────────────────────────────────────────────────────────────────────────
  const finalRound = c.difficulty.finalRound;
  const last = Math.min(spec.rounds[1], finalRound);
  const startLives = world.state.lives;
  const rounds: RoundStat[] = [];
  let reached = 0;
  let aborted = '';
  for (let r = 1; r <= last; r++) {
    const tr = now();
    runner.build(r);
    const livesBefore = world.state.lives;
    roundLeak = 0;
    world.enqueue({ type: 'startRound' });
    world.tick();
    let ticks = 0;
    let peak = 0;
    while (world.state.phase === 'round' && ticks < ROUND_TICK_CAP && !aborted) {
      if (ticks % ABILITY_EVERY === 0)
        runner.abilities((id) => (abilities[id] = (abilities[id] ?? 0) + 1));
      if (ticks % HEAT_EVERY === 0) sampleHeat();
      if (world.units.count > peak) {
        peak = world.units.count;
        if (peak > UNIT_CAP)
          aborted = `r${r}: more than ${UNIT_CAP} live units (regen growth outran the defence); match stopped`;
      }
      world.tick();
      ticks++;
    }
    reached = r;
    let worth = world.state.cash;
    for (const t of world.towerList()) worth += t.state.spent;
    rounds.push({
      round: r,
      livesLost: Math.min(roundLeak, livesBefore),
      lives: world.state.lives,
      cash: world.state.cash,
      worth,
      peakUnits: peak,
      ms: Math.round(now() - tr),
    });
    if (ticks >= ROUND_TICK_CAP)
      runner.notes.push(`r${r}: round hit the ${ROUND_TICK_CAP}-tick cap`);
    if (aborted || world.state.phase === 'lost' || world.state.phase === 'won') break;
  }
  if (aborted) runner.notes.push(aborted);

  const maxTiers: Record<string, string> = {};
  for (const t of world.towerList()) {
    if (t.state.hero) continue;
    const prev = maxTiers[t.state.type];
    const cur = `${t.state.tiers[0]}/${t.state.tiers[1]}`;
    if (!prev || tierRank(cur) > tierRank(prev)) maxTiers[t.state.type] = cur;
  }
  const heat: Record<string, number[]> = {};
  c.lanes.forEach((l, i) => (heat[l.id] = Array.from(heatArr[i]!, (v) => Math.round(v))));
  // A runaway match counts as lost in the round it ran away (a phone would not survive it either).
  const lost = world.state.phase === 'lost' || aborted !== '';

  return {
    spec,
    reached,
    won: world.state.phase === 'won' && !aborted,
    aborted: aborted || undefined,
    lost,
    startLives,
    finalLives: world.state.lives,
    finalRound,
    rounds,
    damage: roundValues(damage),
    placed,
    maxTiers,
    leaksByLane,
    heat,
    milestones: { ...runner.milestones },
    notes: runner.notes,
    abilities,
    hash: hashString(JSON.stringify(world.snapshot())),
    ms: Math.round(now() - t0),
    cpuMs: cpuMsSince(cpu0),
  };
}

const cpuMsSince = (c0: NodeJS.CpuUsage): number => {
  const d = process.cpuUsage(c0);
  return Math.round((d.user + d.system) / 1000);
};

const tierRank = (s: string): number => {
  const [a, b] = s.split('/').map(Number) as [number, number];
  return Math.max(a, b) * 10 + Math.min(a, b);
};

const roundValues = (r: Record<string, number>): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const k of Object.keys(r).sort()) out[k] = Math.round(r[k]!);
  return out;
};
