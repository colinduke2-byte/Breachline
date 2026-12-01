/**
 * P8-01: when the placement ghost re-asks the port for its `PlacementPreviewVM`. The query is
 * read-only but not free (it walks every aura in the sim), so it runs only when:
 * - the ghost type or the tower set changed (`towerVersion`: placed / sold / upgraded),
 * - the ghost moved more than `movePx` from the last queried spot,
 * - the ghost rested `settleMs` off the queried spot (so the final spot is exact), or
 * - `refreshMs` passed (hero levels, timed ability buffs change without tower events).
 * Pure (no Phaser); the clock is passed in.
 */
import type { PlacementPreviewVM } from './contract';

export interface PreviewCacheOpts {
  movePx: number;
  settleMs: number;
  refreshMs: number;
}

export class PreviewCache {
  private type: string | null = null;
  private version = -1;
  private qx = 0;
  private qy = 0;
  private queriedAt = 0;
  private lastX = NaN;
  private lastY = NaN;
  private movedAt = 0;
  private value: PlacementPreviewVM | null = null;
  /** Number of queries made (tests, e2e). */
  queries = 0;

  constructor(
    private readonly query: (type: string, x: number, y: number) => PlacementPreviewVM | null,
    private readonly opts: PreviewCacheOpts,
  ) {}

  get(
    type: string,
    x: number,
    y: number,
    towerVersion: number,
    nowMs: number,
  ): PlacementPreviewVM | null {
    if (x !== this.lastX || y !== this.lastY) {
      this.lastX = x;
      this.lastY = y;
      this.movedAt = nowMs;
    }
    const dx = x - this.qx;
    const dy = y - this.qy;
    const d2 = dx * dx + dy * dy;
    const o = this.opts;
    const need =
      type !== this.type ||
      towerVersion !== this.version ||
      d2 > o.movePx * o.movePx ||
      (d2 > 0 && nowMs - this.movedAt >= o.settleMs) ||
      nowMs - this.queriedAt >= o.refreshMs;
    if (need) {
      this.type = type;
      this.version = towerVersion;
      this.qx = x;
      this.qy = y;
      this.queriedAt = nowMs;
      this.queries++;
      this.value = this.query(type, x, y);
    }
    return this.value;
  }

  /** Forget the cached preview (placement ended, new world). */
  reset(): void {
    this.type = null;
    this.value = null;
    this.lastX = NaN;
    this.lastY = NaN;
  }
}
