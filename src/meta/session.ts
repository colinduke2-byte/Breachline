/**
 * One match's meta bookkeeping (no Phaser, no DOM): listens to a world's events and
 * - counts pops / economy cash per tower TYPE (profile `stats.pops`; sold towers keep counting),
 * - P5-56: pays the tower XP the SIM earned live this match (`world.towerXpEarned`, which also
 *   gates upgrades mid-match), minus what an earlier award of the match paid (`progress.xpPaid`),
 *   so the profile ends at start + earned exactly once. Worlds without `unlocks.xpRates` fall
 *   back to the counted pops / cash (`towerXpGain`), as before P5-56.
 * - autosaves a `MatchSave` at every round end that lands in the build phase (Nonstop: the chained next round too),
 * - pays the match into the profile on `gameWon` / `gameLost` (`applyMatchOutcome`), removes the
 *   Support Drops used from the inventory, clears the save, and exposes the `MatchEndSummary`.
 *
 * Freeplay: the win is paid at `gameWon` (`progress.awarded`); a later `gameLost` pays only the
 * extra rounds ('freeplayEnd'). Quitting without saving = `abandon()` (drops used are consumed;
 * P5-56: the tower XP earned so far is paid, nothing else). Leaving without
 * `abandon()` keeps the last round-end save for "Continue"; a new match that replaces that save
 * pays its tower XP (`MetaService.beginNewMatch` → `quitTowerXpFromSave`).
 *
 * Listeners copy what they need from the pooled payloads (events.ts rule) and never mutate the
 * world. Per-pop cost: one Map lookup and one counter increment.
 */
import { TICK_RATE } from '@sim/constants';
import type { World, WorldSnapshot } from '@sim/world';
import { towerXpFrom } from '@sim/towerXp'; // P5-56
import {
  emptyProgress,
  type MatchProgress,
  type MatchSave,
  type MatchSaveConfig,
} from './matchSave';
import {
  applyMatchOutcome,
  applyTowerXpOnly,
  awardsProgress,
  consumeSupportDrops,
  roundsSurvived,
  type MatchEndSummary,
  type MatchResultKind,
} from './progression';
import { recordModeMatch, type ModeBest, type ModeStorage } from './modeRecords';
import { xpBoostMul } from './dailyReward'; // P5-65
import {
  loadDeviceExtras,
  markSeen,
  recordMatchStats,
  updateExtras,
  type ExtrasStorage,
} from './extras'; // P5-65
import { withDaily, withProfileState } from './profileState'; // G5 F5
import {
  applyUnlocks,
  evaluateAchievements,
  toUnlockedLines,
  type WithAchievements,
} from './achievements'; // P5-66
import { utcDay } from './dailyReward'; // P5-66
import type { Profile } from './schema';
import type { MetaWorldInputs } from './worldInputs';

/** What a session needs from the meta service (MetaService implements it; tests fake it). */
export interface MetaHost {
  readonly profile: Readonly<Profile>;
  commit(next: Profile): void;
  saveMatch(save: MatchSave): void;
  clearMatch(): void;
  now(): number;
}

export interface MatchSessionOptions {
  config: MatchSaveConfig;
  /** The inputs the world was created with (stored in the save for an identical resume). */
  inputs: MetaWorldInputs;
  /** Write round-end saves. Default: on except in Sandbox. */
  autosave?: boolean;
  /** Progress of a resumed save. */
  progress?: MatchProgress;
  /** G3 F4: the resumed save's `matchId` (absent = a new match: one is generated). */
  matchId?: string;
  /** Called once per award (win, loss, Freeplay end) with the summary to show. */
  onSummary?: (summary: MatchEndSummary) => void;
  /**
   * P5-41: where Boss Rush / Daily best scores go. Omitted = localStorage when there is one
   * (none in Node tests = nothing recorded); null = never record.
   */
  modeRecordStorage?: ModeStorage | null;
  /**
   * P5-65: where the stats, the Bestiary's seen list and the daily XP boost live (src/meta/extras.ts).
   * Omitted = localStorage when there is one; null = never read or write them.
   */
  extrasStorage?: ExtrasStorage | null;
}

const bump = (rec: Record<string, number>, key: string, n: number): void => {
  rec[key] = (rec[key] ?? 0) + n;
};

/** G3 F4: how many award tokens a profile keeps (newest last). */
export const PAID_AWARDS_KEPT = 16;

