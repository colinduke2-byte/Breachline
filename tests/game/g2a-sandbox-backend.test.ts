/**
 * G2a: the real Sandbox backend (`createSimSandboxBackend`) over `SimUiPort.sandboxSpawn` /
 * `sandboxSkipToRound` (check, then enqueue), end to end on a sandbox world.
 */
import { describe, expect, it } from 'vitest';
import { exampleContent } from '@data/examples';
import { validateAll } from '@data/validate';
import { createSimSandboxBackend } from '@game/ui/sandbox/sandboxBackend';
import { SimUiPort } from '@game/ui/simPort';
import { createWorld, type GameMode } from '@sim/world';

const content = validateAll(JSON.parse(JSON.stringify(exampleContent)), { partial: true }).content!;

function makePort(mode: GameMode) {
  return new SimUiPort({
    createWorld: () =>
      createWorld(
        {
          content,
          mapId: 'example-outpost',
          difficultyId: 'medium',
          mode,
          rules: { infiniteCash: true },
        },
        1,
      ),
    toastMs: 1000,
    softRefreshMs: 0,
    popsRefreshMs: 0,
  });
}

describe('createSimSandboxBackend', () => {
  it('spawn: the unit appears on the next tick on the requested lane', () => {
    const port = makePort('sandbox');
    const b = createSimSandboxBackend(port);
    const unit = content.units[0]!.id;
    expect(b.spawn({ unit, modifiers: ['camo'], lane: 0 })).toEqual({
      ok: true,
      message: 'Spawned',
    });
    expect(port.world.units.count).toBe(0); // queued, applied at the start of the next tick
    port.world.tick();
    expect(port.world.units.count).toBe(1);
    expect(port.world.content.units[port.world.units.type[0]!]!.def.id).toBe(unit);
  });

  it('skipToRound: the next round starts at the chosen number', () => {
    const port = makePort('sandbox');
    const b = createSimSandboxBackend(port);
    const r = b.skipToRound(3);
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/Round 3/);
    port.world.tick();
    expect(port.world.state.round).toBe(2);
    expect(b.skipToRound(999)).toEqual({ ok: false, message: 'No such round on this map' });
  });

  it('invalid requests and non-sandbox matches report the rejection, nothing is queued', () => {
    const port = makePort('standard');
    const b = createSimSandboxBackend(port);
    const r = b.spawn({ unit: content.units[0]!.id, modifiers: [], lane: 0 });
    expect(r.ok).toBe(false);
    expect(r.message).toBe("Can't do that");
    port.world.tick();
    expect(port.world.units.count).toBe(0);
  });
});
