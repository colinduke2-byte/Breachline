/**
 * Pure placement-input helpers (no Phaser): where the ghost is drawn relative to the pointer, and
 * where the touch ✓ / ✕ buttons go so they never sit under the finger that just placed the ghost.
 * Unit-tested in tests/game/placement.test.ts.
 */

import { BOSS_BAR_RECT, cornerLayout } from '../ui/hud/cornerLayout'; // G6-polish
import { resultText } from '../ui/rejectText'; // G6-polish
import type { CommandResult } from '@sim/commands';

export interface Point {
  x: number;
  y: number;
}

export type { Rect } from '../ui/hud/cornerLayout';
import type { Rect } from '../ui/hud/cornerLayout';

/**
 * Ghost position for a pointer. Touch draws the ghost `touchOffset` px ABOVE the finger so the
 * finger doesn't cover it (PLAN §2.5). The result is clamped into the play area so a finger at
 * the very top can still place along the top edge.
 */
export function ghostFromPointer(
  px: number,
  py: number,
  isTouch: boolean,
  touchOffset: number,
  area: Rect,
): Point {
  const y = isTouch ? py - touchOffset : py;
  return {
    x: clamp(px, area.x, area.x + area.w),
    y: clamp(y, area.y, area.y + area.h),
  };
}

/** Geometry of the HUD's confirm pair (see `Hud.positionConfirm`): holder at anchor.y + `dy`. */
export interface ConfirmLayout {
  /** The HUD places the buttons' top edge at `anchor.y + dy`. */
  dy: number;
  /** Button size (square). */
  size: number;
  /** Clearance kept between the buttons and the ghost / finger. */
  gap: number;
  /** Ghost visual radius (the tower art). */
  ghostRadius: number;
}

/**
 * Anchor to hand the HUD for the ✓ / ✕ pair. Preferred: just ABOVE the ghost. If there is no
 * room above (ghost near the top edge), BELOW the finger instead. Either way the buttons never
 * overlap the finger position, so lifting the finger can't trigger them.
 * Returns the anchor (the HUD adds `dy` itself).
 */
export function confirmAnchor(ghost: Point, finger: Point | null, l: ConfirmLayout): Point {
  const topAbove = ghost.y - l.ghostRadius - l.gap - l.size;
  if (topAbove >= l.gap) return { x: ghost.x, y: topAbove - l.dy };
  const below = Math.max(ghost.y + l.ghostRadius, finger ? finger.y + l.gap * 2 : 0) + l.gap;
  return { x: ghost.x, y: below - l.dy };
}

/**
 * Texture key for a tower's turret head: the art of the highest owned tier on any path that
 * declares a `visualKey` (T3+ swaps), else `<towerVisualKey>-head`. P6-00: 2 or 3 paths.
 */
export function towerHeadKey(
  towerVisualKey: string,
  paths: readonly { tiers: readonly { visualKey?: string | undefined }[] }[],
  tiers: readonly number[],
): string {
  let best = -1;
  let key = `${towerVisualKey}-head`;
  for (let p = 0; p < paths.length; p++) {
    const owned = tiers[p] ?? 0;
    const path = paths[p];
    if (!path) continue;
    for (let t = owned - 1; t >= 0; t--) {
      const vk = path.tiers[t]?.visualKey;
      if (vk) {
        if (t > best) {
          best = t;
          key = vk;
        }
        break;
      }
    }
  }
  return key;
}

/** P5-54: tier overlay keys are `<visualKey>-mod-<a|b><1|2>`; plated base is `<visualKey>-base-t2`. */
const PATH_LETTER = ['a', 'b', 'c'] as const;

/** Total tiers at which the plated base replaces the plain one. */
export const BASE_PLATING_MIN_TOTAL = 4;
/** Overlays exist for tiers 1..MOD_MAX_TIER of each path; T3+ heads already include them. */
export const MOD_MAX_TIER = 2;

/**
 * Mod overlay keys to draw above the head, in draw order (a1, a2, b1, b2): every owned tier <= 2
 * on a path, skipping that path entirely once it reaches T3 (its T3/T4 head integrates them).
 */
