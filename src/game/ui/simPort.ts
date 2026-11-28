/**
 * The real `UiPort` (src/game/ui/port.ts) over a sim `World`. No Phaser, no DOM: unit-tested in
 * tests/game/simPort.test.ts against a real world.
 *
 * Responsibilities:
 * - Build the `UiViewModel` from `world.state`, `world.towerList()` and `world.content`, at most
 *   once per rendered frame (`update(frameMs)`), and only when something changed. "Hard" changes
 *   (actions, phase/round/speed, towers placed/upgraded/sold, toasts) rebuild immediately;
 *   "soft" ones (cash, lives, ability readiness) at most every `softRefreshMs`; the selected
 *   tower's pop counter every `popsRefreshMs` (it rebuilds the whole tower panel in the HUD).
 * - Turn UI actions into sim commands (`world.enqueue`), pre-checked with `world.check` where
 *   a toast should appear without waiting a tick.
 * - Turn `commandResult` rejections into human-readable toasts (rejectText.ts).
 * - Own the placement ghost (`setGhost`, `placementResult`) and the selection.
 * - Restart: rebuild the world with the factory and notify `onWorld` listeners (the scene
 *   re-attaches views, effects and audio).
 *
 * The render layer reads the world through `port.world`; it never mutates it (golden rule 3).
 */
import { tierIndex } from '@data/patch';
import { bossBelowTable, bossSegments } from '../views/bossBar';
import type {
  AbilityDef,
  DamageType,
  ModifierKey,
  TargetingMode,
  TowerDef,
  TowerLoadout,
} from '@data/schemas';
import { economyCollectable, hasCollectable } from '@sim/behaviors/economy'; // P2-02
import type { Command, CommandResult } from '@sim/commands';
import { isUndoSale, priceOf, sellValue } from '@sim/economy';
import type { SimEventMap } from '@sim/events';
import type { World } from '@sim/world';
import type {
  AbilityVM,
  AimingVM,
  DamageTypeVM,
  PhaseVM,
  SelectedTowerVM,
  ShopItemVM,
  SpeedVM,
  TargetingModeVM,
  ToastVM,
  UiPort,
  UiViewModel,
  UpgradeSlotVM,
} from './port';
import { REJECT_TEXT, rejectText } from './rejectText';
import { statDeltas } from './statDeltas';

export type UiSound = 'uiTap' | 'uiError';

export interface SimUiPortOptions {
  /** Called at construction and on every `restart()`. */
  createWorld: () => World;
  toastMs: number;
  softRefreshMs: number;
  popsRefreshMs: number;
  /** Max toasts shown at once (oldest dropped). */
  maxToasts?: number;
  /** UI feedback sounds (tap on actions, error on error toasts). */
  playSound?: (s: UiSound) => void;
}

type WorldListener = (world: World) => void;
type ReadinessTower = ReturnType<World['towerList']>[number];

const DAMAGE_VM: Readonly<Record<DamageType, DamageTypeVM>> = {
  kinetic: 'kinetic',
  blast: 'blast',
  cryo: 'cryo',
  energy: 'energy',
};

/** Ability readiness is quantised for change detection (matches the HUD's ring resolution). */
const READINESS_STEPS = 32;

export class SimUiPort implements UiPort {
  private w: World;
  private readonly listeners = new Set<(vm: Readonly<UiViewModel>) => void>();
  private readonly worldListeners = new Set<WorldListener>();
  private offWorld: (() => void)[] = [];

  private vm: UiViewModel;
  private version = 0;
  private hard = true;
  private clock = 0;
  private lastBuild = -Infinity;
  private lastPopsRefresh = -Infinity;

