import { describe, expect, it, vi } from 'vitest';
import { standardContent } from '../../src/data/standard';
import { AudioManager } from '../../src/audio/AudioManager';
import { attachSimAudio, type SimEventSource } from '../../src/audio/events';
import { pickMusicMode, renderTrack, STEPS_PER_BAR, trackSeconds } from '../../src/audio/music';
import { MUSIC_MODES, MUSIC_TRACKS } from '../../src/audio/musicTracks';
import {
  PRESETS,
  PRESET_NAMES,
  THROTTLE_MAX,
  THROTTLE_WINDOW_OVERRIDE_MS,
  type PresetName,
} from '../../src/audio/presets';
import { renderSfx } from '../../src/audio/sfxr';
import {
  ABILITY_SOUNDS,
  STATUS_SOUNDS,
  TOWER_FX_SOUNDS,
  VISUAL_KEY_SOUNDS,
} from '../../src/audio/soundMap';
import { createThrottleState, tryPlay } from '../../src/audio/throttle';

const NEW_PRESETS: PresetName[] = [
  'scatterBurst',
  'sniperCrack',
  'missileLaunch',
  'missileBoom',
  'cryoPulse',
  'arcZap',
  'droneDart',
  'laserHum',
  'oreChime',
  'abilityZap',
  'abilityFreeze',
  'abilityStrike',
  'abilityBarrage',
  'abilityCharge',
  'abilityCash',
  'bossSpawn',
  'bossHit',
  'bossDeath',
  'freezeBlip',
  'burnBlip',
  'stunBlip',
];

/** A fake event source that lets a test fire payloads. */
function harness(opts: Parameters<typeof attachSimAudio>[2] = {}) {
  const handlers = new Map<string, (e: unknown) => void>();
  const src: SimEventSource = {
    on: (type, fn) => {
      handlers.set(type, fn as (e: unknown) => void);
      return () => void handlers.delete(type);
    },
  };
  const played: { name: string; detune?: number }[] = [];
  attachSimAudio(
    src,
    { play: (name, o) => (played.push({ name, detune: o?.detune }), true) },
    opts,
  );
  const fire = (type: string, payload: object): string[] => {
    played.length = 0;
    handlers.get(type)?.(payload);
    return played.map((p) => p.name);
  };
  return { fire, played };
}

describe('G2b-F2 presets', () => {
  it('every new preset exists, renders non-silent and finite, under 2 s', () => {
    for (const n of NEW_PRESETS) {
      expect(PRESET_NAMES, n).toContain(n);
      const data = renderSfx(PRESETS[n]);
      expect(data.length / 44100, n).toBeLessThan(2);
      expect(
        data.some((v) => Math.abs(v) > 0.01),
        n,
      ).toBe(true);
      for (const v of data) expect(Number.isFinite(v)).toBe(true);
    }
  }, 30_000); // P4-04: renders every new preset; slow under parallel CPU load (docs/requests.md)

  it('every table entry points at a real preset', () => {
    const all = [
      ...Object.values(VISUAL_KEY_SOUNDS),
      ...Object.values(TOWER_FX_SOUNDS),
      ...Object.values(ABILITY_SOUNDS),
      ...Object.values(STATUS_SOUNDS),
    ];
    for (const n of all) expect(PRESET_NAMES).toContain(n);
  });
});

