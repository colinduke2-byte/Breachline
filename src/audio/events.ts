/** Sim events → sounds. Only type imports from the sim; payloads are pooled so nothing is kept. */
import type { SimEventMap, SimEventType } from '@sim/events';
import type { PresetName } from './presets';
import {
  ABILITY_SOUNDS,
  DEFAULT_ABILITY,
  DEFAULT_SHOT,
  IMPACT_SOUNDS,
  SHIELD_HIT_SOUND,
  UPGRADE_UNLOCK_SOUND, // P5-58
  UNIT_SOUNDS,
  UNIT_SOUND_FALLBACK,
  RAMP_DETUNE_CENTS,
  STATUS_SOUNDS,
  TOWER_FX_SOUNDS,
  VISUAL_KEY_SOUNDS,
} from './soundMap';

/** The slice of AudioManager this module needs. */
export interface SfxPlayer {
  play(name: PresetName, options?: { volume?: number; detune?: number }): boolean;
  /** Optional: duck the music (boss warning cues). */
  duck?(): void;
  /** Optional allocation-free throttle pre-check (hot handlers skip building options if false). */
  canPlay?(name: PresetName): boolean;
}

/** `TOWER_FX_SOUNDS` split once into tower type -> fx -> preset (no string building per event). */
const FX_BY_TYPE: ReadonlyMap<string, ReadonlyMap<string, PresetName>> = (() => {
  const m = new Map<string, Map<string, PresetName>>();
  for (const [key, name] of Object.entries(TOWER_FX_SOUNDS)) {
    const [type, fx] = key.split(':') as [string, string];
    let inner = m.get(type);
    if (!inner) m.set(type, (inner = new Map()));
    inner.set(fx, name);
  }
  return m;
})();
const FX_ANY = FX_BY_TYPE.get('*');

/** The slice of EventQueue this module needs. */
export interface SimEventSource {
  on<K extends SimEventType>(type: K, fn: (e: { type: K } & SimEventMap[K]) => void): () => void;
}

export interface SimAudioOptions {
  /** Is this unit type a boss? Enables boss sounds and `onBossChange`. */
  isBossType?: (unitType: string) => boolean;
  /** Called when "a boss is alive" flips (drives the boss music track). */
  onBossChange?: (alive: boolean) => void;
  /** Resolve a tower id to its type when it was not seen through `towerPlaced` (e.g. restores). */
  towerTypeOf?: (towerId: number) => string | undefined;
}

/** P5-00 events are subscribed by name without type checks, so this works before they merge. */
interface LooseEventSource {
  on(type: string, fn: (e: Record<string, unknown>) => void): () => void;
}
const unitTypeOf = (e: Record<string, unknown>): string | undefined =>
  typeof e.unitType === 'string' ? e.unitType : undefined;

