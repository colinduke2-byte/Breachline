/** Event → preset tables (data only). Tuning of the sounds themselves lives in presets.ts. */
import type { PresetName } from './presets';

/** `projectileFired.visualKey` → shot sound. Unknown keys fall back to `DEFAULT_SHOT`. */
export const VISUAL_KEY_SOUNDS: Readonly<Record<string, PresetName>> = {
  'proj-pulse': 'pulseShot',
  'proj-scatter': 'scatterBurst',
  'proj-missile': 'missileLaunch',
  'proj-cryo': 'cryoPulse',
  'proj-drone-dart': 'droneDart',
  'proj-sniper': 'sniperCrack',
  'proj-bomblet': 'bombletPop',
  'proj-scatter-blade': 'bladeShot',
  'proj-scatter-nova': 'novaBurst',
  'proj-cryo-lance': 'lanceShot',
  // P6-12
  'proj-cryo-mine': 'bombletPop',
  'proj-ore-drill': 'droneDart',
  // end P6-12
};
export const DEFAULT_SHOT: PresetName = 'pulseShot';

/**
 * `towerFx` sounds, keyed `towerType:fx` (tower type from `towerPlaced.towerType`), then `*:fx`.
 * `detuneCents` is the pitch rise at ramp 1 for the `ramp` kind (the Laser hum climbs with charge).
 */
export const TOWER_FX_SOUNDS: Readonly<Record<string, PresetName>> = {
  'rail-sniper:chain': 'sniperCrack',
  'arc-coil:chain': 'arcZap',
  'cryo-emitter:burst': 'cryoPulse',
  'laser-lance:ramp': 'laserHum',
  // P5-58: the fx kinds the Wave 5 behaviors actually emit, keyed by the real tower ids
  // (`gravity-well`, `inferno`). Gravity Well: `pull` (main pulse), `burst` (the Singularity
  // implosion). Inferno: `cone` (main and the Phoenix Furnace ring). Radar's `reveal` behavior
  // emits no towerFx (its Satellite Uplink sound is in ABILITY_SOUNDS).
  'gravity-well:pull': 'gravityPull',
  'gravity-well:burst': 'gravityHum',
  'inferno:cone': 'infernoLoop',
  'radar:burst': 'radarPing', // P5-52 guess kept: the Radar emits no towerFx today
  // end P5-58
  '*:chain': 'arcZap',
  '*:burst': 'cryoPulse',
  '*:beam': 'laserHum',
  '*:ramp': 'laserHum',
};
export const RAMP_DETUNE_CENTS = 1200;

/** `abilityUsed.abilityId` → sound (one per ability id in the nine towers). */
export const ABILITY_SOUNDS: Readonly<Record<string, PresetName>> = {
  tempest: 'abilityZap',
  'satellite-uplink': 'abilityCharge', // P5-11
  'absolute-zero': 'abilityFreeze',
  orbital: 'abilityStrike',
  bunker: 'abilityStrike',
  storm: 'abilityBarrage',
  maelstrom: 'abilityBarrage',
  strafe: 'abilityBarrage',
  solar: 'abilityCharge',
  withdraw: 'abilityCash',
  'supply-drop': 'abilityCash',
  // Wave 5 towers
  'phoenix-furnace': 'abilityBarrage',
  'event-horizon': 'abilityFreeze',
  // P6-12
  'ice-age': 'abilityFreeze',
  'cold-snap': 'abilityFreeze',
  cataclysm: 'abilityZap',
  'overload-grid': 'abilityCharge',
  'field-surge': 'abilityBarrage',
  'hive-frenzy': 'abilityBarrage',
  'ion-lance': 'abilityStrike',
  'recon-strike': 'abilityStrike',
  'overwatch-barrage': 'abilityStrike',
  'mother-lode': 'abilityCash',
  detonate: 'abilityStrike',
  // end P6-12
  // P6-13
  sunspear: 'abilityStrike',
  'black-hole': 'abilityFreeze',
  tsunami: 'abilityFreeze',
  'targeting-lock': 'abilityCharge',
  'orbital-overdrive': 'abilityBarrage',
  blackout: 'abilityZap',
  // end P6-13
  // P6-11
  'bullet-tempest': 'abilityBarrage',
  'rail-barrage': 'abilityStrike',
  'zero-point': 'abilityStrike',
  'orbital-volley': 'abilityBarrage',
  'nova-storm': 'abilityBarrage',
  'carpet-bomb': 'abilityStrike',
  quake: 'abilityStrike',
  firestorm: 'abilityBarrage',
  // end P6-11
};
export const DEFAULT_ABILITY: PresetName = 'abilityZap';

/**
 * P3-02: `projectileImpact.visual` (the projectile's visualKey) → detonation sound. Plays on every
 * detonation (direct hit or airburst), even one that pops nothing. Unlisted keys are silent.
 */
export const IMPACT_SOUNDS: Readonly<Record<string, PresetName>> = {
  'proj-missile': 'missileBoom',
};

/**
 * `statusApplied.status` → sound (P3-02 event: new or stronger applications only, never a
 * refresh). Statuses not listed (slow, vulnerable) are silent.
 */
export const STATUS_SOUNDS = {
  freeze: 'freezeBlip',
  burn: 'burnBlip',
  stun: 'stunBlip',
} as const satisfies Record<string, PresetName>;

/**
 * P5-52: unit sounds by unit id (reserved ids from docs/tasks/WAVE5.md). Missing content is fine:
 * a table entry for a unit that is not in the data simply never fires.
 */
export const UNIT_SOUNDS = {
  /** `unitShieldBreak` for these unit types. */
  shieldBreak: { aegis: 'aegisBreak' },
  /** `unitPhase` (phantom blink) by unit type. */
  phase: { phantom: 'phantomBlink' },
  /** `unitHeal` (mender chime) by healer unit type. */
  heal: { mender: 'menderChime' },
  /** `unitSpawnTrail` (burrower dig, Hive Queen brood) by unit type. */
  spawnTrail: { burrower: 'burrowerDig', 'hive-queen': 'hiveQueenScreech' },
  /** Boss spawn screech overrides `bossSpawn` for these boss types. */
  bossSpawn: { 'hive-queen': 'hiveQueenScreech' },
} as const satisfies Record<string, Record<string, PresetName>>;
/** Fallbacks when the event's unit type is missing or not tabled. */
export const UNIT_SOUND_FALLBACK = {
  shieldBreak: 'aegisBreak',
  phase: 'phantomBlink',
  heal: 'menderChime',
  spawnTrail: 'burrowerDig',
} as const satisfies Record<string, PresetName>;
/** Optional `unitShieldHit` event (not in P5-00's list; see docs/requests.md): shield absorbed a hit. */
export const SHIELD_HIT_SOUND: PresetName = 'aegisHit';

/**
 * P5-58 (P5-56): `towerUpgradeUnlocked` (a tier unlocked mid-match by live tower XP). Reuses the
 * rising ability-charge preset; `attachSimAudio` plays it at most once per frame's tick batch.
 */
export const UPGRADE_UNLOCK_SOUND: PresetName = 'abilityCharge';
