/**
 * Outside world → sim commands. FROZEN at G1 (type names and fields; adding is additive).
 *
 * Semantics (frozen):
 * - The UI calls `world.enqueue(cmd)`, which returns a sequence number. Commands are applied at
 *   the START of the next tick, in enqueue order. Each produces a `commandResult` event.
 * - `world.check(cmd)` runs the same validation WITHOUT applying it, for UI previews (greyed-out
 *   buttons, red placement ghost). It is pure.
 * - Commands are plain JSON so replays and the balance runner can record and re-feed them.
 */
import type { ModifierKey, TargetingMode } from '@data/schemas';

export type Command =
  | { type: 'placeTower'; towerType: string; x: number; y: number }
  | { type: 'upgradeTower'; towerId: number; path: 0 | 1 | 2 /* P6-00: path C */ }
  | { type: 'sellTower'; towerId: number }
  | { type: 'setTargeting'; towerId: number; mode: TargetingMode }
  /** `towerId` is the tower or hero instance owning the ability. x/y for point abilities. */
  | { type: 'useAbility'; towerId: number; abilityId: string; x?: number; y?: number }
  | { type: 'startRound' }
  | { type: 'setSpeed'; speed: number }
  | { type: 'setAutoStart'; enabled: boolean }
  | { type: 'useSupportDrop'; dropId: string; x?: number; y?: number }
  /**
   * P3-02: place the match's hero like a tower (`commandResult.entityId` = its id, a tower id).
   * Rejected `heroAlreadyPlaced` after the first hero of the match (even if it was sold),
   * `unknownTower`, `towerLocked` (not the `WorldConfig.hero` pick, player level, or rule
   * `heroesDisabled`), `invalidPlacement`, `insufficientCash`.
   */
  | { type: 'placeHero'; heroType: string; x: number; y: number }
  /**
   * P3-02: buy exactly the XP the hero `towerId` needs for its next level (price: src/sim/heroes.ts
   * `heroXpPrice`). `towerNotFound` (or not a hero), `maxTier` at max level, `invalidCommand`
   * without `rules.hero`, `insufficientCash`.
   */
  | { type: 'buyHeroXp'; towerId: number }
  /** Manual collection on an economy tower: delivers `SIGNAL_COLLECT` to its behaviors. */
  | { type: 'collectTower'; towerId: number }
  /** After a standard-mode win: keep playing past the final round (phase won → build). */
  | { type: 'continueFreeplay' }
  /**
   * G2a (additive), SANDBOX MODE ONLY (`invalidCommand` in any other mode): spawn one unit at
   * the start of lane `lane` (index into the map's `lanes`) as a round would (`unitSpawned`,
   * parentId -1; `commandResult.entityId` = the unit id). Same modifier rules as spawn groups
   * (bosses take only `fortified`, `fortified` only on fortifiable units, `flying` exactly on the
   * air lane), else `invalidCommand`; the rule mod `forceFortifiedBosses` applies. Any phase but
   * game over: units only MOVE in the round phase, so one spawned in the build phase waits at
   * the lane start (towers can still shoot it) until a round runs.
   */
  | { type: 'sandboxSpawn'; unitType: string; modifiers: ModifierKey[]; lane: number }
  /**
   * G2a (additive), SANDBOX MODE ONLY: in the build phase (`roundInProgress` otherwise), make
   * `round` (an integer >= 1) the next round `startRound` starts (`state.round` = round - 1).
   * `noMoreRounds` when that round has no authored def and there is no round generator. Freeplay
   * scaling follows the round number (sandbox scales like freeplay past the final round).
   */
  | { type: 'sandboxSkipToRound'; round: number };

export type CommandType = Command['type'];
export type CommandOf<T extends CommandType> = Extract<Command, { type: T }>;

/** Why a command was rejected. Stable strings; the UI maps them to copy ("Path capped", …). */
export type RejectReason =
  | 'gameOver'
  | 'insufficientCash'
  | 'invalidPlacement'
  | 'unknownTower'
  | 'towerNotFound'
  | 'towerLocked'
  | 'maxTier'
  | 'pathCapped'
  | 'upgradeLocked'
  /** G6: `rules.maxT5PerType` towers of this type already own a Tier 5 (one T5 per type). */
  | 'tierLimit'
  | 'sellingDisabled'
  | 'invalidTargetingMode'
  | 'abilityNotFound'
  | 'abilityOnCooldown'
  | 'targetRequired'
  | 'roundInProgress'
  | 'noMoreRounds'
  | 'invalidSpeed'
  | 'forcedByRules'
  | 'supportDropUnavailable'
  | 'heroAlreadyPlaced'
  /** `collectTower` on a tower with no behavior that handles signals. */
  | 'notInteractive'
  /** `continueFreeplay` outside a standard-mode win. */
  | 'freeplayUnavailable'
  | 'notImplemented'
  | 'invalidCommand';

/** Detail for `invalidPlacement` so the ghost can explain itself. */
export type PlacementIssue =
  | 'outOfBounds'
  | 'onPath'
  | 'blocked'
  | 'padOnly'
  | 'overlapsTower'
  /** P3-02: a track hazard's point is not on a ground lane. */
  | 'offTrack';

export type CommandResult =
  { ok: true } | { ok: false; reason: RejectReason; detail?: PlacementIssue };

export const OK: CommandResult = Object.freeze({ ok: true }) as CommandResult;
export const reject = (reason: RejectReason, detail?: PlacementIssue): CommandResult =>
  detail === undefined ? { ok: false, reason } : { ok: false, reason, detail };