/**
 * G3 F4: the idempotency token of one award of one match. A win and the Freeplay end of the same
 * run are different awards; a loss ends the match.
 */
export function awardToken(matchId: string, result: MatchResultKind, round: number): string {
  return result === 'won' ? `${matchId}:won` : `${matchId}:${result}:${round}`;
}

// P5-56
/** Idempotency token of a match's quit payment (tower XP only). */
export const quitToken = (matchId: string): string => `${matchId}:quit`;

/**
 * P5-56: the tower XP a stored save earned and has not been paid (its snapshot's live-XP
 * counters with the save's rates, minus `progress.xpPaid`), for a save that is given up
 * without being resumed. {} for Sandbox, pre-P5-56 saves (no rates or counters) and nothing due.
 */
export function quitTowerXpFromSave(save: MatchSave): Record<string, number> {
  const rates = save.inputs.unlocks?.xpRates;
  const st = (save.snapshot as Partial<WorldSnapshot>).state;
  if (!rates || !st?.towerXpPops || !awardsProgress(save.config.mode)) return {};
  const paid = save.progress.xpPaid ?? {};
  const out: Record<string, number> = {};
  const types = new Set([...Object.keys(st.towerXpPops), ...Object.keys(st.towerXpCash ?? {})]);
  for (const type of types) {
    const earned = towerXpFrom(st.towerXpPops[type] ?? 0, st.towerXpCash?.[type] ?? 0, rates);
    const g = earned - (paid[type] ?? 0);
    if (g > 0) out[type] = g;
  }
  return out;
}
// end P5-56

let idCounter = 0;
/** A match id unique enough for one player's saves (meta only; the sim never sees it). */
export function newMatchId(now: number): string {
  idCounter = (idCounter + 1) % 0x10000;
  const rnd = Math.floor(Math.random() * 0x100000000);
  return `${now.toString(36)}-${idCounter.toString(36)}-${rnd.toString(36)}`;
}

export class MatchSession {
  private world: World | null = null;
  private offs: (() => void)[] = [];
  private readonly types = new Map<number, string>();
  private readonly progress: MatchProgress;
  private readonly autosave: boolean;
  private finished = false;
  private last: MatchEndSummary | null = null;
  private lastMode: { best: ModeBest; improved: boolean } | null = null;
  /** G3 F4: stable across resumes (stored in the save). */
  readonly matchId: string;
  // P5-65: stats bookkeeping, flushed to the extras at round ends, awards and abandon
  private readonly seen = new Set<string>();
  private readonly bossTypes = new Set<string>();
  private readonly bossIds = new Set<number>();
  private placed: Record<string, number> = {};
  private bossKills = 0;
  private lastTick = 0;
  private heroPending: boolean;
  // P5-66: tower types placed this match (for "win using only X") and layers popped per unit type
  private readonly towersUsed = new Set<string>();
  private unitPops: Record<string, number> = {};

  constructor(
    private readonly host: MetaHost,
    private readonly opts: MatchSessionOptions,
  ) {
    this.autosave = opts.autosave ?? opts.config.mode !== 'sandbox';
    this.matchId = opts.matchId ?? newMatchId(host.now());
    // a resumed match was counted for its hero when it started
    this.heroPending = opts.matchId === undefined && opts.progress === undefined;
    const p = opts.progress ?? emptyProgress();
    this.progress = {
      awarded: p.awarded,
      pops: { ...p.pops },
      cash: { ...p.cash },
      dropsConsumed: { ...p.dropsConsumed },
      ...(p.xpPaid ? { xpPaid: { ...p.xpPaid } } : {}), // P5-56
    };
  }

  /** The latest award's summary (null until the match ends or is won). */
  get summary(): MatchEndSummary | null {
    return this.last;
  }

  /** P5-41: the Boss Rush / Daily best after the latest award (null for other matches). */
  get modeRecord(): { best: ModeBest; improved: boolean } | null {
    return this.lastMode;
  }

  /** True after a loss or `abandon()`: the session no longer saves or pays. */
  get isFinished(): boolean {
    return this.finished;
  }

  /** A copy of the unpaid progress (tests, debugging). */
  progressSnapshot(): MatchProgress {
    return JSON.parse(JSON.stringify(this.progress)) as MatchProgress;
  }

