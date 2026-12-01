/**
 * P8-02: the selected-tower panel's buff chips and buffed stats (pure, no Phaser; unit-tested in
 * tests/ui/p8-02-buff-chips.test.ts). The UI never does buff math: the sim (via the port) hands
 * over `BuffChipVM`s and a `BuffedStatsVM`; this module only decides what to show and where.
 *
 * Coded against the WAVE8 contract (port.ts, P8-00). The structural `Buff*Like` types below keep
 * this module compiling before and after P8-00 lands (the real VM types are assignable to them).
 */

export type BuffStatLike = 'range' | 'rate' | 'damage' | 'pierce' | 'camo';

export interface BuffChipLike {
  stat: BuffStatLike;
  label: string;
  sourceId: number;
  sourceKind: 'tower' | 'hero' | 'research' | 'ability' | 'drop';
  sourceName: string;
  /** Source tower's top tier name or research node names ("Signal Boost"). */
  sourceDetail?: string;
  sourceX?: number;
  sourceY?: number;
  remainingSec?: number;
  /** Total length of a timed buff (G8 F7); absent on older VMs. */
  durationSec?: number;
  color: number;
}

export interface BuffedStatsLike {
  range: readonly [number, number];
  rateMul: number;
  damage?: readonly [number, number];
  pierce?: readonly [number, number];
  camo: boolean;
}

/** The buff fields a selection VM carries once P8-00 has landed (absent on older fakes). */
export interface BuffSelectionLike {
  buffs?: readonly BuffChipLike[];
  stats?: BuffedStatsLike;
}

/** Presentation numbers (UI geometry, not balance). */
export const BUFF_UI = {
  /** Chips shown before the "+N" chip. */
  maxChips: 3,
  /** Chip box height (visual); the hit zone is `hitH` tall. */
  chipH: 32,
  /** Hit-zone height of a chip (MIN_TOUCH_TARGET), reaching `hitUp` above the chip. */
  hitH: 44,
  hitUp: 0,
  chipGap: 6,
  /** Horizontal padding inside a chip, icon diameter and gap between icon and text. */
  padX: 8,
  icon: 20,
  iconGap: 6,
  fontSize: 20,
  /** Panel-local offsets from MID_Y: chip row and the buffed stats line under it. */
  chipDy: 38,
  statsDy: 72,
  statsFont: 20,
  /** The stats line's hit zone is at least this tall (the chip zones win where they overlap). */
  statsHitH: 44,
} as const;

export function buffsOf(sel: Readonly<BuffSelectionLike>): readonly BuffChipLike[] {
  return sel.buffs ?? [];
}

/** Stable identity of a chip across rebuilds (one chip per source and stat). */
export function chipKey(
  c: Readonly<Pick<BuffChipLike, 'sourceId' | 'sourceKind' | 'stat'>>,
): string {
  return `${c.sourceKind}:${c.sourceId}:${c.stat}`;
}

/** The text on the chip: the VM label, with "attack speed" shortened so three chips fit. */
export function chipText(c: Readonly<Pick<BuffChipLike, 'label'>>): string {
  return c.label.replace(/attack speed/i, 'speed');
}

/** "Radar Array" source line of the tooltip, with the countdown for timed buffs. */
export function chipTooltip(c: Readonly<BuffChipLike>): { title: string; lines: string[] } {
  const lines: string[] = [];
  if (c.remainingSec !== undefined) lines.push(`${formatSeconds(c.remainingSec)} left`);
  return { title: `From ${c.sourceName}${c.sourceDetail ? ` (${c.sourceDetail})` : ''}`, lines };
}

export function formatSeconds(sec: number): string {
  const s = Math.max(0, sec);
  return `${Math.ceil(s)}s`;
}

export interface ChipPack {
  /** How many chips fit as chips (the rest collapse into the "+N" chip). */
  shown: number;
  /** Chips behind the "+N" chip. */
  extra: number;
}

/**
 * Packs chips of measured `widths` into `innerW`: at most `maxChips` chips, then a "+N" chip of
 * width `moreW` when some are left over (the "+N" chip itself must fit, so chips are dropped
 * until it does). `widths` order = priority order.
 */
export function packChips(
  widths: readonly number[],
  innerW: number,
  moreW: number,
  gap: number = BUFF_UI.chipGap,
  maxChips: number = BUFF_UI.maxChips,
): ChipPack {
  const n = widths.length;
  const widthOf = (k: number): number => {
    let w = 0;
    for (let i = 0; i < k; i++) w += (i > 0 ? gap : 0) + (widths[i] ?? 0);
    return w;
  };
  let shown = Math.min(n, maxChips);
  while (shown > 0 && widthOf(shown) > innerW) shown--;
  if (shown === n) return { shown, extra: 0 };
  // Leftovers: reserve the "+N" chip.
  while (shown > 0 && widthOf(shown) + gap + moreW > innerW) shown--;
  return { shown, extra: n - shown };
}

export interface StatLine {
  text: string;
  /** Always green today (a buff only ever helps); kept explicit for the test and the view. */
  stat: BuffStatLike;
}

const r = (n: number): number => Math.round(n);

/**
 * Buffed stats as base → effective lines ("Range 180 → 252", "Attack speed +25%",
 * "Camo detection (buff)"). Only stats the buffs actually changed are listed. The camo line
 * needs a camo chip, so a tower that always sees camo does not claim it as a buff.
 */
export function buffedStatLines(
  stats: Readonly<BuffedStatsLike> | undefined,
  buffs: readonly BuffChipLike[],
): StatLine[] {
  if (!stats) return [];
  const out: StatLine[] = [];
  const [r0, r1] = stats.range;
  if (r(r1) > r(r0)) out.push({ stat: 'range', text: `Range ${r(r0)} → ${r(r1)}` });
  if (stats.rateMul > 1.0005) {
    out.push({ stat: 'rate', text: `Attack speed +${r((stats.rateMul - 1) * 100)}%` });
  }
  if (stats.damage && stats.damage[1] > stats.damage[0]) {
    out.push({ stat: 'damage', text: `Damage ${fmt(stats.damage[0])} → ${fmt(stats.damage[1])}` });
  }
  if (stats.pierce && stats.pierce[1] > stats.pierce[0]) {
    out.push({ stat: 'pierce', text: `Pierce ${fmt(stats.pierce[0])} → ${fmt(stats.pierce[1])}` });
  }
  if (stats.camo && buffs.some((b) => b.stat === 'camo')) {
    out.push({ stat: 'camo', text: 'Camo detection (buff)' });
  }
  return out;
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
}

/**
 * Fraction left (0..1) for the countdown ring. Uses the chip's `durationSec` (the real total)
 * when the VM has it; otherwise falls back to the longest remaining time seen since selection
 * (a mid-buff selection then shows a full ring). Pure; `reset` on selection change.
 */
export class CountdownTracker {
  private readonly max = new Map<string, number>();

  fraction(c: Readonly<BuffChipLike>): number {
    if (c.remainingSec === undefined) return 1;
    if (c.durationSec !== undefined && c.durationSec > 0) {
      return Math.min(1, Math.max(0, c.remainingSec / c.durationSec));
    }
    const key = chipKey(c);
    const prev = this.max.get(key) ?? 0;
    const m = Math.max(prev, c.remainingSec);
    this.max.set(key, m);
    return m > 0 ? Math.min(1, Math.max(0, c.remainingSec / m)) : 0;
  }

  reset(): void {
    this.max.clear();
  }
}
