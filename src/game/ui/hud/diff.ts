/**
 * View-model diffing. The port exposes one global `version`; the HUD derives a signature per
 * section so it only rebuilds what changed. Pure (no Phaser) and unit-tested.
 */
import type { UiViewModel } from '../port';
import { groupAbilities } from './abilityBar';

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
    tower: JSON.stringify(
      [
        vm.selected,
        vm.selected?.hero
          ? vm.abilities
              .filter((a) => a.towerId === vm.selected?.towerId)
              .map((a) => [a.abilityId, a.ready, quantize(a.readiness, READINESS_STEPS)])
          : null,
      ],
      // P8-02: buff countdowns tick every frame; the chips' rings are drawn live, so the timer
      // value stays out of the signature (a timer appearing / expiring still changes it).
      (k, v) => (k === 'remainingSec' ? typeof v === 'number' : v),
    ),
    bottom: JSON.stringify([vm.phase, vm.speed, vm.autoStart]),
    // G6-fix-ui (G6 F5 hot spot): the bar draws one button per ability GROUP, so only what a
    // group shows counts, and the cooldown sweep is redrawn live (Hud.drawAbilityRings). Keyed
    // per tower with readiness, 25 T5 towers rebuilt and re-baked the bar many times a second.
    abilities: JSON.stringify(
      groupAbilities(vm.abilities).map((g) => [
        g.abilityId,
        g.name,
        g.iconKey,
        g.needsPoint,
        g.towerId,
        g.ready, // the sweep itself (readiness) is a live Graphics: not part of the signature
        g.readyCount,
        g.total,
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

/** P5-30: the top bar (cash / lives / round text) re-renders at most this often (ms): 10/s. */
export const TOP_MIN_INTERVAL_MS = 100;

const defaultClock = (): number =>
  typeof performance !== 'undefined' ? performance.now() : Date.now();

/**
 * Remembers the last rendered version + signatures. `update(vm)` returns the changed sections
 * (empty when the version is unchanged, which skips the signature work entirely).
 *
 * P5-30 top-bar throttle: each `setText` re-rasterises a canvas text and re-uploads its texture,
 * and in a busy round the view model is rebuilt on most frames. `'top'` is reported at most once
 * per `topMinMs`; a change inside the interval is held (`pending`) and reported by the first
 * `update` after the interval, even if the version has not moved since. The owner must keep
 * calling `update` while `pending` is true (Hud.update does).
 */
export class SectionTracker {
  private version = -1;
  private sigs: SectionSignatures | null = null;
  private lastTop = -Infinity;
  private topHeld = false;

  constructor(
    private readonly clock: () => number = defaultClock,
    private readonly topMinMs: number = TOP_MIN_INTERVAL_MS,
  ) {}

  /** A throttled top-bar change is waiting to be reported. */
  get pending(): boolean {
    return this.topHeld;
  }

  update(vm: Readonly<UiViewModel>): SectionKey[] {
    if (this.sigs && vm.version === this.version) {
      if (this.topHeld && this.clock() - this.lastTop >= this.topMinMs) return this.emitTop([]);
      return [];
    }
    const next = sectionSignatures(vm);
    const changed = diffSections(this.sigs, next);
    const first = this.sigs === null;
    this.sigs = next;
    this.version = vm.version;
    const t = changed.indexOf('top');
    if (t >= 0 || this.topHeld) {
      if (t >= 0) changed.splice(t, 1);
      if (first || this.clock() - this.lastTop >= this.topMinMs) return this.emitTop(changed);
      this.topHeld = true;
    }
    return changed;
  }

  reset(): void {
    this.sigs = null;
    this.version = -1;
    this.lastTop = -Infinity;
    this.topHeld = false;
  }

  private emitTop(changed: SectionKey[]): SectionKey[] {
    this.topHeld = false;
    this.lastTop = this.clock();
    // Keep ALL_SECTIONS order ('top' is first).
    changed.unshift('top');
    return changed;
  }
}
