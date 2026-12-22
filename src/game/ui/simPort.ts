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
import { crosspathState } from '@sim/upgrades'; // P6-00
import { bossBelowTable, bossSegments } from '../views/bossBar';
import type {
  AbilityDef,
  DamageType,
  Effect,
  HeroDef,
  ModifierKey,
  TargetingMode,
  TowerDef,
  TowerLoadout,
} from '@data/schemas';
import { heroLevelXp, heroMaxLevel, heroNextLevelXp } from '@sim/heroes'; // P3-02
import { economyCollectable, hasCollectable } from '@sim/behaviors/economy'; // P2-02
import type { Command, CommandResult } from '@sim/commands';
import { isUndoSale, priceOf, sellValue } from '@sim/economy';
import type { SimEventMap } from '@sim/events';
import type { World } from '@sim/world';
import type {
  AbilityVM,
  BuffChipVM, // G8 F7
  AimingVM,
  ChallengeVM,
  HeroPanelVM,
  SupportDropVM,
  DamageTypeVM,
  PhaseVM,
  SelectedTowerVM,
  PlacementPreviewVM,
  ShopItemVM,
  TowerXpVM, // P5-56
  SpeedVM,
  TargetingModeVM,
  ToastVM,
  UiPort,
  UiViewModel,
  UpgradeSlotVM,
  PathIndexVM, // P6-00
  UpgradeLockVM, // P6-00
} from './port';
import { towerXpBar, xpLockText } from './port'; // P5-56
import type { CompiledTower } from '@sim/content'; // P6-00
import { GHOST_UNDER_HUD, HUD_REJECT_TEXT, hudRectsOnMap, overlapsHud } from '../input/placement'; // G6-polish
import { abilityBarCapacity, groupAbilities } from './hud/abilityBar'; // G6-polish
import { FEEL } from '../config'; // G6-polish
import { REJECT_TEXT, rejectText, TIER_LIMIT_LABEL, tierLimitText } from './rejectText'; // G6
import { statDeltas } from './statDeltas';
import { buffChips, buffedStats, placementPreview } from './buffChips'; // P8-00
import type { BuffBreakdownEntry } from '@sim/buffs'; // P8-00
import type { Buff } from '@data/schemas'; // G8 F7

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

/**
 * P3-02: what the placement ghost needs (a tower or a hero def). `GhostView.draw` takes it.
 */
