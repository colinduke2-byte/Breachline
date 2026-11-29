/**
 * Pure layout of the research tree. Rows come from `requires` depth; each branch is drawn alone
 * (a tab per branch), centred in the viewport, and scrolls vertically when it is taller than the
 * viewport. Positions are in viewport CONTENT coordinates (0,0 = the viewport's top-left).
 */
import type { ResearchNodeDef } from '@data/schemas';
import { RESEARCH_UI } from './config';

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

/**
 * Node centres. Siblings in the same (branch, row) are spread symmetrically around the viewport
 * centre, in content order. Every branch uses the same x range, so callers lay out one branch at
 * a time (`layoutBranch`) or all of them (they overlap across branches by design).
 */
export function layoutResearch(nodes: readonly ResearchNodeDef[]): Map<string, NodePos> {
  const depth = nodeDepths(nodes);
  const out = new Map<string, NodePos>();
  const { viewport, firstRowY, rowPitch, pairDx } = RESEARCH_UI;
  const cx = viewport.w / 2;
  const groups = new Map<string, ResearchNodeDef[]>();
  for (const n of nodes) {
    const key = `${n.branch}:${depth.get(n.id) ?? 0}`;
    groups.set(key, [...(groups.get(key) ?? []), n]);
  }
  for (const list of groups.values()) {
    list.forEach((n, i) => {
      const row = depth.get(n.id) ?? 0;
      const dx = (i - (list.length - 1) / 2) * 2 * pairDx;
      out.set(n.id, { id: n.id, x: cx + dx, y: firstRowY + row * rowPitch, row });
    });
  }
  return out;
}

/** Height of the scrollable content of one branch (last row + label + padding). */
export function branchContentHeight(
  nodes: readonly ResearchNodeDef[],
  branch: string,
  pos: ReadonlyMap<string, NodePos> = layoutResearch(nodes),
): number {
  let maxY = 0;
  for (const n of nodes) if (n.branch === branch) maxY = Math.max(maxY, pos.get(n.id)?.y ?? 0);
  return maxY + RESEARCH_UI.nodeSize / 2 + 70 + RESEARCH_UI.bottomPad;
}

/** Clamp a scroll offset to [0, content - viewport]. */
export function clampScroll(scroll: number, contentHeight: number): number {
  const max = Math.max(0, contentHeight - RESEARCH_UI.viewport.h);
  return Math.min(max, Math.max(0, scroll));
}
