/**
 * UI PORT: the contract between the game layer (P1-03, Opus) and the side-panel HUD (P1-04, Sonnet).
 *
 * The HUD never imports from `@sim`. It only sees this plain view model and calls these actions.
 * P1-03 implements `UiPort` with an adapter over the sim world.
 * P1-04 builds against `createMockUiPort()` in `mockPort.ts` (Sonnet writes it) and must work with
 * the real adapter unchanged.
 *
 * Rules:
 * - The view model is rebuilt (or patched) by the adapter at most once per rendered frame. The HUD
 *   subscribes and re-renders only the parts that changed (compare `version` numbers per section).
 * - All money/number formatting happens in the HUD. The view model carries raw numbers.
 * - Text such as names, descriptions and lock reasons comes from data via the adapter. The HUD
 *   never hardcodes tower names or numbers.
 * - Actions are fire-and-forget. Results come back through `toasts` and the next view model.
 *   `preview*` functions are pure and synchronous (backed by `world.check()`), for greying out buttons.
 */

export type TargetingModeVM = 'first' | 'last' | 'strong' | 'close';
export type DamageTypeVM = 'kinetic' | 'blast' | 'cryo' | 'energy' | 'none';
export type SpeedVM = 1 | 2 | 3;
export type PhaseVM = 'build' | 'round' | 'won' | 'lost';

export interface StatDeltaVM {
  /** e.g. "Fire interval", "Range", "Pierce", "Damage" (from data/adapter, not hardcoded in HUD). */
  label: string;
  from: number;
  to: number;
  /**
   * Display unit hint: 's' for seconds, '' for plain counts, 'px' for range. P2-02 (G1 F6):
   * '$' for money (income, payouts; `from`/`to` are dollars) and '%' for percentages (interest,
   * slow, buff strength; `from`/`to` are already percent, e.g. 5 for 5%).
   */
  unit: 's' | 'px' | '' | '$' | '%';
  /** True if a bigger value is better (range, pierce); false for intervals. Used for green/red color. */
  higherIsBetter: boolean;
}

// P6-00 begin: upgrade paths v2 (2 or 3 paths × 4 or 5 tiers)
/** Upgrade path index: 0 = A, 1 = B, 2 = C. */
export type PathIndexVM = 0 | 1 | 2;
/**
 * Why the next tier of a path can't be bought right now (P6-00), null = buyable:
 * - `crosspath`: the upgrade rule forbids it (`crosspathState` says whether `closed` or `capped`)
 * - `xp`: needs more tower XP (`xpRequired`)
 * - `cash`: can't afford it yet
 * - `maxed`: top tier owned (then `next` is null too)
 * - `locked`: anything else (challenge rules, phase...), `lockDetail` has the text
 */
export type UpgradeLockVM = null | 'crosspath' | 'xp' | 'cash' | 'maxed' | 'locked';
// P6-00 end

export interface UpgradeSlotVM {
  path: PathIndexVM;
  /** 0-based tier index of the NEXT upgrade (0..maxTier-1), or `maxTier` when the path is maxed. */
  nextTier: number;
  /** Number of filled pips (0..maxTier). */
  owned: number;
  // P6-00 begin (optional so older fakes keep compiling; the real adapters always set them)
  /** Pip count of this path: its tier count (4 or 5). Absent = 4. */
  maxTier?: number;
  /** The path's name from data ("Overcharge"). */
  pathName?: string;
  /** Same as `next.lock`, or `maxed` / null when there is no next tier (always set by adapters). */
  lock?: UpgradeLockVM;
  /**
   * Crosspath state of this path: `closed` = two other paths are open, so this one stays at 0;
   * `capped` = another path is past T2, so this one stops here; null = open.
   */
  crosspath?: null | 'closed' | 'capped';
  // P6-00 end
  // G6-fix-ui begin (optional: older fakes keep compiling)
  /**
   * The highest tier OWNED on this path (absent / null when `owned` is 0). MAXED and capped
   * cards name it; the upgrade detail view shows it with its description.
   */
  current?: null | { tier: number; name: string; description: string };
  // G6-fix-ui end
  next: null | {
    name: string;
    description: string;
    cost: number;
    affordable: boolean;
    /** null if purchasable; otherwise a short reason shown on the card. */
    lockReason: null | 'pathCapped' | 'needsXp' | 'locked' | 'maxed';
    lockDetail?: string;
    deltas: StatDeltaVM[];
    // P6-00 begin
    /** The tier this card buys, 1-based (T1..T5). */
    tier?: number;
    /** Tower XP this tier needs (0 = none); compare with `towerXp`. */
    xpRequired?: number;
    /** P6-00 lock reason (`lockReason` is the pre-P6 field, kept for the current HUD). */
    lock?: UpgradeLockVM;
    // P6-00 end
    // G6-fix-ui
    /** Names of abilities this tier adds (in the next loadout, not in the current one). */
    gainsAbilities?: string[];
  };
}

