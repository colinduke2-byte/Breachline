/**
 * First-run tutorial overlay (P4-10): five guided tooltips on the first Easy Dustfall game. It
 * only reads the `UiPort` view model (plus a tower-position callback) and never touches the sim;
 * the step logic is the pure state machine in `flow.ts`, the texts and geometry are in
 * `@data/tutorial`. The overlay is skippable ("Skip tutorial") and each step has "Next".
 * Tooltips are rebuilt only when the step/variant changes, never per frame.
 */
import type Phaser from 'phaser';
import { TUTORIAL_STEPS, TUTORIAL_UI as U } from '@data/tutorial';
import type { SelectedTowerVM, UiPort, UiViewModel } from '../port';
import { shopCardRects, shopDisplayOrder } from '../hud/format';
import { C, T } from '../hud/theme';
import { towerPanelFlags, towerPanelRects } from '../hud/towerPanelLayout';
import { pathCardRects } from '../hud/upgradePanel3';
import { motionPrefs } from '../transitions';
import { makeButton, roundedBox, textStyle } from '../hud/widgets';
import {
  currentHint,
  initialFlow,
  isFinished,
  skipStep,
  stepFlow,
  STEP_COUNT,
  type FlowState,
  type Hint,
  type TutorialSnapshot,
} from './flow';

export interface TutorialOptions {
  touch: boolean;
  /** Logical position of the first tower (for the "select your tower" ring), or null. */
  towerPos: () => { x: number; y: number } | null;
  /** True while a modal (settings) is open: the tooltip hides. */
  isBlocked?: () => boolean;
  /** Called once when the tutorial ends (finished or skipped). */
  onEnd: (finished: boolean) => void;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function ownedTotal(sel: SelectedTowerVM): number {
  let n = 0;
  for (const p of sel.paths) n += p.owned; // P6-00: 2 or 3 paths
  return n;
}

export function snapshotOf(vm: Readonly<UiViewModel>, towers: number): TutorialSnapshot {
  const sel = vm.selected;
  return {
    phase: vm.phase,
    placing: vm.placing,
    towers,
    speed: vm.speed,
    selected:
      sel && !sel.hero
        ? { hasTargeting: sel.hasTargeting, targeting: sel.targeting, owned: ownedTotal(sel) }
        : null,
  };
}

export class Tutorial {
  private flow: FlowState = initialFlow();
  private readonly box: Phaser.GameObjects.Container;
  private readonly ring: Phaser.GameObjects.Graphics;
  private key = '';
  private ringRect: Rect | null = null;
  private btnRel: { y: number } | null = null;
  private ended = false;
  private doneAt = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly port: UiPort,
    private readonly opts: TutorialOptions,
  ) {
    this.ring = scene.add.graphics().setDepth(U.depth).setScrollFactor(0);
    this.box = scene.add
      .container(0, 0)
      .setDepth(U.depth + 1)
      .setScrollFactor(0);
  }

  get active(): boolean {
    return !this.ended;
  }

  /** Call once per frame. `towers` = how many towers exist. */
  update(time: number, towers: number): void {
    if (this.ended) return;
    const vm = this.port.getViewModel();
    const hide = vm.result !== null || (this.opts.isBlocked?.() ?? false);
    this.box.setVisible(!hide);
    this.ring.setVisible(!hide);
    if (this.doneAt > 0) {
      if (time - this.doneAt > U.doneMs) this.finish(true);
      return;
    }
    this.flow = stepFlow(this.flow, snapshotOf(vm, towers));
    if (isFinished(this.flow)) {
      this.showDone(time);
      return;
    }
    const snap = snapshotOf(vm, towers);
    const hint = currentHint(this.flow, snap);
    if (!hint) return;
    const key = `${hint.step}/${hint.sub}/${this.opts.touch}`;
    if (key !== this.key) {
      this.key = key;
      this.build(hint, vm);
    }
    this.drawRing(time, hint, vm);
  }

  destroy(): void {
    this.ended = true;
    this.box.destroy();
    this.ring.destroy();
  }

  // ---------------------------------------------------------------- anchors