  /** Start listening to `world` (a fresh or a restored one). Returns `detach`. */
  attach(world: World): () => void {
    this.detach();
    this.world = world;
    this.types.clear();
    for (const t of world.towerList()) {
      this.types.set(t.state.id, t.state.type);
      this.towersUsed.add(t.state.type); // P5-66: a resumed match starts from what is standing
    }
    // P5-56: a pre-P5-56 save has no `xpPaid`. Not yet awarded: nothing was paid. Already awarded
    // (Freeplay after the win): treat everything earned so far as paid, never pay it twice.
    if (!this.progress.xpPaid) {
      const paid: Record<string, number> = {};
      if (this.progress.awarded)
        for (const type of world.content.towers.keys()) {
          const e = world.towerXpEarned(type);
          if (e > 0) paid[type] = e;
        }
      this.progress.xpPaid = paid;
    }
    // end P5-56
    this.bossTypes.clear();
    this.bossIds.clear();
    for (const u of world.content.units) if (u.def.boss) this.bossTypes.add(u.def.id);
    this.lastTick = world.state.tick;
    const ev = world.events;
    this.offs = [
      ev.on('towerPlaced', (e) => {
        this.types.set(e.towerId, e.towerType);
        this.placed[e.towerType] = (this.placed[e.towerType] ?? 0) + 1;
        this.towersUsed.add(e.towerType);
      }),
      ev.on('unitSpawned', (e) => {
        this.seen.add(e.unitType);
        if (this.bossTypes.has(e.unitType)) this.bossIds.add(e.unitId);
      }),
      ev.on('unitRemoved', (e) => {
        if (e.reason === 'destroyed' && this.bossIds.delete(e.unitId)) this.bossKills++;
      }),
      ev.on('layerPopped', (e) => {
        this.unitPops[e.unitType] = (this.unitPops[e.unitType] ?? 0) + 1; // P5-66
        if (e.towerId < 0) return;
        const type = this.types.get(e.towerId);
        if (type !== undefined) bump(this.progress.pops, type, 1);
      }),
      ev.on('towerCash', (e) => {
        const type = this.types.get(e.towerId);
        if (type !== undefined && e.amount > 0) bump(this.progress.cash, type, e.amount);
      }),
      ev.on('roundEnded', () => {
        this.flushExtras(null);
        if (this.autosave) this.saveAt(true);
      }),
      ev.on('gameWon', () => this.award('won')),
      ev.on('gameLost', () => this.award(this.progress.awarded ? 'freeplayEnd' : 'lost')),
    ];
    return () => this.detach();
  }

  detach(): void {
    for (const off of this.offs) off();
    this.offs = [];
    this.world = null;
  }

  /**
   * Save now if the match is in the build phase, or a Nonstop chained round (tab hidden, quit to menu). Returns true if a
   * save was written. Outside a round end, mid-round states are never saved: quitting mid-round
   * keeps the last round-end save.
   */
  saveNow(): boolean {
    return this.saveAt(false);
  }

  /**
   * G3 F2: `roundEnd` = called from the `roundEnded` listener (end of the tick, after flush).
   * In Nonstop the next round has already started in that tick (phase 'round'), so the chained
   * round end is saved mid-round. That snapshot is taken at a tick boundary and restores exactly
   * (tests/game/g3-nonstop-resume.test.ts).
   */
  private saveAt(roundEnd: boolean): boolean {
    const w = this.world;
    if (!w || this.finished || !this.autosave) return false;
    const phase = w.state.phase;
    const chained = roundEnd && phase === 'round' && w.ruleMods.nonstop;
    if (phase !== 'build' && !chained) return false;
    const snapshot = w.snapshot();
    this.host.saveMatch({
      version: 1,
      matchId: this.matchId,
      savedAt: this.host.now(),
      config: { ...this.opts.config },
      label: { mapName: w.content.map.name, round: w.state.round },
      inputs: JSON.parse(JSON.stringify(this.opts.inputs)) as MetaWorldInputs,
      progress: this.progressSnapshot(),
      snapshot,
    });
    return true;
  }