export function towerModKeys(towerVisualKey: string, tiers: readonly number[]): string[] {
  const out: string[] = [];
  for (let p = 0; p < tiers.length && p < PATH_LETTER.length; p++) {
    const owned = tiers[p] ?? 0;
    if (owned > MOD_MAX_TIER) continue;
    for (let n = 1; n <= owned; n++) out.push(`${towerVisualKey}-mod-${PATH_LETTER[p]}${n}`);
  }
  return out;
}

/** Plated base key when the tower owns >= `BASE_PLATING_MIN_TOTAL` tiers in total. */
export function towerBaseKey(towerVisualKey: string, tiers: readonly number[]): string {
  return tiers.reduce((a, b) => a + b, 0) >= BASE_PLATING_MIN_TOTAL
    ? `${towerVisualKey}-base-t2`
    : towerVisualKey;
}

export interface TowerLayers {
  base: string;
  head: string;
  mods: string[];
}

/**
 * Every texture key for a tower at the given tiers, falling back safely when art is missing:
 * a missing plated base falls back to the plain base, a missing head to the next lower head of
 * the same path (P6-00) and then `<vk>-head`, and missing mod overlays are skipped silently. `exists` is `scene.textures.exists`.
 */
export function resolveTowerLayers(
  towerVisualKey: string,
  paths: readonly { tiers: readonly { visualKey?: string | undefined }[] }[],
  tiers: readonly number[],
  exists: (key: string) => boolean,
): TowerLayers {
  const baseWanted = towerBaseKey(towerVisualKey, tiers);
  const base = exists(baseWanted) ? baseWanted : towerVisualKey;
  // P6-00: any path count; a missing head falls back down its own path, then to `<vk>-head`
  const head = towerHeadKeyResolved(towerVisualKey, paths, tiers, exists);
  const mods = towerModKeys(towerVisualKey, tiers).filter((k) => exists(k));
  return { base, head, mods };
}

/** Index of the tower whose footprint (+ slop) contains the point, nearest first; -1 if none. */
export function pickTower(
  towers: readonly { x: number; y: number; footprint: number }[],
  x: number,
  y: number,
  slop: number,
  minRadius: number,
): number {
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < towers.length; i++) {
    const t = towers[i] as { x: number; y: number; footprint: number };
    const r = Math.max(t.footprint + slop, minRadius);
    const dx = t.x - x;
    const dy = t.y - y;
    const d = dx * dx + dy * dy;
    if (d <= r * r && d < bestD) {
      best = i;
      bestD = d;
    }
  }
  return best;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

// P6-00 begin: tier-art key convention for upgrade paths v2 (3 paths × 5 tiers)
/**
 * Art keys (P6-00), `<vk>` = the tower's `visualKey`, letter a/b/c = path A/B/C:
 * - head swaps from T3: `<vk>-<letter><tier>` (`tower-laser-a3`, ..., `tower-laser-a5`,
 *   `-b5`, `-c3`, `-c4`, `-c5`), declared per tier as `UpgradeDef.visualKey`
 * - T1/T2 mod overlays: `<vk>-mod-<letter><1|2>` (P5-54's `-mod-a1..b2`, plus `-mod-c1/c2`)
 * - plain head `<vk>-head`; plated base `<vk>-base-t2` (P5-54)
 */
const ART_LETTER = ['a', 'b', 'c'] as const;

/** `<vk>-<a|b|c><tier>`: the conventional head key of a T3+ tier (data names it in `visualKey`). */
export function tierHeadArtKey(towerVisualKey: string, path: number, tier: number): string {
  return `${towerVisualKey}-${ART_LETTER[path] ?? 'a'}${tier}`;
}

/** `<vk>-mod-<a|b|c><n>`: the T1/T2 overlay key of a path. */
export function tierModArtKey(towerVisualKey: string, path: number, tier: number): string {
  return `${towerVisualKey}-mod-${ART_LETTER[path] ?? 'a'}${tier}`;
}

