/**
 * Bitmasks for damage types and modifiers. Data uses string arrays; the sim and events use masks
 * so hot paths never touch arrays or strings.
 */
import { DAMAGE_TYPES, MODIFIER_KEYS, type DamageType, type ModifierKey } from '@data/schemas';

export const DAMAGE_BIT: Readonly<Record<DamageType, number>> = {
  kinetic: 1,
  blast: 2,
  cryo: 4,
  energy: 8,
};

export const MOD_CAMO = 1;
export const MOD_REGEN = 2;
export const MOD_FLYING = 4;
export const MOD_FORTIFIED = 8;
export const MODIFIER_BIT: Readonly<Record<ModifierKey, number>> = {
  camo: MOD_CAMO,
  regen: MOD_REGEN,
  flying: MOD_FLYING,
  fortified: MOD_FORTIFIED,
};
/** Modifiers children inherit from their parent (fortified is NOT inherited). */
export const INHERITED_MODS = MOD_CAMO | MOD_REGEN | MOD_FLYING;

export function damageMask(types: readonly DamageType[]): number {
  let m = 0;
  for (let i = 0; i < types.length; i++) m |= DAMAGE_BIT[types[i] as DamageType];
  return m;
}

export function modifierMask(mods: readonly ModifierKey[]): number {
  let m = 0;
  for (let i = 0; i < mods.length; i++) m |= MODIFIER_BIT[mods[i] as ModifierKey];
  return m;
}

/** Decode a modifier mask (allocates; for UI/debug only). */
export function modifierKeys(mask: number): ModifierKey[] {
  return MODIFIER_KEYS.filter((k) => (mask & MODIFIER_BIT[k]) !== 0);
}

/** Decode a damage mask (allocates; for UI/debug only). */
export function damageTypes(mask: number): DamageType[] {
  return DAMAGE_TYPES.filter((k) => (mask & DAMAGE_BIT[k]) !== 0);
}
