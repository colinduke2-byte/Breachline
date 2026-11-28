/** Sim events → sounds. Only type imports from the sim; payloads are pooled so nothing is kept. */
import type { SimEventMap, SimEventType } from '@sim/events';
import type { PresetName } from './presets';
import {
  ABILITY_SOUNDS,
  DEFAULT_ABILITY,
  DEFAULT_SHOT,
  IMPACT_SOUNDS,
  RAMP_DETUNE_CENTS,
  STATUS_SOUNDS,
  TOWER_FX_SOUNDS,
  VISUAL_KEY_SOUNDS,
} from './soundMap';

/** The slice of AudioManager this module needs. */
export interface SfxPlayer {
  play(name: PresetName, options?: { volume?: number; detune?: number }): boolean;
}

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
      if (e.parentId < 0) audio.play('bossSpawn');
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
        (t !== undefined ? TOWER_FX_SOUNDS[`${t}:${e.fx}`] : undefined) ??
        TOWER_FX_SOUNDS[`*:${e.fx}`];
      if (!name) return;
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
  return () => {
    for (const off of offs) off();
  };
}
