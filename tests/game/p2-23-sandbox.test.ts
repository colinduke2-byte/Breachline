import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { buildMatchContent } from '@game/matchContent';
import { STUB_MESSAGE, createStubSandboxBackend } from '@game/ui/sandbox/sandboxBackend';
import {
  allowedLanes,
  allowedModifiers,
  chooseLane,
  clampRound,
  normalizeSpawn,
  toggleModifier,
  type SpawnRequest,
} from '@game/ui/sandbox/sandboxSpawn';

const content = buildMatchContent(standardContent);
const units = content.units;
const lanes = content.maps.find((m) => m.id === 'rimeholm-colony')!.lanes;
const GROUND = lanes.findIndex((l) => l.kind === 'ground');
const AIR = lanes.findIndex((l) => l.kind === 'air');
const plain = units.find((u) => !u.boss && !u.fortifiable)!;
const fort = units.find((u) => !u.boss && u.fortifiable);
const boss = units.find((u) => u.boss);

describe('sandbox spawn rules', () => {
  it('bosses only fortify, non-fortifiable units never do', () => {
    if (boss) {
      expect(allowedModifiers(boss)).toEqual(boss.fortifiable ? ['fortified'] : []);
      expect(allowedLanes(boss, lanes)).not.toContain(AIR);
    }
    expect(allowedModifiers(plain)).toEqual(['camo', 'regen', 'flying']);
    if (fort) expect(allowedModifiers(fort)).toContain('fortified');
  });

  it('flying and the air lane stay in sync', () => {
    let r: SpawnRequest = { unit: plain.id, modifiers: [], lane: GROUND };
    r = toggleModifier(r, 'flying', plain, lanes);
    expect(r.modifiers).toContain('flying');
    expect(r.lane).toBe(AIR);
    r = chooseLane(r, GROUND, plain, lanes);
    expect(r.modifiers).not.toContain('flying');
    r = chooseLane(r, AIR, plain, lanes);
    expect(r.modifiers).toContain('flying');
    r = toggleModifier(r, 'flying', plain, lanes);
    expect(lanes[r.lane]!.kind).toBe('ground');
  });

  it('illegal toggles are ignored and normalize drops stale modifiers', () => {
    const r = toggleModifier(
      { unit: plain.id, modifiers: [], lane: GROUND },
      'fortified',
      plain,
      lanes,
    );
    expect(r.modifiers).toEqual([]);
    const n = normalizeSpawn(
      { unit: plain.id, modifiers: ['fortified', 'camo'], lane: 99 },
      plain,
      lanes,
    );
    expect(n.modifiers).toEqual(['camo']);
    expect(lanes[n.lane]!.kind).toBe('ground');
  });

  it('clampRound stays within [1, max]', () => {
    expect(clampRound(-5, 150)).toBe(1);
    expect(clampRound(400, 150)).toBe(150);
    expect(clampRound(12.4, 150)).toBe(12);
  });

  it('the stub backend reports the missing sim command instead of faking success', () => {
    const b = createStubSandboxBackend();
    expect(b.spawn({ unit: plain.id, modifiers: [], lane: 0 })).toEqual({
      ok: false,
      message: STUB_MESSAGE,
    });
    expect(b.skipToRound(10).ok).toBe(false);
  });
});
