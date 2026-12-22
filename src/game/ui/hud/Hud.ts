/**
 * Side-panel HUD (PLAN §1.12). Renders a `UiViewModel` and calls `UiActions`; it only knows
 * `src/game/ui/port.ts`. Sections are rebuilt only when their signature changes (see diff.ts),
 * and only once per rendered frame (`update()`), never inside an input callback.
 *
 * Icons are placeholders keyed by `iconKey` (see `makeIcon`): real atlas frames with the same key
 * are picked up automatically when art lands.
 */
import type Phaser from 'phaser';
import type { MatchEndSummary } from '../../../meta/progression';
import { GAME_HEIGHT, PLAY_AREA } from '../../layout';
import { NO_BAKE, bakeGraphics, bakeTree } from '../bake';
import { MatchEndPanel } from '../matchEnd';
import type {
  HeroPanelVM,
  SelectedTowerVM,
  TargetingModeVM,
  UiPort,
  UiViewModel,
  UpgradeSlotVM,
  PathIndexVM, // P6-00
} from '../port';
import { towerXpText } from '../port'; // P5-56
import { SectionTracker, type SectionKey } from './diff';
// P6-00: 2 or 3 upgrade path cards
import {
  CARD_ART,
  CARD_STRIPE_W,
  CARD_TOP_H,
  PATH_ACCENTS,
  cardGreyed,
  nextTierArt,
  pathBarText,
  pathCardContent,
  pathCardRects,
  pathLockText,
  pathNameLines,
  slotPipCount,
  tierPipStates,
  topRowLayout,
  type PipState,
} from './upgradePanel3';
// P7-54: round splash, cash pop-ups, glass plates
import { bossBarsBottom } from '../../views/boss/BossBars'; // P7-54
import { CashPopups } from './fx/cashPopups';
import { RoundSplash } from './fx/roundSplash';
import { towerPanelFlags, towerPanelRects } from './towerPanelLayout'; // G5 F1
import { CORNER, cornerLayout } from './cornerLayout'; // G6-fix-ui
// G6-fix-ui: upgrade detail popover
import {
  DETAIL,
  cardTitle,
  detailPlacement,
  ellipsize,
  firstSentence,
  upgradeDetailModel,
  type DetailLineTone,
} from './upgradeDetail';
import {
  TONE_COLORS,
  bannerExpanded,
  damageTypeLabel,
  dropCountLabel,
  heroXpText,
  shopDisplayOrder,
  type ShopRect,
  spreadBadgeGap,
  deltaTone,
  formatCash,
  formatCount,
  formatDelta,
  formatRound,
  nextTargetingMode,
  speedGlyph,
} from './format';
import {
  BANNER_MS,
  C,
  DEPTH,
  DROP_SIZE,
  FS_BIG,
  FS_BODY,
  FS_TITLE,
  INNER_W,
  OUTLINE_W,
  PAD,
  PANEL,
  T,
} from './theme';
import {
  ABILITY_TRAY,
  abilityBarCapacity,
  abilityHotkey,
  groupAbilities,
  trayHotkeyTarget,
  trayLayout,
  trayPulseAlpha,
  type AbilityGroup,
} from './abilityBar';
import { abilityAccent, mixColor } from './accents'; // P7-20
import { TickingCounter } from './counters'; // P7-20
import { motionPrefs } from '../transitions'; // P7-20: Reduce motion
import { HoldRepeater } from './holdRepeat';
import { highlightSource } from '../../views/buffs/highlight'; // P8-01 hook
import { DetailGesture } from './detailGesture'; // G6-D
import {
  BUFF_UI,
  type BuffChipLike,
  type BuffSelectionLike,
  CountdownTracker,
  buffedStatLines,
  buffsOf,
  chipKey,
  chipTooltip,
} from './buffChips'; // P8-02
import {
  type BuffTipTarget,
  type BuffZoneRect,
  buildBuffTip,
  drawCountdownRing,
  renderBuffZone,
} from './buffView'; // P8-02
import { SellGuard } from './sellConfirm';
import {
  SHOP_CARD_FIT,
  shopArtSize,
  shopCardMetrics,
  shopHotkeys,
  shopPageLayout,
  shopPageOf,
} from './shopLayout';
import { SpeedMemory, nextSpeed, type SpeedChoice } from './speedMemory';
import {
  makeBadge,
  makeButton,
  makeDamageTypeIcon,
  makeIcon,
  makeTowerArt,
  glassPlate,
  roundedBox,
  textStyle,
} from './widgets';

export interface HudOptions {
  /** True on touch devices: shows hotkey-free cards and the placement ✓ / ✕ buttons. */
  touch: boolean;
  /** Game layer callback: where the placement ghost is (logical px), or null. Used for ✓ / ✕. */
  ghostAnchor?: () => { x: number; y: number } | null;
  /** Pause / settings button: the scene opens the settings panel. */
  onSettings?: () => void;
  /** True while a modal (the settings panel) owns input: the HUD hotkeys are ignored. */
  isBlocked?: () => boolean;
  /** P2-23: "Menu" button on the result overlay (the scene quits to the main menu). */
  onMenu?: () => void;
  /** P3-20: the latest match-end summary (null until the session paid out). */
  matchSummary?: () => MatchEndSummary | null;
}

const TARGET_LABEL: Record<TargetingModeVM, string> = {
  first: 'First',
  last: 'Last',
  strong: 'Strong',
  close: 'Close',
};

// Vertical zones inside the 320x900 panel.
const TOP_H = 100;
const MID_Y = 108;
const MID_BOTTOM = 762;
const BOTTOM_Y = 770;

const CARD_W = 93;
const CARD_H = 180;
const CARD_GAP = 8;
const PANEL_GEO = { midY: MID_Y, midBottom: MID_BOTTOM, pad: 12, innerW: 296, cardGap: CARD_GAP };
const HERO_ROW_H = 96; // F5: the hero card is a full-width row above the 3-column grid
const CARD_WIDE_MIN = 150;
const CONFIRM_SIZE = 56;

type Container = Phaser.GameObjects.Container;

export class Hud {
  private readonly tracker = new SectionTracker();
  private readonly unsubscribe: () => void;
  private dirty = true;
  private vm: Readonly<UiViewModel>;

  private readonly topC: Container;
  private readonly midC: Container;
  private readonly bottomC: Container;
  private readonly abilitiesC: Container;
  private readonly dropsC: Container;
  private readonly collectC: Container; // P5-53: the Collect all button
  private readonly challengeC: Container;
  private readonly bossC: Container;
  private readonly toastsC: Container;
  private readonly confirmC: Container;
  private readonly resultC: Container;
  private readonly bg: Phaser.GameObjects.Graphics | Phaser.GameObjects.Image;

  /** P3-33: challenge banner state (big for BANNER_MS after it first shows, then a pill). */
  private bannerId: string | null = null;
  private bannerShownAt = 0;
  private bannerBig = false;
  private bannerForce = true;
  private confirmOk: Container | null = null;
  private matchEnd: MatchEndPanel | null = null;
  private shownSummary: MatchEndSummary | null = null;
  private readonly keyHandler = (ev: KeyboardEvent): void => this.onKey(ev);
  /** P4-02: a section was rebuilt this frame; bake its static Graphics (see ../bake.ts). */
  private needsBake = false;

  // P5-53 state: shop paging, hold-to-repeat upgrade, sell confirm, remembered speed.
  private shopPage = 0;
  private lastPlacing: string | null = null;
  /** A pager tap asked for a shop redraw (done in `update`, never in the input callback). */
  private midForce = false;
  private readonly hold = new HoldRepeater();
  private holdTarget: { towerId: number; path: PathIndexVM } | null = null; // P6-00: 0 | 1 | 2
  private readonly sellGuard = new SellGuard();
  private sellFor: number | null = null;
  private readonly speedMem: SpeedMemory;
  private lastPhase: string | null = null;
  private applySpeedFrom = -1;
  private speedPending = false;
  private shownCollectAll = -1;
  // P8-02 begin: buff chips + tooltip state (chip hover / tap highlights the source on the map)
  private readonly buffTipC: Container;
  /** The open tooltip: which chip (or `more` / `stats`), pinned by a tap or a mouse peek. */
  private buffTip: { key: string; pinned: boolean; towerId: number } | null = null;
  private buffTipForce = false;
  private buffTipTexts = new Map<string, Phaser.GameObjects.Text>();
  /** Screen rects of the chips / stats line of the current panel, for the hover poll. */
  private buffRects: BuffZoneRect[] = [];
  private buffTargets = new Map<string, BuffTipTarget>();
  private buffTimers: { chip: BuffChipLike; cx: number; cy: number }[] = [];
  private buffRingG: Phaser.GameObjects.Graphics | null = null;
  private readonly countdowns = new CountdownTracker();
  private buffSelId = -1;
  private buffHighlight: number | null = null;
  private buffLabels: string[] = [];
  private buffTipLines: string[] = [];

  /**
   * Test hook (G8 F3): what the buff zone drew, so e2e checks the RENDER and not just the port.
   * Rects are in logical game coordinates; `tip` is the open tooltip's key and its text lines.
   */
  private installBuffHook(): void {
    (globalThis as unknown as { __breachlineBuffHud?: unknown }).__breachlineBuffHud = {
      rects: () => this.buffRects.map((r) => ({ ...r })),
      labels: () => [...this.buffLabels],
      tip: () => (this.buffTip ? { key: this.buffTip.key, lines: [...this.buffTipLines] } : null),
      highlight: () => this.buffHighlight,
      badgeY: () => MID_Y + 98 + (this.midC?.y ?? 0),
      panel: () => ({ x: PANEL.x, y: this.midC?.y ?? 0, w: PANEL.w, bottom: MID_BOTTOM }),
    };
  }

