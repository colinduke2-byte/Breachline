/** Exact-effect text for research nodes ("+5% range - Pulse Turret"). Pure. */
import type { ResearchNodeDef } from '@data/schemas';
import type { ResearchRejection } from '@meta/progression';

type Effect = ResearchNodeDef['effects'][number];
type StatMap = Partial<Record<'range' | 'rate' | 'damage' | 'pierce', number>>;

const STAT_LABEL = {
  range: 'range',
  rate: 'fire rate',
  damage: 'damage',
  pierce: 'pierce',
} as const;

function pct(mul: number): string {
  const p = Math.round((mul - 1) * 1000) / 10;
  return `${p >= 0 ? '+' : ''}${p}%`;
}

/** "Pulse Turret", "Pulse Turret and Scatter Node", "every attack tower". */
export function targetLabel(
  sel: { towerIds?: readonly string[]; categories?: readonly string[] },
  names: ReadonlyMap<string, string>,
): string {
  if (sel.towerIds && sel.towerIds.length > 0) {
    const list = sel.towerIds.map((id) => names.get(id) ?? id);
    if (list.length === 1) return list[0] as string;
    return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
  }
  if (sel.categories && sel.categories.length > 0) return `every ${sel.categories.join('/')} tower`;
  return 'every tower';
}

/** One line per effect, e.g. "+5% range: Pulse Turret", "+$50 starting cash". */
export function effectLines(node: ResearchNodeDef, names: ReadonlyMap<string, string>): string[] {
  return node.effects.map((e) => effectLine(e, names));
}

export function effectLine(e: Effect, names: ReadonlyMap<string, string>): string {
  switch (e.effect) {
    case 'startCash':
      return `${e.add >= 0 ? '+' : '-'}$${Math.abs(e.add)} starting cash`;
    case 'livesPerRound':
      return `+${e.add} ${e.add === 1 ? 'life' : 'lives'} at the end of every round`;
    // P5-58: the other research effect kinds (Command branch and P3-02)
    case 'startLives':
      return `+${e.add} starting ${e.add === 1 ? 'life' : 'lives'}`;
    case 'roundBonus':
      return `+$${e.add} on every end-of-round bonus`;
    case 'heroXpMul':
      return `${pct(e.mul)} hero XP gained`;
    case 'abilityCooldownMul':
      return `${pct(e.mul)} ability cooldowns`;
    case 'supportDropPowerMul':
      return `${pct(e.mul)} Support Drop power`;
    case 'towerBuff': {
      const parts: string[] = [];
      const add: StatMap = e.buff.add;
      const mul: StatMap = e.buff.mul;
      for (const k of ['range', 'rate', 'damage', 'pierce'] as const) {
        const a = add[k];
        const m = mul[k];
        if (a !== undefined) {
          const v =
            k === 'rate'
              ? `${a >= 0 ? '+' : ''}${Math.round(a * 100)}%`
              : `${a >= 0 ? '+' : ''}${a}`;
          parts.push(`${v} ${STAT_LABEL[k]}`);
        }
        if (m !== undefined) parts.push(`${pct(m)} ${STAT_LABEL[k]}`);
      }
      if (e.buff.grantCamo) parts.push('camo detection');
      return `${parts.join(', ')}: ${targetLabel(e.selector, names)}`;
    }
    default:
      // A research effect kind added after this UI was written: show its name, never crash.
      return `${(e as { effect: string }).effect}`;
  }
}

/** Why a node can't be bought, in words for the buy button / toast. */
export const REJECT_TEXT: Record<ResearchRejection, string> = {
  unknownNode: 'Unknown node.',
  owned: 'Already researched.',
  requiresMissing: 'Research the earlier nodes first.',
  notEnoughPoints: 'Not enough research points.',
};