  /** The rectangle the current hint points at (logical px), or null for a floating tooltip. */
  private anchor(hint: Hint, vm: Readonly<UiViewModel>): Rect | null {
    const h = U.hud;
    const px = h.panelX + h.pad;
    switch (hint.step) {
      case 'place': {
        if (hint.sub === 'ghost') return null;
        const order = shopDisplayOrder(vm.shop);
        const rects = shopCardRects(order, {
          x: px,
          y: h.midY,
          innerW: h.innerW,
          midBottom: h.midBottom,
          cardW: h.cardW,
          cardH: h.cardH,
          gap: h.cardGap,
          heroH: h.heroRowH,
        });
        // First tower card the player can use (not the hero row).
        const i = order.findIndex((s) => !s.isHero && !s.locked && s.affordable);
        const j = i >= 0 ? i : order.findIndex((s) => !s.isHero);
        return rects[j] ?? null;
      }
      case 'start':
      case 'speed':
        return { x: px, y: h.startY, w: h.innerW, h: h.startH };
      case 'upgrade':
      case 'target': {
        if (hint.sub === 'select') {
          const p = this.opts.towerPos();
          return p ? { x: p.x - 36, y: p.y - 36, w: 72, h: 72 } : null;
        }
        // G5 F1: the real rows, from the HUD's own layout (never hard-coded y values)
        const sel = vm.selected;
        if (!sel || sel.hero) return null;
        const L = towerPanelRects(towerPanelFlags(sel), {
          midY: h.midY,
          midBottom: h.midBottom,
          pad: h.pad,
          innerW: h.innerW,
          cardGap: h.cardGap,
        });
        if (hint.step === 'target') return L.target ? { ...L.target, x: px } : null;
        const r = pathCardRects(
          sel.paths.length,
          px,
          L.cardsTop,
          L.cardsBottom,
          h.innerW,
          h.cardGap,
        )[0];
        return r ? { x: r.x, y: r.y, w: r.w, h: r.h } : null;
      }
    }
  }

  // ---------------------------------------------------------------- drawing

  private build(hint: Hint, vm: Readonly<UiViewModel>): void {
    const s = this.scene;
    const c = this.box;
    c.removeAll(true);
    const def = TUTORIAL_STEPS[this.flow.index];
    const t = def?.texts[hint.sub];
    if (!def || !t) return;
    const { w, pad } = U.box;
    const body = s.add.text(pad, pad + 40, this.opts.touch ? t.touch : t.mouse, {
      ...textStyle(U.box.fontSize, T.white, false),
      wordWrap: { width: w - pad * 2 },
    });
    const title = s.add.text(pad, pad, def.title, textStyle(U.box.titleSize, T.yellow));
    const count = s.add
      .text(w - pad, pad + 4, U.stepLabel(hint.n, STEP_COUNT), textStyle(22, T.grey))
      .setOrigin(1, 0);
    const btnY = pad + 40 + body.height + 16;
    const h = btnY + U.button.h + pad;
    this.btnRel = { y: btnY + U.button.h / 2 };
    const bg = s.add.graphics();
    roundedBox(bg, 0, 0, w, h, C.panelFill, 18, C.yellow, 0.97);
    // Swallow clicks on the tooltip body so a tap on it never places a tower underneath.
    const block = s.add.rectangle(w / 2, h / 2, w, h, 0xffffff, 0.001).setInteractive();
    c.add([bg, block, title, count, body]);
    c.add(
      makeButton(s, {
        x: pad,
        y: btnY,
        w: U.button.nextW,
        h: U.button.h,
        label: U.nextLabel,
        fill: C.green,
        shade: C.greenDark,
        onClick: () => this.next(),
      }),
    );
    c.add(
      makeButton(s, {
        x: w - pad - U.button.skipW,
        y: btnY,
        w: U.button.skipW,
        h: U.button.h,
        label: U.skipLabel,
        fill: C.grey,
        shade: 0x5b6577,
        onClick: () => this.finish(false),
      }),
    );
    this.place(h, this.anchor(hint, vm));
  }