  private removeBuffHook(): void {
    delete (globalThis as unknown as { __breachlineBuffHud?: unknown }).__breachlineBuffHud;
  }
  // P8-02 end
  // G6-fix-ui begin: upgrade detail popover state
  private readonly detailC: Container;
  /** Live cooldown sweeps of the abilities bar, and the VM version they show. */
  private ringG: Phaser.GameObjects.Graphics | null = null;
  private ringVersion = -1;
  // P7-20 begin: ability tray paging + ready pulse, animated cash / lives
  private trayPage = 0;
  /** A pager tap asked for a tray redraw (done in `update`, never in the input callback). */
  private trayForce = false;
  /** Live glow of the ready slots; only its alpha changes per frame (no redraw). */
  private pulseG: Phaser.GameObjects.Graphics | null = null;
  private readonly cashCounter = new TickingCounter();
  private readonly livesCounter = new TickingCounter();
  private shownCash = NaN;
  private shownLives = NaN;
  private livesFlashG: Phaser.GameObjects.Graphics | null = null;
  // P7-20 end
  /** G6-D: open detail + its tap / hover / touch rules (pure, unit-tested: detailGesture.ts). */
  private readonly gesture = new DetailGesture();
  /** The detail changed in an input callback; redrawn in `update` (never inside the callback). */
  private detailForce = false;
  /** Screen rects of the path cards of the current tower panel, by path index. */
  private cardRects: { x: number; y: number; w: number; h: number }[] = [];
  // G6-fix-ui end
  // P7-54 begin: round splash + cash pop-ups (pooled, created once)
  private readonly splash: RoundSplash;
  private readonly popups: CashPopups;
  private splashPhase: string | null = null;
  private shownBossBottom = 0;
  // P7-54 end

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly port: UiPort,
    private readonly opts: HudOptions,
  ) {
    this.vm = port.getViewModel();
    this.speedMem = new SpeedMemory();
    const bg = scene.add.graphics().setDepth(DEPTH.panel - 1);
    this.drawPanelBackground(bg);
    bg.setScrollFactor(0);
    this.bg = bakeGraphics(scene, bg) ?? bg; // P4-02: static, baked once
    const mk = (x: number, depth: number): Container => scene.add.container(x, 0).setDepth(depth);
    this.topC = mk(PANEL.x, DEPTH.panel);
    this.midC = mk(PANEL.x, DEPTH.panel);
    this.bottomC = mk(PANEL.x, DEPTH.panel);
    this.abilitiesC = mk(0, DEPTH.overlay);
    this.dropsC = mk(0, DEPTH.overlay);
    this.collectC = mk(0, DEPTH.overlay);
    this.challengeC = mk(0, DEPTH.overlay);
    this.bossC = mk(0, DEPTH.overlay);
    this.confirmC = mk(0, DEPTH.overlay);
    this.detailC = mk(0, DEPTH.overlay); // G6-fix-ui
    this.buffTipC = mk(0, DEPTH.overlay + 1); // P8-02
    this.installBuffHook(); // P8-02
    this.toastsC = mk(0, DEPTH.toast);
    this.resultC = mk(0, DEPTH.result);
    // HUD roots ignore camera scroll, so the boss-hit shake only moves the play area.
    for (const c of [
      this.topC,
      this.midC,
      this.bottomC,
      this.abilitiesC,
      this.dropsC,
      this.collectC,
      this.challengeC,
      this.bossC,
      this.confirmC,
      this.detailC, // G6-fix-ui
      this.buffTipC, // P8-02
      this.toastsC,
      this.resultC,
    ])
      c.setScrollFactor(0);
    // P7-54: the splash centres on the play area (left of the side panel)
    this.splash = new RoundSplash(scene, PANEL.x / 2);
    this.popups = new CashPopups(scene);
    this.unsubscribe = port.subscribe((vm) => {
      this.vm = vm;
      this.dirty = true;
    });
    scene.input.keyboard?.on('keydown', this.keyHandler);
    scene.input.on('pointerup', this.onPointerRelease, this);
    scene.input.on('pointerupoutside', this.onPointerRelease, this);
    scene.input.on('pointerdown', this.onPointerPress, this); // G6-D
    this.update();
  }

  /** Call once per frame from the owning scene. */
  update(): void {
    if (this.dirty || this.tracker.pending /* P5-30: a throttled top-bar change */) {
      this.dirty = false;
      this.vm = this.port.getViewModel();
      const changed = this.tracker.update(this.vm);
      this.apply(changed);
      if (changed.length > 0) this.needsBake = true;
    }
    this.qolTick();
    this.syncChallenge();
    if (this.needsBake) this.bakeSections();
    // P3-20: the session pays out right after the result appears; redraw once with the summary.
    if (this.vm.result && (this.opts.matchSummary?.() ?? null) !== this.shownSummary)
      this.renderResult(this.vm);
    this.positionConfirm();
  }

  /**
   * P4-02: every HUD Graphics is drawn once per section rebuild and never redrawn, so they are
   * baked into cached textures (Phaser re-tessellates live Graphics every frame). The result panel
   * (ui/matchEnd) is left alone.
   */
  private bakeSections(): void {
    this.needsBake = false;
    for (const c of [
      this.topC,
      this.midC,
      this.bottomC,
      this.abilitiesC,
      this.dropsC,
      this.collectC,
      this.challengeC,
      this.bossC,
      this.toastsC,
      this.confirmC,
      this.detailC, // G6-fix-ui
      this.buffTipC, // P8-02
    ])
      bakeTree(this.scene, c);
  }

  destroy(): void {
    this.setBuffHighlight(null); // P8-02
    this.removeBuffHook(); // P8-02
    this.splash.destroy(); // P7-54
    this.popups.destroy();
    this.matchEnd?.destroy();
    this.unsubscribe();
    this.scene.input.keyboard?.off('keydown', this.keyHandler);
    this.scene.input.off('pointerup', this.onPointerRelease, this);
    this.scene.input.off('pointerupoutside', this.onPointerRelease, this);
    this.scene.input.off('pointerdown', this.onPointerPress, this); // G6-D
    for (const c of [
      this.topC,
      this.midC,
      this.bottomC,
      this.abilitiesC,
      this.dropsC,
      this.collectC,
      this.challengeC,
      this.bossC,
      this.toastsC,
      this.confirmC,
      this.detailC, // G6-fix-ui
      this.buffTipC, // P8-02
      this.resultC,
    ])
      c.destroy();
    this.bg.destroy();
  }

  // ---------------------------------------------------------------- dispatch

  private apply(changed: SectionKey[]): void {
    if (changed.length === 0) return;
    const has = (k: SectionKey): boolean => changed.includes(k);
    const vm = this.vm;
    if (has('top')) this.renderTop(vm);
    if (has('shop') || has('tower') || has('placing')) this.renderMid(vm);
    if (has('bottom')) this.renderBottom(vm);
    if (has('abilities')) this.renderAbilities(vm);
    if (has('drops')) this.renderDrops(vm);
    if (has('challenge')) this.bannerForce = true;
    if (has('boss')) {
      this.renderBoss(vm);
      this.bannerForce = true; // the banner sits below the boss bar
    }
    if (has('toasts')) this.renderToasts(vm);
    if (has('result')) this.renderResult(vm);
    if (has('placing')) this.renderConfirm(vm);
  }

  // ---------------------------------------------------------------- P5-53 quality of life

  /** Per-frame QoL work: hold-to-repeat upgrades, sell-confirm expiry, remembered speed. */
  private qolTick(): void {
    const now = this.scene.time.now;
    const vm = this.vm;
    if (this.holdTarget && this.hold.poll(now) > 0) {
      this.port.upgrade(this.holdTarget.towerId, this.holdTarget.path);
    }
    if (this.sellGuard.expire(now) && this.sellFor !== null) this.midForce = true;
    if ((vm.collectAllTotal ?? 0) !== this.shownCollectAll) this.renderCollectAll(vm);
    if (this.midForce) this.renderMid(vm);
    this.detailTick(vm); // G6-fix-ui
    this.buffTick(vm); // P8-02
    if (this.trayForce) this.renderAbilities(vm);
    if (vm.version !== this.ringVersion && this.ringG && vm.abilities.length > 0) {
      this.drawAbilityRings(groupAbilities(vm.abilities).slice(0, abilityBarCapacity()));
    }
    this.animTick(); // P7-20
    this.fxTick(vm); // P7-54
    // Remembered speed: only right after a round starts, press the speed button until it matches.
    // Once matched (or the player takes over) it never fights later speed changes.
    if (vm.phase !== this.lastPhase) {
      this.speedPending = vm.phase === 'round';
      this.applySpeedFrom = -1;
      this.lastPhase = vm.phase;
    }
    if (this.speedPending) {
      const want = this.speedMem.get();
      if (vm.phase !== 'round' || vm.result || vm.speed === want) this.speedPending = false;
      else if (this.applySpeedFrom !== vm.version) {
        this.applySpeedFrom = vm.version;
        this.port.startOrFastForward();
      }
    }
  }

  // P7-54 begin
  /** Round-start splash trigger (build -> round) and per-frame splash / pop-up animation. */
  private fxTick(vm: Readonly<UiViewModel>): void {
    const reduce = motionPrefs().reduce;
    if (vm.phase !== this.splashPhase) {
      const was = this.splashPhase;
      this.splashPhase = vm.phase;
      if (vm.phase === 'round' && was !== null && !vm.result) {
        // G7-D4: the port knows the active round set (Boss Rush, modes); a generated freeplay
        // round (undefined) falls back to a boss already alive at round start
        const rb = vm.roundHasBoss;
        const name = rb !== undefined ? (rb?.name ?? null) : vm.boss ? vm.boss.name : null;
        this.splash.start(vm.round, name !== null, name, reduce);
      }
    }
    this.splash.tick(reduce);
    this.popups.tick(reduce);
  }

  /**
   * Float "+$amount" up from screen point (x, y) (logical px). The Hud calls it for its own
   * Collect buttons; the scene can call it for world events (an ore extractor's collect), see
   * docs/requests.md (P7-54).
   */
  cashPopup(x: number, y: number, amount: number): void {
    this.popups.spawn(x, y, amount, motionPrefs().reduce);
  }

  /** Collect button feedback: a pop-up above the button's centre. */
  private collectPopup(x: number, y: number, amount: number): void {
    this.cashPopup(x, y - 18, amount);
  }
  // P7-54 end

  private onPointerRelease(p: Phaser.Input.Pointer): void {
    // The hold stops repeating; `hold.fired` stays until the button's own release reads it.
    this.holdTarget = null;
    // G6-D: scene-level events fire after the object handlers, so a card body's own `up` has
    // already run; any press that did not end on its body is forgotten here.
    this.gesture.notePointer(p, this.scene.time.now);
    this.gesture.release();
  }

  /** G6-D: remembers touches, so iOS's emulated mouse after a tap never peeks the detail. */
  private onPointerPress(p: Phaser.Input.Pointer): void {
    this.gesture.notePointer(p, this.scene.time.now);
  }

  /** True when the hold already bought on this press, so the release must not buy again. */
  private consumeHoldFired(): boolean {
    const fired = this.hold.stop();
    this.holdTarget = null;
    return fired;
  }

  private buyUpgrade(sel: SelectedTowerVM, path: PathIndexVM): void {
    if (this.consumeHoldFired()) return;
    this.port.upgrade(sel.towerId, path);
  }

  private startHold(sel: SelectedTowerVM, path: PathIndexVM): void {
    this.holdTarget = { towerId: sel.towerId, path };
    this.hold.start(this.scene.time.now);
  }

  private sell(sel: SelectedTowerVM): void {
    if (this.sellGuard.tap(sel.towerId, sel.sellValue, this.scene.time.now)) {
      this.sellFor = null;
      this.port.sell(sel.towerId);
      return;
    }
    this.sellFor = sel.towerId;
    this.midForce = true;
  }

  /** Start the round, or cycle the speed (and remember the choice for the next rounds). */
  private pressStart(vm: Readonly<UiViewModel>): void {
    if (vm.phase === 'round') {
      this.speedMem.set(nextSpeed(vm.speed as SpeedChoice));
      this.speedPending = false; // the player chose: no auto-press
    }
    this.port.startOrFastForward();
  }

  private sellLabel(sel: SelectedTowerVM): string {
    return this.sellGuard.isArmed(sel.towerId, this.scene.time.now)
      ? `Tap again: sell ${formatCash(sel.sellValue)}`
      : `Sell ${formatCash(sel.sellValue)}`;
  }

  /**
   * P5-53: "Collect all $X" above the abilities bar; only present while something is waiting.
   * Rebuilt only when the total changes (never every frame).
   */
  private renderCollectAll(vm: Readonly<UiViewModel>): void {
    const total = vm.collectAllTotal ?? 0;
    this.shownCollectAll = total;
    const c = this.collectC;
    c.removeAll(true);
    this.needsBake = true;
    if (total <= 0) return;
    // G6-fix-ui: own row of the corner stack (cornerLayout.ts); dark label with no stroke, so the
    // letters stay crisp on yellow (a 4 px ink stroke on ink text blurred them together)
    const r = cornerLayout(0, true, 0).collect!;
    const btn = makeButton(this.scene, {
      x: r.x,
      y: r.y,
      w: r.w,
      h: r.h,
      label: `Collect all ${formatCash(total)}${this.opts.touch ? '' : '  [C]'}`,
      fontSize: CORNER.collectFont,
      strokeThickness: 0,
      fill: C.yellow,
      shade: 0xc9a21c,
      textColor: T.ink,
      onClick: () => {
        this.collectPopup(r.x + r.w / 2, r.y, this.vm.collectAllTotal ?? total); // P7-54
        this.port.collectAll();
      },
    });
    btn.setName('collect-all');
    c.add(btn);
  }

  private useAbility(a: AbilityGroup): void {
    if (a.needsPoint) this.port.beginAbilityTarget(a.towerId, a.abilityId);
    else this.port.useAbility(a.towerId, a.abilityId);
  }

  private onKey(ev: KeyboardEvent): void {
    if (this.opts.isBlocked?.()) return;
    const vm = this.port.getViewModel();
    if (vm.result) return;
    // 1.4.1: a held key fires once (Space cycled the speed), and Ctrl+C is not "Collect all"
    if (ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey) {
      if (ev.key === ' ') ev.preventDefault();
      return;
    }
    if (ev.key === 'Escape') {
      if (this.gesture.open)
        this.closeDetail(); // G6-fix-ui: Escape closes the detail first
      else if (vm.placing || vm.aiming) this.port.cancelPlacement();
      else if (vm.selected) this.port.selectTower(null);
    } else if (ev.key === ' ') {
      this.pressStart(vm);
      ev.preventDefault();
    } else {
      if (ev.key === 'c' || ev.key === 'C') {
        const r = cornerLayout(0, true, 0).collect; // P7-54
        if (r && (vm.collectAllTotal ?? 0) > 0)
          this.collectPopup(r.x + r.w / 2, r.y, vm.collectAllTotal ?? 0);
        this.port.collectAll();
        return;
      }
      // G7 F7: Q..Y fire ability types in group order, whatever page the tray shows.
      const groups = groupAbilities(vm.abilities);
      const target = trayHotkeyTarget(ev.key, groups.length, this.trayPage);
      const ability = target === null ? undefined : groups[target];
      if (ability) {
        this.useAbility(ability);
        return;
      }
      const keys = shopHotkeys(vm.shop);
      const item = vm.shop.find((s) => keys.get(s.defId) === ev.key);
      if (item) this.port.beginPlacement(item.defId);
    }
  }

  private drawPanelBackground(g: Phaser.GameObjects.Graphics): void {
    g.fillStyle(C.panelDeep, 1);
    g.fillRect(PANEL.x, 0, PANEL.w, PANEL.h);
    // top bar + bottom bar plates
    // P7-54: glass plates (shadow, inner border, top highlight)
    glassPlate(g, PANEL.x + 4, 4, PANEL.w - 8, TOP_H - 6, C.panelFill, 14);
    glassPlate(g, PANEL.x + 4, BOTTOM_Y - 4, PANEL.w - 8, GAME_HEIGHT - BOTTOM_Y, C.panelFill, 14);
    g.lineStyle(3, C.orange, 1);
    g.strokeRect(PANEL.x + 1.5, 1.5, PANEL.w - 3, PANEL.h - 3);
  }

  // ---------------------------------------------------------------- top bar

  /**
   * P4-02: cash / lives / round change many times a second during a round. The texts are built
   * once and then only `setText` (no destroy/create, and the pause button is not rebuilt).
   */
  private topTexts: {
    cash: Phaser.GameObjects.Text;
    lives: Phaser.GameObjects.Text;
    round: Phaser.GameObjects.Text;
  } | null = null;

  private renderTop(vm: Readonly<UiViewModel>): void {
    // P7-20: cash / lives tick toward the VM value (animTick draws the in-between numbers)
    const now = this.scene.time.now;
    const reduce = motionPrefs().reduce;
    this.cashCounter.set(vm.cash, now, reduce);
    if (this.livesCounter.set(vm.lives, now, reduce) && !reduce) this.livesCounter.flashAtTime(now);
    const round = `Round ${formatRound(vm.round, vm.finalRound)}`;
    const t = this.topTexts;
    if (t && t.cash.active) {
      this.animTick();
      if (t.round.text !== round) t.round.setText(round);
      return;
    }
    this.shownCash = this.cashCounter.value(now);
    this.shownLives = this.livesCounter.value(now);
    const cash = formatCash(this.shownCash);
    const lives = `♥ ${formatCount(this.shownLives)}`;
    const c = this.topC;
    c.removeAll(true);
    const s = this.scene;
    const cashT = s.add.text(PAD + 4, 8, cash, textStyle(FS_BIG + 4, T.yellow));
    // P7-20: leak flash behind the lives (live: only its alpha changes)
    const flash = s.add.graphics();
    flash.setData(NO_BAKE, true);
    flash.fillStyle(C.red, 1);
    flash.fillRoundedRect(PAD - 2, 54, 150, 36, 10);
    flash.setAlpha(0);
    c.add(flash);
    this.livesFlashG = flash;
    const livesT = s.add.text(PAD + 4, 58, lives, textStyle(FS_BODY + 2, T.red));
    const roundT = s.add
      .text(PANEL.w - PAD - 4, 60, round, textStyle(FS_BODY, T.white))
      .setOrigin(1, 0);
    c.add([cashT, livesT, roundT]);
    this.topTexts = { cash: cashT, lives: livesT, round: roundT };
    // pause/settings stub: two bars
    const btn = makeButton(s, {
      x: PANEL.w - PAD - 52,
      y: 8,
      w: 52,
      h: 46,
      fill: C.cyan,
      shade: C.cyanDark,
      onClick: () => this.opts.onSettings?.(),
    });
    const g = s.add.graphics();
    g.fillStyle(C.white, 1);
    g.lineStyle(OUTLINE_W - 1, C.ink, 1);
    for (const bx of [15, 29]) {
      g.fillRoundedRect(bx, 11, 9, 24, 3);
      g.strokeRoundedRect(bx, 11, 9, 24, 3);
    }
    btn.addAt(g, 1);
    c.add(btn);
  }

  // ---------------------------------------------------------------- middle: shop / tower

  private renderMid(vm: Readonly<UiViewModel>): void {
    this.midForce = false;
    this.needsBake = true;
    this.midC.removeAll(true);
    this.cardRects = []; // G6-fix-ui
    this.buffRects = []; // P8-02
    this.buffLabels = [];
    this.buffTimers = [];
    this.buffRingG = null;
    if (this.sellFor !== null && vm.selected?.towerId !== this.sellFor) {
      this.sellGuard.clear();
      this.sellFor = null;
    }
    if (vm.selected) this.renderTower(vm.selected);
    else this.renderShop(vm);
    this.renderUpgradeDetail(vm); // G6-fix-ui: follows the selection VM (locks, affordability)
    this.renderBuffTip(vm); // P8-02
  }

  private renderShop(vm: Readonly<UiViewModel>): void {
    const c = this.midC;
    const s = this.scene;
    const order = shopDisplayOrder(vm.shop);
    // Starting a placement (hotkey) jumps to the page that holds the tower.
    if (vm.placing !== this.lastPlacing) {
      this.lastPlacing = vm.placing;
      if (vm.placing) this.shopPage = shopPageOf(order, vm.placing);
    }
    const layout = shopPageLayout(
      order,
      {
        x: PAD,
        y: MID_Y,
        innerW: INNER_W,
        midBottom: MID_BOTTOM,
        cardW: CARD_W,
        cardH: CARD_H,
        gap: CARD_GAP,
        heroH: HERO_ROW_H,
      },
      this.shopPage,
    );
    this.shopPage = layout.page;
    const keys = shopHotkeys(vm.shop);
    const rects = layout.rects;
    layout.items.forEach((item, i) => {
      const r = rects[i] as ShopRect;
      const { x, y, w: cw, h: ch } = r;
      const card = s.add.container(x, y);
      const g = s.add.graphics();
      const active = vm.placing === item.defId;
      glassPlate(g, 0, 0, cw, ch, C.panelFill, 14); // P7-54
      if (active) {
        g.lineStyle(OUTLINE_W, C.orange, 1);
        g.strokeRoundedRect(0, 0, cw, ch, 14);
        g.lineStyle(OUTLINE_W + 1, C.orange, 1);
        g.strokeRoundedRect(1, 1, cw - 2, ch - 2, 14);
      } else if (!item.locked && item.affordable) {
        g.lineStyle(2, C.cyan, 1);
        g.strokeRoundedRect(3, 3, cw - 6, ch - 6, 12);
      }
      card.add(g);
      const hero = item.isHero === true;
      if (hero && !active) {
        g.lineStyle(OUTLINE_W, C.yellow, 1); // P3-33: gold frame marks the hero card
        g.strokeRoundedRect(1.5, 1.5, cw - 3, ch - 3, 13);
      }
      const wide = hero && cw > CARD_WIDE_MIN;
      const m = shopCardMetrics(ch, hero); // G5 F6: content scales with the card height
      // P7-20: towers show their real base + head, larger; heroes keep their portrait
      const icon = hero
        ? makeIcon(s, item.iconKey, m.iconSize, item.locked || !item.affordable)
        : makeTowerArt(
            s,
            item.iconKey,
            shopArtSize(m.iconSize, ch >= SHOP_CARD_FIT.full),
            item.locked || !item.affordable,
          );
      icon.setPosition(wide ? 50 : cw / 2 + (hero ? 0 : 6), wide ? ch / 2 + 8 : m.iconY);
      card.add(icon);
      // Hero: full-width row, icon left, name (wrapped, never clipped) and cost on the right.
      if (hero) card.add(this.heroTag(wide ? 50 : cw / 2, 4));
      const nameX = wide ? 100 + (cw - 100) / 2 : cw / 2;
      const nameW = wide ? cw - 100 - 8 : cw - 6;
      const name = s.add
        .text(nameX, wide ? 6 : m.nameY, item.name, {
          ...textStyle(wide ? FS_BODY : m.nameFont, T.white),
          align: 'center',
          wordWrap: { width: nameW },
        })
        .setOrigin(0.5, 0)
        .setMaxLines(wide ? 2 : m.nameLines);
      card.add(name);
      if (item.locked) {
        card.add(this.padlock(cw - 20, 20));
        card.add(
          s.add
            .text(nameX, m.costY, item.lockLabel ?? 'Locked', textStyle(m.costFont, T.orange))
            .setOrigin(0.5),
        );
      } else {
        card.add(
          s.add
            .text(
              nameX,
              m.costY,
              formatCash(item.cost),
              textStyle(m.costFont, item.affordable ? T.yellow : T.red),
            )
            .setOrigin(0.5),
        );
        const hk = keys.get(item.defId);
        if (!this.opts.touch && hk && !hero) {
          card.add(s.add.text(8, 4, hk, textStyle(FS_BODY, T.grey)));
        }
      }
      if (item.locked || !item.affordable) card.setAlpha(0.6);
      const hit = s.add.zone(cw / 2, ch / 2, cw, ch);
      hit.setInteractive({ useHandCursor: true });
      hit.on('pointerup', () =>
        active ? this.port.cancelPlacement() : this.port.beginPlacement(item.defId),
      );
      card.add(hit);
      c.add(card);
    });
    const pager = layout.pager;
    if (pager) {
      const go = (d: number): void => {
        this.shopPage = (layout.page + d + layout.pages) % layout.pages;
        this.midForce = true;
      };
      for (const [r, label, d] of [
        [pager.prev, '◀', -1],
        [pager.next, '▶', 1],
      ] as const) {
        c.add(
          makeButton(s, {
            x: r.x,
            y: r.y,
            w: r.w,
            h: r.h,
            label,
            fill: C.cyan,
            shade: C.cyanDark,
            onClick: () => go(d),
          }),
        );
      }
      c.add(
        s.add
          .text(
            pager.label.x,
            pager.label.y,
            `${layout.page + 1}/${layout.pages}`,
            textStyle(FS_BODY, T.white),
          )
          .setOrigin(0.5),
      );
    }
    if (vm.placing) {
      const hint = this.opts.touch ? 'Tap map, then ✓' : 'Click map to build';
      const hintY = pager ? pager.prev.y - 2 : MID_BOTTOM - 4;
      c.add(s.add.text(PANEL.w / 2, hintY, hint, textStyle(FS_BODY, T.orange)).setOrigin(0.5, 1));
    }
  }

  /** Small "Hero" pill, top-centre of a card (x = centre). */
  private heroTag(cx: number, y: number): Container {
    const s = this.scene;
    const t = s.add.text(0, 0, 'Hero', textStyle(FS_BODY - 2, T.ink)).setOrigin(0.5);
    t.setStroke('#ffffff', 0);
    const w = Math.ceil(t.width) + 18;
    const h = 28;
    const c = s.add.container(cx, y);
    const g = s.add.graphics();
    roundedBox(g, -w / 2, 0, w, h, C.yellow, h / 2);
    c.add(g);
    t.setPosition(0, h / 2);
    c.add(t);
    return c;
  }

  private padlock(cx: number, cy: number): Phaser.GameObjects.Graphics {
    const g = this.scene.add.graphics();
    g.lineStyle(4, C.ink, 1);
    g.strokeRoundedRect(cx - 7, cy - 14, 14, 16, 6);
    g.lineStyle(2, C.grey, 1);
    g.strokeRoundedRect(cx - 7, cy - 14, 14, 16, 6);
    g.fillStyle(C.yellow, 1);
    g.fillRoundedRect(cx - 11, cy - 4, 22, 16, 4);
    g.lineStyle(OUTLINE_W - 1, C.ink, 1);
    g.strokeRoundedRect(cx - 11, cy - 4, 22, 16, 4);
    return g;
  }

  // ---------------------------------------------------------------- tower view

  private renderTower(sel: SelectedTowerVM): void {
    if (sel.hero) {
      this.renderHero(sel, sel.hero);
      return;
    }
    const c = this.midC;
    const s = this.scene;

    c.add(
      s.add.text(PAD + 2, MID_Y + 2, sel.name, {
        ...textStyle(FS_TITLE, T.white),
        wordWrap: { width: INNER_W - 56 },
      }),
    );
    // close (deselect)
    const close = makeButton(s, {
      x: PANEL.w - PAD - 46,
      y: MID_Y,
      w: 46,
      h: 46,
      fill: C.grey,
      shade: 0x5b6577,
      onClick: () => this.port.selectTower(null),
    });
    const xg = s.add.graphics();
    drawX(xg, 23, 21, 9, C.white);
    close.addAt(xg, 1);
    c.add(close);

    // P8-02: a buffed tower swaps its flavor text for the buff chips + buffed stats line
    const buffs = buffsOf(sel as BuffSelectionLike);
    if (buffs.length > 0) this.renderBuffZone(sel, buffs);
    else {
      c.add(
        s.add
          .text(PAD + 2, MID_Y + 40, sel.flavor, {
            ...textStyle(FS_BODY, T.grey, false),
            wordWrap: { width: INNER_W - 4 },
          })
          .setMaxLines(2),
      );
    }

    // Camo / Air / Ground badges, spread evenly across the panel width
    const by = MID_Y + 98;
    const badges = (
      [
        ['Camo', sel.canHitCamo],
        ['Air', sel.canHitAir],
        ['Ground', sel.canHitGround],
      ] as const
    ).map(([label, on]) => makeBadge(s, label, on, 0, by, 34));
    const gap = spreadBadgeGap(
      badges.map((b) => b.w),
      INNER_W,
    );
    let bx = PAD;
    for (const b of badges) {
      b.obj.setX(bx);
      c.add(b.obj);
      bx += b.w + gap;
    }

    // damage-type icon + name (left), pops (right)
    const ry = MID_Y + 142;
    const dmg = makeDamageTypeIcon(s, sel.damageType, 30);
    dmg.setPosition(PAD + 16, ry + 15);
    c.add(dmg);
    c.add(
      s.add
        .text(PAD + 38, ry + 15, damageTypeLabel(sel.damageType), textStyle(FS_BODY, T.white))
        .setOrigin(0, 0.5),
    );
    c.add(
      s.add
        .text(
          PANEL.w - PAD - 2,
          ry + 15,
          `Pops ${formatCount(sel.pops)}`,
          textStyle(FS_BODY, T.white),
        )
        .setOrigin(1, 0.5),
    );

    // G5 F1: row positions come from the shared pure layout (the tutorial rings use it too)
    const L = towerPanelRects(towerPanelFlags(sel), PANEL_GEO);
    this.renderTowerXp(sel, ry + 40); // P5-56
    if (L.target && sel.hasTargeting && sel.targetingModes.length > 0) {
      const next = nextTargetingMode(sel.targetingModes, sel.targeting);
      c.add(
        makeButton(s, {
          x: PAD,
          y: L.target.y,
          w: INNER_W,
          h: 48,
          label: `Target: ${TARGET_LABEL[sel.targeting]}  ▸`,
          fill: C.cyan,
          shade: C.cyanDark,
          onClick: () => this.port.setTargeting(sel.towerId, next),
        }),
      );
    }
    // P2-02 (G1 F6): economy towers with pickups or a vault
    if (sel.canCollect && L.collectY !== null) {
      c.add(
        makeButton(s, {
          x: PAD,
          y: L.collectY,
          h: 48,
          w: Math.floor((INNER_W - 8) / 2),
          label: `Collect ${formatCash(sel.collectable)}`,
          fontSize: FS_BODY - 2,
          fill: C.cyan,
          shade: C.cyanDark,
          onClick: () => {
            this.collectPopup(PANEL.x + PAD + (INNER_W - 8) / 4, L.collectY ?? 0, sel.collectable); // P7-54
            this.port.collect(sel.towerId);
          },
        }),
      );
      c.add(
        makeButton(s, {
          x: PAD + Math.ceil((INNER_W + 8) / 2),
          y: L.collectY,
          h: 48,
          w: Math.floor((INNER_W - 8) / 2),
          label: 'Collect all',
          fontSize: FS_BODY - 2,
          fill: C.yellow,
          shade: 0xc9a21c,
          textColor: T.ink,
          onClick: () => {
            this.collectPopup(
              PANEL.x + PAD + Math.ceil((INNER_W + 8) / 2) + (INNER_W - 8) / 4,
              L.collectY ?? 0,
              this.vm.collectAllTotal ?? sel.collectable,
            ); // P7-54
            this.port.collectAll();
          },
        }),
      );
    }

    // The next-upgrade cards are stacked, each full width (readable at 22 px).
    const sellY = L.sellY;
    this.renderUpgradePanel(c, sel, L.cardsTop, L.cardsBottom);

    c.add(
      makeButton(s, {
        x: PAD,
        y: sellY,
        w: INNER_W,
        h: 48,
        label: this.sellLabel(sel),
        fill: this.sellGuard.isArmed(sel.towerId, this.scene.time.now) ? C.orange : C.red,
        shade: this.sellGuard.isArmed(sel.towerId, this.scene.time.now) ? C.orangeDark : 0xa83a3a,
        fontSize: this.sellGuard.isArmed(sel.towerId, this.scene.time.now)
          ? FS_BODY - 2
          : undefined,
        onClick: () => this.sell(sel),
      }),
    );
  }

  // P8-02 begin ------------------------------------------------------ buff chips + tooltip
  /** The P8-01 map hook: pulses the source tower's outline (null clears it). */
  private setBuffHighlight(id: number | null): void {
    if (this.buffHighlight === id) return;
    this.buffHighlight = id;
    highlightSource(id);
  }

  /** The chip zone: chips, the buffed stats line and the countdown rings (live Graphics). */
  private renderBuffZone(sel: SelectedTowerVM, buffs: readonly BuffChipLike[]): void {
    const U = BUFF_UI;
    const c = this.midC;
    const s = this.scene;
    if (sel.towerId !== this.buffSelId) {
      this.buffSelId = sel.towerId;
      this.countdowns.reset();
    }
    const lines = buffedStatLines((sel as BuffSelectionLike).stats, buffs);
    const hooks = {
      over: (t: BuffTipTarget, p: Phaser.Input.Pointer): void => {
        if (p.wasTouch || this.buffTip?.pinned) return;
        this.buffTip = { key: t.key, pinned: false, towerId: sel.towerId };
        this.buffTipForce = true;
      },
      down: (): void => undefined,
      up: (t: BuffTipTarget): void => {
        const open = this.buffTip;
        this.buffTip =
          open && open.pinned && open.key === t.key
            ? null
            : { key: t.key, pinned: true, towerId: sel.towerId };
        this.buffTipForce = true;
      },
    };
    const res = renderBuffZone(
      s,
      c,
      buffs,
      lines,
      { x: PAD, innerW: INNER_W, y: MID_Y + U.chipDy, statsY: MID_Y + U.statsDy },
      hooks,
    );
    this.buffRects = res.rects.map((r) => ({ ...r, x: r.x + PANEL.x, y: r.y + c.y }));
    this.buffTimers = res.timers;
    this.buffLabels = res.labels;
    this.buffTargets.clear();
    // Targets are rebuilt from the VM for the tooltip (keys match renderBuffZone's).
    for (const b of buffs) {
      this.buffTargets.set(chipKey(b), { key: chipKey(b), chips: [b], stats: [] });
    }
    const shownKeys = new Set(res.rects.map((r) => r.key));
    const rest = buffs.filter((b) => !shownKeys.has(chipKey(b)));
    if (shownKeys.has('more'))
      this.buffTargets.set('more', { key: 'more', chips: rest, stats: [] });
    if (shownKeys.has('stats'))
      this.buffTargets.set('stats', { key: 'stats', chips: [], stats: lines });
    if (this.buffTimers.length > 0) {
      const g = s.add.graphics();
      g.setData(NO_BAKE, true);
      c.add(g);
      this.buffRingG = g;
      this.drawBuffRings(buffs);
    }
  }

  private drawBuffRings(buffs: readonly BuffChipLike[]): void {
    const g = this.buffRingG;
    if (!g || !g.active) return;
    g.clear();
    for (const t of this.buffTimers) {
      const live = buffs.find((b) => chipKey(b) === chipKey(t.chip)) ?? t.chip;
      drawCountdownRing(g, t.cx, t.cy, this.countdowns.fraction(live));
    }
  }

  private closeBuffTip(): void {
    if (!this.buffTip) return;
    this.buffTip = null;
    this.buffTipForce = true;
  }

  /** Per frame: live countdown rings, the hover poll, and any pending tooltip redraw. */
  private buffTick(vm: Readonly<UiViewModel>): void {
    const sel = vm.selected;
    const buffs = sel ? buffsOf(sel as BuffSelectionLike) : [];
    if (this.buffTimers.length > 0) this.drawBuffRings(buffs);
    const tip = this.buffTip;
    if (tip && !tip.pinned) {
      const p = this.scene.input.activePointer;
      const r = this.buffRects.find((q) => q.key === tip.key);
      const inside = !!r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
      if (p.wasTouch || !inside) this.closeBuffTip();
    }
    if (this.buffTipForce) this.renderBuffTip(vm);
    else if (this.buffTipTexts.size > 0) {
      for (const b of buffs) {
        const t = this.buffTipTexts.get(chipKey(b));
        if (t?.active && b.remainingSec !== undefined) {
          const txt = chipTooltip(b).lines[0] ?? '';
          if (t.text !== txt) t.setText(txt);
        }
      }
    }
  }

  private renderBuffTip(vm: Readonly<UiViewModel>): void {
    this.buffTipForce = false;
    this.needsBake = true;
    const c = this.buffTipC;
    c.removeAll(true);
    this.buffTipTexts.clear();
    const tip = this.buffTip;
    const sel = vm.selected;
    const target = tip ? this.buffTargets.get(tip.key) : undefined;
    this.buffTipLines = [];
    if (!tip || !sel || sel.towerId !== tip.towerId || !target || vm.result) {
      this.buffTip = null;
      this.setBuffHighlight(null);
      return;
    }
    // "+N" and the stats line highlight nothing; a chip highlights its tower / hero source.
    const chip = target.chips.length === 1 ? target.chips[0] : undefined;
    const onMap = chip && (chip.sourceKind === 'tower' || chip.sourceKind === 'hero');
    this.setBuffHighlight(onMap && chip ? chip.sourceId : null);
    const built = buildBuffTip(this.scene, target, 300, () => this.closeBuffTip());
    const rect = this.buffRects.find((q) => q.key === tip.key);
    const x = PANEL.x - 10 - 300;
    const y = Math.max(12, Math.min(rect?.y ?? MID_Y, GAME_HEIGHT - 12 - built.h));
    built.box.setPosition(x, y);
    this.buffTipTexts = built.timerText;
    this.buffTipLines = built.box.list
      .filter((o) => o.type === 'Text')
      .map((o) => (o as Phaser.GameObjects.Text).text);
    c.add(built.box);
  }
  // P8-02 end

  // P5-56 ---------------------------------------------------------- live tower XP widget
  /**
   * "Next unlock: <name>" over a thin XP bar ("140 / 300 XP") for the selected tower's type.
   * Nothing when the VM has no `xpBar` (heroes, Unlock all). Returns the next free y.
   */
  private renderTowerXp(sel: SelectedTowerVM, y: number): number {
    const xp = sel.xpBar;
    if (!xp) return y;
    const c = this.midC;
    const s = this.scene;
    const text = towerXpText(xp);
    c.add(
      s.add
        .text(PAD + 2, y - 4, text.label, {
          ...textStyle(FS_BODY - 2, xp.nextGate === null ? T.yellow : T.white, false),
          wordWrap: { width: INNER_W - 4 },
        })
        .setMaxLines(1),
    );
    const by = y + 22;
    const bh = 26;
    const bar = s.add.graphics();
    roundedBox(bar, PAD, by, INNER_W, bh, C.panelDeep, 8);
    const frac = Math.min(1, Math.max(0, xp.progress));
    if (frac > 0) {
      bar.fillStyle(C.yellow, 1);
      bar.fillRoundedRect(PAD + 3, by + 3, Math.max(10, (INNER_W - 6) * frac), bh - 6, 6);
    }
    c.add(bar);
    c.add(
      s.add
        .text(PAD + INNER_W / 2, by + bh / 2, text.bar, textStyle(FS_BODY - 4, T.white))
        .setOrigin(0.5),
    );
    return by + bh + 8;
  }
  // end P5-56
  /**
   * P5-53: the upgrade panel between `top` and `bottom` (panel-local y). It is the one swap point
   * for the upgrade UI (P6-00: 2 or 3 stacked cards via upgradePanel3.ts); it keeps `renderPath`'s
   * contract (one card per `sel.paths` slot; buying goes through `buyUpgrade` / `startHold`).
   */
  private renderUpgradePanel(
    c: Container,
    sel: SelectedTowerVM,
    top: number,
    bottom: number,
  ): void {
    // P6-00 begin: 2 or 3 stacked path cards (upgradePanel3.ts); 3 paths = compact cards
    const rects = pathCardRects(sel.paths.length, PAD, top, bottom, INNER_W, CARD_GAP);
    for (const slot of sel.paths) {
      const r = rects[slot.path];
      if (!r) continue;
      this.cardRects[slot.path] = { x: c.x + r.x, y: c.y + r.y, w: r.w, h: r.h }; // G6-fix-ui
      this.renderPath(c, sel, slot, r.x, r.y, r.w, r.h, r.compact);
    }
    // P6-00 end
  }

  // ---------------------------------------------------------------- hero panel (P3-33)

  /**
   * The selection panel of a hero: title, level badge + XP bar, what the next level gives,
   * Buy XP, the hero's abilities and Sell. (Heroes have no upgrade paths.)
   */
  private renderHero(sel: SelectedTowerVM, hero: HeroPanelVM): void {
    const c = this.midC;
    const s = this.scene;
    const title = s.add.text(PAD + 2, MID_Y + 2, sel.name, {
      ...textStyle(FS_TITLE, T.white),
      wordWrap: { width: INNER_W - 56 },
    });
    c.add(title);
    const dy = title.height > 40 ? 34 : 0; // a two-line name pushes everything below it down
    const close = makeButton(s, {
      x: PANEL.w - PAD - 46,
      y: MID_Y,
      w: 46,
      h: 46,
      fill: C.grey,
      shade: 0x5b6577,
      onClick: () => this.port.selectTower(null),
    });
    const xg = s.add.graphics();
    drawX(xg, 23, 21, 9, C.white);
    close.addAt(xg, 1);
    c.add(close);
    c.add(
      s.add
        .text(PAD + 2, MID_Y + 40 + dy, sel.flavor, {
          ...textStyle(FS_BODY, T.grey, false),
          wordWrap: { width: INNER_W - 4 },
        })
        .setMaxLines(2),
    );

    // level badge (art: badge-level, blank centre) + "Level n / max" + XP bar
    const ry = MID_Y + 100 + dy;
    const badge = s.add.container(PAD + 34, ry + 34);
    if (s.textures.exists('badge-level')) {
      const img = s.add.image(0, 0, 'badge-level');
      img.setScale(68 / Math.max(img.width, img.height));
      badge.add(img);
    } else {
      const bg = s.add.graphics();
      bg.fillStyle(C.yellow, 1);
      bg.fillCircle(0, 0, 33);
      bg.lineStyle(OUTLINE_W, C.ink, 1);
      bg.strokeCircle(0, 0, 33);
      badge.add(bg);
    }
    badge.add(s.add.text(0, 1, String(hero.level), textStyle(FS_BIG, T.white)).setOrigin(0.5));
    c.add(badge);
    c.add(
      s.add
        .text(
          PAD + 80,
          ry + 2,
          `Level ${hero.level} / ${hero.maxLevel}`,
          textStyle(FS_BODY, T.white),
        )
        .setOrigin(0, 0),
    );
    const bx = PAD + 80;
    const by = ry + 34;
    const bw = INNER_W - 80;
    const bh = 34;
    const bar = s.add.graphics();
    roundedBox(bar, bx, by, bw, bh, C.panelDeep, 10);
    const frac = Math.min(1, Math.max(0, hero.progress));
    if (frac > 0) {
      bar.fillStyle(C.cyan, 1);
      bar.fillRoundedRect(bx + 3, by + 3, Math.max(12, (bw - 6) * frac), bh - 6, 7);
    }
    c.add(bar);
    c.add(
      s.add
        .text(bx + bw / 2, by + bh / 2, heroXpText(hero), textStyle(FS_BODY - 2, T.white))
        .setOrigin(0.5),
    );

    // what the next level gives
    let y = ry + 84;
    // Hotfix 1.0.1 (F1): heroes show their pops like towers, on their own row under the XP bar.
    c.add(
      s.add
        .text(PAD + 4, y, `Pops ${formatCount(sel.pops)}`, textStyle(FS_BODY, T.white))
        .setOrigin(0, 0),
    );
    y += FS_BODY + 12;
    const next = hero.nextLevelDescription;
    const nextText = s.add.text(PAD + 4, y, next ?? 'Max level reached', {
      ...textStyle(FS_BODY, next ? T.white : T.yellow, false),
      wordWrap: { width: INNER_W - 8 },
    });
    nextText.setMaxLines(3);
    c.add(nextText);
    y += Math.max(nextText.height, FS_BODY) + 10;

    // Buy XP
    if (hero.buyXpCost !== null) {
      c.add(
        makeButton(s, {
          x: PAD,
          y,
          w: INNER_W,
          h: 56,
          label: `Buy XP  ${formatCash(hero.buyXpCost)}`,
          fill: C.green,
          shade: C.greenDark,
          textColor: hero.buyXpAffordable ? T.white : T.grey,
          dim: !hero.buyXpAffordable,
          onClick: () => this.port.buyHeroXp(sel.towerId),
        }),
      );
      y += 66;
    }

    // abilities of this hero (the overlay row has the same buttons)
    const abilities = this.vm.abilities.filter((a) => a.towerId === sel.towerId);
    const sellY = MID_BOTTOM - 48;
    for (const a of abilities) {
      if (y + 56 > sellY - 4) break;
      const row = s.add.container(PAD, y);
      const g = s.add.graphics();
      roundedBox(g, 0, 0, INNER_W, 56, C.panelFill, 12);
      row.add(g);
      const icon = makeIcon(s, a.iconKey, 40, !a.ready);
      icon.setPosition(32, 28);
      row.add(icon);
      row.add(
        s.add
          .text(60, 28, a.name, {
            ...textStyle(FS_BODY, T.white),
            wordWrap: { width: INNER_W - 60 - 96 },
          })
          .setOrigin(0, 0.5)
          .setMaxLines(1),
      );
      row.add(
        s.add
          .text(
            INNER_W - 12,
            28,
            a.ready ? 'Ready' : `${Math.floor(a.readiness * 100)}%`,
            textStyle(FS_BODY, a.ready ? T.green : T.grey),
          )
          .setOrigin(1, 0.5),
      );
      const hit = s.add.zone(INNER_W / 2, 28, INNER_W, 56);
      hit.setInteractive({ useHandCursor: true });
      hit.on('pointerup', () =>
        a.needsPoint
          ? this.port.beginAbilityTarget(a.towerId, a.abilityId)
          : this.port.useAbility(a.towerId, a.abilityId),
      );
      row.add(hit);
      c.add(row);
      y += 64;
    }

    if (sel.hasTargeting && sel.targetingModes.length > 0) {
      // heroes with a targeting mode (damage heroes) keep the same toggle as towers
      const nextMode = nextTargetingMode(sel.targetingModes, sel.targeting);
      if (y + 48 <= sellY - 4) {
        c.add(
          makeButton(s, {
            x: PAD,
            y,
            w: INNER_W,
            h: 48,
            label: `Target: ${TARGET_LABEL[sel.targeting]}  ▸`,
            fill: C.cyan,
            shade: C.cyanDark,
            onClick: () => this.port.setTargeting(sel.towerId, nextMode),
          }),
        );
      }
    }

    if (hero.canSell) {
      c.add(
        makeButton(s, {
          x: PAD,
          y: sellY,
          w: INNER_W,
          h: 48,
          label: this.sellLabel(sel),
          fill: this.sellGuard.isArmed(sel.towerId, this.scene.time.now) ? C.orange : C.red,
          shade: this.sellGuard.isArmed(sel.towerId, this.scene.time.now) ? C.orangeDark : 0xa83a3a,
          fontSize: this.sellGuard.isArmed(sel.towerId, this.scene.time.now)
            ? FS_BODY - 2
            : undefined,
          onClick: () => this.sell(sel),
        }),
      );
    }
  }

  /**
   * One upgrade path card (full width): top row = 4 tier pips + the buy button (or lock reason),
   * then the upgrade name, a flexing description and one line per stat delta.
   */
  private renderPath(
    c: Container,
    sel: SelectedTowerVM,
    slot: UpgradeSlotVM,
    x: number,
    y: number,
    w: number,
    h: number,
    compact = false, // P6-00
  ): void {
    // P7-54 begin: a crosspath-locked card is greyed as a whole, with a "PATH LOCKED" bar on top
    const startIdx = c.length;
    this.renderPathBody(c, sel, slot, x, y, w, h, compact);
    const bar = pathBarText(slot);
    if (bar !== null) {
      for (let i = startIdx; i < c.length; i++)
        (
          c.list[i] as Phaser.GameObjects.Components.Alpha & Phaser.GameObjects.GameObject
        ).setAlpha?.(0.5);
      this.drawPathLockedBar(c, bar, x, y, w, h);
    }
    // P7-54 end
  }

  /** P7-54: lock icon (body + shackle) centred on (cx, cy), `size` px tall. */
  private drawLockIcon(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    size: number,
    col: number,
  ): void {
    const bw = size * 0.8;
    const bh = size * 0.55;
    const top = cy - size / 2 + size * 0.45;
    g.lineStyle(Math.max(2, size * 0.14), col, 1);
    g.beginPath();
    g.arc(cx, top + 1, bw * 0.3, Math.PI, 0, false);
    g.strokePath();
    g.fillStyle(col, 1);
    g.fillRoundedRect(cx - bw / 2, top, bw, bh, 3);
    g.lineStyle(2, C.ink, 1);
    g.strokeRoundedRect(cx - bw / 2, top, bw, bh, 3);
    g.fillStyle(C.ink, 1);
    g.fillCircle(cx, top + bh * 0.45, Math.max(1.5, size * 0.07));
  }

  /** P7-54: the "PATH LOCKED" / "CAPPED AT T2" bar across the lower part of a greyed card. */
  private drawPathLockedBar(
    c: Container,
    text: string,
    x: number,
    y: number,
    w: number,
    h: number,
  ): void {
    const s = this.scene;
    const by = y + 8 + CARD_TOP_H + 2;
    const barH = Math.max(28, y + h - 8 - by);
    const g = s.add.graphics();
    g.fillStyle(0x2a1620, 1);
    g.fillRoundedRect(x + 8, by, w - 16, barH, 8);
    g.lineStyle(2, C.red, 0.9);
    g.strokeRoundedRect(x + 8, by, w - 16, barH, 8);
    this.drawLockIcon(g, x + 28, by + barH / 2, 20, C.orange);
    c.add(g);
    c.add(
      s.add.text(x + 46, by + barH / 2, text, textStyle(FS_BODY - 3, T.orange)).setOrigin(0, 0.5),
    );
  }

  /** P7-54: one tier pip: an owned chip, the open next tier, or a locked / XP-locked socket. */
  private drawPip(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    size: number,
    state: PipState,
    accent: number,
  ): void {
    const r = 4;
    const x0 = cx - size / 2;
    const y0 = cy - size / 2;
    if (state === 'owned') {
      g.fillStyle(accent, 1);
      g.fillRoundedRect(x0, y0, size, size, r);
      g.fillStyle(C.white, 0.45);
      g.fillRoundedRect(x0 + 2, y0 + 2, size - 4, size * 0.34, 2);
      g.lineStyle(OUTLINE_W - 1, C.ink, 1);
      g.strokeRoundedRect(x0, y0, size, size, r);
      return;
    }
    const closed = state === 'closed';
    g.fillStyle(closed ? 0x1a2233 : C.panelDeep, 1);
    g.fillRoundedRect(x0, y0, size, size, r);
    if (state === 'next') {
      g.lineStyle(3, accent, 1);
      g.strokeRoundedRect(x0 - 1, y0 - 1, size + 2, size + 2, r + 1);
      g.fillStyle(accent, 0.45);
      g.fillRoundedRect(x0 + 4, y0 + 4, size - 8, size - 8, 2);
    } else if (state === 'xp') {
      g.lineStyle(2, C.yellow, 1);
      g.strokeRoundedRect(x0, y0, size, size, r);
      this.drawLockIcon(g, cx, cy, size - 3, C.yellow);
    } else {
      g.lineStyle(2, closed ? 0x3a4458 : 0x55627a, 1);
      g.strokeRoundedRect(x0, y0, size, size, r);
    }
  }

  /** P7-54: the art chip of a card: the tier's base + head (+ mods), turned to face up. */
  private drawTierArt(
    c: Container,
    sel: SelectedTowerVM,
    slot: UpgradeSlotVM,
    x: number,
    y: number,
    accent: number,
    maxed: boolean,
  ): void {
    const s = this.scene;
    const tier = maxed ? slot.owned : (slot.next?.tier ?? slot.owned + 1);
    const g = s.add.graphics();
    g.fillStyle(mixColor(accent, C.panelDeep, 0.8), 1);
    g.fillRoundedRect(x, y, CARD_ART, CARD_ART, 9);
    g.fillStyle(C.white, 0.1);
    g.fillRoundedRect(x + 3, y + 3, CARD_ART - 6, CARD_ART * 0.32, 6);
    g.lineStyle(OUTLINE_W, maxed ? C.yellow : C.ink, 1);
    g.strokeRoundedRect(x, y, CARD_ART, CARD_ART, 9);
    c.add(g);
    if (tier < 1) return;
    const art = nextTierArt(sel.defId, slot.path, tier, (k) => s.textures.exists(k));
    if (!art) return;
    const size = CARD_ART + 6;
    const cx = x + CARD_ART / 2;
    const cy = y + CARD_ART / 2;
    const keys = [art.base, art.head, ...art.mods];
    keys.forEach((k, i) => {
      const img = s.add.image(cx, cy, k).setDisplaySize(size, size);
      if (i > 0) img.setRotation(-Math.PI / 2);
      c.add(img);
    });
  }

  private renderPathBody(
    c: Container,
    sel: SelectedTowerVM,
    slot: UpgradeSlotVM,
    x: number,
    y: number,
    w: number,
    h: number,
    compact = false,
  ): void {
    const s = this.scene;
    // P6-00 / P7-54: per-path accent, art chip + 4 or 5 pips with lock states
    const accent = PATH_ACCENTS[slot.path] ?? C.cyan;
    const greyed = cardGreyed(slot);
    const g = s.add.graphics();
    glassPlate(g, x, y, w, h, greyed ? 0x1b2434 : C.panelFill, 12, greyed ? 0x55627a : accent);
    g.fillStyle(greyed ? C.grey : accent, 1); // the coloured path stripe
    g.fillRoundedRect(x + 3, y + 12, CARD_STRIPE_W, h - 24, 3);
    const topH = CARD_TOP_H;
    const top = topRowLayout(w, slotPipCount(slot));
    const states = tierPipStates(slot);
    states.forEach((st, i) => {
      this.drawPip(g, x + (top.pipXs[i] ?? 20), y + 8 + topH / 2, top.pipSize, st, accent);
    });
    c.add(g);
    this.drawTierArt(c, sel, slot, x + top.art, y + 8, accent, slot.next === null);
    // P6-00 / P7-54 end
    // G6-fix-ui begin: the card BODY opens the detail (tap / click pins it, mouse hover peeks).
    // Added before the buy button, so the button (on top) keeps press = buy, hold = repeat.
    const body = s.add.zone(x + w / 2, y + h / 2, w, h).setName(`path-card-${slot.path}`);
    body.setInteractive({ useHandCursor: true });
    // G6-D: the rules (no peek from touch, a release only pins the press it ends) are in
    // detailGesture.ts.
    body.on('pointerover', (p: Phaser.Input.Pointer) => {
      if (this.gesture.over(p, sel.towerId, slot.path, this.scene.time.now))
        this.detailForce = true;
    });
    body.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.gesture.down(p, sel.towerId, slot.path);
    });
    body.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (this.gesture.up(p, sel.towerId, slot.path)) this.detailForce = true;
    });
    c.add(body);
    // G6-fix-ui end

    const next = slot.next;
    if (!next) {
      // G6-fix-ui: MAXED names the owned top tier (top row, yellow) + a one-line summary
      const ig = s.add.graphics();
      this.drawInfoGlyph(ig, x + w - 22, y + 8 + topH + 4 + (FS_BODY + 4) / 2);
      c.add(ig);
      const pipsEnd = x + (top.pipXs[top.pipXs.length - 1] ?? 20) + top.pipSize / 2 + 8;
      c.add(
        s.add
          .text(x + w - 12, y + 8 + topH / 2, cardTitle(slot), {
            ...textStyle(FS_BODY - 2, T.yellow),
            align: 'right',
            wordWrap: { width: x + w - 12 - pipsEnd },
          })
          .setOrigin(1, 0.5)
          .setMaxLines(2),
      );
      const sumW = w - 20 - 34;
      // yellow name + full pips say MAXED on the card; the detail spells it out
      const sum = s.add.text(x + 10, y + 8 + topH + 6, '', textStyle(FS_BODY - 4, T.grey, false));
      const full = firstSentence(slot.current?.description ?? '');
      sum.setText(
        ellipsize(full, (t) => {
          sum.setText(t);
          return sum.width <= sumW;
        }),
      );
      if (full && y + 8 + topH + 6 + sum.height <= y + h - 2) c.add(sum);
      else sum.destroy();
      return;
    }
    const inner = w - 20;
    const reason = pathLockText(slot); // P6-00: closed vs capped
    const btnW = top.btnW;
    const btnX = x + top.btnX;
    const btnY = y + 8;

    if (reason !== null) {
      const b = s.add.graphics();
      roundedBox(b, btnX, btnY, btnW, topH, C.panelDeep, 10);
      if (greyed) {
        // P7-54: the "PATH LOCKED" bar says why; the button slot just shows a lock
        this.drawLockIcon(b, btnX + btnW / 2, btnY + topH / 2, 26, C.grey);
        c.add(b);
      } else {
        c.add(b);
        c.add(
          s.add
            .text(btnX + btnW / 2, btnY + topH / 2, reason, {
              ...textStyle(FS_BODY - 3, T.orange),
              align: 'center',
              wordWrap: { width: btnW - 8 },
            })
            .setOrigin(0.5)
            .setMaxLines(2),
        );
      }
      // still clickable so the adapter can answer with a toast
      const hit = s.add.zone(btnX + btnW / 2, btnY + topH / 2, btnW, topH);
      hit.setInteractive();
      hit.on('pointerup', () => this.port.upgrade(sel.towerId, slot.path));
      c.add(hit);
    } else {
      c.add(
        makeButton(s, {
          x: btnX,
          y: btnY,
          w: btnW,
          h: topH,
          label: formatCash(next.cost),
          fill: C.green,
          shade: C.greenDark,
          textColor: next.affordable ? T.white : T.grey,
          dim: !next.affordable,
          onPress: () => this.startHold(sel, slot.path),
          onClick: () => this.buyUpgrade(sel, slot.path),
        }),
      );
    }

    let cy = y + 8 + topH + 4;
    // G6-fix-ui: capped cards name the owned tier; the "i" glyph marks the tappable body
    const ig = s.add.graphics();
    this.drawInfoGlyph(ig, x + w - 22, cy + (FS_BODY + 4) / 2);
    c.add(ig);
    const name = s.add.text(x + 10, cy, cardTitle(slot), {
      ...textStyle(FS_BODY, T.white),
      wordWrap: { width: inner - 34 },
    });
    name.setMaxLines(pathNameLines(h, compact)); // P6-00 / G5 F6
    c.add(name);
    cy += name.height + 2;

    // Delta rows (label left, "from → to" right) are laid out from the bottom; the description
    // flexes into the space between.
    const rowH = FS_BODY + 4;
    const fit = pathCardContent(slot, { h, compact }, rowH); // P6-00
    const shown = next.deltas.slice(0, fit.maxDeltas);
    const deltaH = shown.length * rowH;
    const bottomY = y + h - 8;
    let dy = bottomY - deltaH;
    for (const d of shown) {
      const val = s.add
        .text(x + w - 10, dy, formatDelta(d), textStyle(FS_BODY, TONE_COLORS[deltaTone(d)]))
        .setOrigin(1, 0);
      const label = s.add.text(x + 10, dy, d.label, {
        ...textStyle(FS_BODY, T.grey, false),
        wordWrap: { width: Math.max(60, inner - val.width - 8) },
      });
      label.setMaxLines(1);
      c.add([label, val]);
      dy += rowH;
    }
    if (!fit.showDescription) return; // P6-00: compact 3-path cards
    const descRoom = bottomY - deltaH - 4 - cy;
    const lineH = FS_BODY - 2;
    const desc = s.add.text(x + 10, cy, next.description, {
      ...textStyle(FS_BODY, T.white, false),
      wordWrap: { width: inner },
    });
    desc.setMaxLines(Math.max(1, Math.floor(descRoom / lineH)));
    c.add(desc);
  }

  // ---------------------------------------------------------------- G6-fix-ui: upgrade detail

  /** Small "i" badge marking a card body that opens the detail (visual only). */
  private drawInfoGlyph(g: Phaser.GameObjects.Graphics, cx: number, cy: number): void {
    g.fillStyle(C.panelDeep, 1);
    g.fillCircle(cx, cy, 11);
    g.lineStyle(2, C.cyan, 1);
    g.strokeCircle(cx, cy, 11);
    g.fillStyle(C.cyan, 1);
    g.fillCircle(cx, cy - 5, 2);
    g.fillRect(cx - 1.5, cy - 1, 3, 8);
  }

  private closeDetail(): void {
    if (this.gesture.close()) this.detailForce = true;
  }

  /**
   * Per frame: a hover (unpinned) detail closes once the mouse leaves its card or a touch takes
   * over (DetailGesture.tick); then any pending redraw.
   */
  private detailTick(vm: Readonly<UiViewModel>): void {
    if (this.gesture.tick(this.scene.input.activePointer, this.cardRects)) this.detailForce = true;
    if (this.detailForce) this.renderUpgradeDetail(vm);
  }

  /**
   * The detail popover of the open path (see upgradeDetail.ts): left of the side panel, aligned
   * with its card. Rebuilt with the tower panel (so locks / affordability stay current) and when
   * the detail opens, closes or switches path.
   */
  private renderUpgradeDetail(vm: Readonly<UiViewModel>): void {
    this.detailForce = false;
    this.needsBake = true;
    const c = this.detailC;
    c.removeAll(true);
    const d = this.gesture.open;
    const sel = vm.selected;
    if (!d) return;
    const slot = sel && !sel.hero && sel.towerId === d.towerId ? sel.paths[d.path] : undefined;
    if (!sel || !slot || vm.result) {
      this.gesture.close();
      return;
    }
    const m = upgradeDetailModel(sel, slot);
    const s = this.scene;
    const W = DETAIL.w;
    const P = DETAIL.pad;
    const inner = W - P * 2;
    const accent = PATH_ACCENTS[slot.path] ?? C.cyan;
    const accentText = `#${accent.toString(16).padStart(6, '0')}`;
    const box = s.add.container(0, 0).setName('upgrade-detail');
    const items: Phaser.GameObjects.GameObject[] = [];
    const add = <O extends Phaser.GameObjects.GameObject>(o: O): O => {
      items.push(o);
      return o;
    };
    const wrapText = (
      x: number,
      y: number,
      text: string,
      size: number,
      color: string,
      bold = true,
      width = inner,
    ): Phaser.GameObjects.Text =>
      add(s.add.text(x, y, text, { ...textStyle(size, color, bold), wordWrap: { width } }));
    const toneColor = (t: DetailLineTone): string =>
      t === 'ok' ? T.green : t === 'warn' ? T.orange : T.grey;

    let y = P - 4;
    const header = wrapText(
      P,
      y,
      m.header,
      FS_BODY - 2,
      accentText,
      true,
      inner - DETAIL.close - 8,
    );
    y = Math.max(y + header.height, 8 + DETAIL.close) + 2;
    const title = wrapText(P, y, m.title, FS_TITLE, m.status === 'maxed' ? T.yellow : T.white);
    y += title.height + 2;
    if (m.cost !== null) {
      const cost = wrapText(
        P,
        y,
        `${formatCash(m.cost)}${m.status === 'locked' ? '  (locked)' : ''}`,
        FS_BODY,
        m.affordable && m.status === 'buy' ? T.green : T.grey,
      );
      y += cost.height + 4;
    }
    if (m.description) {
      const desc = wrapText(P, y, m.description, FS_BODY, T.white, false);
      y += desc.height + 8;
    }
    for (const line of m.gains) {
      const t = wrapText(P, y, line, FS_BODY, T.cyan);
      y += t.height + 2;
    }
    const rowH = FS_BODY + 6;
    for (const dl of m.deltas) {
      const val = add(
        s.add
          .text(W - P, y, formatDelta(dl), textStyle(FS_BODY, TONE_COLORS[deltaTone(dl)]))
          .setOrigin(1, 0),
      );
      wrapText(
        P,
        y,
        dl.label,
        FS_BODY,
        T.grey,
        false,
        Math.max(80, inner - val.width - 8),
      ).setMaxLines(1);
      y += rowH;
    }
    if (m.deltas.length > 0 || m.gains.length > 0) y += 4;
    for (const n of m.notes) {
      const t = wrapText(P, y, n.text, FS_BODY, toneColor(n.tone));
      y += t.height + 2;
    }
    if (m.owned) {
      y += 6;
      const ot = wrapText(P, y, m.owned.title, FS_BODY - 2, T.grey);
      y += ot.height;
      const od = wrapText(P, y, m.owned.description, FS_BODY - 4, T.grey, false).setMaxLines(3);
      y += od.height;
    }
    const h = y + P;

    const bg = s.add.graphics();
    roundedBox(bg, 0, 0, W, h, C.panelFill, 14, C.ink);
    bg.lineStyle(3, accent, 1);
    bg.strokeRoundedRect(4, 4, W - 8, h - 8, 11);
    // Swallows taps on the popover, so they never reach the map (placement / deselect).
    const block = s.add.zone(W / 2, h / 2, W, h).setInteractive();
    box.add([bg, block, ...items]);
    const close = makeButton(s, {
      x: W - 8 - DETAIL.close,
      y: 8,
      w: DETAIL.close,
      h: DETAIL.close,
      fill: C.grey,
      shade: 0x5b6577,
      onClick: () => this.closeDetail(),
    });
    const xg = s.add.graphics();
    drawX(xg, DETAIL.close / 2, DETAIL.close / 2 - 2, 8, C.white);
    close.addAt(xg, 1);
    close.setName('upgrade-detail-close');
    box.add(close);
    const cardY = this.cardRects[d.path]?.y ?? MID_Y;
    const pos = detailPlacement(PANEL.x, cardY, h, GAME_HEIGHT);
    box.setPosition(pos.x, pos.y);
    c.add(box);
  }

  // ---------------------------------------------------------------- bottom bar

  private renderBottom(vm: Readonly<UiViewModel>): void {
    const c = this.bottomC;
    c.removeAll(true);
    const s = this.scene;
    const over = vm.phase === 'won' || vm.phase === 'lost';
    const build = vm.phase === 'build';
    const label = build ? '▶  START' : `${speedGlyph(vm.speed)}  ${vm.speed}×`;
    c.add(
      makeButton(s, {
        x: PAD,
        y: BOTTOM_Y + 2,
        w: INNER_W,
        h: 72,
        label,
        fontSize: FS_BIG,
        fill: build ? C.green : C.orange,
        shade: build ? C.greenDark : C.orangeDark,
        dim: over,
        onClick: () => this.pressStart(vm),
      }),
    );
    // auto-start toggle row
    const ty = BOTTOM_Y + 80;
    const g = s.add.graphics();
    c.add(g);
    c.add(
      s.add.text(PAD + 4, ty + 22, 'Auto-start', textStyle(FS_BODY, T.white)).setOrigin(0, 0.5),
    );
    const sw = { x: PANEL.w - PAD - 64, y: ty + 8, w: 60, h: 32 };
    roundedBox(g, sw.x, sw.y, sw.w, sw.h, vm.autoStart ? C.green : C.panelDeep, 16);
    g.fillStyle(C.white, 1);
    g.fillCircle(vm.autoStart ? sw.x + sw.w - 16 : sw.x + 16, sw.y + 16, 11);
    g.lineStyle(2, C.ink, 1);
    g.strokeCircle(vm.autoStart ? sw.x + sw.w - 16 : sw.x + 16, sw.y + 16, 11);
    const hit = s.add.zone(PANEL.w / 2, ty + 22, INNER_W, 44);
    hit.setInteractive({ useHandCursor: true });
    hit.on('pointerup', () => this.port.setAutoStart(!vm.autoStart));
    c.add(hit);
  }

  // ---------------------------------------------------------------- play-area overlays

  /**
   * P7-20 ability tray (was the P5-53 bar): a slim plate docked bottom-left, one rounded slot per
   * ability type (several towers with the same ability stack into one slot with a ready-count
   * badge; a tap fires the first ready one). Each slot shows the ability's icon on its owner's
   * STYLE-v2 accent. Ready slots pulse (`pulseG`, alpha only; static under Reduce motion); cooling
   * slots show a radial sweep (`ringG`, redrawn on VM changes). More types than slots: the last
   * slot is a pager. Static parts are baked; geometry comes from `trayLayout` (placement rejects
   * the same plate via cornerLayout / hudRectsOnMap).
   */
  private renderAbilities(vm: Readonly<UiViewModel>): void {
    this.trayForce = false;
    const c = this.abilitiesC;
    c.removeAll(true);
    this.needsBake = true;
    this.ringG = null;
    this.pulseG = null;
    const s = this.scene;
    const all = groupAbilities(vm.abilities).slice(0, abilityBarCapacity());
    const l = trayLayout(all.length, this.trayPage);
    this.trayPage = l.page;
    if (!l.tray) return;
    const groups = all.slice(l.first, l.first + l.slots.length);
    const size = ABILITY_TRAY.slot;
    // plate: deep glass with an ink outline and a soft top highlight
    const plate = s.add.graphics();
    const p = l.tray;
    plate.fillStyle(C.ink, 0.35);
    plate.fillRoundedRect(p.x + 2, p.y + 4, p.w, p.h, 18); // drop shadow
    plate.fillStyle(C.panelDeep, 0.88);
    plate.fillRoundedRect(p.x, p.y, p.w, p.h, 18);
    plate.lineStyle(OUTLINE_W, C.ink, 1);
    plate.strokeRoundedRect(p.x, p.y, p.w, p.h, 18);
    plate.lineStyle(2, C.panelFill, 1);
    plate.strokeRoundedRect(p.x + 3, p.y + 3, p.w - 6, p.h - 6, 15);
    groups.forEach((a, i) => {
      const r = l.slots[i]!;
      const accent = abilityAccent(a.abilityId);
      plate.fillStyle(mixColor(accent, C.panelDeep, a.ready ? 0.45 : 0.72), 1);
      plate.fillRoundedRect(r.x, r.y, size, size, 12);
      plate.fillStyle(C.white, a.ready ? 0.18 : 0.08);
      plate.fillRoundedRect(r.x + 4, r.y + 4, size - 8, size * 0.3, 8);
      plate.lineStyle(OUTLINE_W, C.ink, 1);
      plate.strokeRoundedRect(r.x, r.y, size, size, 12);
      if (a.ready) {
        plate.lineStyle(3, accent, 1);
        plate.strokeRoundedRect(r.x + 3, r.y + 3, size - 6, size - 6, 10);
      }
    });
    c.add(plate);
    // ready glow (live: only its alpha changes per frame)
    const pulse = s.add.graphics();
    pulse.setData(NO_BAKE, true);
    groups.forEach((a, i) => {
      if (!a.ready) return;
      const r = l.slots[i]!;
      const accent = abilityAccent(a.abilityId);
      pulse.lineStyle(6, accent, 0.55);
      pulse.strokeRoundedRect(r.x - 3, r.y - 3, size + 6, size + 6, 15);
      pulse.lineStyle(3, C.white, 0.5);
      pulse.strokeRoundedRect(r.x - 1, r.y - 1, size + 2, size + 2, 13);
    });
    pulse.setAlpha(trayPulseAlpha(this.scene.time.now, motionPrefs().reduce));
    c.add(pulse);
    this.pulseG = pulse;
    const rings = s.add.graphics();
    rings.setData(NO_BAKE, true);
    c.add(rings);
    this.ringG = rings;
    this.drawAbilityRings(all);
    groups.forEach((a, i) => {
      const r = l.slots[i]!;
      const cx = r.x + size / 2;
      const cy = r.y + size / 2;
      const icon = makeIcon(s, a.iconKey, ABILITY_TRAY.icon, !a.ready);
      icon.setPosition(cx, cy);
      c.add(icon);
      if (a.needsPoint) {
        c.add(
          s.add.text(r.x + size - 9, r.y + 7, '+', textStyle(FS_BODY - 4, T.yellow)).setOrigin(0.5),
        );
      }
      if (a.total > 1) {
        // stack badge: how many of the stacked towers are ready (grey when none)
        const bx = r.x + size - 6;
        const by = r.y + size - 6;
        const bg = s.add.graphics();
        bg.fillStyle(a.readyCount > 0 ? C.green : C.panelDeep, 1);
        bg.fillCircle(bx, by, 12);
        bg.lineStyle(OUTLINE_W - 1, C.ink, 1);
        bg.strokeCircle(bx, by, 12);
        c.add(bg);
        c.add(
          s.add.text(bx, by, String(a.readyCount), textStyle(FS_BODY - 6, T.white)).setOrigin(0.5),
        );
      }
      const hk = abilityHotkey(l.first + i); // G7 F7: the key of the type, not the slot
      if (!this.opts.touch && hk) {
        c.add(
          s.add
            .text(r.x + 9, r.y + 2, hk.toUpperCase(), textStyle(FS_BODY - 8, T.grey))
            .setOrigin(0.5, 0),
        );
      }
      // P4-02: a Zone never renders (an alpha-0.001 shape still costs a draw every frame).
      const hit = s.add.zone(cx, cy, size, size);
      hit.setName(`ability-${a.abilityId}`);
      hit.setInteractive({ useHandCursor: true });
      hit.on('pointerup', () => this.useAbility(a));
      c.add(hit);
    });
    if (l.pager) this.renderTrayPager(c, l.pager, l.page, l.pages, all.length);
  }

  /** P7-20: the tray's pager slot (last slot): next page, with "page/pages". */
  private renderTrayPager(
    c: Container,
    r: { x: number; y: number; w: number; h: number },
    page: number,
    pages: number,
    groups: number,
  ): void {
    const s = this.scene;
    const g = s.add.graphics();
    g.fillStyle(C.panelFill, 1);
    g.fillRoundedRect(r.x, r.y, r.w, r.h, 12);
    g.lineStyle(OUTLINE_W, C.ink, 1);
    g.strokeRoundedRect(r.x, r.y, r.w, r.h, 12);
    g.lineStyle(2, C.cyan, 1);
    g.strokeRoundedRect(r.x + 3, r.y + 3, r.w - 6, r.h - 6, 10);
    c.add(g);
    c.add(s.add.text(r.x + r.w / 2, r.y + 20, '▶', textStyle(FS_BODY - 2, T.cyan)).setOrigin(0.5));
    c.add(
      s.add
        .text(
          r.x + r.w / 2,
          r.y + r.h - 14,
          `${page + 1}/${pages}`,
          textStyle(FS_BODY - 8, T.white),
        )
        .setOrigin(0.5),
    );
    // G7 F7: no pager hotkey (Q..Y are bound to ability types)
    const hit = s.add.zone(r.x + r.w / 2, r.y + r.h / 2, r.w, r.h);
    hit.setName('ability-pager');
    hit.setInteractive({ useHandCursor: true });
    hit.on('pointerup', () => this.turnTrayPage(groups));
    c.add(hit);
  }

  /** P7-20: next tray page (wraps); redrawn in `update`, never inside the input callback. */
  private turnTrayPage(groups: number): void {
    const l = trayLayout(groups, this.trayPage);
    if (l.pages <= 1) return;
    this.trayPage = (l.page + 1) % l.pages;
    this.trayForce = true;
  }

  /**
   * P7-20: radial cooldown sweeps of the visible tray slots into the live `ringG`: a dark pie over
   * the part still cooling (clockwise from 12 o'clock) and an accent rim arc for the part done.
   * `groups` is the FULL group list; only the current page's slots are drawn.
   */
  private drawAbilityRings(groups: readonly AbilityGroup[]): void {
    const g = this.ringG;
    if (!g || !g.active) return;
    this.ringVersion = this.vm.version;
    g.clear();
    const l = trayLayout(groups.length, this.trayPage);
    const size = ABILITY_TRAY.slot;
    const rad = size / 2 - 4;
    const top = -Math.PI / 2;
    for (let i = 0; i < l.slots.length; i++) {
      const a = groups[l.first + i];
      if (!a || a.ready) continue;
      const r = l.slots[i]!;
      const cx = r.x + size / 2;
      const cy = r.y + size / 2;
      const done = Math.min(1, Math.max(0, a.readiness));
      const end = top + Math.PI * 2 * done;
      g.fillStyle(C.ink, 0.5);
      g.slice(cx, cy, rad, end, top + Math.PI * 2, false);
      g.fillPath();
      if (done > 0.001) {
        g.lineStyle(4, abilityAccent(a.abilityId), 1);
        g.beginPath();
        g.arc(cx, cy, rad, top, end, false);
        g.strokePath();
      }
    }
  }

  /**
   * P7-20: per-frame animation with no allocation unless a shown number changes: the ready pulse
   * alpha and the ticking cash / lives (with the leak flash).
   */
  private animTick(): void {
    const now = this.scene.time.now;
    const reduce = motionPrefs().reduce;
    const pg = this.pulseG;
    if (pg && pg.active) pg.setAlpha(trayPulseAlpha(now, reduce));
    const t = this.topTexts;
    if (!t || !t.cash.active) return;
    const cash = this.cashCounter.value(now);
    if (cash !== this.shownCash) {
      this.shownCash = cash;
      t.cash.setText(formatCash(cash));
    }
    const lives = this.livesCounter.value(now);
    if (lives !== this.shownLives) {
      this.shownLives = lives;
      t.lives.setText(`♥ ${formatCount(lives)}`);
    }
    const f = this.livesFlashG;
    if (f && f.active) {
      const alpha = this.livesCounter.flash(now);
      if (f.alpha !== alpha) f.setAlpha(alpha);
    }
  }

  // ---------------------------------------------------------------- Support Drops (P3-33)

  /** Bottom-left, above the abilities row: one button per drop the player brought. */
  private renderDrops(vm: Readonly<UiViewModel>): void {
    const c = this.dropsC;
    c.removeAll(true);
    const s = this.scene;
    const drops = vm.supportDrops ?? [];
    const size = DROP_SIZE;
    // G6-fix-ui: above the abilities bar AND the Collect all row (cornerLayout.ts)
    const rects = cornerLayout(0, false, drops.length).drops;
    const cy = (rects[0]?.y ?? 0) + size / 2;
    let note: string | null = null;
    drops.forEach((d, i) => {
      const cx = (rects[i]?.x ?? 0) + size / 2;
      const aiming = vm.aiming?.dropId === d.dropId;
      const dim = !d.usable;
      const g = s.add.graphics();
      roundedBox(
        g,
        cx - size / 2,
        cy - size / 2,
        size,
        size,
        C.panelFill,
        14,
        aiming ? C.orange : C.ink,
      );
      if (aiming) {
        g.lineStyle(OUTLINE_W + 1, C.orange, 1);
        g.strokeRoundedRect(cx - size / 2 + 1, cy - size / 2 + 1, size - 2, size - 2, 13);
      }
      c.add(g);
      const icon = makeIcon(s, d.iconKey, 40, dim);
      icon.setPosition(cx, cy - 2);
      c.add(icon);
      // count badge, bottom-right
      const bw = 34;
      const bh = 26;
      const bg = s.add.graphics();
      roundedBox(bg, cx + size / 2 - bw + 4, cy + size / 2 - bh + 4, bw, bh, C.panelDeep, 10);
      c.add(bg);
      c.add(
        s.add
          .text(
            cx + size / 2 - bw / 2 + 4,
            cy + size / 2 - bh / 2 + 4,
            dropCountLabel(d.left),
            textStyle(FS_BODY - 4, d.left > 0 ? T.yellow : T.grey),
          )
          .setOrigin(0.5),
      );
      if (d.needsPoint) {
        c.add(
          s.add
            .text(cx + size / 2 - 8, cy - size / 2 + 4, '+', textStyle(FS_BODY, T.yellow))
            .setOrigin(0.5),
        );
      }
      if (dim) icon.setAlpha(0.6);
      if (!d.usable && d.left > 0 && d.lockLabel && note === null)
        note = `${d.name}: ${d.lockLabel}`;
      // still clickable when unusable, so the adapter can answer with a toast
      const hit = s.add.zone(cx, cy, size, size);
      hit.setInteractive({ useHandCursor: true });
      hit.on('pointerup', () => {
        if (aiming) this.port.cancelPlacement();
        else this.port.useSupportDrop(d.dropId); // point drops enter the aiming flow
      });
      c.add(hit);
    });
    if (note !== null) {
      c.add(
        s.add
          .text(24 + drops.length * (size + 12) + 2, cy, note, textStyle(FS_BODY, T.orange))
          .setOrigin(0, 0.5),
      );
    }
  }

  // ---------------------------------------------------------------- challenge banner (P3-33)

  /** Per-frame: start the big banner when a challenge appears, shrink it to a pill after a while. */
  private syncChallenge(): void {
    const ch = this.vm.challenge ?? null;
    const now = this.scene.time.now;
    if ((ch?.id ?? null) !== this.bannerId) {
      this.bannerId = ch?.id ?? null;
      this.bannerShownAt = now;
      this.bannerForce = true;
    }
    // P7-54: the boss bars grow / shrink; keep the banner and toasts below them
    const bb = bossBarsBottom();
    if (bb !== this.shownBossBottom) {
      this.shownBossBottom = bb;
      this.bannerForce = true;
    }
    const big = ch !== null && bannerExpanded(now, this.bannerShownAt, BANNER_MS);
    if (big !== this.bannerBig || this.bannerForce) {
      this.bannerBig = big;
      this.bannerForce = false;
      this.renderChallenge(this.vm, big);
      this.renderToasts(this.vm); // toasts sit below a big banner
      this.needsBake = true;
    }
  }

  private renderChallenge(vm: Readonly<UiViewModel>, big: boolean): void {
    const c = this.challengeC;
    c.removeAll(true);
    const ch = vm.challenge;
    if (!ch) return;
    const s = this.scene;
    if (big) {
      const w = 640;
      const h = 96;
      const x = PLAY_AREA.w / 2 - w / 2;
      const y = Math.max(vm.boss ? 62 : 14, bossBarsBottom() + 8); // P7-54
      const g = s.add.graphics();
      roundedBox(g, x, y, w, h, C.panelFill, 18, C.orange);
      g.lineStyle(2, C.yellow, 1);
      g.strokeRoundedRect(x + 4, y + 4, w - 8, h - 8, 15);
      c.add(g);
      const icon = makeIcon(s, ch.iconKey ?? 'medal-challenge', 64);
      icon.setPosition(x + 14 + 32, y + h / 2);
      c.add(icon);
      c.add(s.add.text(x + 100, y + 12, `Challenge: ${ch.name}`, textStyle(FS_TITLE, T.yellow)));
      c.add(
        s.add
          .text(x + 100, y + 48, ch.description, {
            ...textStyle(FS_BODY, T.white, false),
            wordWrap: { width: w - 116 },
          })
          .setMaxLines(2),
      );
      const hit = s.add.zone(x + w / 2, y + h / 2, w, h);
      hit.setInteractive({ useHandCursor: true });
      hit.on('pointerup', () => {
        this.bannerShownAt = -BANNER_MS; // tap to dismiss
      });
      c.add(hit);
    } else {
      const label = s.add.text(0, 0, ch.name, textStyle(FS_BODY, T.white));
      const h = 46;
      const w = Math.ceil(label.width) + 70;
      const x = 12;
      const y = Math.max(12, bossBarsBottom() + 8); // P7-54: below the boss bars
      const g = s.add.graphics();
      roundedBox(g, x, y, w, h, C.panelFill, h / 2, C.orange);
      c.add(g);
      const icon = makeIcon(s, ch.iconKey ?? 'medal-challenge', 32);
      icon.setPosition(x + 26, y + h / 2);
      c.add(icon);
      label.setOrigin(0, 0.5).setPosition(x + 48, y + h / 2);
      c.add(label);
      const hit = s.add.zone(x + w / 2, y + h / 2, w, h);
      hit.setInteractive({ useHandCursor: true });
      hit.on('pointerup', () => {
        this.bannerShownAt = this.scene.time.now; // tap the pill to read the rules again
      });
      c.add(hit);
    }
  }

  /** P7-54: a no-op now; P7-52's stacked boss HP bars (views/boss/BossBars) draw the boss bar. */
  private renderBoss(vm: Readonly<UiViewModel>): void {
    void vm;
    this.bossC.removeAll(true);
  }

  private renderToasts(vm: Readonly<UiViewModel>): void {
    const c = this.toastsC;
    c.removeAll(true);
    const s = this.scene;
    vm.toasts.forEach((t, i) => {
      const txt = s.add.text(0, 0, t.text, textStyle(FS_BODY, T.white));
      const w = Math.max(160, txt.width + 40);
      const h = 48;
      const x = PLAY_AREA.w / 2 - w / 2;
      const y = Math.max(70, bossBarsBottom() + 8) + (this.bannerBig ? 100 : 0) + i * (h + 8); // P7-54
      const g = s.add.graphics();
      roundedBox(
        g,
        x,
        y,
        w,
        h,
        t.kind === 'error' ? 0x7a2330 : C.panelFill,
        14,
        t.kind === 'error' ? C.red : C.cyan,
      );
      c.add(g);
      txt.setOrigin(0.5).setPosition(PLAY_AREA.w / 2, y + h / 2);
      c.add(txt);
      const hit = s.add.zone(PLAY_AREA.w / 2, y + h / 2, w, h);
      hit.setInteractive();
      hit.on('pointerup', () => this.port.dismissToast(t.id));
      c.add(hit);
    });
  }

  private renderConfirm(vm: Readonly<UiViewModel>): void {
    const c = this.confirmC;
    c.removeAll(true);
    this.confirmOk = null;
    if (!(vm.placing || vm.aiming) || !this.opts.touch) return; // P2-01: aiming reuses ✓/✕
    const s = this.scene;
    const cancel = makeButton(s, {
      x: -CONFIRM_SIZE - 6,
      y: 0,
      w: CONFIRM_SIZE,
      h: CONFIRM_SIZE,
      fill: C.red,
      shade: 0xa83a3a,
      radius: 18,
      onClick: () => this.port.cancelPlacement(),
    });
    const xg = s.add.graphics();
    drawX(xg, CONFIRM_SIZE / 2, CONFIRM_SIZE / 2 - 2, 11, C.white);
    cancel.addAt(xg, 1);
    const ok = makeButton(s, {
      x: 6,
      y: 0,
      w: CONFIRM_SIZE,
      h: CONFIRM_SIZE,
      fill: C.green,
      shade: C.greenDark,
      radius: 18,
      onClick: () => this.port.confirmPlacement(),
    });
    const cg = s.add.graphics();
    drawCheck(cg, CONFIRM_SIZE / 2, CONFIRM_SIZE / 2 - 2, 12, C.white);
    ok.addAt(cg, 1);
    this.confirmOk = ok;
    // wrap in a holder positioned each frame
    const holder = s.add.container(0, 0, [cancel, ok]);
    c.add(holder);
    this.positionConfirm();
  }

  private positionConfirm(): void {
    const holder = this.confirmC.list[0] as Container | undefined;
    if (!holder) return;
    const a = this.opts.ghostAnchor?.() ?? null;
    holder.setVisible(a !== null);
    if (!a) return;
    const x = Math.min(PLAY_AREA.w - CONFIRM_SIZE - 12, Math.max(CONFIRM_SIZE + 12, a.x));
    const y = Math.min(GAME_HEIGHT - CONFIRM_SIZE - 12, a.y + 44);
    holder.setPosition(x, y);
    this.confirmOk?.setAlpha(this.port.pendingPlacementValid() ? 1 : 0.5);
  }

  private renderResult(vm: Readonly<UiViewModel>): void {
    this.matchEnd?.destroy();
    this.matchEnd = null;
    this.resultC.removeAll(true);
    const r = vm.result;
    this.shownSummary = null;
    if (!r) return;
    // P3-20: the panel body lives in ui/matchEnd; the summary may arrive a frame after the result.
    this.shownSummary = this.opts.matchSummary?.() ?? null;
    this.matchEnd = new MatchEndPanel(this.scene, this.resultC, {
      won: r.won,
      roundReached: r.roundReached,
      pops: r.pops,
      summary: this.shownSummary,
      canContinueFreeplay: r.canContinueFreeplay === true,
      onRestart: () => this.port.restart(),
      onMenu: () => this.opts.onMenu?.(),
      onContinue: () => this.port.continueFreeplay(),
      towerIconKey: (id) => this.vm.shop.find((it) => it.defId === id)?.iconKey ?? id,
    });
  }
}

function drawX(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  r: number,
  color: number,
): void {
  for (const [w, col] of [
    [9, C.ink],
    [5, color],
  ] as const) {
    g.lineStyle(w, col, 1);
    g.lineBetween(cx - r, cy - r, cx + r, cy + r);
    g.lineBetween(cx + r, cy - r, cx - r, cy + r);
  }
}

function drawCheck(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  r: number,
  color: number,
): void {
  for (const [w, col] of [
    [10, C.ink],
    [6, color],
  ] as const) {
    g.lineStyle(w, col, 1);
    g.beginPath();
    g.moveTo(cx - r, cy);
    g.lineTo(cx - r * 0.3, cy + r * 0.7);
    g.lineTo(cx + r, cy - r * 0.7);
    g.strokePath();
  }
}
