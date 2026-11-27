/**
 * Lane polylines parameterized by arc length: a unit stores only `distance` along its lane and
 * its position is derived. `seg` hints make advancing O(1) amortized (units only move forward,
 * except regen/knockback which re-scan from the hint).
 * Phase 1 may add a lookup table; this API (length/locate/xAt/yAt) is what callers use.
 */
import type { LaneDef } from '@data/schemas';

export class LanePath {
  readonly id: string;
  readonly kind: 'ground' | 'air';
  readonly halfWidth: number;
  readonly length: number;
  readonly segments: number;
  /** Vertex coordinates. */
  readonly xs: Float64Array;
  readonly ys: Float64Array;
  /** cum[i] = arc length at vertex i. */
  readonly cum: Float64Array;

  constructor(def: LaneDef) {
    this.id = def.id;
    this.kind = def.kind;
    this.halfWidth = def.halfWidth;
    const n = def.points.length;
    this.xs = new Float64Array(n);
    this.ys = new Float64Array(n);
    this.cum = new Float64Array(n);
    let total = 0;
    for (let i = 0; i < n; i++) {
      const p = def.points[i] as [number, number];
      this.xs[i] = p[0];
      this.ys[i] = p[1];
      if (i > 0) {
        const dx = p[0] - (this.xs[i - 1] as number);
        const dy = p[1] - (this.ys[i - 1] as number);
        total += Math.sqrt(dx * dx + dy * dy);
      }
      this.cum[i] = total;
    }
    this.length = total;
    this.segments = n - 1;
  }

  /** Segment index containing `distance`, searching from `hint`. Clamped to [0, segments-1]. */
  locate(distance: number, hint: number): number {
    let s = hint < 0 ? 0 : hint >= this.segments ? this.segments - 1 : hint;
    while (s < this.segments - 1 && distance > (this.cum[s + 1] as number)) s++;
    while (s > 0 && distance < (this.cum[s] as number)) s--;
    return s;
  }

  private t(distance: number, seg: number): number {
    const a = this.cum[seg] as number;
    const len = (this.cum[seg + 1] as number) - a;
    if (len <= 0) return 0;
    const t = (distance - a) / len;
    return t < 0 ? 0 : t > 1 ? 1 : t;
  }

  xAt(distance: number, seg: number): number {
    const x0 = this.xs[seg] as number;
    return x0 + ((this.xs[seg + 1] as number) - x0) * this.t(distance, seg);
  }

  yAt(distance: number, seg: number): number {
    const y0 = this.ys[seg] as number;
    return y0 + ((this.ys[seg + 1] as number) - y0) * this.t(distance, seg);
  }
}
