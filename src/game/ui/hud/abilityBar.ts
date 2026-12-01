/**
 * P5-53: grouping for the one-tap abilities bar. P7-20: the bar is now a slim TRAY docked
 * bottom-left (`trayLayout`): at most `ABILITY_TRAY.maxSlots` slots; with more ability types the
 * last slot becomes a pager that scrolls the tray a page at a time. G7 F7: 64 px slots (about
 * 28 pt on a height-limited iPhone landscape canvas) and hotkeys bound to ability TYPES (group
 * order), not to visible slots: paging only changes what is shown. Pure (no Phaser), unit-tested
 * in tests/ui (p5-53-hud, g6-ui-corner, p7-20-tray, g7-tray).
 */
import { GAME_HEIGHT } from '../../layout';
import type { AbilityVM } from '../port';

/** Tray tuning (presentation). Every slot is >= 44 px (MIN_TOUCH_TARGET). */
export const ABILITY_TRAY = {
  /** Slot edge (rounded square). G7 F7: was 56 (≈ 24 pt on an iPhone 13 in landscape). */
  slot: 64,
  gap: 8,
  /** Tray plate padding around the slots. */
  pad: 8,
  /** Distance of the tray plate from the left and bottom screen edges. */
  margin: 16,
  /** Slots in one tray (ability slots, or ability slots + the pager when paging). */
  maxSlots: 6,
  /** Icon edge inside a slot. */
  icon: 44,
  /** Ready pulse: period (ms) and alpha range of the glow (static at `max` under Reduce motion). */
  pulseMs: 1100,
  pulseMin: 0.25,
  pulseMax: 0.9,
  /**
   * G7 F7: hotkeys by ability GROUP index (first-seen order), whatever page is shown: Q always
   * fires the first ability type, Y the sixth. The pager has no key (P, Tab, Space, C, digits and
   * `,` `.` are taken elsewhere); a type past the sixth is reached by tapping.
   */
  hotkeys: ['q', 'w', 'e', 'r', 't', 'y'],
} as const;

/**
 * @deprecated P7-20: kept for older callers/tests; the tray's numbers are in ABILITY_TRAY.
 * `size` is the slot edge, `margin` the left edge of the first slot.
 */
export const ABILITY_BAR = {
  size: ABILITY_TRAY.slot,
  gap: ABILITY_TRAY.gap,
  margin: ABILITY_TRAY.margin + ABILITY_TRAY.pad,
  hotkeys: ABILITY_TRAY.hotkeys,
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

/** Groups by ability id in first-seen order (several towers with one ability share a slot). */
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

/** Hotkey (lower-case) of ability group `index` (G7 F7: by type, not by visible slot). */
export function abilityHotkey(index: number): string | undefined {
  return ABILITY_TRAY.hotkeys[index];
}

/** Left x of slot `index` (0-based, left to right inside the tray plate). */
export function traySlotX(index: number): number {
  const { slot, gap, pad, margin } = ABILITY_TRAY;
  return margin + pad + index * (slot + gap);
}

/** Centre x of slot `index` (P5-53 name kept). */
export function abilityButtonX(index: number): number {
  return traySlotX(index) + ABILITY_TRAY.slot / 2;
}

/**
 * How many ability GROUPS callers should pass to `cornerLayout` / `trayLayout`. P7-20: the tray
 * pages, so nothing is cut off; the cap only bounds the count (it is not a visible-slot count).
 */
export function abilityBarCapacity(): number {
  return 99;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TrayLayout {
  /** The tray plate (placement rejection uses it whole); null with no abilities. */
  tray: Rect | null;
  /** Visible ability slots on `page`, left to right. */
  slots: Rect[];
  /** The pager slot (last slot) when there are more groups than `maxSlots`; else null. */
  pager: Rect | null;
  /** Clamped page, page count, ability slots per page and the first group index shown. */
  page: number;
  pages: number;
  perPage: number;
  first: number;
}

/** Plate height (the tray row of the corner stack; reserved even when empty). */
export const TRAY_H = ABILITY_TRAY.slot + ABILITY_TRAY.pad * 2;

/**
 * Tray geometry for `groups` ability types on `page` (wraps). Up to `maxSlots` groups show
 * one slot each; beyond that each page shows `maxSlots - 1` and the last slot is the pager. The
 * plate keeps its full width while paging, so it never jumps under the player's finger.
 */
export function trayLayout(groups: number, page = 0): TrayLayout {
  const { slot, gap, pad, margin, maxSlots } = ABILITY_TRAY;
  const y = GAME_HEIGHT - margin - TRAY_H;
  if (groups <= 0) {
    return { tray: null, slots: [], pager: null, page: 0, pages: 0, perPage: 0, first: 0 };
  }
  const paging = groups > maxSlots;
  const perPage = paging ? maxSlots - 1 : groups;
  const pages = paging ? Math.ceil(groups / perPage) : 1;
  const p = ((Math.floor(page) % pages) + pages) % pages;
  const first = p * perPage;
  const shown = Math.min(perPage, groups - first);
  const cols = paging ? maxSlots : groups;
  const tray = { x: margin, y, w: pad * 2 + cols * slot + (cols - 1) * gap, h: TRAY_H };
  const slots: Rect[] = [];
  for (let i = 0; i < shown; i++) slots.push({ x: traySlotX(i), y: y + pad, w: slot, h: slot });
  const pager = paging ? { x: traySlotX(maxSlots - 1), y: y + pad, w: slot, h: slot } : null;
  return { tray, slots, pager, page: p, pages, perPage, first };
}

/**
 * What a tray hotkey does: the ability group index it fires, or null. G7 F7: keys are bound to
 * ability types in group order, so the page shown does not matter (`page` is kept for callers).
 * Matched case-insensitively against ABILITY_TRAY.hotkeys.
 */
export function trayHotkeyTarget(key: string, groups: number, page = 0): number | null {
  void page;
  const at = (ABILITY_TRAY.hotkeys as readonly string[]).indexOf(key.toLowerCase());
  if (at < 0) return null;
  return at < groups ? at : null;
}

/** Ready-pulse glow alpha at `ms` (static max under Reduce motion). Pure, allocation-free. */
export function trayPulseAlpha(ms: number, reduce: boolean): number {
  const { pulseMs, pulseMin, pulseMax } = ABILITY_TRAY;
  if (reduce) return pulseMax;
  const t = 0.5 - 0.5 * Math.cos(((ms % pulseMs) / pulseMs) * Math.PI * 2);
  return pulseMin + (pulseMax - pulseMin) * t;
}