export interface SelectedTowerVM {
  towerId: number;
  defId: string;
  name: string;
  flavor: string;
  iconKey: string;
  damageType: DamageTypeVM;
  canHitCamo: boolean;
  canHitAir: boolean;
  canHitGround: boolean;
  pops: number;
  sellValue: number;
  targeting: TargetingModeVM;
  /**
   * The modes this tower allows, in the data's order (cycle through these; G1 F6). Empty when
   * the tower has no targeting. `setTargeting` with a mode outside this list is rejected.
   */
  targetingModes: TargetingModeVM[];
  /** False for towers with no targeting (e.g. economy). Same as `targetingModes.length > 0`. */
  hasTargeting: boolean;
  /**
   * P2-02 (G1 F6). True for towers the player collects from by hand (an economy behavior with
   * ore pickups or a vault): show the Collect button. False for everything else, including
   * Auto-Collect extractors without a vault.
   */
  canCollect: boolean;
  /** Cash waiting to be collected (pickups + vault), whole dollars. 0 when `!canCollect`. */
  collectable: number;
  /**
   * One slot per upgrade path, in path order (P6-00: 2 or 3; index = `slot.path`).
   * For a hero (P3-02) there are 2 slots with `next: null`: heroes level up instead (see `hero`).
   */
  paths: [UpgradeSlotVM, UpgradeSlotVM] | [UpgradeSlotVM, UpgradeSlotVM, UpgradeSlotVM];
  /**
   * P6-00: this tower type's tower XP (gates `next.xpRequired`); absent for heroes. P5-56: LIVE
   * (profile start XP + XP earned this match), whole.
   */
  towerXp?: number;
  /** P3-02: set when the selection is a hero. Show level, XP bar and Buy XP instead of paths. */
  hero?: HeroPanelVM;
  // P5-56
  /**
   * Live tower XP of this tower's TYPE (all copies share it; it grows during the match). Absent
   * for heroes and when "Unlock all" is on (nothing is gated). Show a bar and "Next unlock:
   * <name> at <nextGate> XP" (`towerXpText`).
   */
  xpBar?: TowerXpVM;
  // end P5-56
  // P8-00 (Wave 8 buff visibility)
  /** Buffs applying now, one chip per (source, stat); losers of a stackKey contest are left out. */
  buffs: BuffChipVM[];
  /** Base → effective (buffed) stats. */
  stats: BuffedStatsVM;
  /** Towers this tower's auras buff now (draw link lines); empty for non-support towers. */
  recipients: { id: number; x: number; y: number }[];
  // end P8-00
}

