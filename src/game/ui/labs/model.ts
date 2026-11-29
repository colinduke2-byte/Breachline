/** Scene-free Labs model: rows, effect text, buy. Unit-tested (tests/ui/p5-63-labs.test.ts). */
import { LAB_TUNING, labCost, labs as LABS, labNodes, type LabDef } from '@data/labs';
import { labNodeId } from '@data/labs';
import { buyLabLevel, labLevel, nextLabCost, type LabLevels, type LabRejection } from '@meta/labs';
import type { Profile } from '@meta/schema';
import { effectLines } from '../research/format';

/** The slice of `MetaService` the model needs (a fake in tests). */
export interface LabsHost {
  readonly profile: Profile;
  readonly labs: LabLevels;
  readonly now: () => number;
  commitLabs(levels: LabLevels, profile?: Profile): void;
}

export const LAB_REJECT_TEXT: Record<LabRejection, string> = {
  unknownLab: 'Unknown Lab.',
  maxLevel: 'This Lab is at its top level.',
  notEnoughShards: 'Not enough Shards.',
};

export type LabStatus = 'max' | 'available' | 'unaffordable';

export interface LabRow {
  lab: LabDef;
  towerName: string;
  iconKey: string;
  level: number;
  status: LabStatus;
  /** Shards for the next level (null at max). */
  cost: number | null;
}

export interface LevelLine {
  level: number;
  owned: boolean;
  next: boolean;
  perk: boolean;
  title: string;
  lines: string[];
  cost: number;
}

export type TowerInfo = { id: string; name: string; visualKey: string };

export class LabsModel {
  private readonly names: ReadonlyMap<string, string>;
  constructor(
    private readonly towers: readonly TowerInfo[],
    private readonly host: LabsHost,
  ) {
    this.names = new Map(towers.map((t) => [t.id, t.name]));
  }

  get shards(): number {
    return this.host.profile.shards;
  }

  /** Labs whose tower exists in the bundle, in content order. */
  get defs(): LabDef[] {
    return LABS.filter((l) => this.names.has(l.id));
  }

  row(labId: string): LabRow | undefined {
    const lab = this.defs.find((l) => l.id === labId);
    if (!lab) return undefined;
    const level = labLevel(this.host.labs, lab.id);
    const cost = nextLabCost(this.host.labs, lab.id);
    return {
      lab,
      towerName: this.names.get(lab.id) ?? lab.id,
      iconKey: this.towers.find((t) => t.id === lab.id)?.visualKey ?? '',
      level,
      status: cost === null ? 'max' : this.shards >= cost ? 'available' : 'unaffordable',
      cost,
    };
  }

  rows(): LabRow[] {
    return this.defs.map((l) => this.row(l.id) as LabRow);
  }

  /** Total levels owned / total levels, for the header. */
  get progress(): { owned: number; total: number } {
    return {
      owned: this.defs.reduce((s, l) => s + labLevel(this.host.labs, l.id), 0),
      total: this.defs.length * LAB_TUNING.maxLevel,
    };
  }

  /** One entry per level of a Lab: its exact effect text (from the real buff nodes). */
  levelLines(labId: string): LevelLine[] {
    const lab = this.defs.find((l) => l.id === labId);
    if (!lab) return [];
    const have = labLevel(this.host.labs, lab.id);
    return Array.from({ length: LAB_TUNING.maxLevel }, (_, i) => {
      const level = i + 1;
      const node = labNodes.find((n) => n.id === labNodeId(lab.id, level));
      return {
        level,
        owned: level <= have,
        next: level === have + 1,
        perk: level === LAB_TUNING.maxLevel,
        title: level === LAB_TUNING.maxLevel ? lab.perk.name : `Level ${level}`,
        lines: node ? effectLines(node, this.names) : [],
        cost: labCost(level),
      };
    });
  }

  buy(labId: string): { ok: true } | { ok: false; reason: LabRejection } {
    const r = buyLabLevel(this.host.profile, this.host.labs, labId, this.host.now());
    if (!r.ok) return r;
    this.host.commitLabs(r.levels, r.profile);
    return { ok: true };
  }

  /** The Lab to select when the screen opens: the first one that can be bought, else the first. */
  defaultSelection(): string | null {
    const rows = this.rows();
    return (rows.find((r) => r.status === 'available') ?? rows[0])?.lab.id ?? null;
  }
}