  // P5-56
  /** Quit / Restart: tower XP only, same no-double-count rule as the awards (earned − xpPaid). */
  private payQuitXp(): void {
    const w = this.world;
    if (!w || !w.unlocks.xpRates || !awardsProgress(this.opts.config.mode)) return;
    const gains = this.liveXpGain(w);
    const paid: Record<string, number> = {};
    for (const type of w.content.towers.keys()) {
      const e = w.towerXpEarned(type);
      if (e > 0) paid[type] = e;
    }
    this.progress.xpPaid = paid;
    if (Object.keys(gains).length === 0) return;
    const before = this.host.profile as Profile;
    const token = quitToken(this.matchId);
    if ((before.paidAwards ?? []).includes(token)) return;
    const next = applyTowerXpOnly(before, gains, w.content.content, this.host.now());
    const tokens = [...(next.paidAwards ?? []), token].slice(-PAID_AWARDS_KEPT);
    this.host.commit({ ...next, paidAwards: tokens });
  }

  /** Tower XP per type earned live since the last award of this match (meta-only, at awards). */
  private liveXpGain(w: World): Record<string, number> {
    const out: Record<string, number> = {};
    const paid = this.progress.xpPaid ?? {};
    for (const type of w.content.towers.keys()) {
      const g = w.towerXpEarned(type) - (paid[type] ?? 0);
      if (g > 0) out[type] = g;
    }
    return out;
  }
  // end P5-56
  /** P5-41: a finished Boss Rush / Daily match goes on the local board (sim time, not wall time). */
  private recordMode(won: boolean, w: World): void {
    const rounds = roundsSurvived({
      result: won ? 'won' : 'lost',
      round: w.state.round,
      finalRound: w.content.difficulty.finalRound,
    });
    this.lastMode = recordModeMatch(
      this.opts.config.challengeId,
      { rounds, seconds: w.state.tick / TICK_RATE, won },
      this.opts.modeRecordStorage, // undefined = the default (localStorage when there is one)
    );
  }

  /**
   * P5-65: writes what this match has shown since the last flush into the extras (seen units,
   * towers placed, boss kills, play time; the hero once). `end` closes the match: its result and
   * the unpaid pops (mid-match flushes leave pops alone: they are saved with the match).
   */
  private flushExtras(
    end: { result: MatchResultKind | null; pops: Readonly<Record<string, number>> } | null,
  ): void {
    const w = this.world;
    if (!w || this.opts.extrasStorage === null) return;
    const c = this.opts.config;
    const tick = w.state.tick;
    const seconds = Math.max(0, (tick - this.lastTick) / TICK_RATE);
    this.lastTick = tick;
    const input = {
      mapId: c.mapId,
      difficultyId: c.difficultyId,
      mode: c.mode,
      heroId: c.heroId ?? null,
      result: end?.result ?? null,
      round: w.state.round,
      towerPops: end?.pops ?? {},
      placed: this.placed,
      bossKills: this.bossKills,
      unitPops: this.unitPops,
      seconds,
      countHero: this.heroPending,
    };
    this.placed = {};
    this.unitPops = {};
    this.bossKills = 0;
    this.heroPending = false;
    updateExtras((ex) => markSeen(recordMatchStats(ex, input), this.seen), this.opts.extrasStorage);
  }

  /**
   * P5-66: evaluates the achievements after the match was folded into the extras, pays their
   * shards and returns the summary with the unlocks attached (`WithAchievements`).
   */
  private withAchievements(summary: MatchEndSummary, result: MatchResultKind): MatchEndSummary {
    const storage = this.opts.extrasStorage;
    if (storage === null || !summary.awarded) return summary;
    const c = this.opts.config;
    // G5 F5: unlocked ids and the streak are the profile's; the counters are this device's
    const ex = withProfileState(loadDeviceExtras(storage), this.host.profile as Profile);
    const newly = evaluateAchievements(
      ex,
      {
        mapId: c.mapId,
        difficultyId: c.difficultyId,
        mode: c.mode,
        ...(c.challengeId !== undefined ? { challengeId: c.challengeId } : {}),
        result,
        towersUsed: [...this.towersUsed],
      },
      ex.achievements,
    );
    if (newly.length === 0) return summary;
    const now = this.host.now();
    const r = applyUnlocks(this.host.profile as Profile, ex, newly, utcDay(now), now);
    this.host.commit(r.profile);
    updateExtras(
      (cur) => ({ ...cur, achievements: { ...cur.achievements, ...r.extras.achievements } }),
      storage,
    );
    const out: MatchEndSummary & WithAchievements = {
      ...summary,
      achievements: toUnlockedLines(newly),
    };
    return out;
  }

