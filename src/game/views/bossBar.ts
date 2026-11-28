/**
 * Boss-bar math (P2-22). A boss is a tree of boss layers (Titan -> 4 Dreadnoughts -> 4 Carriers
 * each); its total HP is the sum over the tree. The bar is segmented by GENERATION: one divider
 * where each generation of layers has been destroyed. Pure; unscaled def HP (freeplay / fortified
 * scaling multiplies every layer alike, so fractions are unchanged).
 */
export interface BossTreeUnit {
  readonly def: { readonly hp: number; readonly boss: boolean };
  readonly children: readonly { readonly type: number; readonly count: number }[];
}

/** Unscaled HP of every boss layer inside type `t` (not counting `t` itself). Memoized in `out`. */
export function bossBelowTable(units: readonly BossTreeUnit[]): Float64Array {
  const out = new Float64Array(units.length).fill(-1);
  const below = (t: number): number => {
    if ((out[t] as number) >= 0) return out[t] as number;
    let sum = 0;
    const u = units[t] as BossTreeUnit;
    for (const ch of u.children) {
      const cu = units[ch.type] as BossTreeUnit;
      sum += ch.count * ((cu.def.boss ? cu.def.hp : 0) + below(ch.type));
    }
    out[t] = sum;
    return sum;
  };
  for (let t = 0; t < units.length; t++) below(t);
  return out;
}

/**
 * Divider positions for a boss that started as type `root`, as fractions of its total HP LEFT
 * after each generation (except the last) is gone, descending, e.g. Titan 4000 / Dreadnoughts
 * 2800 / Carriers 3200 -> [0.6, 0.32]. Empty for a boss with no boss children.
 */
export function bossSegments(units: readonly BossTreeUnit[], root: number): number[] {
  const gens: number[] = [];
  let level = new Map<number, number>([[root, 1]]);
  while (level.size > 0) {
    let hp = 0;
    const nextLevel = new Map<number, number>();
    for (const [t, count] of level) {
      const u = units[t] as BossTreeUnit;
      hp += count * u.def.hp;
      for (const ch of u.children) {
        if (!(units[ch.type] as BossTreeUnit).def.boss) continue;
        nextLevel.set(ch.type, (nextLevel.get(ch.type) ?? 0) + count * ch.count);
      }
    }
    gens.push(hp);
    level = nextLevel;
  }
  const total = gens.reduce((a, b) => a + b, 0);
  const out: number[] = [];
  let left = total;
  for (let g = 0; g < gens.length - 1; g++) {
    left -= gens[g] as number;
    out.push(left / total);
  }
  return out;
}
