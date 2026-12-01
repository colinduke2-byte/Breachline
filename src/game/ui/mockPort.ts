/**
 * Fake `UiPort` for building the HUD without the sim. A small believable state machine:
 * shop built from `src/data/standard.ts` (plus fake locked towers), placing/selecting/upgrading
 * (2x4 cap approximated), sell, targeting cycle, start/FF cycling, auto-start, a fake boss, toasts.
 *
 * Everything here is FAKE gameplay for previews and tests; real rules live in the sim.
 * Tower names, costs and upgrade text come from the data bundle; fake towers are placeholders.
 */
import { difficulties } from '@data/difficulties';
import { rules } from '@data/rules';
import { pulseTurret } from '@data/standard';
import { towerXpBar, xpLockText } from './port'; // P5-56
import { exampleTriPathTower } from '@data/examples/tri-path-tower'; // P6-00
import { isLegalTiers, pathShape } from '@data/patch'; // P6-00
import type {
  AbilityVM,
  ChallengeVM,
  HeroPanelVM,
  SupportDropVM,
  PhaseVM,
  SelectedTowerVM,
  ShopItemVM,
  StatDeltaVM,
  TargetingModeVM,
  ToastVM,
  UiPort,
  UiViewModel,
  UpgradeSlotVM,
  PathIndexVM, // P6-00
  UpgradeLockVM, // P6-00
} from './port';

export interface MockTowerMarker {
  id: number;
  defId: string;
  x: number;
  y: number;
}

export interface MockUiPort extends UiPort {
  /** Advance the fake clock (ms). Call once per frame from the preview scene. */
  update(dtMs: number): void;
  /** Position of the pending placement ghost (the preview scene feeds pointer coordinates). */
  setGhost(x: number, y: number): void;
  ghost(): { x: number; y: number } | null;
  towers(): readonly MockTowerMarker[];
  // Debug hooks for screenshots and manual poking.
  debugPlace(defId: string, x: number, y: number): number;
  debugBuy(towerId: number, path: PathIndexVM): void;
  /** P6-00: preview 3 upgrade paths × 5 tiers (the example Prism Spire tree) or the usual 2×4. */
  debugPaths(n: 2 | 3): void;
  debugBoss(on: boolean): void;
  debugResult(won: boolean): void;
  debugToast(text: string, kind?: ToastVM['kind']): void;
  debugGrantCash(n: number): void;
  debugPops(towerId: number, pops: number): void;
  /** P3-02: show / hide a fake challenge banner. */
  debugChallenge(on: boolean): void;
}

interface MockTower {
  id: number;
  defId: string;
  x: number;
  y: number;
  tiers: number[]; // P6-00: 2 or 3 paths
  pops: number;
  spent: number;
  targeting: TargetingModeVM;
  /** P3-02: fake hero level/XP (only on the fake hero). */
  hero?: { level: number; xp: number };
}

interface FakeTowerDef {
  defId: string;
  name: string;
  iconKey: string;
  cost: number;
  unlockLevel: number;
}

const TARGET_ORDER: TargetingModeVM[] = ['first', 'last', 'strong', 'close'];

// P3-02: a fake hero (level every 300 XP) and two fake Support Drops
const FAKE_HERO = {
  defId: 'fake-hero',
  name: 'Field Commander',
  iconKey: 'hero-rook-portrait',
  cost: 600,
  xpPerLevel: 300,
  maxLevel: 10,
};
const FAKE_DROPS: Omit<SupportDropVM, 'left' | 'usable'>[] = [
  {
    dropId: 'fake-spikes',
    name: 'Spike Strip',
    description: 'Spikes on the track.',
    iconKey: 'drop-spike-strip',
    needsPoint: true,
  },
  {
    dropId: 'fake-shield',
    name: 'Shield Patch',
    description: '+25 lives.',
    iconKey: 'drop-shield-patch',
    needsPoint: false,
  },
];
const FAKE_CHALLENGE: ChallengeVM = {
  id: 'fake-austerity',
  name: 'Austerity',
  description: 'No economy towers, and nothing can be sold.',
  iconKey: 'medal-challenge',
};
const TOAST_MS = 2600;
const ROUND_MS = 9000;
const MIN_PLACE_DIST = 44;
const PLAY_W = 1280;

