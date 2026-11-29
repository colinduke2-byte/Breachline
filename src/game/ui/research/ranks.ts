/**
 * Multi-rank nodes (P5-62). A rank chain is a set of nodes in one branch named "X", "X II",
 * "X III" (see src/data/research.ts); each rank requires the previous one. Pure.
 */
import type { ResearchNodeDef } from '@data/schemas';

export interface RankInfo {
  /** Shared base name ("Quick Cycling"). */
  family: string;
  /** 1-based rank of this node. */
  rank: number;
  /** Ranks in the chain. */
  total: number;
  /** Node id of the previous / next rank, if any. */
  prev: string | null;
  next: string | null;
}

const SUFFIX = / (II|III)$/;

const rankOf = (name: string): number => (name.endsWith(' III') ? 3 : name.endsWith(' II') ? 2 : 1);
const familyOf = (name: string): string => name.replace(SUFFIX, '');

/** Rank info for a node, or null when it is a single-rank node. */
export function rankInfo(nodes: readonly ResearchNodeDef[], id: string): RankInfo | null {
  const node = nodes.find((n) => n.id === id);
  if (!node) return null;
  const family = familyOf(node.name);
  const chain = nodes
    .filter((n) => n.branch === node.branch && familyOf(n.name) === family)
    .sort((a, b) => rankOf(a.name) - rankOf(b.name));
  if (chain.length < 2) return null;
  const i = chain.findIndex((n) => n.id === id);
  return {
    family,
    rank: rankOf(node.name),
    total: chain.length,
    prev: chain[i - 1]?.id ?? null,
    next: chain[i + 1]?.id ?? null,
  };
}