/**
 * Head key with graceful fallback for missing art (`exists` = `scene.textures.exists`): owned
 * tiers that declare a `visualKey` are tried from the highest tier down (ties: earlier path), so
 * a missing T5 head falls back to that path's T4 head, then T3, ...; then `<vk>-head`. When all
 * art exists this equals `towerHeadKey`.
 */
export function towerHeadKeyResolved(
  towerVisualKey: string,
  paths: readonly { tiers: readonly { visualKey?: string | undefined }[] }[],
  tiers: readonly number[],
  exists: (key: string) => boolean,
): string {
  let top = 0;
  for (let p = 0; p < paths.length; p++) top = Math.max(top, tiers[p] ?? 0);
  for (let t = top; t >= 1; t--) {
    for (let p = 0; p < paths.length; p++) {
      if ((tiers[p] ?? 0) < t) continue;
      const vk = paths[p]?.tiers[t - 1]?.visualKey;
      if (vk && exists(vk)) return vk;
    }
  }
  return `${towerVisualKey}-head`;
}

/** Mod overlay keys for any path count (a1, a2, b1, b2, c1, c2): same as `towerModKeys`. */
export const towerModKeysN = towerModKeys;
// P6-00 end

// G6-polish begin: no towers under the on-map HUD (bottom-left corner stack, boss bar)
/** Reject text when the ghost overlaps an on-map HUD widget (UI-layer rule, not a sim issue). */
export const HUD_REJECT_TEXT = 'Too close to the controls';

/**
 * The ghost result `SimUiPort.placementResult` returns when the ghost overlaps an on-map HUD
 * widget: red ghost, and `ghostRejectText` labels it with `HUD_REJECT_TEXT` (matched by identity).
 */
export const GHOST_UNDER_HUD: CommandResult = Object.freeze({
  ok: false,
  reason: 'invalidPlacement',
}) as CommandResult;

/** Label for a failed ghost check: the HUD text for `GHOST_UNDER_HUD`, else the sim reason's text. */
export function ghostRejectText(check: CommandResult): string | null {
  if (check === GHOST_UNDER_HUD) return HUD_REJECT_TEXT;
  return resultText(check);
}

/** What the HUD currently draws over the play area (counts as the Hud renders them). */
export interface HudOnMap {
  /** Ability groups on the tray (P7-20: the whole tray plate is rejected, whatever the page). */
  abilities: number;
  /** "Collect all" is showing. */
  collect: boolean;
  /** Support Drop buttons shown. */
  drops: number;
  /** The boss HP bar is showing. */
  boss: boolean;
}

/**
 * Rects of every HUD widget drawn over the play area right now, from the same geometry the Hud
 * uses (`cornerLayout`, `BOSS_BAR_RECT`). Allocates; call per ghost move, not per tick.
 */
export function hudRectsOnMap(h: HudOnMap): Rect[] {
  const l = cornerLayout(h.abilities, h.collect, h.drops);
  // P7-20: the tray plate as one rect (slots + gaps + pager), so no tower hides between slots
  const out: Rect[] = [...(l.tray ? [l.tray] : []), ...l.drops];
  if (l.collect) out.push(l.collect);
  if (h.boss) out.push(BOSS_BAR_RECT);
  return out;
}

/** True when the circle (`x`, `y`, `radius`) shares area with the rect (touching does not count). */
export function circleOverlapsRect(x: number, y: number, radius: number, r: Rect): boolean {
  const dx = x - clamp(x, r.x, r.x + r.w);
  const dy = y - clamp(y, r.y, r.y + r.h);
  return dx * dx + dy * dy < radius * radius;
}

/**
 * True when a tower drawn at (`x`, `y`) with visual `radius` would sit (partly) under any of
 * `rects`. Use the art radius (`FEEL.towerDisplay / 2`) or the footprint, whichever is larger,
 * so the tower can't hide behind a button.
 */
export function overlapsHud(x: number, y: number, radius: number, rects: readonly Rect[]): boolean {
  for (const r of rects) if (circleOverlapsRect(x, y, radius, r)) return true;
  return false;
}
// G6-polish end
