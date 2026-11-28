/**
 * What the Sandbox panel can ask the match to do (P2-23). The panel is written against this
 * interface only.
 *
 * G2a: `createSimSandboxBackend(port)` is the real backend. It sends the sim's sandbox commands
 * (`sandboxSpawn`, `sandboxSkipToRound`; src/sim/commands.ts) through the port's game-layer API
 * (`SimUiPort.sandboxSpawn` / `sandboxSkipToRound`: `world.check` first, then `world.enqueue`),
 * so the panel never touches sim state (golden rule 3) and the commands are replayable. The sim
 * accepts them only in sandbox matches. Infinite cash and lives are world rule mods.
 * `createStubSandboxBackend` stays for tests and previews without a world.
 */
import type { CommandResult } from '@sim/commands';
import type { ModifierKey } from '@data/schemas';
import { rejectText } from '../rejectText';
import type { SpawnRequest } from './sandboxSpawn';

export interface SandboxResult {
  ok: boolean;
  message: string;
}

export interface SandboxBackend {
  spawn(req: SpawnRequest): SandboxResult;
  skipToRound(round: number): SandboxResult;
}

/** The part of `SimUiPort` the real backend needs (a structural type, easy to fake in tests). */
export interface SandboxCommandPort {
  sandboxSpawn(unitType: string, modifiers: ModifierKey[], lane: number): CommandResult;
  sandboxSkipToRound(round: number): CommandResult;
}

export const STUB_MESSAGE = 'Needs a sim command (see docs/requests.md)';

export function createStubSandboxBackend(): SandboxBackend {
  return {
    spawn: () => ({ ok: false, message: STUB_MESSAGE }),
    skipToRound: () => ({ ok: false, message: STUB_MESSAGE }),
  };
}

/** Panel copy for a sandbox command result (rejections use the shared toast text). */
function result(r: CommandResult, okText: string): SandboxResult {
  if (r.ok) return { ok: true, message: okText };
  if (r.reason === 'noMoreRounds') return { ok: false, message: 'No such round on this map' };
  if (r.reason === 'roundInProgress') return { ok: false, message: 'Wait for the round to end' };
  return { ok: false, message: rejectText(r.reason, r.detail) };
}

/** G2a: the real backend over the port's sandbox commands. */
export function createSimSandboxBackend(port: SandboxCommandPort): SandboxBackend {
  return {
    spawn: (req) => result(port.sandboxSpawn(req.unit, req.modifiers, req.lane), 'Spawned'),
    skipToRound: (round) =>
      result(port.sandboxSkipToRound(round), `Round ${round} is next: press Start`),
  };
}
