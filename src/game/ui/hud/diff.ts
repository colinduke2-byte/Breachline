/**
 * View-model diffing. The port exposes one global `version`; the HUD derives a signature per
 * section so it only rebuilds what changed. Pure (no Phaser) and unit-tested.
 */
import type { UiViewModel } from '../port';

export type SectionKey =
  | 'top'
  | 'shop'
  | 'tower'
  | 'bottom'
  | 'abilities'
  | 'drops'
  | 'challenge'
  | 'boss'
  | 'toasts'
  | 'result'
  | 'placing';

export const ALL_SECTIONS: readonly SectionKey[] = [
  'top',
  'shop',
  'tower',
  'bottom',
  'abilities',
  'drops',
  'challenge',
  'boss',
  'toasts',
  'result',
  'placing',
];

export type SectionSignatures = Record<SectionKey, string>;

/** Ability readiness and boss HP are quantised so they do not force a rebuild every frame. */
const READINESS_STEPS = 32;
const BOSS_STEPS = 64;

export function quantize(v: number, steps: number): number {
  if (!(v > 0)) return 0;
  if (v >= 1) return steps;
  return Math.floor(v * steps);
}

export function sectionSignatures(vm: Readonly<UiViewModel>): SectionSignatures {
  return {
    top: JSON.stringify([vm.cash, vm.lives, vm.round, vm.finalRound]),
    shop: JSON.stringify(vm.shop),
    // P3-33: a selected hero's panel also lists its abilities (readiness quantised like the row).
    tower: JSON.stringify([
      vm.selected,
      vm.selected?.hero
        ? vm.abilities
            .filter((a) => a.towerId === vm.selected?.towerId)
            .map((a) => [a.abilityId, a.ready, quantize(a.readiness, READINESS_STEPS)])
        : null,
    ]),
    bottom: JSON.stringify([vm.phase, vm.speed, vm.autoStart]),
    abilities: JSON.stringify(
      vm.abilities.map((a) => [
        a.towerId,
        a.abilityId,
        a.name,
        a.iconKey,
        a.ready,
        a.needsPoint,
        quantize(a.readiness, READINESS_STEPS),
      ]),
    ),
    // P3-33: the Support Drops row (the aiming drop is highlighted) and the challenge banner.
    drops: JSON.stringify([vm.supportDrops ?? [], vm.aiming?.dropId ?? null]),
    challenge: JSON.stringify(vm.challenge ?? null),
    boss: JSON.stringify(
      vm.boss
        ? [
            vm.boss.name,
            quantize(vm.boss.hp / Math.max(1, vm.boss.maxHp), BOSS_STEPS),
            vm.boss.segments ?? [],
          ]
        : null,
    ),
    toasts: JSON.stringify(vm.toasts),
    result: JSON.stringify(vm.result),
    placing: JSON.stringify([vm.placing, vm.aiming ?? null]),
  };
}

/** Sections whose signature differs. `prev === null` means "first render": everything. */
export function diffSections(
  prev: SectionSignatures | null,
  next: SectionSignatures,
): SectionKey[] {
  if (!prev) return [...ALL_SECTIONS];
  return ALL_SECTIONS.filter((k) => prev[k] !== next[k]);
}

/**
 * Remembers the last rendered version + signatures. `update(vm)` returns the changed sections
 * (empty when the version is unchanged, which skips the signature work entirely).
 */
export class SectionTracker {
  private version = -1;
  private sigs: SectionSignatures | null = null;

  update(vm: Readonly<UiViewModel>): SectionKey[] {
    if (this.sigs && vm.version === this.version) return [];
    const next = sectionSignatures(vm);
    const changed = diffSections(this.sigs, next);
    this.sigs = next;
    this.version = vm.version;
    return changed;
  }

  reset(): void {
    this.sigs = null;
    this.version = -1;
  }
}
