/**
 * One match's meta bookkeeping (no Phaser, no DOM): listens to a world's events and
 * - counts pops / economy cash per tower TYPE (tower XP source; sold towers keep counting),
 * - autosaves a `MatchSave` at every round end that lands in the build phase,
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
  /** Called once per award (win, loss, Freeplay end) with the summary to show. */
  onSummary?: (summary: MatchEndSummary) => void;
}

const bump = (rec: Record<string, number>, key: string, n: number): void => {
  rec[key] = (rec[key] ?? 0) + n;
};

export class MatchSession {
  private world: World | null = null;
  private offs: (() => void)[] = [];
  private readonly types = new Map<number, string>();
  private readonly progress: MatchProgress;
  private readonly autosave: boolean;
  private finished = false;
  private last: MatchEndSummary | null = null;

  constructor(
    private readonly host: MetaHost,
    private readonly opts: MatchSessionOptions,
  ) {
    this.autosave = opts.autosave ?? opts.config.mode !== 'sandbox';
    const p = opts.progress ?? emptyProgress();
    this.progress = {
      awarded: p.awarded,
      pops: { ...p.pops },
      cash: { ...p.cash },
      dropsConsumed: { ...p.dropsConsumed },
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
        if (this.autosave) this.saveNow();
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
   * Save now if the match is in the build phase (round end, tab hidden, quit to menu).
   * Returns true if a save was written. Mid-round states are never saved.
   */
  saveNow(): boolean {
    const w = this.world;
    if (!w || this.finished || !this.autosave || w.state.phase !== 'build') return false;
    const snapshot = w.snapshot();
    this.host.saveMatch({
      version: 1,
      savedAt: this.host.now(),
      config: { ...this.opts.config },
      label: { mapName: w.content.map.name, round: w.state.round },
      inputs: JSON.parse(JSON.stringify(this.opts.inputs)) as MetaWorldInputs,
      progress: this.progressSnapshot(),
      snapshot,
    });
    return true;
  }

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

  private award(result: MatchResultKind): void {
    const w = this.world;
    if (!w || this.finished) return;
    const c = this.opts.config;
    const { profile, summary } = applyMatchOutcome(
      this.host.profile as Profile,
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
      },
      w.content.content,
      this.host.now(),
    );
    if (summary.awarded) this.host.commit(profile);
    this.consumeDrops();
    this.progress.pops = {};
    this.progress.cash = {};
    if (result === 'won') this.progress.awarded = true;
    else this.finished = true;
    this.host.clearMatch();
    this.last = summary;
    this.opts.onSummary?.(summary);
  }
}
