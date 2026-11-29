/**
 * Shared types for the headless balance runner (P4-01). Everything here is plain JSON so match
 * results can cross worker threads and be written to `--out x.json` unchanged.
 */

/**
 * Target upgrade tiers [path A, path B] or (P6-00) [A, B, C] for 3-path towers. A missing path
 * means 0. The bot buys the largest target first (ties: earlier path), so 5-2-0 / 0-2-5 builds
 * never hit the crosspath wall.
 */
export type TierPair = readonly [number, number] | readonly [number, number, number];

/**
 * One step of a bot's build order (tools/balance/policy.ts runs them).
 *
 * - `have`: own at least `from + count` towers of `tower`, and copies `from` .. `from + count - 1`
 *   (purchase order; `from` defaults to 0) at least `tiers`. Buys copies first, then upgrades copy by copy. A goal the upgrade rule
 *   forbids (3/3, a cap) is dropped with a note in the run log, never retried.
 * - `hero`: place the match's hero (only if the bot has one this run).
 *
 * `due` makes it a deadline: from round `due - DUE_LEAD` on, unmet due goals jump to the front of
 * the queue, and the round each one is met is recorded under `tag` (reported as a milestone).
 */
export type Goal =
  | {
      kind: 'have';
      tower: string;
      count: number;
      tiers?: TierPair;
      /** Skip the first `from` copies: the goal is about copies from .. from + count - 1. */
      from?: number;
      due?: number;
      tag?: string;
      /**
       * P6-60: not considered before this round (the goal and its saving wait). Used for T5
       * ultimates: from `minRound` on the bot saves for it like any goal, so it buys the T5 "late,
       * when cash allows" without starving the early defence. Only read for `goals` (the
       * `repeat` block ignores it).
       */
      minRound?: number;
      /**
       * P6-60: place new copies with support placement (near the army, like Radar), for an aura
       * build of an attack tower (Pulse Support Uplink).
       */
      support?: boolean;
    }
  | { kind: 'hero'; due?: number; tag?: string };

/** A bot strategy: a fixed build order, then a repeating late-game block. */
export interface BotDef {
  id: string;
  name: string;
  /** One line for the report. */
  summary: string;
  /** Build order, run strictly in order (the bot saves up for the next unmet goal). */
  goals: Goal[];
  /**
   * After `goals`: this block repeats with every `have.count` multiplied by k = 1, 2, 3, ... (the
   * base counts are usually small). Empty = the bot stops spending once `goals` are done.
   */
  repeat: Goal[];
  /** Hero used when the run's loadout is `default`. null = no hero. */
  hero: string | null;
  /** Research preset (tools/balance/loadouts.ts) used when the run's loadout is `default`. */
  research: string;
  /** True for bots that are expected to fail (naive): excluded from "good strategy" targets. */
  control?: boolean;
  /** True for bots that place a single tower type (the "no single tower wins Hard" target). */
  singleTower?: boolean;
}

/** One match to run. */
export interface MatchSpec {
  map: string;
  difficulty: string;
  bot: string;
  seed: number;
  /**
   * P4-24: a Challenge id. When set, `difficulty` holds the same id (so reports group by it) and
   * the match runs on the challenge's own difficulty with its rules.
   */
  challenge?: string;
  /** Rounds reported: [from, to]. The sim always plays from round 1; to = min(to, final round). */
  rounds: [number, number];
  /** Hero id, or null for none. */
  hero: string | null;
  /** Research node ids (already expanded from a preset). */
  research: string[];
  /** Label for the loadout (`none`, `default`, a preset name), for the report. */
  loadout: string;
}

export interface RoundStat {
  round: number;
  /** Lives lost in this round (leaks; a round that ends the game counts every life it took). */
  livesLost: number;
  lives: number;
  /** Cash at the end of the round (after the round bonus). */
  cash: number;
  /** Cash + everything spent on towers still standing (sell-free "net worth"). */
  worth: number;
  /** Most live units at once during the round. */
  peakUnits: number;
  /** Wall-clock milliseconds the round took to simulate (perf hint; not deterministic). */
  ms?: number;
}

export interface MatchResult {
  spec: MatchSpec;
  /** Last round played (the round the bot died in, or the final round). */
  reached: number;
  won: boolean;
  /** Lives ran out, or the match was aborted (false for a win and for a run cut short by `rounds[1]`). */
  lost: boolean;
  /** Set when the runner stopped the match (live-unit cap); counted as lost. */
  aborted?: string;
  startLives: number;
  finalLives: number;
  finalRound: number;
  rounds: RoundStat[];
  /** Damage proxy by tower type: HP of every layer popped, credited to the popping tower. */
  damage: Record<string, number>;
  /**
   * P5-56: layers popped per tower type (`layerPopped` with a tower; heroes as `hero:<id>`), the
   * tower-XP source. Absent in results written before P5-56.
   */
  pops?: Record<string, number>;
  /** P5-56: economy $ paid out per tower type (`towerCash`), the other tower-XP source. */
  cash?: Record<string, number>;
  /**
   * P5-56: tower XP per type (uncapped, `progression.towerXp` rates, start XP 0) at the end of
   * each round played, index = round - 1. Read with the `xpRequired` gates for "T3 in round N".
   */
  xpByRound?: Record<string, number[]>;
  /** Tower types the bot placed, with how many copies (heroes as `hero:<id>`). */
  placed: Record<string, number>;
  /** Highest tiers reached per tower type, "a/b". */
  maxTiers: Record<string, string>;
  /**
   * G6-fix-t5: round (build phase before it) of the first Tier 5 the bot bought, 0 = none.
   * Absent in results written before G6.
   */
  firstT5?: number;
  /** G6-fix-t5: tower type of that first T5 ("" = none). */
  firstT5Tower?: string;
  /** P6-60: every copy's tiers at the end ("a/b/c"), per tower type, purchase order. */
  builds?: Record<string, string[]>;
  /** Lives lost per lane id. */
  leaksByLane: Record<string, number>;
  /**
   * Enemy pressure heatmap: per lane id, `HEAT_BUCKETS` buckets along the lane (entry → Core) of
   * RBE × seconds spent there by live units. A heavy last bucket = defence is being overrun.
   */
  heat: Record<string, number[]>;
  /** Goal tags → round met (0 = never). */
  milestones: Record<string, number>;
  /** Goals dropped as impossible, with the reason. */
  notes: string[];
  /** Ability uses by ability id. */
  abilities: Record<string, number>;
  /** Snapshot hash at the end (determinism check). */
  hash: string;
  /**
   * P5-60 (G4 F8 tail): simulated round time of the whole match in seconds at 1× speed (ticks
   * while a round runs / 60). Build phases are not in it (a player spends them freely).
   */
  simSeconds: number;
  /** Wall-clock ms for the whole match. */
  ms: number;
  /** CPU ms (user + system) of the match: steadier than `ms` on a shared machine. */
  cpuMs: number;
}

export const HEAT_BUCKETS = 10;
