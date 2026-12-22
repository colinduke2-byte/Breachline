import { describe, expect, it, vi } from 'vitest';
import { AudioManager } from '../../src/audio/AudioManager';
import { attachSimAudio, type SimEventSource } from '../../src/audio/events';
import {
  POP_ROTATION,
  PRESETS,
  PRESET_NAMES,
  THROTTLE_DEFAULT_MAX,
  THROTTLE_MAX,
  THROTTLE_WINDOW_MS,
} from '../../src/audio/presets';
import { renderSfx, sfx } from '../../src/audio/sfxr';
import { createThrottleState, nextRotation, tryPlay } from '../../src/audio/throttle';

describe('sfxr', () => {
  it('is deterministic', () => {
    for (const name of PRESET_NAMES) {
      expect(renderSfx(PRESETS[name])).toEqual(renderSfx(PRESETS[name]));
    }
  });

  it('noise depends on the seed', () => {
    const a = renderSfx(sfx({ wave: 'noise', seed: 1 }));
    const b = renderSfx(sfx({ wave: 'noise', seed: 2 }));
    expect(a).not.toEqual(b);
  });

  it('stays within [-1, 1] even when overdriven', () => {
    const loud = renderSfx(sfx({ volume: 1, punch: 3, sustain: 0.1 }));
    for (const v of loud) {
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('renders every preset non-silent with a sane length', () => {
    for (const name of PRESET_NAMES) {
      const data = renderSfx(PRESETS[name]);
      expect(data.length, name).toBeGreaterThan(0);
      expect(data.length / 44100, name).toBeLessThan(2);
      expect(
        data.some((v) => Math.abs(v) > 0.01),
        name,
      ).toBe(true);
      for (const v of data) expect(Number.isFinite(v)).toBe(true);
    }
  }, 30_000);

  it('has all required presets', () => {
    for (const n of [
      'pulseShot',
      'pop1',
      'pop2',
      'pop3',
      'pop4',
      'popBig',
      'leak',
      'place',
      'sell',
      'upgrade',
      'uiTap',
      'uiError',
      'roundStart',
      'roundWin',
      'gameOver',
    ])
      expect(PRESETS).toHaveProperty(n);
  });
});

describe('throttle', () => {
  const cfg = { windowMs: THROTTLE_WINDOW_MS, defaultMax: THROTTLE_DEFAULT_MAX, max: THROTTLE_MAX };

  it('limits plays per group per window and recovers', () => {
    const s = createThrottleState();
    const max = cfg.max.pop as number;
    let ok = 0;
    for (let i = 0; i < 500; i++) if (tryPlay(s, cfg, 'pop', 10 + i * 0.01)) ok++;
    expect(ok).toBe(max);
    expect(tryPlay(s, cfg, 'pop', 10 + cfg.windowMs + 1)).toBe(true);
  });

  it('groups are independent and unknown groups use the default', () => {
    const s = createThrottleState();
    for (let i = 0; i < cfg.defaultMax; i++) expect(tryPlay(s, cfg, 'place', 0)).toBe(true);
    expect(tryPlay(s, cfg, 'place', 0)).toBe(false);
    expect(tryPlay(s, cfg, 'sell', 0)).toBe(true);
  });

  it('rotation wraps', () => {
    let i = 0;
    const seen: number[] = [];
    for (let k = 0; k < 5; k++) {
      seen.push(i);
      i = nextRotation(i, POP_ROTATION.length);
    }
    expect(seen).toEqual([0, 1, 2, 3, 0]);
  });
});

function mockContext(): {
  ctx: AudioContext;
  started: () => number;
  resume: ReturnType<typeof vi.fn>;
} {
  let started = 0;
  const param = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  });
  const node = () => ({ connect: vi.fn(), gain: param() });
  const resume = vi.fn(async () => {
    ctx.state = 'running';
  });
  const ctx = {
    state: 'suspended',
    currentTime: 0,
    destination: {},
    resume,
    createGain: node,
    createDynamicsCompressor: () => ({
      connect: vi.fn(),
      threshold: param(),
      knee: param(),
      ratio: param(),
      attack: param(),
      release: param(),
    }),
    createBuffer: (_c: number, len: number) => {
      const d = new Float32Array(len);
      return { getChannelData: () => d };
    },
    createBufferSource: () => ({
      connect: vi.fn(),
      detune: { value: 0 },
      buffer: null,
      start: () => void started++,
    }),
  } as unknown as AudioContext & { state: string };
  return { ctx, started: () => started, resume };
}

describe('AudioManager', () => {
  it('does nothing before unlock, bakes and plays after, and throttles', async () => {
    const m = mockContext();
    let now = 0;
    const am = new AudioManager({ createContext: () => m.ctx, now: () => now, target: null });
    expect(am.play('uiTap')).toBe(false);
    await am.unlock();
    expect(m.resume).toHaveBeenCalled();
    expect(am.play('uiTap')).toBe(true);
    let ok = 0;
    for (let i = 0; i < 500; i++) if (am.play('pop1')) ok++;
    expect(ok).toBe(THROTTLE_MAX.pop);
    now += 100;
    expect(am.play('pop1')).toBe(true);
    expect(m.started()).toBe(1 + (THROTTLE_MAX.pop as number) + 1);
  });

  it('unlocks on the first gesture', async () => {
    const m = mockContext();
    const handlers = new Map<string, () => void>();
    const target = {
      addEventListener: (t: string, h: () => void) => void handlers.set(t, h),
      removeEventListener: (t: string) => void handlers.delete(t),
    };
    const am = new AudioManager({ createContext: () => m.ctx, target });
    am.attachUnlock();
    expect([...handlers.keys()].sort()).toEqual(['keydown', 'pointerdown', 'touchend']);
    handlers.get('pointerdown')?.();
    expect(m.resume).toHaveBeenCalled();
    await vi.waitFor(() => expect(handlers.size).toBe(0));
  });

  it('1.4.1: keeps listening until the context runs, and again after the system stops it', async () => {
    const m = mockContext();
    const handlers = new Map<string, () => void>();
    const target = {
      addEventListener: (t: string, h: () => void) => void handlers.set(t, h),
      removeEventListener: (t: string) => void handlers.delete(t),
    };
    const am = new AudioManager({ createContext: () => m.ctx, target });
    am.attachUnlock();
    // touch: `pointerdown` is no user activation, so the browser leaves the resume pending
    m.resume.mockImplementationOnce(() => new Promise<void>(() => undefined));
    handlers.get('pointerdown')?.();
    await new Promise((r) => setTimeout(r, 0));
    expect(handlers.size).toBe(3);
    handlers.get('touchend')?.();
    await vi.waitFor(() => expect(handlers.size).toBe(0));
    expect(am.unlocked).toBe(true);
    // a phone call interrupts the context: the next tap must be able to bring it back
    const ctx = m.ctx as unknown as { state: string; onstatechange: () => void };
    ctx.state = 'interrupted';
    ctx.onstatechange();
    expect(handlers.size).toBe(3);
    handlers.get('touchend')?.();
    await vi.waitFor(() => expect(am.unlocked).toBe(true));
    await vi.waitFor(() => expect(handlers.size).toBe(0));
  });
});

describe('attachSimAudio', () => {
  it('maps events to presets and unsubscribes', () => {
    const handlers = new Map<string, (e: unknown) => void>();
    const src: SimEventSource = {
      on: (type, fn) => {
        handlers.set(type, fn as (e: unknown) => void);
        return () => void handlers.delete(type);
      },
    };
    const played: string[] = [];
    const off = attachSimAudio(src, { play: (n) => (played.push(n), true) });
    const expected: Record<string, string> = {
      layerPopped: 'pop1',
      unitLeaked: 'leak',
      towerPlaced: 'place',
      projectileFired: 'pulseShot',
      roundStarted: 'roundStart',
      gameWon: 'roundWin',
      gameLost: 'gameOver',
    };
    for (const [ev, preset] of Object.entries(expected)) {
      handlers.get(ev)?.({
        towerId: -1,
        towerType: '',
        unitType: 'x',
        childType: 'y',
        unitId: 1,
        visualKey: 'proj-pulse',
      });
      expect(played.pop()).toBe(preset);
    }
    off();
    expect(handlers.size).toBe(0);
  });
});
