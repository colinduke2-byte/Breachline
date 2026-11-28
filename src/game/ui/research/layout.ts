/** Pure layout of the research tree: rows come from `requires` depth, columns from the branch. */
import type { ResearchNodeDef } from '@data/schemas';
import { BRANCHES, RESEARCH_UI } from './config';

export interface NodePos {
  id: string;
  x: number;
  y: number;
  row: number;
}

/** Depth of a node: 0 for roots, else 1 + the deepest `requires` (ids that don't exist are ignored). */
export function nodeDepths(nodes: readonly ResearchNodeDef[]): Map<string, number> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const depth = new Map<string, number>();
  const visit = (id: string, seen: Set<string>): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    const n = byId.get(id);
    if (!n || seen.has(id)) return -1;
    seen.add(id);
    let d = 0;
    for (const r of n.requires) d = Math.max(d, visit(r, seen) + 1);
    seen.delete(id);
    depth.set(id, d);
    return d;
  };
  for (const n of nodes) visit(n.id, new Set());
  return depth;
}

/** Node centres. Siblings in the same (branch, row) are spread symmetrically around the column. */
export function layoutResearch(nodes: readonly ResearchNodeDef[]): Map<string, NodePos> {
  const depth = nodeDepths(nodes);
  const out = new Map<string, NodePos>();
  const { columns, firstRowY, rowPitch, pairDx } = RESEARCH_UI;
  BRANCHES.forEach((b, col) => {
    const cx = columns.x + columns.pitch / 2 + col * columns.pitch;
    const inBranch = nodes.filter((n) => n.branch === b.id);
    const rows = new Map<number, ResearchNodeDef[]>();
    for (const n of inBranch) {
      const r = depth.get(n.id) ?? 0;
      rows.set(r, [...(rows.get(r) ?? []), n]);
    }
    for (const [row, list] of rows) {
      list.forEach((n, i) => {
        const dx = (i - (list.length - 1) / 2) * 2 * pairDx;
        out.set(n.id, { id: n.id, x: cx + dx, y: firstRowY + row * rowPitch, row });
      });
    }
  });
  return out;
}