describe('G2b-F2 event to sound mapping', () => {
  it('each tower attack has its own shot sound', () => {
    const { fire } = harness();
    const shots = new Map<string, string>();
    for (const key of Object.keys(VISUAL_KEY_SOUNDS))
      shots.set(key, fire('projectileFired', { visualKey: key })[0] as string);
    expect(shots.get('proj-pulse')).toBe('pulseShot');
    expect(shots.get('proj-scatter')).toBe('scatterBurst');
    expect(shots.get('proj-missile')).toBe('missileLaunch');
    expect(shots.get('proj-cryo')).toBe('cryoPulse');
    expect(shots.get('proj-drone-dart')).toBe('droneDart');
    // P6-12: the two Wave 6 projectiles (cryo mine, ore drill bolt) borrow existing presets until
    // dedicated ones exist (docs/requests.md), so uniqueness is checked for the original keys
    const borrowed = new Set(['proj-cryo-mine', 'proj-ore-drill']);
    const original = [...shots].filter(([k]) => !borrowed.has(k)).map(([, v]) => v);
    expect(new Set(original).size).toBe(original.length);
    // every projectile visual key used by tower data is mapped
    const keys = new Set<string>();
    JSON.stringify(standardContent.towers, (_k, v) => {
      if (
        v &&
        typeof v === 'object' &&
        typeof v.visualKey === 'string' &&
        v.visualKey.startsWith('proj-')
      )
        keys.add(v.visualKey);
      return v;
    });
    // chain and beam towers draw through towerFx (proj-arc, proj-laser-beam), not projectileFired
    for (const k of keys)
      if (k !== 'proj-arc' && k !== 'proj-laser-beam')
        expect(VISUAL_KEY_SOUNDS[k], k).toBeDefined();
  });

  it('towerFx picks a sound by tower type and kind; the laser hum pitches up with ramp', () => {
    const { fire, played } = harness();
    fire('towerPlaced', { towerId: 1, towerType: 'rail-sniper' });
    fire('towerPlaced', { towerId: 2, towerType: 'arc-coil' });
    fire('towerPlaced', { towerId: 3, towerType: 'cryo-emitter' });
    fire('towerPlaced', { towerId: 4, towerType: 'laser-lance' });
    expect(fire('towerFx', { towerId: 1, fx: 'chain', value: 0 })).toEqual(['sniperCrack']);
    expect(fire('towerFx', { towerId: 2, fx: 'chain', value: 0 })).toEqual(['arcZap']);
    expect(fire('towerFx', { towerId: 3, fx: 'burst', value: 80 })).toEqual(['cryoPulse']);
    fire('towerFx', { towerId: 4, fx: 'ramp', value: 0 });
    const low = played[0]?.detune ?? -1;
    fire('towerFx', { towerId: 4, fx: 'ramp', value: 1 });
    expect(played[0]?.name).toBe('laserHum');
    expect(played[0]?.detune).toBeGreaterThan(low);
  });

  it('towerFx falls back to the tower resolver for towers not seen placed', () => {
    const { fire } = harness({ towerTypeOf: () => 'rail-sniper' });
    expect(fire('towerFx', { towerId: 99, fx: 'chain', value: 0 })).toEqual(['sniperCrack']);
  });

  it('every ability id in the tower data has a sound', () => {
    const ids: string[] = [];
    JSON.stringify(standardContent.towers, (_k, v) => {
      if (v && typeof v === 'object' && typeof v.id === 'string' && 'cooldown' in v) ids.push(v.id);
      return v;
    });
    expect(ids.length).toBeGreaterThanOrEqual(10);
    const { fire } = harness();
    for (const id of ids) {
      expect(ABILITY_SOUNDS[id], id).toBeDefined();
      expect(fire('abilityUsed', { abilityId: id })).toEqual([ABILITY_SOUNDS[id]]);
    }
  });

  it('boss spawn, hit, death, and the boss-alive flag', () => {
    const flags: boolean[] = [];
    const { fire } = harness({
      isBossType: (t) => t === 'carrier' || t === 'dreadnought',
      onBossChange: (a) => flags.push(a),
    });
    expect(fire('unitSpawned', { unitType: 'swarmer', unitId: 1, parentId: -1 })).toEqual([]);
    expect(fire('unitSpawned', { unitType: 'carrier', unitId: 2, parentId: -1 })).toEqual([
      'bossSpawn',
    ]);
    expect(flags).toEqual([true]);
    expect(fire('bossDamaged', {})).toEqual(['bossHit']);
    // boss layer pops into a non-boss child: popBig, boss flag clears
    expect(
      fire('layerPopped', { unitType: 'carrier', unitId: 2, towerId: -1, childType: 'bulwark' }),
    ).toEqual(['popBig']);
    expect(flags).toEqual([true, false]);
    fire('unitSpawned', { unitType: 'dreadnought', unitId: 3, parentId: -1 });
    expect(
      fire('layerPopped', { unitType: 'dreadnought', unitId: 3, towerId: -1, childType: '' }),
    ).toEqual(['bossDeath']);
    fire('unitRemoved', { unitId: 3, reason: 'destroyed' });
    expect(flags).toEqual([true, false, true, false]);
  });

  it('collect, missile explosions and the round-win jingle', () => {
    const { fire } = harness();
    expect(fire('towerCash', { towerId: 5 })).toEqual(['oreChime']);
    fire('towerPlaced', { towerId: 7, towerType: 'missile-battery' });
    // P3-02: the boom follows the real detonation (`projectileImpact`), not the pops
    expect(
      fire('layerPopped', { unitType: 'swarmer', unitId: 1, towerId: 7, childType: '' }),
    ).toEqual(['pop1']);
    expect(fire('projectileImpact', { towerId: 7, visual: 'proj-missile', expired: true })).toEqual(
      ['missileBoom'],
    );
    expect(fire('projectileImpact', { towerId: 7, visual: 'proj-pulse' })).toEqual([]);
    expect(fire('statusApplied', { status: 'freeze' })).toEqual(['freezeBlip']);
    expect(fire('statusApplied', { status: 'stun' })).toEqual(['stunBlip']);
    expect(fire('statusApplied', { status: 'slow' })).toEqual([]);
    expect(fire('roundEnded', { round: 1 })).toEqual(['roundWin']);
  });
});

