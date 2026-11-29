/**
 * Side-panel HUD (PLAN §1.12). Renders a `UiViewModel` and calls `UiActions`; it only knows
 * `src/game/ui/port.ts`. Sections are rebuilt only when their signature changes (see diff.ts),
 * and only once per rendered frame (`update()`), never inside an input callback.
 *
 * Icons are placeholders keyed by `iconKey` (see `makeIcon`): real atlas frames with the same key
 * are picked up automatically when art lands.
 */
import Phaser from 'phaser';
import type { MatchEndSummary } from '../../../meta/progression';
import { GAME_HEIGHT, PLAY_AREA } from '../../layout';
import { bakeGraphics, bakeTree } from '../bake';
import { MatchEndPanel } from '../matchEnd';
import type {
  HeroPanelVM,
  SelectedTowerVM,
  TargetingModeVM,
  UiPort,
  UiViewModel,
  UpgradeSlotVM,
} from '../port';
import { towerXpText } from '../port'; // P5-56
import { SectionTracker, type SectionKey } from './diff';
import {
  TONE_COLORS,
  bannerExpanded,
  damageTypeLabel,
  dropCountLabel,
  heroXpText,
  shopCardRects,
  shopDisplayOrder,
  type ShopRect,
  spreadBadgeGap,
  deltaTone,
  formatCash,
  formatCount,
  formatDelta,
  formatRound,
  lockReasonText,
  nextTargetingMode,
  pipStates,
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
  makeBadge,
  makeButton,
  makeDamageTypeIcon,
  makeIcon,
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

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly port: UiPort,
    private readonly opts: HudOptions,
  ) {
    this.vm = port.getViewModel();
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
    this.challengeC = mk(0, DEPTH.overlay);
    this.bossC = mk(0, DEPTH.overlay);
    this.confirmC = mk(0, DEPTH.overlay);
    this.toastsC = mk(0, DEPTH.toast);
    this.resultC = mk(0, DEPTH.result);
    // HUD roots ignore camera scroll, so the boss-hit shake only moves the play area.
    for (const c of [
      this.topC,
      this.midC,
      this.bottomC,
      this.abilitiesC,
      this.dropsC,
      this.challengeC,
      this.bossC,
      this.confirmC,
      this.toastsC,
      this.resultC,
    ])
      c.setScrollFactor(0);
    this.unsubscribe = port.subscribe((vm) => {
      this.vm = vm;
      this.dirty = true;
    });
    scene.input.keyboard?.on('keydown', this.keyHandler);
    this.update();
  }

  /** Call once per frame from the owning scene. */
  update(): void {
    if (this.dirty) {
      this.dirty = false;
      this.vm = this.port.getViewModel();
      const changed = this.tracker.update(this.vm);
      this.apply(changed);
      if (changed.length > 0) this.needsBake = true;
    }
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
      this.challengeC,
      this.bossC,
      this.toastsC,
      this.confirmC,
    ])
      bakeTree(this.scene, c);
  }

  destroy(): void {
    this.matchEnd?.destroy();
    this.unsubscribe();
    this.scene.input.keyboard?.off('keydown', this.keyHandler);
    for (const c of [
      this.topC,
      this.midC,
      this.bottomC,
      this.abilitiesC,
      this.dropsC,
      this.challengeC,
      this.bossC,
      this.toastsC,
      this.confirmC,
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

  private onKey(ev: KeyboardEvent): void {
    if (this.opts.isBlocked?.()) return;
    const vm = this.port.getViewModel();
    if (vm.result) return;
    if (ev.key === 'Escape') {
      if (vm.placing || vm.aiming) this.port.cancelPlacement();
      else if (vm.selected) this.port.selectTower(null);
    } else if (ev.key === ' ') {
      this.port.startOrFastForward();
      ev.preventDefault();
    } else {
      const item = vm.shop.find((s) => s.hotkey === ev.key);
      if (item) this.port.beginPlacement(item.defId);
    }
  }

  private drawPanelBackground(g: Phaser.GameObjects.Graphics): void {
    g.fillStyle(C.panelDeep, 1);
    g.fillRect(PANEL.x, 0, PANEL.w, PANEL.h);
    // top bar + bottom bar plates
    roundedBox(g, PANEL.x + 4, 4, PANEL.w - 8, TOP_H - 6, C.panelFill, 14);
    roundedBox(g, PANEL.x + 4, BOTTOM_Y - 4, PANEL.w - 8, GAME_HEIGHT - BOTTOM_Y, C.panelFill, 14);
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
    const cash = formatCash(vm.cash);
    const lives = `♥ ${formatCount(vm.lives)}`;
    const round = `Round ${formatRound(vm.round, vm.finalRound)}`;
    const t = this.topTexts;
    if (t && t.cash.active) {
      if (t.cash.text !== cash) t.cash.setText(cash);
      if (t.lives.text !== lives) t.lives.setText(lives);
      if (t.round.text !== round) t.round.setText(round);
      return;
    }
    const c = this.topC;
    c.removeAll(true);
    const s = this.scene;
    const cashT = s.add.text(PAD + 4, 8, cash, textStyle(FS_BIG + 4, T.yellow));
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
    this.midC.removeAll(true);
    if (vm.selected) this.renderTower(vm.selected);
    else this.renderShop(vm);
  }

  private renderShop(vm: Readonly<UiViewModel>): void {
    const c = this.midC;
    const s = this.scene;
    const order = shopDisplayOrder(vm.shop);
    const rects = shopCardRects(order, {
      x: PAD,
      y: MID_Y,
      innerW: INNER_W,
      midBottom: MID_BOTTOM,
      cardW: CARD_W,
      cardH: CARD_H,
      gap: CARD_GAP,
      heroH: HERO_ROW_H,
    });
    order.forEach((item, i) => {
      const r = rects[i] as ShopRect;
      const { x, y, w: cw, h: ch } = r;
      const card = s.add.container(x, y);
      const g = s.add.graphics();
      const active = vm.placing === item.defId;
      roundedBox(g, 0, 0, cw, ch, C.panelFill, 14, active ? C.orange : C.ink);
      if (active) {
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
      const icon = makeIcon(s, item.iconKey, hero ? 60 : 52, item.locked || !item.affordable);
      icon.setPosition(wide ? 50 : cw / 2 + (hero ? 0 : 6), wide ? ch / 2 + 8 : hero ? 58 : 46);
      card.add(icon);
      // Hero: full-width row, icon left, name (wrapped, never clipped) and cost on the right.
      if (hero) card.add(this.heroTag(wide ? 50 : cw / 2, 4));
      const nameX = wide ? 100 + (cw - 100) / 2 : cw / 2;
      const nameW = wide ? cw - 100 - 8 : cw - 6;
      const name = s.add
        .text(nameX, wide ? 6 : hero ? 90 : 78, item.name, {
          ...textStyle(FS_BODY, T.white),
          align: 'center',
          wordWrap: { width: nameW },
        })
        .setOrigin(0.5, 0)
        .setMaxLines(2);
      card.add(name);
      if (item.locked) {
        card.add(this.padlock(cw - 20, 20));
        card.add(
          s.add
            .text(nameX, ch - 18, item.lockLabel ?? 'Locked', textStyle(FS_BODY, T.orange))
            .setOrigin(0.5),
        );
      } else {
        card.add(
          s.add
            .text(
              nameX,
              ch - 18,
              formatCash(item.cost),
              textStyle(FS_BODY, item.affordable ? T.yellow : T.red),
            )
            .setOrigin(0.5),
        );
        if (!this.opts.touch && item.hotkey && !hero) {
          card.add(s.add.text(8, 4, item.hotkey, textStyle(FS_BODY, T.grey)));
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
    if (vm.placing) {
      const hint = this.opts.touch ? 'Tap map, then ✓' : 'Click map to build';
      c.add(
        s.add
          .text(PANEL.w / 2, MID_BOTTOM - 4, hint, textStyle(FS_BODY, T.orange))
          .setOrigin(0.5, 1),
      );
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

    c.add(
      s.add
        .text(PAD + 2, MID_Y + 40, sel.flavor, {
          ...textStyle(FS_BODY, T.grey, false),
          wordWrap: { width: INNER_W - 4 },
        })
        .setMaxLines(2),
    );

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

    let uy = ry + 40;
    uy = this.renderTowerXp(sel, uy); // P5-56
    if (sel.hasTargeting && sel.targetingModes.length > 0) {
      const next = nextTargetingMode(sel.targetingModes, sel.targeting);
      c.add(
        makeButton(s, {
          x: PAD,
          y: uy,
          w: INNER_W,
          h: 48,
          label: `Target: ${TARGET_LABEL[sel.targeting]}  ▸`,
          fill: C.cyan,
          shade: C.cyanDark,
          onClick: () => this.port.setTargeting(sel.towerId, next),
        }),
      );
      uy += 56;
    }
    // P2-02 (G1 F6): economy towers with pickups or a vault
    if (sel.canCollect) {
      c.add(
        makeButton(s, {
          x: PAD,
          y: uy - 4,
          w: INNER_W,
          h: 48,
          label: `Collect ${formatCash(sel.collectable)}`,
          fill: C.cyan,
          shade: C.cyanDark,
          onClick: () => this.port.collect(sel.towerId),
        }),
      );
      uy += 52;
    }

    // The two next-upgrade cards are stacked, each full width (readable at 22 px).
    const sellY = MID_BOTTOM - 48;
    const top = uy;
    const bottom = sellY - 6;
    const cardH = Math.floor((bottom - top - CARD_GAP) / 2);
    for (const slot of sel.paths) {
      const y = top + slot.path * (cardH + CARD_GAP);
      this.renderPath(c, sel, slot, PAD, y, INNER_W, cardH);
    }

    c.add(
      makeButton(s, {
        x: PAD,
        y: sellY,
        w: INNER_W,
        h: 48,
        label: `Sell ${formatCash(sel.sellValue)}`,
        fill: C.red,
        shade: 0xa83a3a,
        onClick: () => this.port.sell(sel.towerId),
      }),
    );
  }

  // P5-56 ---------------------------------------------------------- live tower XP widget
  /**
   * "Next unlock: <name>" over a thin XP bar ("140 / 300 XP") for the selected tower's type.
   * Nothing when the VM has no `towerXp` (heroes, Unlock all). Returns the next free y.
   */
  private renderTowerXp(sel: SelectedTowerVM, y: number): number {
    const xp = sel.towerXp;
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
          label: `Sell ${formatCash(sel.sellValue)}`,
          fill: C.red,
          shade: 0xa83a3a,
          onClick: () => this.port.sell(sel.towerId),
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
  ): void {
    const s = this.scene;
    const accent = slot.path === 0 ? C.cyan : C.orange;
    const g = s.add.graphics();
    roundedBox(g, x, y, w, h, C.panelFill, 12, C.ink);
    g.lineStyle(2, accent, 1);
    g.strokeRoundedRect(x + 3, y + 3, w - 6, h - 6, 10);
    const topH = 44;
    pipStates(slot.owned).forEach((on, i) => {
      const px = x + 20 + i * 27;
      g.fillStyle(on ? accent : C.panelDeep, 1);
      g.fillCircle(px, y + 8 + topH / 2, 9);
      g.lineStyle(OUTLINE_W, C.ink, 1);
      g.strokeCircle(px, y + 8 + topH / 2, 9);
    });
    c.add(g);

    const next = slot.next;
    if (!next) {
      c.add(
        s.add
          .text(x + w - 14, y + 8 + topH / 2, 'MAXED', textStyle(FS_BODY, T.yellow))
          .setOrigin(1, 0.5),
      );
      return;
    }
    const inner = w - 20;
    const reason = lockReasonText(next);
    const btnW = 156;
    const btnX = x + w - btnW - 8;
    const btnY = y + 8;

    if (reason !== null) {
      const b = s.add.graphics();
      roundedBox(b, btnX, btnY, btnW, topH, C.panelDeep, 10);
      c.add(b);
      c.add(
        s.add
          .text(btnX + btnW / 2, btnY + topH / 2, reason, {
            ...textStyle(FS_BODY, T.orange),
            align: 'center',
            wordWrap: { width: btnW - 10 },
          })
          .setOrigin(0.5)
          .setMaxLines(2),
      );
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
          onClick: () => this.port.upgrade(sel.towerId, slot.path),
        }),
      );
    }

    let cy = y + 8 + topH + 4;
    const name = s.add.text(x + 10, cy, next.name, {
      ...textStyle(FS_BODY, T.white),
      wordWrap: { width: inner },
    });
    name.setMaxLines(2);
    c.add(name);
    cy += name.height + 2;

    // Delta rows (label left, "from → to" right) are laid out from the bottom; the description
    // flexes into the space between.
    const rowH = FS_BODY + 4;
    const deltaH = next.deltas.length * rowH;
    const bottomY = y + h - 8;
    let dy = bottomY - deltaH;
    for (const d of next.deltas) {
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
    const descRoom = bottomY - deltaH - 4 - cy;
    const lineH = FS_BODY - 2;
    const desc = s.add.text(x + 10, cy, next.description, {
      ...textStyle(FS_BODY, T.white, false),
      wordWrap: { width: inner },
    });
    desc.setMaxLines(Math.max(1, Math.floor(descRoom / lineH)));
    c.add(desc);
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
        onClick: () => this.port.startOrFastForward(),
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

  private renderAbilities(vm: Readonly<UiViewModel>): void {
    const c = this.abilitiesC;
    c.removeAll(true);
    const s = this.scene;
    const size = 76;
    vm.abilities.forEach((a, i) => {
      const cx = 24 + size / 2 + i * (size + 14);
      const cy = GAME_HEIGHT - 24 - size / 2;
      const g = s.add.graphics();
      g.fillStyle(C.panelFill, 1);
      g.fillCircle(cx, cy, size / 2);
      g.lineStyle(OUTLINE_W, C.ink, 1);
      g.strokeCircle(cx, cy, size / 2);
      // cooldown ring (clockwise from 12 o'clock)
      const r = size / 2 - 5;
      g.lineStyle(6, C.panelDeep, 1);
      g.strokeCircle(cx, cy, r);
      g.lineStyle(6, a.ready ? C.orange : C.cyan, 1);
      g.beginPath();
      const end = -Math.PI / 2 + Math.PI * 2 * Math.min(1, Math.max(0.001, a.readiness));
      g.arc(cx, cy, r, -Math.PI / 2, end, false);
      g.strokePath();
      c.add(g);
      const icon = makeIcon(s, a.iconKey, 42, !a.ready);
      icon.setPosition(cx, cy);
      c.add(icon);
      if (a.needsPoint) {
        c.add(
          s.add
            .text(cx + size / 2 - 6, cy - size / 2 + 2, '+', textStyle(FS_BODY, T.yellow))
            .setOrigin(0.5),
        );
      }
      // P4-02: a Zone never renders (an alpha-0.001 shape still costs a draw every frame).
      const hit = s.add.zone(cx, cy, size, size);
      hit.setInteractive({
        hitArea: new Phaser.Geom.Circle(size / 2, size / 2, size / 2),
        hitAreaCallback: Phaser.Geom.Circle.Contains,
        useHandCursor: true,
      });
      hit.on('pointerup', () =>
        a.needsPoint // P2-01: pick-a-point mode
          ? this.port.beginAbilityTarget(a.towerId, a.abilityId)
          : this.port.useAbility(a.towerId, a.abilityId),
      );
      c.add(hit);
    });
  }

  // ---------------------------------------------------------------- Support Drops (P3-33)

  /** Bottom-left, above the abilities row: one button per drop the player brought. */
  private renderDrops(vm: Readonly<UiViewModel>): void {
    const c = this.dropsC;
    c.removeAll(true);
    const s = this.scene;
    const drops = vm.supportDrops ?? [];
    const size = DROP_SIZE;
    const cy = GAME_HEIGHT - 24 - 76 - 14 - size / 2; // above the 76 px ability row
    let note: string | null = null;
    drops.forEach((d, i) => {
      const cx = 24 + size / 2 + i * (size + 12);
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
      const y = vm.boss ? 62 : 14;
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
      const y = 12;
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

  private renderBoss(vm: Readonly<UiViewModel>): void {
    const c = this.bossC;
    c.removeAll(true);
    const b = vm.boss;
    if (!b) return;
    const w = 520;
    const h = 40;
    const x = PLAY_AREA.w / 2 - w / 2;
    const y = 14;
    const g = this.scene.add.graphics();
    roundedBox(g, x, y, w, h, C.panelDeep, 12);
    const frac = Math.min(1, Math.max(0, b.hp / Math.max(1, b.maxHp)));
    if (frac > 0) {
      g.fillStyle(C.red, 1);
      g.fillRoundedRect(x + 4, y + 4, Math.max(14, (w - 8) * frac), h - 8, 8);
    }
    // P2-22: one divider per boss generation (fractions of the total HP).
    g.lineStyle(3, C.ink, 1);
    for (const seg of b.segments ?? []) {
      const sx = x + 4 + (w - 8) * seg;
      g.lineBetween(sx, y + 4, sx, y + h - 4);
    }
    g.lineStyle(OUTLINE_W, C.ink, 1);
    g.strokeRoundedRect(x, y, w, h, 12);
    c.add(g);
    c.add(
      this.scene.add
        .text(
          x + w / 2,
          y + h / 2,
          `${b.name}  ${Math.ceil(frac * 100)}%`,
          textStyle(FS_BODY, T.white),
        )
        .setOrigin(0.5),
    );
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
      const y = 70 + (this.bannerBig ? 100 : 0) + i * (h + 8);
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