  private place(h: number, a: Rect | null): void {
    const { w, margin, gapToTarget } = U.box;
    const c = this.box;
    if (!a) {
      c.setPosition(U.floatingBox.x - w / 2, U.floatingBox.bottom - h);
      return;
    }
    const inPanel = a.x >= U.hud.panelX;
    let x: number;
    if (inPanel) x = U.hud.panelX - gapToTarget - w;
    else x = Math.min(U.hud.panelX - margin - w, Math.max(margin, a.x + a.w / 2 - w / 2));
    let y: number;
    if (inPanel) y = a.y + a.h / 2 - h / 2;
    else y = a.y + a.h + gapToTarget; // below the tower
    if (!inPanel && y + h > 900 - margin) y = a.y - gapToTarget - h; // or above it
    y = Math.min(900 - margin - h, Math.max(margin, y));
    c.setPosition(x, y);
    // Arrow from the tooltip toward the target.
    const g = this.scene.add.graphics();
    g.fillStyle(C.yellow, 1);
    if (inPanel) {
      const ay = Math.min(h - 24, Math.max(24, a.y + a.h / 2 - y));
      g.fillTriangle(w - 2, ay - 18, w - 2, ay + 18, w + gapToTarget - 4, ay);
    } else if (y > a.y) {
      const ax = Math.min(w - 30, Math.max(30, a.x + a.w / 2 - x));
      g.fillTriangle(ax - 18, 2, ax + 18, 2, ax, -(gapToTarget - 6));
    } else {
      const ax = Math.min(w - 30, Math.max(30, a.x + a.w / 2 - x));
      g.fillTriangle(ax - 18, h - 2, ax + 18, h - 2, ax, h + gapToTarget - 6);
    }
    c.addAt(g, 0);
  }

  private drawRing(time: number, hint: Hint, vm: Readonly<UiViewModel>): void {
    const a = this.anchor(hint, vm);
    const g = this.ring;
    g.clear();
    this.ringRect = a;
    if (!a) return;
    // P5-51: Reduce motion holds the highlight steady (no pulse)
    const k = motionPrefs().reduce
      ? 0.5
      : 0.5 + 0.5 * Math.sin((time / U.highlight.pulseMs) * Math.PI * 2);
    g.lineStyle(U.highlight.width, U.highlight.color, 0.45 + 0.55 * k);
    const gr = U.highlight.grow * (0.5 + k);
    g.strokeRoundedRect(a.x - gr, a.y - gr, a.w + gr * 2, a.h + gr * 2, 16);
  }

  // ---------------------------------------------------------------- flow control

  private next(): void {
    this.flow = skipStep(this.flow);
    this.key = '';
    if (isFinished(this.flow)) this.showDone(this.scene.time.now);
  }

  private showDone(time: number): void {
    if (this.doneAt > 0) return;
    this.doneAt = time;
    this.ring.clear();
    const c = this.box;
    c.removeAll(true);
    const s = this.scene;
    const t = s.add.text(0, 0, U.doneText, textStyle(U.box.fontSize + 2, T.green)).setOrigin(0.5);
    const w = t.width + 48;
    const bg = s.add.graphics();
    roundedBox(bg, -w / 2, -34, w, 68, C.panelFill, 18, C.green, 0.97);
    c.add([bg, t]);
    c.setPosition(U.floatingBox.x, U.floatingBox.bottom - 40);
  }

  private finish(finished: boolean): void {
    if (this.ended) return;
    this.ended = true;
    this.box.destroy();
    this.ring.destroy();
    this.opts.onEnd(finished);
  }

  /** Test hook: id of the current step, or null when finished/ended. */
  get stepId(): string | null {
    return this.ended ? null : (TUTORIAL_STEPS[this.flow.index]?.id ?? null);
  }

  /** Test hook: logical centres of the Next and Skip buttons (null while none is shown). */
  buttons(): { next: { x: number; y: number }; skip: { x: number; y: number } } | null {
    if (this.ended || this.doneAt > 0 || !this.btnRel) return null;
    const { pad, w } = U.box;
    const y = this.box.y + this.btnRel.y;
    return {
      next: { x: this.box.x + pad + U.button.nextW / 2, y },
      skip: { x: this.box.x + w - pad - U.button.skipW / 2, y },
    };
  }

  /** Test hook: the rectangle the ring points at. */
  get target(): Rect | null {
    return this.ringRect;
  }
}