describe('G2b-F2 throttling', () => {
  it('hard-throttles the laser hum even with one ramp event per beam per tick', () => {
    const cfg = {
      windowMs: 50,
      defaultMax: 2,
      max: THROTTLE_MAX,
      windowMsByGroup: THROTTLE_WINDOW_OVERRIDE_MS,
    };
    const st = createThrottleState();
    let ok = 0;
    // 3 beams, 60 ticks per second, for one second
    for (let tick = 0; tick < 60; tick++)
      for (let b = 0; b < 3; b++) if (tryPlay(st, cfg, 'laserHum', (tick * 1000) / 60)) ok++;
    expect(ok).toBeLessThanOrEqual(
      Math.ceil(1000 / (THROTTLE_WINDOW_OVERRIDE_MS.laserHum as number)),
    );
    expect(ok).toBeGreaterThan(4);
  });
});

describe('G2b-F2 music', () => {
  it('renders each loop deterministically, finite and in range', () => {
    for (const mode of MUSIC_MODES) {
      const a = renderTrack(mode, 8000);
      const b = renderTrack(mode, 8000);
      expect(a, mode).toEqual(b);
      expect(a.length, mode).toBe(Math.round(trackSeconds(MUSIC_TRACKS[mode]) * 8000));
      let peak = 0;
      for (const v of a) {
        expect(Number.isFinite(v)).toBe(true);
        peak = Math.max(peak, Math.abs(v));
      }
      expect(peak, mode).toBeGreaterThan(0.05);
      expect(peak, mode).toBeLessThanOrEqual(1);
      // loop seam: first and last samples are faded
      expect(Math.abs(a[0] as number)).toBeLessThan(0.05);
      expect(Math.abs(a[a.length - 1] as number)).toBeLessThan(0.05);
    }
  }, 30_000);

  it('tracks differ and have the 16-step patterns the sequencer needs', () => {
    expect(renderTrack('menu', 8000)).not.toEqual(renderTrack('game', 8000));
    for (const t of Object.values(MUSIC_TRACKS)) {
      for (const p of [t.bass, t.arp, t.drums, ...t.lead])
        expect(p.trim().split(/\s+/).length).toBe(STEPS_PER_BAR);
      expect(trackSeconds(t)).toBeGreaterThan(8);
    }
  });

  it('switches to the boss track while a boss is alive', () => {
    expect(pickMusicMode('game', false)).toBe('game');
    expect(pickMusicMode('game', true)).toBe('boss');
    expect(pickMusicMode('menu', true)).toBe('menu');
  });

  function music() {
    const gains: { gain: { value: number; linearRampToValueAtTime: ReturnType<typeof vi.fn> } }[] =
      [];
    const sources: { loop: boolean; stop: ReturnType<typeof vi.fn> }[] = [];
    const param = () => ({
      value: 0,
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      cancelScheduledValues: vi.fn(),
    });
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

  it('crossfades: new loop starts, old one is faded and stopped; respects music volume', async () => {
    const m = music();
    const am = new AudioManager({ createContext: () => m.ctx, target: null });
    am.setMusicVolume(0.3);
    am.setMusicMode('menu'); // before unlock: deferred
    expect(m.sources).toHaveLength(0);
    await am.unlock();
    expect(m.sources).toHaveLength(1);
    expect(m.sources[0]?.loop).toBe(true);
    // gains[0] = sfx bus, gains[1] = music bus
    expect(m.gains[1]?.gain.value).toBeCloseTo(0.3);
    am.setMusicMode('menu'); // no-op
    expect(m.sources).toHaveLength(1);
    am.setMusicMode('boss', 2);
    expect(m.sources).toHaveLength(2);
    expect(m.sources[0]?.stop).toHaveBeenCalled();
    am.setMusicMode(null);
    expect(m.sources[1]?.stop).toHaveBeenCalled();
  });

  it('N3: the boss loop is rendered while the game loop starts, not when it is first requested', async () => {
    const m = music();
    const jobs: (() => void)[] = [];
    const am = new AudioManager({
      createContext: () => m.ctx,
      target: null,
      defer: (job) => void jobs.push(job),
    });
    await am.unlock();
    am.setMusicMode('game');
    expect(am.hasMusicBuffer('game')).toBe(true);
    expect(am.hasMusicBuffer('boss')).toBe(false); // deferred past the first frame
    expect(jobs).toHaveLength(1);
    jobs.shift()!();
    expect(am.hasMusicBuffer('boss')).toBe(true);
    // The boss switch itself renders nothing new.
    const created = vi.spyOn(m.ctx, 'createBuffer');
    am.setMusicMode('boss', 1);
    expect(created).not.toHaveBeenCalled();
  });

  it('N3: canPlay mirrors the throttle without recording a play', async () => {
    const m = music();
    let now = 0;
    const am = new AudioManager({ createContext: () => m.ctx, now: () => now, target: null });
    expect(am.canPlay('laserHum')).toBe(false); // locked
    await am.unlock();
    expect(am.canPlay('laserHum')).toBe(true);
    for (let i = 0; i < 20; i++) expect(am.canPlay('laserHum')).toBe(true); // checks never consume
    let ok = 0;
    for (let i = 0; i < 50; i++) if (am.play('laserHum')) ok++;
    expect(ok).toBe(THROTTLE_MAX.laserHum ?? ok);
    expect(am.canPlay('laserHum')).toBe(false);
    now += 10_000;
    expect(am.canPlay('laserHum')).toBe(true);
  });

  it('N3: towerFx builds no options object for throttled ramp events', () => {
    const played: unknown[] = [];
    let allow = false;
    const handlers = new Map<string, (e: unknown) => void>();
    attachSimAudio(
      {
        on: (type, fn) => {
          handlers.set(type, fn as (e: unknown) => void);
          return () => undefined;
        },
      },
      {
        canPlay: () => allow,
        play: (name, o) => (played.push([name, o]), true),
      },
      { towerTypeOf: () => 'laser-lance' },
    );
    for (let i = 0; i < 100; i++) handlers.get('towerFx')!({ towerId: 4, fx: 'ramp', value: 0.5 });
    expect(played).toHaveLength(0);
    allow = true;
    handlers.get('towerFx')!({ towerId: 4, fx: 'ramp', value: 0.5 });
    expect(played).toEqual([['laserHum', { detune: 600 }]]);
  });
});
