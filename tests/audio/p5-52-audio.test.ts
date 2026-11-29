import { describe, expect, it, vi } from 'vitest';
import { AudioManager } from '../../src/audio/AudioManager';
import { attachSimAudio, type SimEventSource } from '../../src/audio/events';
import { musicModeForMap, renderTrack, STEPS_PER_BAR, trackSeconds } from '../../src/audio/music';
import { MAP_MUSIC, MUSIC_TRACKS } from '../../src/audio/musicTracks';
import { PRESETS, PRESET_NAMES, type PresetName } from '../../src/audio/presets';
import { P5_PRESET_NAMES } from '../../src/audio/presetsP5';
import { renderSfx } from '../../src/audio/sfxr';
import { TOWER_FX_SOUNDS, UNIT_SOUNDS } from '../../src/audio/soundMap';
import { CATEGORY_MAX, DUCK, JITTER, SFX_CATEGORY } from '../../src/audio/tuning';

function harness(opts: Parameters<typeof attachSimAudio>[2] = {}) {
  const handlers = new Map<string, (e: unknown) => void>();
  const src: SimEventSource = {
    on: (type, fn) => {
      handlers.set(type, fn as (e: unknown) => void);
      return () => void handlers.delete(type);
    },
  };
  const played: string[] = [];
  let ducks = 0;
  attachSimAudio(src, { play: (n) => (played.push(n), true), duck: () => void ducks++ }, opts);
  const fire = (type: string, payload: object = {}): string[] => {
    played.length = 0;
    handlers.get(type)?.(payload);
    return [...played];
  };
  return { fire, ducks: () => ducks };
}

function fakeCtx() {
  const param = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  });
  const gains: { gain: ReturnType<typeof param> }[] = [];
  const sources: { detune: { value: number }; start: ReturnType<typeof vi.fn> }[] = [];
  const ctx = {
    state: 'running',
    currentTime: 0,
    destination: {},
    resume: vi.fn(async () => undefined),
    createGain: () => {
      const g = { connect: vi.fn(), gain: param() };
      gains.push(g);
      return g;
    },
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
    createBufferSource: () => {
      const s = {
        connect: vi.fn(),
        buffer: null,
        loop: false,
        start: vi.fn(),
        stop: vi.fn(),
        detune: { value: 0 },
      };
      sources.push(s);
      return s;
    },
  } as unknown as AudioContext;
  return { ctx, gains, sources };
}

describe('P5-52 presets', () => {
  it('every new preset renders non-silent, finite and under 2 s', () => {
    for (const n of P5_PRESET_NAMES) {
      expect(PRESET_NAMES).toContain(n);
      const data = renderSfx(PRESETS[n]);
      expect(data.length / 44100, n).toBeLessThan(2);
      expect(
        data.some((v) => Math.abs(v) > 0.01),
        n,
      ).toBe(true);
      for (const v of data) expect(Number.isFinite(v)).toBe(true);
    }
  }, 30_000);

  it('covers the content ids from WAVE5 (towers, units, boss)', () => {
    for (const k of ['gravity-well:pull', 'gravity-well:burst', 'inferno:cone'])
      // P5-58
      expect(PRESET_NAMES).toContain(TOWER_FX_SOUNDS[k] as PresetName);
    const units = [
      ...Object.keys(UNIT_SOUNDS.shieldBreak),
      ...Object.keys(UNIT_SOUNDS.phase),
      ...Object.keys(UNIT_SOUNDS.heal),
      ...Object.keys(UNIT_SOUNDS.spawnTrail),
    ];
    for (const u of ['aegis', 'phantom', 'mender', 'burrower', 'hive-queen'])
      expect(units).toContain(u);
  });

  it('every preset has a category; jitter and limits exist for every category', () => {
    for (const c of Object.values(SFX_CATEGORY)) {
      expect(JITTER[c]).toBeDefined();
      expect(CATEGORY_MAX[c]).toBeGreaterThan(0);
    }
  });
});

describe('P5-52 events', () => {
  it('new P5-00 events map to sounds, with a fallback for unknown unit types', () => {
    const { fire } = harness();
    expect(fire('unitShieldBreak', { unitType: 'aegis' })).toEqual(['aegisBreak']);
    expect(fire('unitShieldBreak', {})).toEqual(['aegisBreak']);
    expect(fire('unitPhase', { unitType: 'phantom' })).toEqual(['phantomBlink']);
    expect(fire('unitHeal', { unitType: 'mender' })).toEqual(['menderChime']);
    expect(fire('unitSpawnTrail', { unitType: 'burrower' })).toEqual(['burrowerDig']);
    expect(fire('unitShieldHit', {})).toEqual(['aegisHit']);
  });

  it('Hive Queen spawn screeches and ducks the music', () => {
    const flags: boolean[] = [];
    const { fire, ducks } = harness({
      isBossType: (t) => t === 'hive-queen' || t === 'carrier',
      onBossChange: (a) => flags.push(a),
    });
    expect(fire('unitSpawned', { unitType: 'hive-queen', unitId: 1, parentId: -1 })).toEqual([
      'hiveQueenScreech',
    ]);
    expect(ducks()).toBe(1);
    expect(fire('unitSpawned', { unitType: 'carrier', unitId: 2, parentId: -1 })).toEqual([
      'bossSpawn',
    ]);
    expect(flags).toEqual([true]);
  });

  it('new tower fx pick the new sounds by tower type', () => {
    const { fire } = harness();
    // P5-58: the real tower ids and the fx kinds their behaviors emit
    fire('towerPlaced', { towerId: 1, towerType: 'gravity-well' });
    fire('towerPlaced', { towerId: 2, towerType: 'radar' });
    fire('towerPlaced', { towerId: 3, towerType: 'inferno' });
    expect(fire('towerFx', { towerId: 1, fx: 'pull', value: 0 })).toEqual(['gravityPull']);
    expect(fire('towerFx', { towerId: 1, fx: 'burst', value: 0 })).toEqual(['gravityHum']);
    expect(fire('towerFx', { towerId: 2, fx: 'burst', value: 0 })).toEqual(['radarPing']);
    expect(fire('towerFx', { towerId: 3, fx: 'cone', value: 60 })).toEqual(['infernoLoop']);
  });
});

