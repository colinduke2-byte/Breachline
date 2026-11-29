/** P5-53: grouping for the one-tap abilities bar. Pure (no Phaser), unit-tested in tests/ui. */
import { PLAY_AREA } from '../../layout';
import type { AbilityVM } from '../port';

/** Bar tuning (presentation). Every button is >= 44 px. */
export const ABILITY_BAR = {
  size: 72,
  gap: 12,
  margin: 24,
  /** Hotkeys by bar position (P, Tab, Space, digits and `,` `.` are taken elsewhere). */
  hotkeys: ['q', 'w', 'e', 'r', 't', 'y'],
} as const;

export interface AbilityGroup {
  abilityId: string;
  name: string;
  iconKey: string;
  needsPoint: boolean;
  /** The one a tap uses: the first ready tower, else the closest to ready. */
  towerId: number;
  ready: boolean;
  /** 0..1 of the representative. */
  readiness: number;
  /** Towers whose ability is ready / towers that have it. */
  readyCount: number;
  total: number;
}

/** Groups by ability id in first-seen order (several towers with one ability share a button). */
export function groupAbilities(list: readonly AbilityVM[]): AbilityGroup[] {
  const out: AbilityGroup[] = [];
  const index = new Map<string, number>();
  for (const a of list) {
    const at = index.get(a.abilityId);
    if (at === undefined) {
      index.set(a.abilityId, out.length);
      out.push({
        abilityId: a.abilityId,
        name: a.name,
        iconKey: a.iconKey,
        needsPoint: a.needsPoint,
        towerId: a.towerId,
        ready: a.ready,
        readiness: a.readiness,
        readyCount: a.ready ? 1 : 0,
        total: 1,
      });
      continue;
    }
    const g = out[at]!;
    g.total++;
    if (a.ready) g.readyCount++;
    const better = a.ready ? !g.ready : !g.ready && a.readiness > g.readiness;
    if (better) {
      g.towerId = a.towerId;
      g.ready = a.ready;
      g.readiness = a.readiness;
    }
  }
  return out;
}

/** Hotkey (lower-case) of the bar button at `index`, if one is free. */
export function abilityHotkey(index: number): string | undefined {
  return ABILITY_BAR.hotkeys[index];
}

/** Centre x of button `index` (the bar runs left to right along the bottom-left). */
export function abilityButtonX(index: number): number {
  const { size, gap, margin } = ABILITY_BAR;
  return margin + size / 2 + index * (size + gap);
}

/**
 * G6-fix-ui: how many bar buttons fit the play area's width (beyond it they would run under the
 * side panel). Groups past this are not shown (only the first 6 have hotkeys anyway).
 */
export function abilityBarCapacity(): number {
  const { size, gap, margin } = ABILITY_BAR;
  return Math.floor((PLAY_AREA.w - margin * 2 + gap) / (size + gap));
}