  private placing: string | null = null;
  /** P2-01: point-targeted ability waiting for its point. */
  private aim: { towerId: number; abilityId: string } | null = null;
  private selectedId: number | null = null;
  private ghostPos: { x: number; y: number } | null = null;
  private ghostResult: CommandResult | null = null;
  private toasts: (ToastVM & { expires: number })[] = [];
  private nextToastId = 1;
  private totalPops = 0;
  /** Pop count of the selected tower as last shown (throttled). */
  private shownPops = 0;
  /** P2-02: collectable cash of the selected tower as last shown. */
  private shownCollectable = 0;
  // Last-seen soft values (change detection without allocating).
  private seenCash = NaN;
  private seenLives = NaN;
  private seenReadiness = -1;
  private seenBossHp = -1;
  // Last-seen hard values.
  private seenPhase = '';
  private seenRound = -1;
  private seenSpeed = -1;
  private seenAuto = false;
  private bossTypes: Uint8Array = new Uint8Array(0);
  /** P2-22 boss bar: unscaled boss HP inside each type, the fixed bar maximum, root type, dividers. */
  private bossBelow: Float64Array = new Float64Array(0);
  private bossMax = 0;
  private bossRoot = -1;
  private bossSegs: number[] = [];

  constructor(private readonly opts: SimUiPortOptions) {
    this.w = opts.createWorld();
    this.attach();
    this.vm = this.build();
    this.hard = false;
  }

  // ── game-layer API (not part of UiPort) ────────────────────────────────────────────────

  /** The current world (replaced on restart). Read-only use. */
  get world(): World {
    return this.w;
  }

  /** Subscribe to world (re)creation. Called immediately with the current world. */
  onWorld(fn: WorldListener): () => void {
    this.worldListeners.add(fn);
    fn(this.w);
    return () => this.worldListeners.delete(fn);
  }

  /** Advance the port's clock (real ms) and rebuild/notify if needed. Once per rendered frame. */
  update(frameMs: number): void {
    this.clock += frameMs;
    const s = this.w.state;
    let soft = false;

    if (this.toasts.length > 0 && this.toasts[0]!.expires <= this.clock) {
      this.toasts = this.toasts.filter((t) => t.expires > this.clock);
      this.hard = true;
    }
    if (
      s.phase !== this.seenPhase ||
      s.round !== this.seenRound ||
      s.speed !== this.seenSpeed ||
      s.autoStart !== this.seenAuto
    ) {
      this.hard = true;
    }
    if (s.cash !== this.seenCash || s.lives !== this.seenLives) soft = true;
    const readiness = this.readinessKey();
    if (readiness !== this.seenReadiness) soft = true;
    const bossHp = this.bossHpKey();
    if (bossHp !== this.seenBossHp) soft = true;
    if (this.selectedId !== null && this.clock - this.lastPopsRefresh >= this.opts.popsRefreshMs) {
      const t = this.w.getTower(this.selectedId);
      if (t && t.state.pops !== this.shownPops) soft = true;
    }
    // P2-02: pickups / vault growth on the selected economy tower (no event announces them)
    if (this.selectedId !== null && this.vm.selected?.canCollect) {
      const t = this.w.getTower(this.selectedId);
      if (t && economyCollectable(t.loadout, t.state.behaviors).cash !== this.shownCollectable) {
        soft = true;
      }
    }

    if (this.hard || (soft && this.clock - this.lastBuild >= this.opts.softRefreshMs)) {
      this.rebuild();
    }
  }

  /** Placement ghost position (logical px, already offset for touch). */
  setGhost(x: number, y: number): void {
    if (this.ghostPos && this.ghostPos.x === x && this.ghostPos.y === y) return;
    this.ghostPos = { x, y };
    this.ghostResult = null;
  }

  clearGhost(): void {
    this.ghostPos = null;
    this.ghostResult = null;
  }

  /** The ghost while placing (or aiming an ability, P2-01), else null. */
  ghost(): { x: number; y: number } | null {
    return this.placing || this.aim ? this.ghostPos : null;
  }

  /** P2-01: the ability being aimed (reticle radius for the scene), or null. */
  get aiming(): { towerId: number; abilityId: string; radius: number } | null {
    if (!this.aim) return null;
    const a = this.w
      .getTower(this.aim.towerId)
      ?.loadout.abilities.find((x) => x.id === this.aim?.abilityId);
    return a ? { ...this.aim, radius: aimRadius(a) } : null;
  }

  /** The tower being placed, or null. */
  get placingDef(): TowerDef | null {
    return this.placing ? (this.w.content.towers.get(this.placing)?.def ?? null) : null;
  }

  get selectedTowerId(): number | null {
    return this.selectedId;
  }

