/**
 * P8-01: pure helpers of the map-side buff visuals (no Phaser; tests/ui/p8-01-buff-viz.test.ts).
 * The views never compute buffs: every number here comes from the port's view models
 * (`SelectedTowerVM.stats`, `PlacementPreviewVM`), which ask the sim.
 *
 * Usage (what GhostView / TowerViews / BuffOverlay do):
 *   const tag = rangeTagText(base, eff);           // "+40%" or null when unbuffed
 *   if (tag) { const p = rangeTagPos(x, y, eff, PLAY_AREA, w, h); ... }
 *   forEachArcDash(r, dash, gap, (a0, a1) => { g.beginPath(); g.arc(x, y, r, a0, a1); g.strokePath(); });
 *   forEachLineDash(x0, y0, x1, y1, dash, gap, pad, pad, (ax, ay, bx, by) => g.lineBetween(ax, ay, bx, by));
 */
import type { BuffChipVM } from './contract';

export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** True when the effective range differs from the base by at least `minDelta` px. */
export function isRangeBuffed(base: number, eff: number, minDelta: number): boolean {
  return base > 0 && Math.abs(eff - base) >= minDelta;
}

/** Rounded percent change of the range (0 when there is no base range). */
export function rangePct(base: number, eff: number): number {
  if (!(base > 0)) return 0;
  return Math.round((eff / base - 1) * 100);
}

/** "+40%" / "-10%", or null when the rounded change is 0. */
export function rangeTagText(base: number, eff: number): string | null {
  const p = rangePct(base, eff);
  if (p === 0) return null;
  return p > 0 ? `+${p}%` : `${p}%`;
}

const DIAG = Math.SQRT1_2;

/**
 * Top-left corner of the "+N%" tag: on the ring edge at the top-right (-45°), the tag's
 * bottom-left touching that point, clamped inside `area` (with a 4 px margin) so a ring larger
 * than the play area still shows its tag. The on-map HUD lives bottom-left and top-centre, so the
 * top-right of a ring is the clear spot.
 */
export function rangeTagPos(
  x: number,
  y: number,
  r: number,
  area: Area,
  tagW: number,
  tagH: number,
): { x: number; y: number } {
  const ex = x + r * DIAG;
  const ey = y - r * DIAG;
  const m = 4;
  return {
    x: clamp(ex + 2, area.x + m, area.x + area.w - tagW - m),
    y: clamp(ey - tagH - 2, area.y + m, area.y + area.h - tagH - m),
  };
}

/**
 * Calls `fn(a0, a1)` (radians) for each dash of a dashed circle of radius `r`: the dash count is
 * rounded so the pattern closes evenly. Allocation-free.
 */
export function forEachArcDash(
  r: number,
  dash: number,
  gap: number,
  fn: (a0: number, a1: number) => void,
): number {
  if (!(r > 0)) return 0;
  const circ = 2 * Math.PI * r;
  const n = Math.max(4, Math.round(circ / (dash + gap)));
  const step = (2 * Math.PI) / n;
  const on = step * (dash / (dash + gap));
  for (let i = 0; i < n; i++) fn(i * step, i * step + on);
  return n;
}

/**
 * Calls `fn(ax, ay, bx, by)` for each dash of a dashed line from (x0, y0) to (x1, y1), leaving
 * `pad0` px clear at the start and `pad1` at the end (the tower art). Allocation-free; returns
 * the dash count (0 when the padded line is empty).
 */
export function forEachLineDash(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  dash: number,
  gap: number,
  pad0: number,
  pad1: number,
  fn: (ax: number, ay: number, bx: number, by: number) => void,
): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.sqrt(dx * dx + dy * dy);
  const end = len - pad1;
  if (len <= 0 || end <= pad0) return 0;
  const ux = dx / len;
  const uy = dy / len;
  let n = 0;
  for (let t = pad0; t < end; t += dash + gap) {
    const t1 = Math.min(end, t + dash);
    fn(x0 + ux * t, y0 + uy * t, x0 + ux * t1, y0 + uy * t1);
    n++;
  }
  return n;
}

/** How many icons the row shows and how many go into the "+N" label. */
export function iconSlots(count: number, max: number): { shown: number; extra: number } {
  const shown = Math.min(count, max);
  return { shown, extra: count - shown };
}

/** Width of an icon row: `shown` badges, plus a label slot of `extraW` when there is an extra. */
export function iconRowWidth(
  shown: number,
  extra: number,
  size: number,
  gap: number,
  extraW: number,
): number {
  if (shown <= 0) return 0;
  return shown * size + (shown - 1) * gap + (extra > 0 ? gap + extraW : 0);
}