/** Subscribe sound effects to sim events. Returns an unsubscribe function. */
export function attachSimAudio(
  events: SimEventSource,
  audio: SfxPlayer,
  opts: SimAudioOptions = {},
): () => void {
  const types = new Map<number, string>();
  const bosses = new Set<number>();
  const typeOf = (id: number): string | undefined => types.get(id) ?? opts.towerTypeOf?.(id);
  const isBoss = opts.isBossType;
  let bossAlive = false;
  const syncBoss = (): void => {
    const now = bosses.size > 0;
    if (now === bossAlive) return;
    bossAlive = now;
    opts.onBossChange?.(now);
  };

  const offs = [
    events.on('layerPopped', (e) => {
      if (isBoss?.(e.unitType)) {
        audio.play(e.childType === '' ? 'bossDeath' : 'popBig');
        if (e.childType !== '' && !isBoss(e.childType)) {
          bosses.delete(e.unitId);
          syncBoss();
        }
        return;
      }
      audio.play('pop1');
    }),
    // P3-02: real detonations (missiles) and status applications
    events.on('projectileImpact', (e) => {
      const name = IMPACT_SOUNDS[e.visual];
      if (name) audio.play(name);
    }),
    events.on('statusApplied', (e) => {
      const name = (STATUS_SOUNDS as Readonly<Record<string, PresetName>>)[e.status];
      if (name) audio.play(name);
    }),
    events.on('unitLeaked', () => void audio.play('leak')),
    events.on('unitSpawned', (e) => {
      if (!isBoss?.(e.unitType)) return;
      bosses.add(e.unitId);
      if (e.parentId < 0) {
        const own = (UNIT_SOUNDS.bossSpawn as Readonly<Record<string, PresetName>>)[e.unitType];
        audio.play(own ?? 'bossSpawn');
        audio.duck?.();
      }
      syncBoss();
    }),
    events.on('unitRemoved', (e) => {
      if (bosses.delete(e.unitId)) syncBoss();
    }),
    events.on('bossDamaged', () => void audio.play('bossHit')),
    events.on('towerPlaced', (e) => {
      types.set(e.towerId, e.towerType);
      audio.play('place');
    }),
    events.on('towerSold', (e) => {
      types.delete(e.towerId);
      audio.play('sell');
    }),
    events.on('towerUpgraded', () => void audio.play('upgrade')),
    events.on(
      'projectileFired',
      (e) => void audio.play(VISUAL_KEY_SOUNDS[e.visualKey] ?? DEFAULT_SHOT),
    ),
    events.on('towerFx', (e) => {
      const t = typeOf(e.towerId);
      const name =
        (t !== undefined ? FX_BY_TYPE.get(t)?.get(e.fx) : undefined) ?? FX_ANY?.get(e.fx);
      if (name === undefined) return;
      // Throttle first: ramp events fire per beam per tick, so allocate only for accepted plays.
      if (audio.canPlay !== undefined && !audio.canPlay(name)) return;
      if (e.fx === 'ramp') audio.play(name, { detune: e.value * RAMP_DETUNE_CENTS });
      else audio.play(name);
    }),
    events.on(
      'abilityUsed',
      (e) => void audio.play(ABILITY_SOUNDS[e.abilityId] ?? DEFAULT_ABILITY),
    ),
    events.on('towerCash', () => void audio.play('oreChime')),
    events.on('roundStarted', () => void audio.play('roundStart')),
    events.on('roundEnded', () => {
      bosses.clear();
      syncBoss();
      audio.play('roundWin');
    }),
    events.on('gameWon', () => void audio.play('roundWin')),
    events.on('gameLost', () => void audio.play('gameOver')),
  ];
  // P5-52: new unit events (P5-00). Unknown types are silent no-ops; payload fields are optional.
  const loose = events as unknown as LooseEventSource;
  const unitEvent = (
    type: string,
    table: Readonly<Record<string, PresetName>>,
    fallback: PresetName,
  ): void => {
    offs.push(
      loose.on(type, (e) => {
        const t = unitTypeOf(e);
        audio.play((t !== undefined ? table[t] : undefined) ?? fallback);
      }),
    );
  };
  unitEvent('unitShieldBreak', UNIT_SOUNDS.shieldBreak, UNIT_SOUND_FALLBACK.shieldBreak);
  unitEvent('unitPhase', UNIT_SOUNDS.phase, UNIT_SOUND_FALLBACK.phase);
  unitEvent('unitHeal', UNIT_SOUNDS.heal, UNIT_SOUND_FALLBACK.heal);
  unitEvent('unitSpawnTrail', UNIT_SOUNDS.spawnTrail, UNIT_SOUND_FALLBACK.spawnTrail);
  offs.push(loose.on('unitShieldHit', () => void audio.play(SHIELD_HIT_SOUND)));
  // P5-58 (P5-56): the unlock sting, once per tick batch (several unlocks can share one pop; the
  // flag clears in a microtask, after every tick of the frame has flushed its events)
  let unlockPlayed = false;
  offs.push(
    loose.on('towerUpgradeUnlocked', () => {
      if (unlockPlayed) return;
      unlockPlayed = true;
      queueMicrotask(() => (unlockPlayed = false));
      void audio.play(UPGRADE_UNLOCK_SOUND);
    }),
  );
  return () => {
    for (const off of offs) off();
  };
}
