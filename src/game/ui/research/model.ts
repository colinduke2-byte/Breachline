/** Scene-free research model: statuses, buy and reset over the meta layer. Unit-tested. */
import type { ResearchNodeDef } from '@data/schemas';
import {
  buyResearch,
  legalResearch,
  canBuyResearch,
  researchPoints,
  resetResearch,
  type ResearchPoints,
  type ResearchRejection,
} from '@meta/progression';
import type { Profile } from '@meta/schema';

/** The slice of `MetaService` the model needs (a fake in tests). */
export interface ResearchHost {
  readonly profile: Profile;
  readonly now: () => number;
  commit(next: Profile): void;
}

/** `unaffordable`: requirements met but not enough points; `locked`: a required node is missing. */
export type NodeStatus = 'owned' | 'available' | 'unaffordable' | 'locked';

export type BuyOutcome = { ok: true } | { ok: false; reason: ResearchRejection };

export class ResearchModel {
  constructor(
    readonly nodes: readonly ResearchNodeDef[],
    private readonly host: ResearchHost,
  ) {}

  node(id: string): ResearchNodeDef | undefined {
    return this.nodes.find((n) => n.id === id);
  }

  get points(): ResearchPoints {
    return researchPoints(this.host.profile, { research: [...this.nodes] });
  }

  get ownedCount(): number {
    return this.nodes.filter((n) => this.host.profile.research.includes(n.id)).length;
  }

  status(id: string): NodeStatus {
    const reason = canBuyResearch(this.host.profile, { research: [...this.nodes] }, id);
    if (reason === null) return 'available';
    if (reason === 'owned') return 'owned';
    if (reason === 'notEnoughPoints') return 'unaffordable';
    return 'locked';
  }

  /** Nodes of one branch, in content order. */
  branchNodes(branch: string): ResearchNodeDef[] {
    return this.nodes.filter((n) => n.branch === branch);
  }

  /** Owned / total node counts and points spent for a branch tab. */
  branchSummary(branch: string): { owned: number; total: number; spent: number } {
    const list = this.branchNodes(branch);
    const own = list.filter((n) => this.host.profile.research.includes(n.id));
    return {
      owned: own.length,
      total: list.length,
      spent: own.reduce((s, n) => s + n.cost, 0),
    };
  }

  /**
   * Refund what the tree no longer allows (removed nodes, broken chains, over-budget saves).
   * Returns the number of node ids dropped. Call once when the screen opens.
   */
  sync(): number {
    const p = this.host.profile;
    const legal = legalResearch(p, { research: [...this.nodes] });
    const kept = p.research.filter((id) => legal.includes(id));
    if (kept.length === p.research.length) return 0;
    this.host.commit({ ...p, research: kept, updatedAt: this.host.now() });
    return p.research.length - kept.length;
  }

  /** Names of the required nodes that are not owned yet. */
  missingRequirements(id: string): string[] {
    const n = this.node(id);
    if (!n) return [];
    return n.requires
      .filter((r) => !this.host.profile.research.includes(r))
      .map((r) => this.node(r)?.name ?? r);
  }

  /** First node worth showing on open: the first buyable one, else the first node. */
  defaultSelection(): string | null {
    return (
      this.nodes.find((n) => this.status(n.id) === 'available')?.id ?? this.nodes[0]?.id ?? null
    );
  }

  buy(id: string): BuyOutcome {
    const r = buyResearch(this.host.profile, { research: [...this.nodes] }, id, this.host.now());
    if (!r.ok) return { ok: false, reason: r.reason as ResearchRejection };
    this.host.commit(r.profile);
    return { ok: true };
  }

  /** Refund every point. Returns the number of points refunded. */
  reset(): number {
    const spent = this.points.spent;
    if (this.host.profile.research.length === 0) return 0;
    this.host.commit(resetResearch(this.host.profile, this.host.now()));
    return spent;
  }
}