export type GhostDef = Pick<TowerDef, 'id' | 'base' | 'footprint' | 'visualKey'>;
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
  /** P2-01: point-targeted ability (or P3-02: Support Drop, `dropId`) waiting for its point. */
  private aim: { towerId: number; abilityId: string; dropId?: string } | null = null;
  private selectedId: number | null = null;
  private ghostPos: { x: number; y: number } | null = null;
  private ghostResult: CommandResult | null = null;
  /** G6-polish: the cached ghost result was rejected for sitting under an on-map HUD widget. */
  private ghostUnderHud = false;
  private toasts: (ToastVM & { expires: number })[] = [];
  private nextToastId = 1;
  private totalPops = 0;
  /** Pop count of the selected tower as last shown (throttled). */
  private shownPops = 0;
  /** P2-02: collectable cash of the selected tower as last shown. */
  private shownCollectable = 0;
  /** P5-56: live tower XP of the selected tower's type as last shown. */
  private shownXp = 0;
  // P8-00: a key of the selected tower's applied buffs (whole seconds of timed ones) as shown
  private shownBuffKey = 0;
  // P5-53: total waiting in all collectable towers as last shown, and when it was last measured.
  private shownCollectAll = 0;
  private lastCollectAllCheck = -1e9;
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
      if (t && this.vm.selected?.xpBar && this.w.towerXp(t.state.type) !== this.shownXp)
        soft = true; // P5-56: Ore earns XP from payouts, not pops
    }
    // P8-00: buffs come and go with no event (timed expiry, countdown seconds, aura changes)
    if (
      this.selectedId !== null &&
      this.vm.selected &&
      this.buffKey(this.selectedId) !== this.shownBuffKey
    )
      soft = true;
    // P2-02: pickups / vault growth on the selected economy tower (no event announces them)
    if (this.selectedId !== null && this.vm.selected?.canCollect) {
      const t = this.w.getTower(this.selectedId);
      if (t && economyCollectable(t.loadout, t.state.behaviors).cash !== this.shownCollectable) {
        soft = true;
      }
    }

    // P5-53: the Collect all total grows with no event; measure it on the pops cadence.
    if (this.clock - this.lastCollectAllCheck >= this.opts.popsRefreshMs) {
      this.lastCollectAllCheck = this.clock;
      if (this.collectAllTotal() !== this.shownCollectAll) soft = true;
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

  /** P2-01: the ability (P3-02: or Support Drop) being aimed (reticle radius), or null. */
  get aiming(): { towerId: number; abilityId: string; dropId?: string; radius: number } | null {
    if (!this.aim) return null;
    if (this.aim.dropId !== undefined) {
      const d = this.w.content.supportDrops.get(this.aim.dropId);
      return d ? { ...this.aim, radius: aimRadius(d, this.trackRadius()) } : null;
    }
    const a = this.w
      .getTower(this.aim.towerId)
      ?.loadout.abilities.find((x) => x.id === this.aim?.abilityId);
    return a ? { ...this.aim, radius: aimRadius(a, this.trackRadius()) } : null;
  }

  /** The tower (P3-02: or hero) being placed, or null. */
  get placingDef(): GhostDef | null {
    if (!this.placing) return null;
    return (
      this.w.content.towers.get(this.placing)?.def ??
      this.w.content.heroes.get(this.placing) ??
      null
    );
  }

  get selectedTowerId(): number | null {
    return this.selectedId;
  }

  /** `world.check` for the current ghost (cached per ghost position / tick). */
  placementResult(): CommandResult | null {
    if (!this.placing || !this.ghostPos) return null;
    if (!this.ghostResult) {
      // G6-polish: UI-layer rule first (the sim knows nothing about the HUD)
      this.ghostUnderHud = this.ghostUnderHudNow();
      this.ghostResult = this.ghostUnderHud
        ? GHOST_UNDER_HUD
        : this.w.check(this.placeCommand(this.placing));
    }
    return this.ghostResult;
  }

  /** G6-polish: would the ghost tower be drawn (partly) under the abilities bar, drops, etc.? */
  private ghostUnderHudNow(): boolean {
    const def = this.placingDef;
    if (!def || !this.ghostPos) return false;
    const vm = this.vm;
    const rects = hudRectsOnMap({
      abilities: Math.min(groupAbilities(vm.abilities).length, abilityBarCapacity()),
      collect: (vm.collectAllTotal ?? 0) > 0,
      drops: vm.supportDrops?.length ?? 0,
      boss: vm.boss != null,
    });
    const radius = Math.max(def.footprint, FEEL.towerDisplay / 2);
    return overlapsHud(this.ghostPos.x, this.ghostPos.y, radius, rects);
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

  /** P8-00: see `UiPort.previewPlacement` (sim queries via ./buffChips). */
  previewPlacement(type: string, x: number, y: number): PlacementPreviewVM | null {
    return placementPreview(this.w, type, x, y);
  }

  /**
   * P8-00 / G8 F5: change key of a tower's applied buffs (sources, kinds, buff content, whole
   * seconds left): `World.buffKeyOf`, allocation-free, so it can run every frame.
   */
  private buffKey(towerId: number): number {
    return this.w.buffKeyOf(towerId);
  }

  /** P8-00: the selection panel's buff fields. */
  private buffVM(t: ReadinessTower): Pick<SelectedTowerVM, 'buffs' | 'stats' | 'recipients'> {
    const id = t.state.id;
    this.shownBuffKey = this.buffKey(id);
    const entries = this.w.buffBreakdown(id);
    const recipients: SelectedTowerVM['recipients'] = [];
    for (const rid of this.w.auraRecipients(id)) {
      const r = this.w.getTower(rid);
      if (r) recipients.push({ id: rid, x: r.state.x, y: r.state.y });
    }
    return {
      buffs: withDurations(this.w, buffChips(this.w, entries, t.loadout), entries),
      stats: buffedStats(t.loadout, t.buffs),
      recipients,
    };
  }

  pendingPlacementValid(): boolean {
    if (this.aim?.dropId !== undefined) {
      // P3-02: a point drop is valid where the sim accepts it (Spike Strip: on the track)
      if (!this.ghostPos) return false;
      const { x, y } = this.ghostPos;
      return this.w.check({ type: 'useSupportDrop', dropId: this.aim.dropId, x, y }).ok;
    }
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
      const { towerId, abilityId, dropId } = this.aim;
      const { x, y } = this.ghostPos;
      if (dropId !== undefined) {
        // P3-02: keep aiming on an invalid spot (off the track) so the player can retry
        const r = this.w.check({ type: 'useSupportDrop', dropId, x, y });
        if (!r.ok) return this.toast(rejectText(r.reason, r.detail), 'error');
      }
      this.aim = null;
      this.clearGhost();
      this.hard = true;
      if (dropId !== undefined) return this.useSupportDrop(dropId, x, y);
      return this.useAbility(towerId, abilityId, x, y);
    }
    if (!this.placing) return;
    if (!this.ghostPos) return this.toast('Tap the map to place', 'info');
    const r = this.placementResult();
    if (r && !r.ok) {
      const text = this.ghostUnderHud ? HUD_REJECT_TEXT : rejectText(r.reason, r.detail);
      return this.toast(text, 'error'); // G6-polish
    }
    this.w.enqueue(this.placeCommand(this.placing)); // P3-02: placeTower or placeHero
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

  upgrade(towerId: number, path: PathIndexVM): void {
    const r = this.w.check({ type: 'upgradeTower', towerId, path });
    if (!r.ok) {
      const t = this.w.getTower(towerId);
      const up = t
        ? this.towerDef(t.state.type)?.paths[path]?.tiers[t.state.tiers[path] ?? 0] // P6-00
        : undefined;
      if (r.reason === 'upgradeLocked' && up && t) {
        return this.toast(xpLockText(up.xpRequired, this.w.towerXp(t.state.type)), 'error'); // P5-56
      }
      // G6 begin: one T5 per type
      if (r.reason === 'tierLimit' && t) {
        return this.toast(tierLimitText(this.towerDef(t.state.type)?.name ?? 'tower'), 'error');
      }
      // G6 end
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

  // P5-53: whole dollars waiting in every collectable tower.
  private collectAllTotal(): number {
    const towers = this.w.towerList();
    let sum = 0;
    for (let i = 0; i < towers.length; i++) {
      const t = towers[i]!;
      if (hasCollectable(t.loadout)) sum += economyCollectable(t.loadout, t.state.behaviors).cash;
    }
    return sum;
  }

  /** P5-53: collect from every tower with cash waiting (per-tower `collectTower`, UI layer only). */
  collectAll(): void {
    const towers = this.w.towerList();
    let total = 0;
    for (let i = 0; i < towers.length; i++) {
      const t = towers[i]!;
      if (!hasCollectable(t.loadout)) continue;
      const cash = economyCollectable(t.loadout, t.state.behaviors).cash;
      if (!(cash > 0)) continue;
      const cmd = { type: 'collectTower', towerId: t.state.id } as const;
      if (!this.w.check(cmd).ok) continue;
      this.w.enqueue(cmd);
      total += cash;
    }
    if (total <= 0) return;
    this.tap();
    this.toast(`+$${total} collected`, 'info');
  }

  /**
   * P3-02: use a Support Drop. A point drop without a point enters pick-a-point mode (rejected
   * early, with a toast, when it can't be used at all).
   */
  useSupportDrop(dropId: string, x?: number, y?: number): void {
    const d = this.w.content.supportDrops.get(dropId);
    if (d?.targeting === 'point' && (x === undefined || y === undefined)) {
      // probe with a point the check only uses for the track test; ignore that verdict here
      const r = this.w.check({ type: 'useSupportDrop', dropId, x: NaN, y: NaN });
      if (!r.ok && r.reason !== 'targetRequired')
        return this.toast(rejectText(r.reason, r.detail), 'error');
      this.tap();
      this.placing = null;
      this.clearGhost();
      this.aim = { towerId: -1, abilityId: '', dropId };
      this.hard = true;
      return;
    }
    const pt = x !== undefined && y !== undefined ? { x, y } : {};
    const r = this.w.check({ type: 'useSupportDrop', dropId, ...pt });
    if (!r.ok) return this.toast(rejectText(r.reason, r.detail), 'error');
    this.tap();
    this.w.enqueue({ type: 'useSupportDrop', dropId, ...pt });
    this.hard = true;
  }

  /** P3-02: buy the XP the hero needs for its next level. */
  buyHeroXp(towerId: number): void {
    const r = this.w.check({ type: 'buyHeroXp', towerId });
    if (!r.ok)
      return this.toast(r.reason === 'maxTier' ? 'Max level' : rejectText(r.reason), 'error');
    this.tap();
    this.w.enqueue({ type: 'buyHeroXp', towerId });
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
    this.roundBossOf = -1; // G7-D4
    // 1.4.1: a resumed match keeps its pops (towers by type incl. sold ones, plus the hero)
    this.totalPops = 0;
    for (const n of Object.values(w.state.towerXpPops)) this.totalPops += n;
    for (const t of w.towerList()) if (t.state.hero) this.totalPops += t.state.pops;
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
      // P3-02
      ev.on('heroLeveled', (e) => {
        const name = w.content.heroes.get(e.heroType)?.name ?? 'Hero';
        this.toast(`${name} reached level ${e.level}`);
        markHard();
      }),
      ev.on('supportDropUsed', markHard),
      // P5-56: an upgrade tier unlocked mid-match (live tower XP). The button enables on the
      // rebuild; sound and the map burst listen to the same event (audio / views layers).
      ev.on('towerUpgradeUnlocked', (e) => {
        const tower = w.content.towers.get(e.towerType)?.def.name ?? 'Tower';
        this.toast(`${tower}: ${e.name} unlocked!`);
        markHard();
      }),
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

  // G7-D4: per-round cache, so the VM keeps one object per round (no allocation per build)
  private roundBossOf = -1;
  private roundBossVal: { name: string } | null | undefined = undefined;

  /** G7-D4: the boss of `round` in the active round set (undefined = not authored). */
  private roundBoss(round: number): { name: string } | null | undefined {
    if (round === this.roundBossOf) return this.roundBossVal;
    const c = this.w.content;
    const def = round >= 1 ? c.rounds[round - 1] : undefined;
    let val: { name: string } | null | undefined = def ? null : undefined;
    if (def)
      for (const g of def.groups) {
        const idx = c.unitIndex.get(g.unit);
        const u = idx === undefined ? undefined : c.units[idx];
        if (u?.def.boss) {
          val = { name: u.def.name };
          break;
        }
      }
    this.roundBossOf = round;
    this.roundBossVal = val;
    return val;
  }

  private bossHpKey(): number {
    const u = this.w.units;
    let hp = 0;
    for (let i = 0; i < u.count; i++) {
      if (this.bossTypes[u.type[i] as number] === 1)
        hp += (u.hp[i] as number) + (u.shield[i] as number); // P5-00: shield changes too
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
    // The next round while building. Never past `finalRound` before Freeplay: clearing it is 'won'.
    const round = phase === 'build' ? s.round + 1 : s.round;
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
      supportDrops: this.supportDrops(), // P3-02
      challenge: this.challengeVM(),
      shop: this.shop(),
      selected: this.selected(),
      abilities: this.abilities(),
      collectAllTotal: (this.shownCollectAll = this.collectAllTotal()), // P5-53
      roundHasBoss: this.roundBoss(round), // G7-D4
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
    // P3-02: the match's hero card (until it is placed)
    if (!w.state.heroPlaced) {
      for (const id of w.heroChoices) {
        const h = w.content.heroes.get(id);
        if (!h) continue;
        const cost = this.price(h.cost);
        const locked = !w.unlocks.unlockAll && h.unlockLevel > w.unlocks.playerLevel;
        i++;
        items.push({
          defId: h.id,
          name: h.name,
          iconKey: h.portraitKey ?? h.visualKey,
          cost,
          affordable: !locked && this.canAfford(cost),
          locked,
          ...(locked ? { lockLabel: `Lvl ${h.unlockLevel}` } : {}),
          ...(i <= 9 ? { hotkey: String(i) } : {}),
          isHero: true,
        });
      }
    }
    return items;
  }

  /** P3-02: placeTower or placeHero for the def being placed, at the ghost. */
  private placeCommand(defId: string): Command {
    const { x, y } = this.ghostPos ?? { x: NaN, y: NaN };
    return this.w.content.heroes.has(defId)
      ? { type: 'placeHero', heroType: defId, x, y }
      : { type: 'placeTower', towerType: defId, x, y };
  }

  /** P3-02: half the width of the first ground lane (Spike Strip reticle). */
  private trackRadius(): number {
    const c = this.w.content;
    return c.lanes[c.groundLanes[0] ?? 0]?.halfWidth ?? 24;
  }

  /** P3-02: Support Drops the player brought. */
  private supportDrops(): SupportDropVM[] {
    const w = this.w;
    const out: SupportDropVM[] = [];
    for (const d of w.content.supportDrops.values()) {
      const owned = w.supportDropInventory[d.id] ?? 0;
      if (owned <= 0) continue;
      const left = Math.max(
        0,
        Math.min(owned, d.maxPerMatch) - (w.state.supportDropsUsed[d.id] ?? 0),
      );
      const r = w.check({ type: 'useSupportDrop', dropId: d.id, x: NaN, y: NaN });
      const usable = r.ok || (!r.ok && r.reason === 'targetRequired');
      const blocked =
        left > 0 && !usable
          ? w.mode === 'challenge' && !d.allowedInChallenges
            ? 'Not in Challenges'
            : 'Unavailable'
          : undefined;
      out.push({
        dropId: d.id,
        name: d.name,
        description: d.description,
        iconKey: d.iconKey,
        left,
        needsPoint: d.targeting === 'point',
        usable,
        ...(blocked ? { lockLabel: blocked } : {}),
      });
    }
    return out;
  }

  /** P3-02 */
  private challengeVM(): ChallengeVM | null {
    const ch = this.w.challenge;
    if (!ch) return null;
    return {
      id: ch.id,
      name: ch.name,
      description: ch.description,
      ...(ch.iconKey ? { iconKey: ch.iconKey } : {}),
    };
  }

  /** P3-02: the selection panel for a hero. */
  private selectedHero(t: ReadinessTower, h: HeroDef): SelectedTowerVM {
    const s = this.w.state;
    const st = t.state;
    const hs = st.hero ?? { level: 1, xp: 0 };
    const loadout = t.loadout;
    const undo = isUndoSale(st.used, st.placedEpoch, s.epoch, s.phase === 'build');
    this.shownPops = st.pops;
    this.lastPopsRefresh = this.clock;
    this.shownCollectable = 0;
    const levelXp = heroLevelXp(h, hs.level);
    const nextLevelXp = heroNextLevelXp(h, hs.level);
    const buyXpCost = this.w.heroXpPrice(st.id);
    const hero: HeroPanelVM = {
      level: hs.level,
      maxLevel: heroMaxLevel(h),
      xp: Math.floor(hs.xp),
      levelXp,
      nextLevelXp,
      progress:
        nextLevelXp === null
          ? 1
          : Math.max(0, Math.min(1, (hs.xp - levelXp) / Math.max(1, nextLevelXp - levelXp))),
      nextLevelDescription: h.levels[hs.level - 1]?.description ?? null,
      buyXpCost,
      buyXpAffordable: buyXpCost !== null && this.canAfford(buyXpCost),
      canSell: this.w.check({ type: 'sellTower', towerId: st.id }).ok,
    };
    const none = (path: 0 | 1): UpgradeSlotVM => ({
      path,
      nextTier: 0,
      owned: 0,
      maxTier: 0, // P6-00
      lock: null,
      crosspath: null,
      next: null,
    });
    return {
      towerId: st.id,
      defId: h.id,
      name: h.name,
      flavor: h.flavor,
      iconKey: h.portraitKey ?? h.visualKey,
      damageType: primaryDamage(loadout),
      canHitCamo: loadout.camoDetection || t.buffs.grantCamo,
      canHitAir: loadout.targets !== 'ground',
      canHitGround: loadout.targets !== 'air',
      pops: st.pops,
      sellValue: sellValue(st.spent, undo, this.w.content.rules),
      targeting: st.targeting as TargetingModeVM,
      targetingModes: [...h.targetingModes] as TargetingModeVM[],
      hasTargeting: h.targetingModes.length > 0,
      canCollect: false,
      collectable: 0,
      paths: [none(0), none(1)],
      hero,
      ...this.buffVM(t), // P8-00
    };
  }

  private selected(): SelectedTowerVM | null {
    if (this.selectedId === null) return null;
    const t = this.w.getTower(this.selectedId);
    if (!t) {
      this.selectedId = null;
      return null;
    }
    const heroDef = this.w.content.heroes.get(t.state.type); // P3-02
    if (heroDef && t.state.hero) return this.selectedHero(t, heroDef);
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
    return {
      towerId: st.id,
      defId: def.id,
      name: def.name,
      flavor: def.flavor,
      iconKey: def.visualKey,
      damageType: primaryDamage(loadout),
      canHitCamo: loadout.camoDetection || t.buffs.grantCamo,
      canHitAir: loadout.targets !== 'ground',
      canHitGround: loadout.targets !== 'air',
      pops: st.pops,
      sellValue: sellValue(st.spent, undo, this.w.content.rules),
      targeting: st.targeting as TargetingModeVM,
      targetingModes: [...def.targetingModes] as TargetingModeVM[],
      hasTargeting: def.targetingModes.length > 0,
      canCollect,
      collectable: this.shownCollectable,
      // P6-00: one slot per path (2 or 3)
      paths: (def.paths.length === 3
        ? [
            this.slot(st.id, compiled, st.tiers, loadout, 0),
            this.slot(st.id, compiled, st.tiers, loadout, 1),
            this.slot(st.id, compiled, st.tiers, loadout, 2),
          ]
        : [
            this.slot(st.id, compiled, st.tiers, loadout, 0),
            this.slot(st.id, compiled, st.tiers, loadout, 1),
          ]) as SelectedTowerVM['paths'],
      towerXp: Math.floor(this.w.towerXp(def.id)), // P5-56: live (start + earned this match)
      ...this.xpBarVM(def), // P5-56
      ...this.buffVM(t), // P8-00
    };
  }

  // P5-56
  /** `{ xpBar }` for the selection panel, or `{}` with "Unlock all" (nothing is gated). */
  private xpBarVM(def: TowerDef): { xpBar?: TowerXpVM } {
    if (this.w.unlocks.unlockAll) return {};
    this.shownXp = this.w.towerXp(def.id);
    return { xpBar: towerXpBar(def, Math.floor(this.shownXp), this.w.towerXpEarned(def.id)) };
  }
  // end P5-56

  // P6-00 begin: one upgrade path card (any path count / tier count)
  private slot(
    towerId: number,
    compiled: CompiledTower,
    tiers: readonly number[],
    cur: TowerLoadout,
    path: PathIndexVM,
  ): UpgradeSlotVM {
    const def = compiled.def;
    const owned = tiers[path] ?? 0;
    const maxTier = compiled.shape[path] ?? 0;
    const pathName = def.paths[path]?.name ?? '';
    const cross = crosspathState(tiers, path, compiled.shape);
    const crosspath = cross === 'closed' || cross === 'capped' ? cross : null;
    const up = def.paths[path]?.tiers[owned];
    // G6-fix-ui begin: the owned top tier of this path (MAXED / capped cards, detail view)
    const have = owned > 0 ? def.paths[path]?.tiers[owned - 1] : undefined;
    const current = have ? { tier: owned, name: have.name, description: have.description } : null;
    // G6-fix-ui end
    if (!up) {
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
    }
    const cost = this.price(up.cost);
    const r = this.w.check({ type: 'upgradeTower', towerId, path });
    let lockReason: NonNullable<UpgradeSlotVM['next']>['lockReason'] = null;
    let lock: UpgradeLockVM = null;
    let lockDetail: string | undefined;
    if (!r.ok) {
      switch (r.reason) {
        case 'pathCapped':
          lockReason = 'pathCapped';
          lock = 'crosspath';
          lockDetail = crosspath === 'closed' ? 'Path closed' : 'Capped at T2';
          break;
        case 'maxTier':
          lockReason = 'maxed';
          lock = 'maxed';
          break;
        case 'upgradeLocked':
          lockReason = 'needsXp';
          lock = 'xp';
          lockDetail = xpLockText(up.xpRequired, this.w.towerXp(def.id)); // P5-56: remaining XP
          break;
        case 'insufficientCash':
          lock = 'cash';
          break;
        // G6 begin: one T5 per type (the HUD shows lockDetail on the locked card)
        case 'tierLimit':
          lockReason = 'locked';
          lock = 'locked';
          lockDetail = TIER_LIMIT_LABEL; // the toast names the tower (tierLimitText)
          break;
        // G6 end
        default:
          lockReason = 'locked';
          lock = 'locked';
          lockDetail = REJECT_TEXT[r.reason];
      }
    }
    const nextTiers = tiers.slice();
    nextTiers[path] = owned + 1;
    const nextLoadout = compiled.loadouts[tierIndex(nextTiers, compiled.tierBase)];
    // G6-fix-ui: abilities the next tier adds (UI only, built on selection refresh)
    const gainsAbilities = nextLoadout
      ? nextLoadout.abilities
          .filter((a) => !cur.abilities.some((b) => b.id === a.id))
          .map((a) => a.name)
      : [];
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
        name: up.name,
        description: up.description,
        cost,
        affordable: this.canAfford(cost),
        lockReason,
        ...(lockDetail !== undefined ? { lockDetail } : {}),
        deltas: nextLoadout ? statDeltas(cur, nextLoadout) : [],
        tier: owned + 1,
        xpRequired: up.xpRequired,
        lock,
        gainsAbilities, // G6-fix-ui
      },
    };
  }
  // P6-00 end

  /** P2-01 */
  private aimingVM(): AimingVM | null {
    const a = this.aiming;
    if (!a) return null;
    if (a.dropId !== undefined) {
      const d = this.w.content.supportDrops.get(a.dropId);
      return {
        towerId: -1,
        abilityId: '',
        dropId: a.dropId,
        name: d?.name ?? '',
        radius: a.radius,
      };
    }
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
    let shield = 0; // P5-00
    let shieldMax = 0;
    for (let i = 0; i < u.count; i++) {
      const type = u.type[i] as number;
      if (this.bossTypes[type] !== 1) continue;
      if (first < 0) first = type;
      // P5-00: boss shield ring (fraction over every live boss with a shield)
      const sm = w.shieldMax(type);
      if (sm > 0) {
        shieldMax += sm;
        shield += u.shield[i] as number;
      }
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
    const vm: NonNullable<UiViewModel['boss']> = {
      name,
      hp: total,
      maxHp: this.bossMax,
      segments: this.bossSegs,
    };
    if (shieldMax > 0) vm.shield = shield / shieldMax; // P5-00
    return vm;
  }
}

/**
 * P2-01: reticle radius of a point ability (P3-02: or Support Drop): its first point area, else
 * a line's half width, else (track hazard) `track` = the lane half width.
 */
function aimRadius(a: Pick<AbilityDef, 'effects'>, track: number): number {
  for (const fx of a.effects as readonly Effect[]) {
    if ((fx.effect === 'strike' || fx.effect === 'applyStatus') && fx.area.area === 'point')
      return fx.area.radius;
    if (fx.effect === 'strike' && fx.area.area === 'line') return fx.area.width / 2;
    if (fx.effect === 'trackHazard') return track;
    // P5-58: point-scope tower buff (Juno Overclock): the pick radius
    if (fx.effect === 'buffTowers' && fx.selector.scope === 'point')
      return fx.selector.radius ?? 24;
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

// G8 F7 ── full durations of timed buffs (the countdown ring's total) ───────────────────────

/** The `duration` of the `buffTowers` effect in `effects` that applies `buff`, or undefined. */
function effectDuration(
  effects: readonly { effect: string; buff?: unknown; duration?: number }[],
  buff: Buff,
): number | undefined {
  for (const f of effects) if (f.effect === 'buffTowers' && f.buff === buff) return f.duration;
  return undefined;
}

/**
 * Full duration (s) of a timed buff entry: the `buffTowers` effect that cast it (the source
 * tower's / hero's abilities, or a Support Drop for source -1). The sim stores only the time
 * left; it starts at the effect's `duration` (a recast refreshes it to max(left, duration)),
 * so the effect's duration is the ring's total. Undefined when the effect can't be found (the
 * source was sold or upgraded away from that ability).
 */
export function timedBuffDuration(w: World, e: BuffBreakdownEntry): number | undefined {
  if (e.kind !== 'timed') return undefined;
  if (e.sourceId >= 0) {
    const t = w.getTower(e.sourceId);
    if (t)
      for (const a of t.loadout.abilities) {
        const d = effectDuration(a.effects, e.buff);
        if (d !== undefined) return d;
      }
    return undefined;
  }
  for (const drop of w.content.supportDrops.values()) {
    const d = effectDuration(drop.effects, e.buff);
    if (d !== undefined) return d;
  }
  return undefined;
}

/**
 * Sets `durationSec` on the timed chips of `chips` (built from `entries` by `buffChips`, which
 * groups per (kind, source) and shows the group's longest `remaining`): the duration of the
 * entry with that longest remaining time, never below it. Returns `chips` (mutated).
 */
export function withDurations(
  w: World,
  chips: BuffChipVM[],
  entries: readonly BuffBreakdownEntry[],
): BuffChipVM[] {
  for (const c of chips) {
    if (c.remainingSec === undefined) continue;
    let best: BuffBreakdownEntry | null = null;
    for (const e of entries)
      if (
        e.kind === 'timed' &&
        e.sourceId === c.sourceId &&
        (!best || e.remaining > best.remaining)
      )
        best = e;
    const d = best ? timedBuffDuration(w, best) : undefined;
    if (d !== undefined) c.durationSec = Math.max(d, c.remainingSec);
  }
  return chips;
}
