/**
 * What the Sandbox panel can ask the match to do (P2-23). The panel is written against this
 * interface only.
 *
 * TODO(requests.md "Sandbox sim commands"): the sim has no command to spawn a unit or to skip to
 * a round, and `world.testing` is off limits to src/game (the D6 lint guard). Until the Opus
 * engineer adds `sandboxSpawn` / `sandboxSkipToRound`, `createStubSandboxBackend` answers every
 * call with a "not available" message. Infinite cash and lives already work (world rule mods).
 */
import type { SpawnRequest } from './sandboxSpawn';

export interface SandboxResult {
  ok: boolean;
  message: string;
}

export interface SandboxBackend {
  spawn(req: SpawnRequest): SandboxResult;
  skipToRound(round: number): SandboxResult;
}

export const STUB_MESSAGE = 'Needs a sim command (see docs/requests.md)';

export function createStubSandboxBackend(): SandboxBackend {
  return {
    spawn: () => ({ ok: false, message: STUB_MESSAGE }),
    skipToRound: () => ({ ok: false, message: STUB_MESSAGE }),
  };
}