  /** `world.check` for the current ghost (cached per ghost position / tick). */
  placementResult(): CommandResult | null {
    if (!this.placing || !this.ghostPos) return null;
    if (!this.ghostResult) {
      this.ghostResult = this.w.check({
        type: 'placeTower',
        towerType: this.placing,
        x: this.ghostPos.x,
        y: this.ghostPos.y,
      });
    }
    return this.ghostResult;
  }

  /** Invalidate cached checks (call after ticks: cash may have changed). */
  afterTicks(): void {
    this.ghostResult = null;
  }

  /** Show a toast (also used by the scene for game-layer messages). */
  toast(text: string, kind: ToastVM['kind'] = 'info'): void {
    this.toasts.push({
      id: this.nextToastId++,
      text,
      kind,
      expires: this.clock + this.opts.toastMs,
    });
    const max = this.opts.maxToasts ?? 3;
    if (this.toasts.length > max) this.toasts.splice(0, this.toasts.length - max);
    if (kind === 'error') this.opts.playSound?.('uiError');
    this.hard = true;
  }

  // ── UiPort ─────────────────────────────────────────────────────────────────────────────

  getViewModel(): Readonly<UiViewModel> {
    return this.vm;
  }

  subscribe(listener: (vm: Readonly<UiViewModel>) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  pendingPlacementValid(): boolean {
    if (this.aim) return this.ghostPos !== null; // P2-01
    return this.placementResult()?.ok === true;
  }

  beginPlacement(defId: string): void {
    const item = this.vm.shop.find((s) => s.defId === defId);
    if (!item) return this.toast(REJECT_TEXT.unknownTower, 'error');
    if (item.locked) {
      return this.toast(
        item.lockLabel ? `Unlocks at ${item.lockLabel}` : REJECT_TEXT.towerLocked,
        'error',
      );
    }
    if (!item.affordable) return this.toast(REJECT_TEXT.insufficientCash, 'error');
    this.tap();
    this.aim = null; // P2-01
    this.placing = defId;
    this.selectedId = null;
    this.ghostResult = null;
    this.hard = true;
  }

  cancelPlacement(): void {
    if (this.aim) {
      // P2-01
      this.aim = null;
      this.clearGhost();
      this.hard = true;
      return;
    }
    if (!this.placing) return;
    this.placing = null;
    this.clearGhost();
    this.hard = true;
  }

  confirmPlacement(): void {
    if (this.aim) {
      // P2-01: fire the aimed ability at the ghost
      if (!this.ghostPos) return this.toast('Tap the map to aim', 'info');
      const { towerId, abilityId } = this.aim;
      const { x, y } = this.ghostPos;
      this.aim = null;
      this.clearGhost();
      this.hard = true;
      return this.useAbility(towerId, abilityId, x, y);
    }
    if (!this.placing) return;
    if (!this.ghostPos) return this.toast('Tap the map to place', 'info');
    const r = this.placementResult();
    if (r && !r.ok) return this.toast(rejectText(r.reason, r.detail), 'error');
    this.w.enqueue({
      type: 'placeTower',
      towerType: this.placing,
      x: this.ghostPos.x,
      y: this.ghostPos.y,
    });
    this.placing = null;
    this.clearGhost();
    this.hard = true;
  }

  selectTower(towerId: number | null): void {
    if (towerId !== null && !this.w.getTower(towerId)) towerId = null;
    if (towerId !== null) {
      this.placing = null;
      this.clearGhost();
      this.tap();
    }
    if (towerId === this.selectedId) return;
    this.selectedId = towerId;
    this.hard = true;
  }

  upgrade(towerId: number, path: 0 | 1): void {
    const r = this.w.check({ type: 'upgradeTower', towerId, path });
    if (!r.ok) {
      const t = this.w.getTower(towerId);
      const up = t
        ? this.towerDef(t.state.type)?.paths[path].tiers[t.state.tiers[path] as number]
        : undefined;
      if (r.reason === 'upgradeLocked' && up) {
        return this.toast(`Needs ${up.xpRequired} tower XP`, 'error');
      }
      return this.toast(rejectText(r.reason, r.detail), 'error');
    }
    this.tap();
    this.w.enqueue({ type: 'upgradeTower', towerId, path });
  }

  sell(towerId: number): void {
    const r = this.w.check({ type: 'sellTower', towerId });
    if (!r.ok) return this.toast(rejectText(r.reason, r.detail), 'error');
    this.w.enqueue({ type: 'sellTower', towerId });
    if (this.selectedId === towerId) this.selectedId = null;
    this.hard = true;
  }

  setTargeting(towerId: number, mode: TargetingModeVM): void {
    this.tap();
    this.w.enqueue({ type: 'setTargeting', towerId, mode: mode as TargetingMode });
  }

  /** Cycle the selected tower's targeting to the next allowed mode (Tab hotkey). */
  cycleTargeting(): void {
    const t = this.selectedId === null ? undefined : this.w.getTower(this.selectedId);
    if (!t) return;
    const modes = this.towerDef(t.state.type)?.targetingModes ?? [];
    if (modes.length === 0) return;
    const i = modes.indexOf(t.state.targeting);
    this.setTargeting(t.state.id, modes[(i + 1) % modes.length] as TargetingModeVM);
  }

  startOrFastForward(): void {
    const s = this.w.state;
    if (s.phase === 'build') {
      const r = this.w.check({ type: 'startRound' });
      if (!r.ok) return this.toast(rejectText(r.reason), 'error');
      this.tap();
      this.w.enqueue({ type: 'startRound' });
      return;
    }
    if (s.phase !== 'round') return;
    const speeds = this.w.content.rules.speeds;
    const i = speeds.indexOf(s.speed);
    const next = speeds[(i + 1) % speeds.length] ?? speeds[0] ?? 1;
    this.tap();
    this.w.enqueue({ type: 'setSpeed', speed: next });
  }

  setAutoStart(on: boolean): void {
    this.tap();
    this.w.enqueue({ type: 'setAutoStart', enabled: on });
  }

  useAbility(towerId: number, abilityId: string, x?: number, y?: number): void {
    const pt = x !== undefined && y !== undefined ? { x, y } : {};
    const r = this.w.check({ type: 'useAbility', towerId, abilityId, ...pt });
    if (!r.ok) return this.toast(rejectText(r.reason, r.detail), 'error');
    this.tap();
    this.w.enqueue({ type: 'useAbility', towerId, abilityId, ...pt });
  }

  /** P2-01: pick-a-point mode; rejected early (toast) if the ability can't be used now. */
  beginAbilityTarget(towerId: number, abilityId: string): void {
    const r = this.w.check({ type: 'useAbility', towerId, abilityId, x: 0, y: 0 });
    if (!r.ok) return this.toast(rejectText(r.reason, r.detail), 'error');
    this.tap();
    this.placing = null;
    this.clearGhost();
    this.aim = { towerId, abilityId };
    this.hard = true;
  }

  /** P2-02 (G1 F6): collect an economy tower's pickups / vault. */
  collect(towerId: number): void {
    const r = this.w.check({ type: 'collectTower', towerId });
    if (!r.ok) return this.toast(rejectText(r.reason, r.detail), 'error');
    this.tap();
    this.w.enqueue({ type: 'collectTower', towerId });
  }

  /** P2-23: keep playing past the final round after a standard-mode win. */
  continueFreeplay(): void {
    const r = this.w.check({ type: 'continueFreeplay' });
    if (!r.ok) return this.toast(rejectText(r.reason, r.detail), 'error');
    this.tap();
    this.w.enqueue({ type: 'continueFreeplay' });
    this.hard = true;
  }

  // ── G2a: sandbox commands (game-layer API for src/game/ui/sandbox; not part of UiPort) ──

  /**
   * Sandbox: spawn one unit (`sandboxSpawn`). Checked first; returns the check result. The unit
   * appears on the next tick.
   */
  sandboxSpawn(unitType: string, modifiers: ModifierKey[], lane: number): CommandResult {
    const cmd: Command = { type: 'sandboxSpawn', unitType, modifiers: [...modifiers], lane };
    const r = this.w.check(cmd);
    if (r.ok) this.w.enqueue(cmd);
    return r;
  }

  /** Sandbox: make `round` the next round to start (`sandboxSkipToRound`, build phase). */
  sandboxSkipToRound(round: number): CommandResult {
    const cmd: Command = { type: 'sandboxSkipToRound', round };
    const r = this.w.check(cmd);
    if (r.ok) {
      this.w.enqueue(cmd);
      this.hard = true;
    }
    return r;
  }

  restart(): void {
    for (const off of this.offWorld) off();
    this.offWorld = [];
    this.w = this.opts.createWorld();
    this.placing = null;
    this.aim = null; // P2-01
    this.selectedId = null;
    this.clearGhost();
    this.toasts = [];
    this.totalPops = 0;
    this.shownPops = 0;
    this.attach();
    this.tap();
    for (const fn of this.worldListeners) fn(this.w);
    this.rebuild();
  }

  dismissToast(id: number): void {
    const n = this.toasts.length;
    this.toasts = this.toasts.filter((t) => t.id !== id);
    if (this.toasts.length !== n) this.hard = true;
  }

  // ── internals ──────────────────────────────────────────────────────────────────────────

  private tap(): void {
    this.opts.playSound?.('uiTap');
  }

  private attach(): void {
    const w = this.w;
    const ev = w.events;
    this.bossTypes = new Uint8Array(w.content.units.length);
    w.content.units.forEach((u, i) => (this.bossTypes[i] = u.def.boss ? 1 : 0));
    this.bossBelow = bossBelowTable(w.content.units);
    this.bossMax = 0;
    this.bossRoot = -1;
    const markHard = (): void => {
      this.hard = true;
      this.ghostResult = null;
    };
    this.offWorld = [
      ev.on('commandResult', (e: SimEventMap['commandResult']) => {
        markHard(); // any applied command may change what the panel shows (targeting, ...)
        if (e.ok || e.reason === null) return;
        // Placement and most rejections were pre-checked; anything left is a race (state
        // changed between the click and the next tick). Tell the player.
        this.toast(REJECT_TEXT[e.reason], 'error');
      }),
      ev.on('layerPopped', () => {
        this.totalPops++;
      }),
      ev.on('towerPlaced', markHard),
      ev.on('towerUpgraded', markHard),
      ev.on('towerSold', (e) => {
        if (e.towerId === this.selectedId) this.selectedId = null;
        markHard();
      }),
      ev.on('roundEnded', (e) => {
        if (w.state.phase === 'build') this.toast(`Round ${e.round} cleared  +$${e.bonus}`);
        markHard();
      }),
      ev.on('gameWon', markHard),
      ev.on('gameLost', markHard),
    ];
  }

  private rebuild(): void {
    this.vm = this.build();
    this.hard = false;
    this.lastBuild = this.clock;
    for (const l of this.listeners) l(this.vm);
  }

  private towerDef(type: string): TowerDef | undefined {
    return this.w.content.towers.get(type)?.def;
  }

  private price(cost: number): number {
    const c = this.w.content;
    return priceOf(cost, c.difficulty.priceMultiplier, c.rules);
  }

  private canAfford(price: number): boolean {
    return this.w.ruleMods.infiniteCash || this.w.state.cash >= price;
  }

  private readinessKey(): number {
    const towers = this.w.towerList();
    let k = 0;
    for (let i = 0; i < towers.length; i++) {
      const t = towers[i] as ReadinessTower;
      const abilities = t.loadout.abilities;
      for (let a = 0; a < abilities.length; a++) {
        k += quantize(readiness(t, a), READINESS_STEPS) * (a + 1) + t.state.id * 1000;
      }
    }
    return k;
  }

  private bossHpKey(): number {
    const u = this.w.units;
    let hp = 0;
    for (let i = 0; i < u.count; i++) {
      if (this.bossTypes[u.type[i] as number] === 1) hp += u.hp[i] as number;
    }
    return hp;
  }

  private build(): UiViewModel {
    const w = this.w;
    const s = w.state;
    this.seenCash = s.cash;
    this.seenLives = s.lives;
    this.seenPhase = s.phase;
    this.seenRound = s.round;
    this.seenSpeed = s.speed;
    this.seenAuto = s.autoStart;
    this.seenReadiness = this.readinessKey();
    this.seenBossHp = this.bossHpKey();

    const finalRound = w.content.difficulty.finalRound;
    const phase = s.phase as PhaseVM;
    const round = phase === 'build' ? Math.min(s.round + 1, finalRound) : s.round;
    const speed = (s.speed >= 3 ? 3 : s.speed <= 1 ? 1 : 2) as SpeedVM;

    return {
      version: ++this.version,
      cash: s.cash,
      lives: s.lives,
      round,
      finalRound,
      phase,
      speed,
      autoStart: s.autoStart,
      placing: this.placing,
      aiming: this.aimingVM(), // P2-01
      shop: this.shop(),
      selected: this.selected(),
      abilities: this.abilities(),
      boss: this.boss(),
      toasts: this.toasts.map(({ id, text, kind }) => ({ id, text, kind })),
      result:
        phase === 'won' || phase === 'lost'
          ? {
              won: phase === 'won',
              roundReached: s.round,
              pops: this.totalPops,
              canContinueFreeplay: phase === 'won' && this.w.check({ type: 'continueFreeplay' }).ok,
            }
          : null,
    };
  }

  private shop(): ShopItemVM[] {
    const w = this.w;
    const items: ShopItemVM[] = [];
    let i = 0;
    for (const { def } of w.content.towers.values()) {
      const allowed = w.state.allowedTowers === null || w.state.allowedTowers.includes(def.id);
      if (!allowed) continue;
      const levelLocked = !w.unlocks.unlockAll && def.unlockLevel > w.unlocks.playerLevel;
      const banned = w.ruleMods.bannedCategories.includes(def.category);
      const cost = this.price(def.cost);
      const locked = levelLocked || banned;
      i++;
      items.push({
        defId: def.id,
        name: def.name,
        iconKey: def.visualKey,
        cost,
        affordable: !locked && this.canAfford(cost),
        locked,
        ...(levelLocked
          ? { lockLabel: `Lvl ${def.unlockLevel}` }
          : banned
            ? { lockLabel: 'Banned' }
            : {}),
        ...(i <= 9 ? { hotkey: String(i) } : {}),
      });
    }
    return items;
  }

  private selected(): SelectedTowerVM | null {
    if (this.selectedId === null) return null;
    const t = this.w.getTower(this.selectedId);
    if (!t) {
      this.selectedId = null;
      return null;
    }
    const compiled = this.w.content.towers.get(t.state.type);
    if (!compiled) return null;
    const def = compiled.def;
    const s = this.w.state;
    const st = t.state;
    const loadout = t.loadout;
    const undo = isUndoSale(st.used, st.placedEpoch, s.epoch, s.phase === 'build');
    this.shownPops = st.pops;
    this.lastPopsRefresh = this.clock;
    const canCollect = hasCollectable(loadout); // P2-02
    this.shownCollectable = canCollect ? economyCollectable(loadout, st.behaviors).cash : 0;
    const tiers: [number, number] = [st.tiers[0] as number, st.tiers[1] as number];
    return {
      towerId: st.id,
      defId: def.id,
      name: def.name,
      flavor: def.flavor,
      iconKey: def.visualKey,
      damageType: primaryDamage(loadout),
      canHitCamo: loadout.camoDetection,
      canHitAir: loadout.targets !== 'ground',
      canHitGround: loadout.targets !== 'air',
      pops: st.pops,
      sellValue: sellValue(st.spent, undo, this.w.content.rules),
      targeting: st.targeting as TargetingModeVM,
      targetingModes: [...def.targetingModes] as TargetingModeVM[],
      hasTargeting: def.targetingModes.length > 0,
      canCollect,
      collectable: this.shownCollectable,
      paths: [
        this.slot(st.id, def, compiled.loadouts, tiers, loadout, 0),
        this.slot(st.id, def, compiled.loadouts, tiers, loadout, 1),
      ],
    };
  }

  private slot(
    towerId: number,
    def: TowerDef,
    loadouts: readonly (TowerLoadout | null)[],
    tiers: [number, number],
    cur: TowerLoadout,
    path: 0 | 1,
  ): UpgradeSlotVM {
    const owned = tiers[path];
    const up = def.paths[path].tiers[owned];
    if (!up) return { path, nextTier: owned, owned, next: null };
    const cost = this.price(up.cost);
    const r = this.w.check({ type: 'upgradeTower', towerId, path });
    let lockReason: NonNullable<UpgradeSlotVM['next']>['lockReason'] = null;
    let lockDetail: string | undefined;
    if (!r.ok) {
      switch (r.reason) {
        case 'pathCapped':
          lockReason = 'pathCapped';
          break;
        case 'maxTier':
          lockReason = 'maxed';
          break;
        case 'upgradeLocked':
          lockReason = 'needsXp';
          lockDetail = `Needs ${up.xpRequired} tower XP`;
          break;
        case 'insufficientCash':
          break;
        default:
          lockReason = 'locked';
          lockDetail = REJECT_TEXT[r.reason];
      }
    }
    const nextTiers: [number, number] = [tiers[0], tiers[1]];
    nextTiers[path]++;
    const nextLoadout = loadouts[tierIndex(nextTiers)];
    return {
      path,
      nextTier: owned,
      owned,
      next: {
        name: up.name,
        description: up.description,
        cost,
        affordable: this.canAfford(cost),
        lockReason,
        ...(lockDetail !== undefined ? { lockDetail } : {}),
        deltas: nextLoadout ? statDeltas(cur, nextLoadout) : [],
      },
    };
  }

  /** P2-01 */
  private aimingVM(): AimingVM | null {
    const a = this.aiming;
    if (!a) return null;
    const def = this.w.getTower(a.towerId)?.loadout.abilities.find((x) => x.id === a.abilityId);
    return { towerId: a.towerId, abilityId: a.abilityId, name: def?.name ?? '', radius: a.radius };
  }

  private abilities(): AbilityVM[] {
    const out: AbilityVM[] = [];
    for (const t of this.w.towerList()) {
      t.loadout.abilities.forEach((a, i) => {
        const r = readiness(t, i);
        out.push({
          towerId: t.state.id,
          abilityId: a.id,
          name: a.name,
          iconKey: a.iconKey,
          readiness: r,
          ready: r >= 1,
          needsPoint: a.targeting === 'point',
        });
      });
    }
    return out;
  }

  /**
   * P2-22: total HP left over every live boss unit and every boss layer inside it (scaled by the
   * unit's own maxHp / def.hp, so fortified and freeplay scaling are included), against a fixed
   * maximum (the largest total seen since the boss appeared). `segments` = one divider per boss
   * generation (bossBar.ts).
   */
  private boss(): UiViewModel['boss'] {
    const w = this.w;
    const u = w.units;
    const units = w.content.units;
    let total = 0;
    let first = -1;
    for (let i = 0; i < u.count; i++) {
      const type = u.type[i] as number;
      if (this.bossTypes[type] !== 1) continue;
      if (first < 0) first = type;
      const scale = (u.maxHp[i] as number) / Math.max(1, units[type]?.def.hp ?? 1);
      total += (u.hp[i] as number) + (this.bossBelow[type] as number) * scale;
    }
    if (first < 0) {
      this.bossMax = 0;
      this.bossRoot = -1;
      return null;
    }
    if (this.bossRoot < 0) {
      this.bossRoot = first;
      this.bossSegs = bossSegments(units, first);
    }
    this.bossMax = Math.max(this.bossMax, total);
    const name = units[this.bossRoot]?.def.name ?? 'Boss';
    return { name, hp: total, maxHp: this.bossMax, segments: this.bossSegs };
  }
}

/** P2-01: reticle radius of a point ability: its first point area, else a line's half width. */
function aimRadius(a: AbilityDef): number {
  for (const fx of a.effects) {
    if ((fx.effect === 'strike' || fx.effect === 'applyStatus') && fx.area.area === 'point')
      return fx.area.radius;
    if (fx.effect === 'strike' && fx.area.area === 'line') return fx.area.width / 2;
  }
  return 24;
}

function readiness(t: ReadinessTower, i: number): number {
  const a = t.loadout.abilities[i];
  if (!a) return 0;
  const left = t.state.abilityCooldowns[i] ?? 0;
  if (left <= 0) return 1;
  return Math.max(0, Math.min(1, 1 - left / a.cooldown));
}

function quantize(v: number, steps: number): number {
  return v >= 1 ? steps : Math.floor(v * steps);
}

function primaryDamage(l: TowerLoadout): DamageTypeVM {
  for (const b of l.behaviors) {
    if (b.kind === 'projectile') return DAMAGE_VM[b.projectile.damage.type];
  }
  return 'none';
}
