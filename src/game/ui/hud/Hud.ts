/**
 * Side-panel HUD (PLAN §1.12). Renders a `UiViewModel` and calls `UiActions`; it only knows
 * `src/game/ui/port.ts`. Sections are rebuilt only when their signature changes (see diff.ts),
 * and only once per rendered frame (`update()`), never inside an input callback.
 *
 * Icons are placeholders keyed by `iconKey` (see `makeIcon`): real atlas frames with the same key
 * are picked up automatically when art lands.
 */
import type Phaser from 'phaser';
import { GAME_HEIGHT, PLAY_AREA } from '../../layout';
import type { SelectedTowerVM, TargetingModeVM, UiPort, UiViewModel, UpgradeSlotVM } from '../port';
import { SectionTracker, type SectionKey } from './diff';
import {
  TONE_COLORS,
  damageTypeLabel,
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
  C,
  DEPTH,
  FONT,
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
  private readonly bossC: Container;
  private readonly toastsC: Container;
  private readonly confirmC: Container;
  private readonly resultC: Container;
  private readonly bg: Phaser.GameObjects.Graphics;

  private confirmOk: Container | null = null;
  private readonly keyHandler = (ev: KeyboardEvent): void => this.onKey(ev);

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly port: UiPort,
    private readonly opts: HudOptions,
  ) {
    this.vm = port.getViewModel();
    this.bg = scene.add.graphics().setDepth(DEPTH.panel - 1);
    this.drawPanelBackground();
    const mk = (x: number, depth: number): Container => scene.add.container(x, 0).setDepth(depth);
    this.topC = mk(PANEL.x, DEPTH.panel);
    this.midC = mk(PANEL.x, DEPTH.panel);
    this.bottomC = mk(PANEL.x, DEPTH.panel);
    this.abilitiesC = mk(0, DEPTH.overlay);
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
      this.bossC,
      this.confirmC,
      this.toastsC,
      this.resultC,
    ])
      c.setScrollFactor(0);
    this.bg.setScrollFactor(0);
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
      this.apply(this.tracker.update(this.vm));
    }
    this.positionConfirm();
  }

  destroy(): void {
    this.unsubscribe();
    this.scene.input.keyboard?.off('keydown', this.keyHandler);
    for (const c of [
      this.topC,
      this.midC,
      this.bottomC,
      this.abilitiesC,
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
    if (has('boss')) this.renderBoss(vm);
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

  private drawPanelBackground(): void {
    const g = this.bg;
    g.fillStyle(C.panelDeep, 1);
    g.fillRect(PANEL.x, 0, PANEL.w, PANEL.h);
    // top bar + bottom bar plates
    roundedBox(g, PANEL.x + 4, 4, PANEL.w - 8, TOP_H - 6, C.panelFill, 14);
    roundedBox(g, PANEL.x + 4, BOTTOM_Y - 4, PANEL.w - 8, GAME_HEIGHT - BOTTOM_Y, C.panelFill, 14);
    g.lineStyle(3, C.orange, 1);
    g.strokeRect(PANEL.x + 1.5, 1.5, PANEL.w - 3, PANEL.h - 3);
  }

  // ---------------------------------------------------------------- top bar

  private renderTop(vm: Readonly<UiViewModel>): void {
    const c = this.topC;
    c.removeAll(true);
    const s = this.scene;
    c.add(s.add.text(PAD + 4, 8, formatCash(vm.cash), textStyle(FS_BIG + 4, T.yellow)));
    c.add(s.add.text(PAD + 4, 58, `♥ ${formatCount(vm.lives)}`, textStyle(FS_BODY + 2, T.red)));
    c.add(
      s.add
        .text(
          PANEL.w - PAD - 4,
          60,
          `Round ${formatRound(vm.round, vm.finalRound)}`,
          textStyle(FS_BODY, T.white),
        )
        .setOrigin(1, 0),
    );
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
    vm.shop.forEach((item, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const x = PAD + col * (CARD_W + CARD_GAP);
      const y = MID_Y + row * (CARD_H + CARD_GAP);
      const card = s.add.container(x, y);
      const g = s.add.graphics();
      const active = vm.placing === item.defId;
      roundedBox(g, 0, 0, CARD_W, CARD_H, C.panelFill, 14, active ? C.orange : C.ink);
      if (active) {
        g.lineStyle(OUTLINE_W + 1, C.orange, 1);
        g.strokeRoundedRect(1, 1, CARD_W - 2, CARD_H - 2, 14);
      } else if (!item.locked && item.affordable) {
        g.lineStyle(2, C.cyan, 1);
        g.strokeRoundedRect(3, 3, CARD_W - 6, CARD_H - 6, 12);
      }
      card.add(g);
      const icon = makeIcon(s, item.iconKey, 52, item.locked || !item.affordable);
      icon.setPosition(CARD_W / 2 + 6, 46);
      card.add(icon);
      const name = s.add
        .text(CARD_W / 2, 78, item.name, {
          ...textStyle(FS_BODY, T.white),
          align: 'center',
          wordWrap: { width: CARD_W - 6 },
        })
        .setOrigin(0.5, 0)
        .setMaxLines(2);
      card.add(name);
      if (item.locked) {
        card.add(this.padlock(CARD_W - 20, 20));
        card.add(
          s.add
            .text(CARD_W / 2, CARD_H - 18, item.lockLabel ?? 'Locked', textStyle(FS_BODY, T.orange))
            .setOrigin(0.5),
        );
      } else {
        card.add(
          s.add
            .text(
              CARD_W / 2,
              CARD_H - 18,
              formatCash(item.cost),
              textStyle(FS_BODY, item.affordable ? T.yellow : T.red),
            )
            .setOrigin(0.5),
        );
        if (!this.opts.touch && item.hotkey) {
          card.add(s.add.text(8, 4, item.hotkey, textStyle(FS_BODY, T.grey)));
        }
      }
      if (item.locked || !item.affordable) card.setAlpha(0.6);
      const hit = s.add.rectangle(CARD_W / 2, CARD_H / 2, CARD_W, CARD_H, 0xffffff, 0.001);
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
      const hit = s.add.rectangle(btnX + btnW / 2, btnY + topH / 2, btnW, topH, 0xffffff, 0.001);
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
    const hit = s.add.rectangle(PANEL.w / 2, ty + 22, INNER_W, 44, 0xffffff, 0.001);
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
      const hit = s.add.circle(cx, cy, size / 2, 0xffffff, 0.001);
      hit.setInteractive({ useHandCursor: true });
      hit.on('pointerup', () =>
        a.needsPoint // P2-01: pick-a-point mode
          ? this.port.beginAbilityTarget(a.towerId, a.abilityId)
          : this.port.useAbility(a.towerId, a.abilityId),
      );
      c.add(hit);
    });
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
      const y = 70 + i * (h + 8);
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
      const hit = s.add.rectangle(PLAY_AREA.w / 2, y + h / 2, w, h, 0xffffff, 0.001);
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
    const c = this.resultC;
    c.removeAll(true);
    const r = vm.result;
    if (!r) return;
    const s = this.scene;
    const dim = s.add.rectangle(
      PLAY_AREA.w / 2,
      GAME_HEIGHT / 2,
      PLAY_AREA.w,
      GAME_HEIGHT,
      0x05070d,
      0.7,
    );
    dim.setInteractive(); // swallows clicks on the play area
    c.add(dim);
    const cont = r.won && r.canContinueFreeplay === true;
    const w = 520;
    const h = cont ? 460 : 380;
    const x = PLAY_AREA.w / 2 - w / 2;
    const y = GAME_HEIGHT / 2 - h / 2;
    const g = s.add.graphics();
    roundedBox(g, x, y, w, h, C.panelFill, 24, r.won ? C.green : C.red);
    g.lineStyle(OUTLINE_W + 2, r.won ? C.green : C.red, 1);
    g.strokeRoundedRect(x + 6, y + 6, w - 12, h - 12, 20);
    c.add(g);
    c.add(
      s.add
        .text(PLAY_AREA.w / 2, y + 70, r.won ? 'VICTORY!' : 'DEFEAT', {
          fontFamily: FONT,
          fontSize: '72px',
          fontStyle: 'bold',
          color: r.won ? T.green : T.red,
          stroke: T.ink,
          strokeThickness: 8,
        })
        .setOrigin(0.5),
    );
    c.add(
      s.add
        .text(
          PLAY_AREA.w / 2,
          y + 160,
          `Reached round ${r.roundReached}`,
          textStyle(FS_TITLE, T.white),
        )
        .setOrigin(0.5),
    );
    c.add(
      s.add
        .text(
          PLAY_AREA.w / 2,
          y + 205,
          `Pops: ${formatCount(r.pops)}`,
          textStyle(FS_TITLE, T.white),
        )
        .setOrigin(0.5),
    );
    const by = y + h - 92;
    const half = 238;
    c.add(
      makeButton(s, {
        x: PLAY_AREA.w / 2 - half - 6,
        y: by,
        w: half,
        h: 68,
        label: 'Restart',
        fontSize: FS_BIG,
        fill: C.orange,
        shade: C.orangeDark,
        onClick: () => this.port.restart(),
      }),
    );
    c.add(
      makeButton(s, {
        x: PLAY_AREA.w / 2 + 6,
        y: by,
        w: half,
        h: 68,
        label: 'Menu',
        fontSize: FS_BIG,
        fill: C.grey,
        shade: 0x5b6577,
        onClick: () => this.opts.onMenu?.(),
      }),
    );
    if (cont) {
      c.add(
        makeButton(s, {
          x: PLAY_AREA.w / 2 - half - 6,
          y: by - 84,
          w: half * 2 + 12,
          h: 68,
          label: 'Continue (Freeplay)',
          fontSize: FS_BIG,
          fill: C.green,
          shade: C.greenDark,
          onClick: () => this.port.continueFreeplay(),
        }),
      );
    }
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