/**
 * Centre of the ghost's icon row.
 * - PC: just above the ghost art (above the reject label when it shows).
 * - Touch: just BELOW the art, because the ✓ / ✕ pair sits above the ghost once the finger
 *   lifts (`confirmAnchor`); when there is no room below, above the ✓ / ✕ pair
 *   (`confirmClear` px above the ghost centre).
 * The x is clamped so the whole row stays inside `area`.
 */
export function iconRowCenter(
  ghost: { x: number; y: number },
  o: {
    touch: boolean;
    labelH: number;
    artR: number;
    rowW: number;
    size: number;
    margin: number;
    area: Area;
    /** Touch: px above the ghost centre the ✓ / ✕ pair can take (the row goes above that). */
    confirmClear?: number;
  },
): { x: number; y: number } {
  const half = o.size / 2;
  const aboveClear = Math.max(o.artR + o.labelH, o.touch ? (o.confirmClear ?? 0) : 0);
  const above = ghost.y - aboveClear - o.margin - half;
  const below = ghost.y + o.artR + o.margin + half;
  const fitsBelow = below + half <= o.area.y + o.area.h;
  const fitsAbove = above - half >= o.area.y;
  let y: number;
  if (o.touch) y = fitsBelow || !fitsAbove ? below : above;
  else y = fitsAbove || !fitsBelow ? above : below;
  const hw = o.rowW / 2;
  const x = clamp(ghost.x, o.area.x + hw + 2, o.area.x + o.area.w - hw - 2);
  return { x, y };
}

/** A map source to link to: one per source id, with the first chip's colour. */
export interface MapSource {
  id: number;
  x: number;
  y: number;
  color: number;
}

/**
 * Fills `out` (reused; entries overwritten in place, grown only when too short) with the unique
 * on-map sources of `chips`: tower / hero sources with a position. Research, drops and global
 * buffs (no position) are icons only. Returns the count; order = first appearance.
 */
export function collectMapSources(chips: readonly BuffChipVM[], out: MapSource[]): number {
  let n = 0;
  for (let i = 0; i < chips.length; i++) {
    const c = chips[i]!;
    if (c.sourceId < 0 || c.sourceX === undefined || c.sourceY === undefined) continue;
    let dup = false;
    for (let j = 0; j < n; j++) if (out[j]!.id === c.sourceId) dup = true;
    if (dup) continue;
    const e = out[n];
    if (e) {
      e.id = c.sourceId;
      e.x = c.sourceX;
      e.y = c.sourceY;
      e.color = c.color;
    } else out.push({ id: c.sourceId, x: c.sourceX, y: c.sourceY, color: c.color });
    n++;
  }
  return n;
}

/** A tower position for `collectInRange` (a slice of the sim's tower view). */
export interface PlacedTower {
  readonly state: { readonly id: number; readonly x: number; readonly y: number };
}

/**
 * G8 F6: fills `out` (reused) with the positions of `towers` whose centre is within `r` of
 * (x, y), centre to centre (the sim's `range` selector rule), skipping id `skipId`. Returns the
 * count. Used for the neutral "in range" outline of a support tower that has no aura yet: it
 * shows WHICH towers its range covers, never buffs (those come only from the sim's queries).
 */
export function collectInRange(
  towers: readonly PlacedTower[],
  x: number,
  y: number,
  r: number,
  skipId: number,
  out: { x: number; y: number }[],
): number {
  let n = 0;
  if (!(r > 0)) return 0;
  const r2 = r * r;
  for (let i = 0; i < towers.length; i++) {
    const s = towers[i]!.state;
    if (s.id === skipId) continue;
    const dx = s.x - x;
    const dy = s.y - y;
    if (dx * dx + dy * dy > r2) continue;
    const e = out[n];
    if (e) {
      e.x = s.x;
      e.y = s.y;
    } else out.push({ x: s.x, y: s.y });
    n++;
  }
  return n;
}

/** Highlight pulse at time `t` (s): `k` in 0..1 (1 = steady when `reduce`). */
export function pulse01(t: number, rate: number, reduce: boolean): number {
  if (reduce) return 1;
  return 0.5 + 0.5 * Math.sin(t * rate);
}

/** Small numeric hash for redraw keys (allocation-free; collisions only cost a skipped redraw). */
export function mixKey(h: number, v: number): number {
  const q = Math.round(v * 16) | 0;
  return (Math.imul(h ^ q, 0x9e3779b1) + 0x7f4a7c15) | 0;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