describe('P5-52 AudioManager', () => {
  it('seeded jitter: varies detune within the category range, identically for the same seed', async () => {
    const run = async (): Promise<number[]> => {
      const m = fakeCtx();
      let now = 0;
      const am = new AudioManager({ createContext: () => m.ctx, now: () => now, target: null });
      await am.unlock();
      const out: number[] = [];
      for (let i = 0; i < 6; i++) {
        now += 1000;
        am.play('pulseShot');
        out.push(m.sources[m.sources.length - 1]?.detune.value ?? 0);
      }
      return out;
    };
    const a = await run();
    expect(a).toEqual(await run());
    expect(new Set(a).size).toBeGreaterThan(3);
    for (const d of a) expect(Math.abs(d)).toBeLessThanOrEqual(JITTER.shot.cents);
  });

  it('noJitter keeps the pitch exact', async () => {
    const m = fakeCtx();
    const am = new AudioManager({ createContext: () => m.ctx, now: () => 0, target: null });
    await am.unlock();
    am.play('pulseShot', { detune: 100, noJitter: true });
    expect(m.sources[0]?.detune.value).toBe(100);
  });

  it('per-category limiter caps different presets of one category', async () => {
    const m = fakeCtx();
    const am = new AudioManager({ createContext: () => m.ctx, now: () => 0, target: null });
    await am.unlock();
    const shots: PresetName[] = [
      'pulseShot',
      'scatterBurst',
      'sniperCrack',
      'missileLaunch',
      'droneDart',
      'bladeShot',
    ];
    let ok = 0;
    for (const s of shots) if (am.play(s)) ok++;
    expect(ok).toBe(CATEGORY_MAX.shot);
    expect(am.canPlay('novaBurst')).toBe(false);
    expect(am.canPlay('uiClick1')).toBe(true); // other categories unaffected
  });

  it('uiTap rotates through the click set', async () => {
    const m = fakeCtx();
    let now = 0;
    const am = new AudioManager({ createContext: () => m.ctx, now: () => now, target: null });
    await am.unlock();
    const bufs = new Set<unknown>();
    for (let i = 0; i < 3; i++) {
      now += 1000;
      am.play('uiTap');
      bufs.add((m.sources[i] as unknown as { buffer: unknown }).buffer);
    }
    expect(bufs.size).toBe(3);
  });

  it('ducks music under a boss warning, then releases', async () => {
    const m = fakeCtx();
    const am = new AudioManager({ createContext: () => m.ctx, now: () => 0, target: null });
    await am.unlock();
    // gains: sfx, music, duck
    const duck = m.gains[2]?.gain;
    am.play('bossWarning');
    expect(duck?.linearRampToValueAtTime).toHaveBeenCalledWith(DUCK.depth, expect.any(Number));
    expect(duck?.linearRampToValueAtTime).toHaveBeenLastCalledWith(1, expect.any(Number));
    expect(DUCK.depth).toBeLessThan(1);
  });

  it('boss layer starts and fades out, and is deferred until unlock', async () => {
    const m = fakeCtx();
    const am = new AudioManager({ createContext: () => m.ctx, target: null });
    am.setBossLayer(true);
    expect(am.bossLayerActive).toBe(false);
    await am.unlock();
    expect(am.bossLayerActive).toBe(true);
    am.setBossLayer(false);
    expect(am.bossLayerActive).toBe(false);
  });
});

describe('P5-52 music', () => {
  it('maps Cinder Rift and Orbit Nine to their own tracks; others use game; boss wins', () => {
    expect(musicModeForMap('cinder-rift', false)).toBe('cinder');
    expect(musicModeForMap('orbit-nine', false)).toBe('orbit');
    expect(musicModeForMap('outpost', false)).toBe('game');
    expect(musicModeForMap(undefined, false)).toBe('game');
    expect(musicModeForMap('orbit-nine', true)).toBe('boss');
    for (const mode of Object.values(MAP_MUSIC)) expect(MUSIC_TRACKS[mode]).toBeDefined();
  });

  it('new tracks render deterministic, finite, distinct and with valid patterns', () => {
    for (const mode of ['cinder', 'orbit', 'bossLayer'] as const) {
      const t = MUSIC_TRACKS[mode];
      for (const p of [t.bass, t.arp, t.drums, ...t.lead])
        expect(p.trim().split(/\s+/).length).toBe(STEPS_PER_BAR);
      const a = renderTrack(mode, 8000);
      expect(a).toEqual(renderTrack(mode, 8000));
      expect(a.length).toBe(Math.round(trackSeconds(t) * 8000));
      let peak = 0;
      for (const v of a) {
        expect(Number.isFinite(v)).toBe(true);
        peak = Math.max(peak, Math.abs(v));
      }
      expect(peak, mode).toBeGreaterThan(0.05);
      expect(peak).toBeLessThanOrEqual(1);
    }
    expect(renderTrack('cinder', 8000)).not.toEqual(renderTrack('game', 8000));
    expect(renderTrack('orbit', 8000)).not.toEqual(renderTrack('menu', 8000));
    // eerie and sparse vs driving: orbit is slower than cinder
    expect(MUSIC_TRACKS.orbit.bpm).toBeLessThan(MUSIC_TRACKS.cinder.bpm);
  }, 30_000);
});
