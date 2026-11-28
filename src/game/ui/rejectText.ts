/**
 * Sim rejection reasons → short, human-readable toast text. Pure; exhaustive over the frozen
 * `RejectReason` / `PlacementIssue` unions (a new reason fails typecheck here until it has copy).
 * Unit-tested in tests/game/rejectText.test.ts.
 */
import type { CommandResult, PlacementIssue, RejectReason } from '@sim/commands';

export const REJECT_TEXT: Readonly<Record<RejectReason, string>> = {
  gameOver: 'The match is over',
  insufficientCash: 'Not enough cash',
  invalidPlacement: "Can't build here",
  unknownTower: 'Unknown tower',
  towerNotFound: 'That tower is gone',
  towerLocked: 'Tower locked',
  maxTier: 'Already maxed',
  pathCapped: 'Path capped',
  upgradeLocked: 'Upgrade locked',
  sellingDisabled: 'Selling is disabled',
  invalidTargetingMode: "This tower can't target that way",
  abilityNotFound: 'Ability unavailable',
  abilityOnCooldown: 'Ability recharging',
  targetRequired: 'Pick a target first',
  roundInProgress: 'Round already running',
  noMoreRounds: 'No more rounds',
  invalidSpeed: 'Speed unavailable',
  forcedByRules: 'Locked by challenge rules',
  supportDropUnavailable: 'Support drop unavailable',
  heroAlreadyPlaced: 'Hero already placed',
  notInteractive: 'Nothing to collect',
  freeplayUnavailable: 'Freeplay unavailable',
  notImplemented: 'Coming soon',
  invalidCommand: "Can't do that",
};

export const PLACEMENT_TEXT: Readonly<Record<PlacementIssue, string>> = {
  outOfBounds: 'Out of bounds',
  onPath: "Can't build on the path",
  blocked: 'Something is in the way',
  padOnly: 'Build pads only',
  overlapsTower: 'Too close to another tower',
  offTrack: 'Drop it on the track', // P3-02
};

/** Toast text for a rejection (placement issues get the more specific line). */
export function rejectText(reason: RejectReason, detail?: PlacementIssue | null): string {
  if (reason === 'invalidPlacement' && detail) return PLACEMENT_TEXT[detail];
  return REJECT_TEXT[reason];
}

/** Toast text for a `CommandResult`, or null when it succeeded. */
export function resultText(r: CommandResult): string | null {
  return r.ok ? null : rejectText(r.reason, r.detail);
}