// P8-00 ── Wave 8 buff visibility (docs/tasks/WAVE8.md "Shared contract") ─────────────────────
export type BuffStat = 'range' | 'rate' | 'damage' | 'pierce' | 'camo';
export interface BuffChipVM {
  stat: BuffStat;
  /** "+40% range", "+15% attack speed", "+1 damage", "+20% damage", "+2 pierce", "Camo detection". */
  label: string;
  /** Tower / hero id; -1 for research and Support Drops. */
  sourceId: number;
  sourceKind: 'tower' | 'hero' | 'research' | 'ability' | 'drop';
  /** "Radar Array", "Research", "Overclock (ability)", the drop's name. */
  sourceName: string;
  /**
   * P8-00 (additive): the specific origin for tooltips: the research node's name, the source
   * tower's top owned upgrade ("Satellite Uplink"), the ability's tower name. Absent if none.
   */
  sourceDetail?: string;
  /** Set when the source is on the map (tower, hero, ability of a live tower). */
  sourceX?: number;
  sourceY?: number;
  /** Seconds left for timed buffs (abilities, drops). */
  remainingSec?: number;
  /**
   * G8 F7 (additive): the timed buff's full duration in seconds (the ability / drop effect's
   * `duration`), set whenever `remainingSec` is and the effect is found; always >= remainingSec.
   * The countdown ring is `remainingSec / durationSec`. Absent for permanent buffs.
   */
  durationSec?: number;
  /** Accent of the source (render/accents.ts); research gold, drops orange. */
  color: number;
}
export interface BuffedStatsVM {
  /** [base, effective] px. */
  range: [number, number];
  /** Attack speed factor (1 = unbuffed; 1.25 = 25% faster). */
  rateMul: number;
  /** [base, effective] damage of the main attack; absent when the tower deals no damage. */
  damage?: [number, number];
  /** [base, effective] pierce of the main projectile; absent when it has none. */
  pierce?: [number, number];
  /** Sees camo (own detection or a buff). */
  camo: boolean;
}
export interface PlacementPreviewVM {
  type: string;
  x: number;
  y: number;
  baseRange: number;
  effectiveRange: number;
  /** What this tower WOULD get here (research + auras; never timed ability buffs). */
  buffs: BuffChipVM[];
  /** Towers this one WOULD buff (support ghosts); only where its buff would actually apply. */
  recipients: { id: number; x: number; y: number; chips: BuffChipVM[] }[];
}
// end P8-00

// P5-56
/** Live tower-XP bar of the selected tower's type (`SelectedTowerVM.xpBar`). Raw numbers. */
export interface TowerXpVM {
  /** Live XP: profile XP at match start + XP earned this match, whole. */
  xp: number;
  /** XP earned this match (already included in `xp`). */
  earned: number;
  /** The highest `xpRequired` at or below `xp` (0 when none): the bar's left end. */
  prevGate: number;
  /** The next `xpRequired` above `xp`, or null when every upgrade is unlocked. */
  nextGate: number | null;
  /** Bar fill 0..1 between `prevGate` and `nextGate` (1 when `nextGate` is null). */
  progress: number;
  /** Names of the upgrades unlocked at `nextGate` (data text, path order); empty if none. */
  nextUnlocks: string[];
}
// end P5-56

/** P3-02: hero fields of the selection panel. */
export interface HeroPanelVM {
  level: number;
  maxLevel: number;
  /** Total XP, floored. */
  xp: number;
  /** Total XP at which the current level was reached (0 at level 1). */
  levelXp: number;
  /** Total XP of the next level; null at max level. */
  nextLevelXp: number | null;
  /** XP bar fill within the current level, 0..1 (1 at max level). */
  progress: number;
  /** What the next level gives (data text); null at max level. */
  nextLevelDescription: string | null;
  /** Price of "Buy XP" (exactly up to the next level); null at max level or when unavailable. */
  buyXpCost: number | null;
  buyXpAffordable: boolean;
  /** False when the hero can't be sold (data or rules): hide/disable Sell. */
  canSell: boolean;
}

export interface ShopItemVM {
  defId: string;
  name: string;
  iconKey: string;
  cost: number;
  affordable: boolean;
  locked: boolean;
  /** e.g. "Lvl 4" when locked. */
  lockLabel?: string;
  /** Hotkey label for PC, e.g. "1". */
  hotkey?: string;
  /**
   * P3-02: the match's hero (at most one card, after the towers; gone once the hero is placed).
   * `beginPlacement(defId)` works the same; the port sends `placeHero`. `iconKey` = portrait.
   */
  isHero?: boolean;
}

/** P3-02: one Support Drop button (only drops the player brought: owned > 0). */
export interface SupportDropVM {
  dropId: string;
  name: string;
  description: string;
  iconKey: string;
  /** Uses left this match: min(owned, maxPerMatch) − used. */
  left: number;
  /** Point drops enter pick-a-point mode (`aiming` with `dropId`) on `useSupportDrop(id)`. */
  needsPoint: boolean;
  /** False when it can't be used now (none left, the challenge forbids it, game over). */
  usable: boolean;
  /** Short reason when `!usable` and uses are left (e.g. "Not in Challenges"). */
  lockLabel?: string;
}

