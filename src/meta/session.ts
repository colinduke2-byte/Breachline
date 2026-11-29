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
 * extra rounds ('freeplayEnd'). Quitting without saving = `abandon()` (drops used are consumed,
 * nothing is paid). Leaving without `abandon()` keeps the last round-end save for "Continue".
 *
 * Listeners copy what they need from the pooled payloads (events.ts rule) and never mutate the
 * world. Per-pop cost: one Map lookup and one counter increment.
 */
import type { World } from '@sim/world';
import {
  emptyProgress,
  type MatchProgress,
  type MatchSave,
  type MatchSaveConfig,
} from './matchSave';
import {
  applyMatchOutcome,
  consumeSupportDrops,
  type MatchEndSummary,
  type MatchResultKind,
} from './progression';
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
  /** G3 F4: stable across resumes (stored in the save). */
  readonly matchId: string;

  constructor(
    private readonly host: MetaHost,
    private readonly opts: MatchSessionOptions,
  ) {
    this.autosave = opts.autosave ?? opts.config.mode !== 'sandbox';
    this.matchId = opts.matchId ?? newMatchId(host.now());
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
    for (const t of world.towerList()) this.types.set(t.state.id, t.state.type);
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
    const ev = world.events;
    this.offs = [
      ev.on('towerPlaced', (e) => void this.types.set(e.towerId, e.towerType)),
      ev.on('layerPopped', (e) => {
        if (e.towerId < 0) return;
        const type = this.types.get(e.towerId);
        if (type !== undefined) bump(this.progress.pops, type, 1);
      }),
      ev.on('towerCash', (e) => {
        const type = this.types.get(e.towerId);
        if (type !== undefined && e.amount > 0) bump(this.progress.cash, type, e.amount);
      }),
      ev.on('roundEnded', () => {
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

  /** Quit without saving: consume the drops used, clear the save, pay nothing. Idempotent. */
  abandon(): void {
    if (this.finished) return;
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
    );
    if (paid) {
      this.last = { ...summary, awarded: false, alreadyPaid: true };
    } else {
      if (summary.awarded) {
        const tokens = [...(profile.paidAwards ?? []), token].slice(-PAID_AWARDS_KEPT);
        this.host.commit({ ...profile, paidAwards: tokens });
      }
      this.consumeDrops();
      this.last = summary;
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
