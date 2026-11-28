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
  '*:chain': 'arcZap',
  '*:burst': 'cryoPulse',
  '*:beam': 'laserHum',
  '*:ramp': 'laserHum',
};
export const RAMP_DETUNE_CENTS = 1200;

/** `abilityUsed.abilityId` → sound (one per ability id in the nine towers). */
export const ABILITY_SOUNDS: Readonly<Record<string, PresetName>> = {
  tempest: 'abilityZap',
  'absolute-zero': 'abilityFreeze',
  orbital: 'abilityStrike',
  bunker: 'abilityStrike',
  storm: 'abilityBarrage',
  maelstrom: 'abilityBarrage',
  strafe: 'abilityBarrage',
  solar: 'abilityCharge',
  withdraw: 'abilityCash',
  'supply-drop': 'abilityCash',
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