/** P3-02: challenge banner (top of the play area / HUD header). Text from data. */
export interface ChallengeVM {
  id: string;
  name: string;
  description: string;
  iconKey?: string;
}

export interface AbilityVM {
  towerId: number;
  abilityId: string;
  name: string;
  iconKey: string;
  /** 0..1, where 1 means ready. */
  readiness: number;
  ready: boolean;
  needsPoint: boolean;
}

/** P2-01: pick-a-point mode for a point-targeted ability (`beginAbilityTarget`). */
export interface AimingVM {
  /** -1 when aiming a Support Drop (P3-02). */
  towerId: number;
  /** '' when aiming a Support Drop (P3-02). */
  abilityId: string;
  /** P3-02: set when aiming a point Support Drop instead of an ability. */
  dropId?: string;
  name: string;
  /** Reticle radius in logical px (the ability's area; a default for lines). */
  radius: number;
}

export interface ToastVM {
  id: number;
  text: string;
  kind: 'info' | 'error';
}

export interface UiViewModel {
  version: number;
  cash: number;
  lives: number;
  round: number;
  finalRound: number;
  phase: PhaseVM;
  speed: SpeedVM;
  autoStart: boolean;
  /** Placement mode is active for this defId (ghost following the pointer), or null. */
  placing: string | null;
  shop: ShopItemVM[];
  selected: SelectedTowerVM | null;
  abilities: AbilityVM[];
  // P5-53: cash waiting in ALL the player's collectable (ore) towers; omitted by older ports.
  collectAllTotal?: number;
  /**
   * G7-D4: the boss of round `round` in the ACTIVE round set (Boss Rush, challenges and modes
   * included), from the round data: `{ name }` of its first boss group, null when that round has
   * no boss. Omitted (undefined) when unknown: a generated freeplay round, or an older port.
   */
  roundHasBoss?: { name: string } | null;
  /** Boss bar (top of play area); null when no boss is alive. */
  boss: null | {
    name: string;
    hp: number;
    maxHp: number;
    /**
     * P2-22. Divider positions as fractions (0..1, descending) of `maxHp` where a boss
     * generation is gone (Titan: after the Titan layer, after its Dreadnoughts). Omitted/empty =
     * no dividers. `hp` / `maxHp` are then the boss's TOTAL HP left over all its boss layers.
     */
    segments?: readonly number[];
    /** P5-00: shield left as a fraction (0..1) of the live boss layers' shields; omitted = none. */
    shield?: number;
  };
  toasts: ToastVM[];
  /** Present when phase is 'won' or 'lost'. */
  result: null | {
    won: boolean;
    roundReached: number;
    pops: number;
    /** P2-23. True on a standard-mode win that can `continueFreeplay` (shows the Continue button). */
    canContinueFreeplay?: boolean;
  };
  /**
   * P2-01: a point-targeted ability waiting for its point (null otherwise). While set, the
   * placement flow is reused: the pointer moves the ghost (drawn as a reticle), click (PC) or ✓
   * (touch) calls `confirmPlacement`, ✕ / Esc / right click calls `cancelPlacement`.
   */
  aiming?: AimingVM | null;
  /** P3-02: the Support Drops row (empty when the player brought none). */
  supportDrops?: SupportDropVM[];
  /** P3-02: the challenge being played, or null. */
  challenge?: ChallengeVM | null;
}