  /**
   * Quit without saving (also Restart): pay the tower XP earned since the last award (P5-56,
   * Orchestrator decision: as with a normal quit), consume the drops used, clear the save. No match XP,
   * shards or medal. Idempotent; the `matchId:quit` token stops a second payment.
   */
  abandon(): void {
    if (this.finished) return;
    this.payQuitXp(); // P5-56
    this.flushExtras({ result: null, pops: this.progress.pops });
    this.consumeDrops();
    this.finished = true;
    this.host.clearMatch();
  }

  private consumeDrops(): void {
    const w = this.world;
    if (!w) return;
    const delta: Record<string, number> = {};
    for (const [id, n] of Object.entries(w.state.supportDropsUsed)) {
      const d = n - (this.progress.dropsConsumed[id] ?? 0);
      if (d > 0) {
        delta[id] = d;
        this.progress.dropsConsumed[id] = n;
      }
    }
    if (Object.keys(delta).length > 0)
      this.host.commit(consumeSupportDrops(this.host.profile as Profile, delta, this.host.now()));
  }

  /**
   * Pay one award. G3 F4: the profile commit and `clearMatch` happen in the same synchronous call,
   * so `MetaService` writes them in ONE storage transaction. If the save outlived its award anyway
   * (localStorage, a crash between writes), the token in `Profile.paidAwards` stops a replayed
   * final round from paying (or consuming drops) twice: the summary then has `alreadyPaid`.
   */
  private award(result: MatchResultKind): void {
    const w = this.world;
    if (!w || this.finished) return;
    const c = this.opts.config;
    const before = this.host.profile as Profile;
    const token = awardToken(this.matchId, result, w.state.round);
    // P5-65: the daily crate's XP boost token (a finished match only, not the Freeplay tail)
    const boostOn = result !== 'freeplayEnd' && this.opts.extrasStorage !== null;
    // G5 F5: the boost token is in the profile (`Profile.daily`; an unfolded one: the device's)
    const daily = before.daily ?? loadDeviceExtras(this.opts.extrasStorage).daily;
    const xpMul = boostOn ? xpBoostMul(daily) : 1;
    const paid = (before.paidAwards ?? []).includes(token);
    const { profile, summary } = applyMatchOutcome(
      before,
      {
        mapId: c.mapId,
        difficultyId: c.difficultyId,
        mode: c.mode,
        ...(c.challengeId !== undefined ? { challengeId: c.challengeId } : {}),
        result,
        round: w.state.round,
        finalRound: w.content.difficulty.finalRound,
        towerPops: this.progress.pops,
        towerCash: this.progress.cash,
        ...(w.unlocks.xpRates ? { towerXpGained: this.liveXpGain(w) } : {}), // P5-56
      },
      w.content.content,
      this.host.now(),
      undefined,
      xpMul,
    );
    if (paid) {
      this.last = { ...summary, awarded: false, alreadyPaid: true };
    } else {
      if (summary.awarded) {
        const tokens = [...(profile.paidAwards ?? []), token].slice(-PAID_AWARDS_KEPT);
        // G5 F5: one boost match used, in the same commit as the XP it boosted
        const used = xpMul > 1;
        const nextDaily = used
          ? { ...daily, boostMatches: Math.max(0, daily.boostMatches - 1) }
          : null;
        const paidProfile = { ...profile, paidAwards: tokens };
        this.host.commit(nextDaily ? withDaily(paidProfile, nextDaily) : paidProfile);
        if (nextDaily) updateExtras((ex) => ({ ...ex, daily: nextDaily }), this.opts.extrasStorage);
      }
      this.consumeDrops();
      this.flushExtras({ result, pops: this.progress.pops });
      this.last = this.withAchievements(summary, result); // P5-66
      if (result !== 'freeplayEnd') this.recordMode(result === 'won', w);
    }
    this.progress.pops = {};
    this.progress.cash = {};
    // P5-56: what this award paid (also when `alreadyPaid`: that XP is in the profile already)
    if (w.unlocks.xpRates) {
      const paid: Record<string, number> = {};
      for (const type of w.content.towers.keys()) {
        const e = w.towerXpEarned(type);
        if (e > 0) paid[type] = e;
      }
      this.progress.xpPaid = paid;
    }
    if (result === 'won') this.progress.awarded = true;
    else this.finished = true;
    this.host.clearMatch();
    this.opts.onSummary?.(this.last);
  }
}