const medium = difficulties.find((d) => d.id === 'medium') ?? difficulties[0]!;
// P6-11: the mock previews the usual 2x4 shape, so trim the (now 3x5) standard Pulse Turret to it
const pulse = {
  ...pulseTurret,
  paths: pulseTurret.paths.slice(0, 2).map((p) => ({ ...p, tiers: p.tiers.slice(0, 4) })),
} as unknown as typeof pulseTurret;

const FAKES: FakeTowerDef[] = [
  { defId: 'fake-mine', name: 'Dustfall Mine', iconKey: 'tower-mine', cost: 120, unlockLevel: 1 },
  { defId: 'fake-cryo', name: 'Frost Pylon', iconKey: 'tower-cryo', cost: 350, unlockLevel: 4 },
  { defId: 'fake-arc', name: 'Arc Coil', iconKey: 'tower-arc', cost: 500, unlockLevel: 6 },
  { defId: 'fake-mortar', name: 'Mortar', iconKey: 'tower-mortar', cost: 650, unlockLevel: 8 },
  { defId: 'fake-hub', name: 'Cash Hub', iconKey: 'tower-hub', cost: 800, unlockLevel: 10 },
  { defId: 'fake-sky', name: 'Skyhook', iconKey: 'tower-sky', cost: 900, unlockLevel: 12 },
];

/** Fake stat model so upgrade deltas look real. Not the sim. */
function stats(t: [number, number]): {
  interval: number;
  shots: number;
  range: number;
  pierce: number;
} {
  const [a, b] = t;
  let interval = 0.95;
  if (a >= 1) interval *= 0.8;
  if (a >= 3) interval *= 0.55;
  if (a >= 4) interval *= 0.8;
  let pierce = 2;
  if (b >= 2) pierce += 1;
  if (b >= 3) pierce += 4;
  if (b >= 4) pierce = 100;
  return { interval, shots: a >= 2 ? 2 : 1, range: 160 + (b >= 1 ? 40 : 0), pierce };
}

function deltasFor(tiers: readonly number[], path: PathIndexVM): StatDeltaVM[] {
  if (path === 2) return []; // P6-00: the fake stat model only knows paths A/B
  const t: [number, number] = [tiers[0] ?? 0, tiers[1] ?? 0];
  const after: [number, number] = path === 0 ? [t[0] + 1, t[1]] : [t[0], t[1] + 1];
  const s0 = stats(t);
  const s1 = stats(after);
  const out: StatDeltaVM[] = [];
  if (s0.interval !== s1.interval)
    out.push({
      label: 'Fire interval',
      from: s0.interval,
      to: s1.interval,
      unit: 's',
      higherIsBetter: false,
    });
  if (s0.shots !== s1.shots)
    out.push({ label: 'Shots', from: s0.shots, to: s1.shots, unit: '', higherIsBetter: true });
  if (s0.range !== s1.range)
    out.push({ label: 'Range', from: s0.range, to: s1.range, unit: 'px', higherIsBetter: true });
  if (s0.pierce !== s1.pierce)
    out.push({ label: 'Pierce', from: s0.pierce, to: s1.pierce, unit: '', higherIsBetter: true });
  return out;
}