export interface UiActions {
  /** Enter placement mode for a shop item (the HUD calls this on tap/click or hotkey). */
  beginPlacement(defId: string): void;
  cancelPlacement(): void;
  /** Touch flow: confirm/cancel the pending ghost (the ✓ / ✕ buttons). */
  confirmPlacement(): void;
  selectTower(towerId: number | null): void;
  upgrade(towerId: number, path: PathIndexVM): void; // P6-00: 0 | 1 | 2
  sell(towerId: number): void;
  setTargeting(towerId: number, mode: TargetingModeVM): void;
  /** Start the next round when in build; otherwise cycle speed 1→2→3→1. */
  startOrFastForward(): void;
  setAutoStart(on: boolean): void;
  /**
   * Use an ability now. P2-01: point-targeted abilities need `x`/`y` (logical px); the HUD
   * normally calls `beginAbilityTarget` for them instead (`AbilityVM.needsPoint`).
   */
  useAbility(towerId: number, abilityId: string, x?: number, y?: number): void;
  /** P2-01: enter pick-a-point mode for a point-targeted ability (see `UiViewModel.aiming`). */
  beginAbilityTarget(towerId: number, abilityId: string): void;
  /** P2-02 (G1 F6). Collect pickups / the vault of an economy tower (`canCollect`). */
  collect(towerId: number): void;
  // P5-53: collect from every economy tower that has cash waiting; one toast with the total.
  collectAll(): void;
  /** P2-23. After a standard-mode win: keep playing past the final round (Freeplay). */
  continueFreeplay(): void;
  /**
   * P3-02: use a Support Drop. A point drop without x/y enters pick-a-point mode (the aiming
   * flow of abilities: confirm/cancel through `confirmPlacement` / `cancelPlacement`).
   */
  useSupportDrop(dropId: string, x?: number, y?: number): void;
  /** P3-02: buy the XP the selected hero needs for its next level (`HeroPanelVM.buyXpCost`). */
  buyHeroXp(towerId: number): void;
  restart(): void;
  dismissToast(id: number): void;
}

export interface UiPort extends UiActions {
  getViewModel(): Readonly<UiViewModel>;
  /** Called after each view-model change. Returns an unsubscribe function. */
  subscribe(listener: (vm: Readonly<UiViewModel>) => void): () => void;
  /** True if the pending touch placement ghost is valid (drives the ✓ button state). */
  pendingPlacementValid(): boolean;
  /**
   * P8-00: what a tower (or hero) of `type` placed at (x, y) now would get and give. Pure and
   * cheap (re-query when the ghost moves a few px or the tower set changes). Null for an unknown
   * type. Doesn't check legality (`pendingPlacementValid` does).
   */
  previewPlacement(type: string, x: number, y: number): PlacementPreviewVM | null;
}

// P5-56 ── live tower XP helpers (pure; tests/ui/p5-56-*) ──────────────────────────────────

/** Locked-upgrade text: how much tower XP is still missing ("Needs 120 more XP"; fits the badge). */
export function xpLockText(xpRequired: number, xp: number): string {
  const left = Math.max(1, Math.ceil(xpRequired - xp));
  return `Needs ${left} more XP`;
}

/** Structural: a tower def's paths (port.ts imports no data types). */
export interface TowerXpDef {
  readonly paths: readonly {
    readonly tiers: readonly { readonly name: string; readonly xpRequired?: number }[];
  }[];
}

/** The selection panel's XP bar for a tower def at live `xp` (see `TowerXpVM`). */
export function towerXpBar(def: TowerXpDef, xp: number, earned: number): TowerXpVM {
  let prev = 0;
  let next = Infinity;
  for (const p of def.paths)
    for (const t of p.tiers) {
      const r = t.xpRequired ?? 0;
      if (r <= xp) prev = Math.max(prev, r);
      else if (r < next) next = r;
    }
  if (next === Infinity)
    return { xp, earned, prevGate: prev, nextGate: null, progress: 1, nextUnlocks: [] };
  const names: string[] = [];
  for (const p of def.paths)
    for (const t of p.tiers) if ((t.xpRequired ?? 0) === next) names.push(t.name);
  const span = next - prev;
  return {
    xp,
    earned,
    prevGate: prev,
    nextGate: next,
    progress: span > 0 ? Math.min(1, Math.max(0, (xp - prev) / span)) : 1,
    nextUnlocks: names,
  };
}

/**
 * The HUD widget's two strings: `label` above the bar ("Next unlock: Rotary Cannon +1") and
 * `bar` inside it ("140 / 300 XP"). Short enough for the 296 px panel at 20 px.
 */
export function towerXpText(vm: TowerXpVM): { label: string; bar: string } {
  if (vm.nextGate === null) return { label: 'All upgrades unlocked', bar: `${vm.xp} XP` };
  const [first, ...rest] = vm.nextUnlocks;
  return {
    label: `Next unlock: ${first ?? ''}${rest.length > 0 ? ` +${rest.length}` : ''}`,
    bar: `${vm.xp} / ${vm.nextGate} XP`,
  };
}
// end P5-56