export function createMockUiPort(): MockUiPort {
  let version = 1;
  let cash = medium.startCash;
  let lives = medium.lives;
  let round = 1;
  let phase: PhaseVM = 'build';
  let speed: 1 | 2 | 3 = 1;
  let autoStart = false;
  let placing: string | null = null;
  let selectedId: number | null = null;
  let pathCount: 2 | 3 = 2; // P6-00: debugPaths
  let nextTowerId = 1;
  let nextToastId = 1;
  let roundClock = 0;
  let boss: UiViewModel['boss'] = null;
  let ghostPos: { x: number; y: number } | null = null;
  let toasts: (ToastVM & { ttl: number })[] = [];
  let towers: MockTower[] = [];
  let abilityCd = 0; // seconds remaining for the fake "storm" ability
  let result: UiViewModel['result'] = null;
  let totalPops = 0;
  let heroPlaced = false; // P3-02
  let challenge: ChallengeVM | null = null;
  const dropsLeft: Record<string, number> = { 'fake-spikes': 3, 'fake-shield': 2 };
  const listeners = new Set<(vm: Readonly<UiViewModel>) => void>();
  let cached: UiViewModel | null = null;

  const costOf = (defId: string): number =>
    defId === pulse.id
      ? pulse.cost
      : defId === FAKE_HERO.defId
        ? FAKE_HERO.cost
        : (FAKES.find((f) => f.defId === defId)?.cost ?? 0);

  function bump(): void {
    version++;
    cached = null;
    const vm = build();
    for (const l of listeners) l(vm);
  }

  function toast(text: string, kind: ToastVM['kind'] = 'info'): void {
    toasts.push({ id: nextToastId++, text, kind, ttl: TOAST_MS });
    if (toasts.length > 3) toasts.shift();
  }

  function shop(): ShopItemVM[] {
    const items: ShopItemVM[] = [
      {
        defId: pulse.id,
        name: pulse.name,
        iconKey: pulse.visualKey,
        cost: pulse.cost,
        affordable: cash >= pulse.cost,
        locked: false,
        hotkey: '1',
      },
    ];
    FAKES.forEach((f, i) => {
      const locked = f.unlockLevel > 3;
      items.push({
        defId: f.defId,
        name: f.name,
        iconKey: f.iconKey,
        cost: f.cost,
        affordable: !locked && cash >= f.cost,
        locked,
        lockLabel: locked ? `Lvl ${f.unlockLevel}` : undefined,
        hotkey: String(i + 2),
      });
    });
    if (!heroPlaced) {
      items.push({
        defId: FAKE_HERO.defId,
        name: FAKE_HERO.name,
        iconKey: FAKE_HERO.iconKey,
        cost: FAKE_HERO.cost,
        affordable: cash >= FAKE_HERO.cost,
        locked: false,
        hotkey: String(FAKES.length + 2),
        isHero: true,
      });
    }
    return items;
  }

  function heroCost(h: { level: number; xp: number }): number | null {
    if (h.level >= FAKE_HERO.maxLevel) return null;
    return Math.ceil((h.level * FAKE_HERO.xpPerLevel - h.xp) * 1.5);
  }

  function heroGain(t: MockTower, xp: number): void {
    const h = t.hero;
    if (!h) return;
    h.xp += xp;
    const lvl = Math.min(FAKE_HERO.maxLevel, 1 + Math.floor(h.xp / FAKE_HERO.xpPerLevel));
    if (lvl > h.level) toast(`${FAKE_HERO.name} reached level ${lvl}`);
    h.level = lvl;
  }

  function heroVM(h: { level: number; xp: number }): HeroPanelVM {
    const max = h.level >= FAKE_HERO.maxLevel;
    const levelXp = (h.level - 1) * FAKE_HERO.xpPerLevel;
    const cost = heroCost(h);
    return {
      level: h.level,
      maxLevel: FAKE_HERO.maxLevel,
      xp: Math.floor(h.xp),
      levelXp,
      nextLevelXp: max ? null : h.level * FAKE_HERO.xpPerLevel,
      progress: max ? 1 : (h.xp - levelXp) / FAKE_HERO.xpPerLevel,
      nextLevelDescription: max ? null : `Level ${h.level + 1}: a fake perk.`,
      buyXpCost: cost,
      buyXpAffordable: cost !== null && cash >= cost,
      canSell: true,
    };
  }

  function supportDrops(): SupportDropVM[] {
    return FAKE_DROPS.map((d) => {
      const left = dropsLeft[d.dropId] ?? 0;
      return { ...d, left, usable: left > 0 && phase !== 'won' && phase !== 'lost' };
    });
  }

  // P6-00 begin: generic N paths (the real rule via isLegalTiers; 2×4 = the old approximation)
  function treeDef(): typeof pulse | typeof exampleTriPathTower {
    return pathCount === 3 ? exampleTriPathTower : pulse;
  }

  function slot(t: MockTower, path: PathIndexVM): UpgradeSlotVM {
    const def = treeDef();
    const shape = pathShape(def);
    const owned = t.tiers[path] ?? 0;
    const maxTier = shape[path] ?? 0;
    const pathName = def.paths[path]?.name ?? '';
    const next = t.tiers.slice();
    next[path] = owned + 1;
    const legal = isLegalTiers(next, shape);
    const crosspath: UpgradeSlotVM['crosspath'] =
      legal || owned >= maxTier ? null : owned === 0 ? 'closed' : 'capped';
    const tier = def.paths[path]?.tiers[owned];
    // G6-fix-ui: the owned top tier
    const have = owned > 0 ? def.paths[path]?.tiers[owned - 1] : undefined;
    const current = have ? { tier: owned, name: have.name, description: have.description } : null;
    if (!tier)
      return {
        path,
        nextTier: owned,
        owned,
        maxTier,
        pathName,
        lock: 'maxed',
        crosspath,
        current, // G6-fix-ui
        next: null,
      };
    const xpNeed = tier.xpRequired ?? 0;
    let lockReason: NonNullable<UpgradeSlotVM['next']>['lockReason'] = null;
    let lock: UpgradeLockVM = null;
    let lockDetail: string | undefined;
    const cost = Math.round(tier.cost * medium.priceMultiplier);
    if (!legal) {
      lockReason = 'pathCapped';
      lock = 'crosspath';
      lockDetail = crosspath === 'closed' ? 'Path closed' : 'Capped at T2';
    } else if (xpNeed > t.pops) {
      lockReason = 'needsXp';
      lock = 'xp';
      lockDetail = xpLockText(xpNeed, t.pops); // P5-56: remaining XP
    } else if (cash < cost) lock = 'cash';
    return {
      path,
      nextTier: owned,
      owned,
      maxTier,
      pathName,
      lock,
      crosspath,
      current, // G6-fix-ui
      next: {
        name: tier.name,
        description: tier.description,
        cost,
        affordable: cash >= cost,
        lockReason,
        lockDetail,
        deltas: deltasFor(t.tiers, path),
        tier: owned + 1,
        xpRequired: xpNeed,
        lock,
      },
    };
  }
  // P6-00 end

  function selectedVM(): SelectedTowerVM | null {
    const t = towers.find((x) => x.id === selectedId);
    if (!t) return null;
    if (t.hero) {
      return {
        towerId: t.id,
        defId: t.defId,
        name: FAKE_HERO.name,
        flavor: 'A fake hero for HUD previews.',
        iconKey: FAKE_HERO.iconKey,
        damageType: 'kinetic',
        canHitCamo: true,
        canHitAir: true,
        canHitGround: true,
        pops: t.pops,
        sellValue: Math.floor(t.spent * rules.sellRefund),
        targeting: t.targeting,
        targetingModes: ['first', 'last', 'strong', 'close'],
        hasTargeting: true,
        canCollect: false,
        collectable: 0,
        paths: [
          { path: 0, nextTier: 0, owned: 0, maxTier: 0, lock: null, crosspath: null, next: null },
          { path: 1, nextTier: 0, owned: 0, maxTier: 0, lock: null, crosspath: null, next: null },
        ],
        hero: heroVM(t.hero),
        // P8-00: the mock has no buffs
        buffs: [],
        stats: { range: [160, 160], rateMul: 1, camo: true },
        recipients: [],
      };
    }
    return {
      towerId: t.id,
      defId: t.defId,
      name: pulse.name,
      flavor: pulse.flavor,
      iconKey: pulse.visualKey,
      damageType: 'kinetic',
      canHitCamo: (t.tiers[1] ?? 0) >= 1,
      canHitAir: true,
      canHitGround: true,
      pops: t.pops,
      sellValue: Math.floor(t.spent * rules.sellRefund),
      targeting: t.targeting,
      targetingModes: ['first', 'last', 'strong', 'close'],
      hasTargeting: true,
      canCollect: false, // P2-02
      collectable: 0,
      paths: pathCount === 3 ? [slot(t, 0), slot(t, 1), slot(t, 2)] : [slot(t, 0), slot(t, 1)],
      towerXp: t.pops, // P6-00: the mock's fake tower XP
      // P5-56: the mock's XP bar (its tower XP is the tower's own pops; no type pool)
      xpBar: towerXpBar(pulse, t.pops, t.pops),
      // P8-00: the mock has no buffs
      buffs: [],
      stats: { range: [pulse.base.range, pulse.base.range], rateMul: 1, camo: false },
      recipients: [],
    };
  }

  function abilities(): AbilityVM[] {
    const out: AbilityVM[] = [];
    for (const t of towers) {
      if ((t.tiers[0] ?? 0) >= 4) {
        out.push({
          towerId: t.id,
          abilityId: 'storm',
          name: 'Storm Gatling',
          iconKey: 'ability-storm',
          readiness: abilityCd <= 0 ? 1 : 1 - abilityCd / 45,
          ready: abilityCd <= 0,
          needsPoint: false,
        });
      }
    }
    return out;
  }

  function build(): UiViewModel {
    if (cached) return cached;
    cached = {
      version,
      cash,
      lives,
      round,
      finalRound: medium.finalRound,
      phase,
      speed,
      autoStart,
      placing,
      shop: shop(),
      selected: selectedVM(),
      abilities: abilities(),
      boss,
      toasts: toasts.map(({ id, text, kind }) => ({ id, text, kind })),
      result,
      supportDrops: supportDrops(), // P3-02
      challenge,
    };
    return cached;
  }

  function valid(): boolean {
    if (!ghostPos || ghostPos.x < 0 || ghostPos.x > PLAY_W) return false;
    return !towers.some((t) => Math.hypot(t.x - ghostPos!.x, t.y - ghostPos!.y) < MIN_PLACE_DIST);
  }

  function place(defId: string, x: number, y: number): number {
    const id = nextTowerId++;
    const isHero = defId === FAKE_HERO.defId;
    if (isHero) heroPlaced = true;
    towers.push({
      id,
      defId,
      x,
      y,
      tiers: new Array<number>(pathCount).fill(0), // P6-00
      pops: 0,
      spent: costOf(defId),
      targeting: 'first',
      ...(isHero ? { hero: { level: 1, xp: 0 } } : {}),
    });
    return id;
  }

  function buy(towerId: number, path: PathIndexVM): void {
    const t = towers.find((x) => x.id === towerId);
    if (!t) return;
    const s = slot(t, path);
    if (!s.next) return toast('Already maxed', 'error');
    if (s.next.lockReason === 'pathCapped') return toast('Path capped', 'error');
    if (s.next.lockReason) return toast(s.next.lockDetail ?? 'Locked', 'error');
    if (cash < s.next.cost) return toast('Not enough cash', 'error');
    cash -= s.next.cost;
    t.spent += s.next.cost;
    t.tiers[path] = (t.tiers[path] ?? 0) + 1;
  }

  function endRound(): void {
    phase = 'build';
    roundClock = 0;
    boss = null;
    cash += 100 + round * 10;
    for (const t of towers) heroGain(t, 20 + 4 * round); // P3-02
    round++;
    toast(`Round ${round - 1} cleared`);
    if (round > medium.finalRound) {
      result = {
        won: true,
        roundReached: medium.finalRound,
        pops: totalPops,
        canContinueFreeplay: true,
      };
      phase = 'won';
    } else if (autoStart) startRound();
  }

  function startRound(): void {
    phase = 'round';
    roundClock = 0;
    if (round % 5 === 0) boss = { name: 'Hive Warden', hp: 1000, maxHp: 1000 };
  }

  return {
    getViewModel: build,
    subscribe(l) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    pendingPlacementValid: valid,
    // P8-00: no buffs in the mock; the ring shows the base range
    previewPlacement: (type, x, y) => ({
      type,
      x,
      y,
      baseRange: pulse.base.range,
      effectiveRange: pulse.base.range,
      buffs: [],
      recipients: [],
    }),
    beginPlacement(defId) {
      const item = shop().find((s) => s.defId === defId);
      if (!item || item.locked) {
        toast(item?.lockLabel ? `Unlocks at ${item.lockLabel}` : 'Unavailable', 'error');
      } else if (!item.affordable) {
        toast('Not enough cash', 'error');
      } else {
        placing = defId;
        selectedId = null;
      }
      bump();
    },
    cancelPlacement() {
      placing = null;
      bump();
    },
    confirmPlacement() {
      if (!placing || !ghostPos) return;
      if (!valid()) {
        toast("Can't build here", 'error');
      } else {
        cash -= costOf(placing);
        selectedId = place(placing, ghostPos.x, ghostPos.y);
        placing = null;
      }
      bump();
    },
    selectTower(id) {
      selectedId = id;
      if (id !== null) placing = null;
      bump();
    },
    upgrade(id, path) {
      buy(id, path);
      bump();
    },
    sell(id) {
      const t = towers.find((x) => x.id === id);
      if (t) {
        cash += Math.floor(t.spent * rules.sellRefund);
        towers = towers.filter((x) => x !== t);
        if (selectedId === id) selectedId = null;
      }
      bump();
    },
    setTargeting(id, mode) {
      const t = towers.find((x) => x.id === id);
      if (t) t.targeting = mode;
      bump();
    },
    startOrFastForward() {
      if (phase === 'build') startRound();
      else if (phase === 'round') speed = speed === 3 ? 1 : ((speed + 1) as 2 | 3);
      bump();
    },
    setAutoStart(on) {
      autoStart = on;
      if (on && phase === 'build') startRound();
      bump();
    },
    collect() {
      // P2-02: the mock has no economy towers
      bump();
    },
    // P5-53
    collectAll() {
      bump();
    },
    useAbility(id, abilityId) {
      if (abilityId === 'storm' && abilityCd <= 0 && towers.some((t) => t.id === id)) {
        abilityCd = 45;
        toast('Storm Gatling online');
      }
      bump();
    },
    // P2-01: the mock has no point abilities; aiming just fires the ability
    beginAbilityTarget() {
      toast('Pick a point');
      bump();
    },
    // P3-02
    useSupportDrop(dropId) {
      const left = dropsLeft[dropId] ?? 0;
      if (left <= 0) toast('Support drop unavailable', 'error');
      else {
        dropsLeft[dropId] = left - 1;
        if (dropId === 'fake-shield') lives += 25;
        toast(dropId === 'fake-spikes' ? 'Spikes down' : 'Shield up');
      }
      bump();
    },
    buyHeroXp(id) {
      const t = towers.find((x) => x.id === id);
      const cost = t?.hero ? heroCost(t.hero) : null;
      if (!t?.hero || cost === null) toast('Max level', 'error');
      else if (cash < cost) toast('Not enough cash', 'error');
      else {
        cash -= cost;
        heroGain(t, t.hero.level * FAKE_HERO.xpPerLevel - t.hero.xp);
      }
      bump();
    },
    continueFreeplay() {
      // P2-23: the mock only clears the overlay
      result = null;
      phase = 'build';
      bump();
    },
    restart() {
      cash = medium.startCash;
      lives = medium.lives;
      round = 1;
      phase = 'build';
      speed = 1;
      placing = null;
      selectedId = null;
      boss = null;
      towers = [];
      result = null;
      totalPops = 0;
      toasts = [];
      heroPlaced = false; // P3-02
      dropsLeft['fake-spikes'] = 3;
      dropsLeft['fake-shield'] = 2;
      bump();
    },
    dismissToast(id) {
      toasts = toasts.filter((t) => t.id !== id);
      bump();
    },

    update(dtMs) {
      let dirty = false;
      for (const t of toasts) t.ttl -= dtMs;
      if (toasts.some((t) => t.ttl <= 0)) {
        toasts = toasts.filter((t) => t.ttl > 0);
        dirty = true;
      }
      if (abilityCd > 0) {
        abilityCd = Math.max(0, abilityCd - (dtMs / 1000) * speed * 4);
        dirty = true;
      }
      if (phase === 'round') {
        roundClock += dtMs * speed;
        const gained = Math.floor((dtMs * speed) / 120);
        if (gained > 0 && towers.length) {
          for (const t of towers) t.pops += gained;
          totalPops += gained * towers.length;
          cash += gained;
        }
        if (boss) boss = { ...boss, hp: Math.max(1, boss.maxHp * (1 - roundClock / ROUND_MS)) };
        dirty = true;
        if (roundClock >= ROUND_MS) endRound();
      }
      if (dirty) bump();
    },
    setGhost(x, y) {
      ghostPos = { x, y };
    },
    ghost: () => (placing ? ghostPos : null),
    towers: () => towers.map(({ id, defId, x, y }) => ({ id, defId, x, y })),
    debugPlace(defId, x, y) {
      const id = place(defId, x, y);
      bump();
      return id;
    },
    debugBuy(id, path) {
      buy(id, path);
      bump();
    },
    // P6-00
    debugPaths(n) {
      pathCount = n;
      for (const t of towers) {
        if (t.hero) continue;
        t.tiers = new Array<number>(n).fill(0); // trees differ: start the preview tower over
      }
      bump();
    },
    debugBoss(on) {
      boss = on ? { name: 'Hive Warden', hp: 640, maxHp: 1000 } : null;
      bump();
    },
    debugResult(won) {
      result = {
        won,
        roundReached: won ? medium.finalRound : round,
        pops: totalPops + 4821,
        canContinueFreeplay: won,
      };
      phase = won ? 'won' : 'lost';
      bump();
    },
    debugToast(text, kind = 'info') {
      toast(text, kind);
      bump();
    },
    debugPops(id, pops) {
      const t = towers.find((x) => x.id === id);
      if (t) t.pops = pops;
      bump();
    },
    debugChallenge(on) {
      challenge = on ? FAKE_CHALLENGE : null;
      bump();
    },
    debugGrantCash(n) {
      cash += n;
      bump();
    },
  };
}

export { TARGET_ORDER };
