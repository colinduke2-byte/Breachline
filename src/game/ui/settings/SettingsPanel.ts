/**
 * Settings / pause panel (PLAN §1.12), opened by the HUD pause button. A modal over the whole
 * screen: music + SFX sliders, Graphics Low/High, auto-start default, "Unlock all", and
 * Resume / Restart / Quit to menu. It only reads and writes `SettingsStore` and calls the
 * callbacks it is given; the scene applies the settings (audio buses, effects, auto-start).
 * All controls are >= 56 px tall. HUD roots use scroll factor 0 so camera shake never moves it.
 */
import type Phaser from 'phaser';
import { C, FONT, FS_BIG, FS_BODY, OUTLINE_W, T } from '../hud/theme';
import { makeButton, roundedBox, textStyle } from '../hud/widgets';
import { effectiveReduceMotion, type SettingsStore } from '../../../meta/settings'; // P5-58
import {
  GRAPHICS_LABELS,
  GRAPHICS_OPTIONS,
  SETTINGS_UI as U,
  settingsButtonRects,
} from './settingsConfig';
import { formatVolume, sliderValueFromX, sliderXFromValue } from './sliderMath';
import type { SaveCodeMeta } from './saveCodeFlow';
import { closeDialogs } from './saveCodeDialog';
import { copySaveCode, openImportDialog } from './saveCodeUi';
import { openHelpPanel, type HelpPanelHandle } from '../help';
import { osPrefersReducedMotion, sharedReduceMotion } from './reduceMotion';
import { applySettingsToMotion } from '../transitions'; // P5-58
import { setTutorialDone } from '../tutorial/store';

export interface SettingsPanelOptions {
  store: SettingsStore;
  onResume: () => void;
  onRestart: () => void;
  /** Quit to the main menu (P2-23). Unused in the `menu` context. */
  onQuit: () => void;
  /**
   * `pause` (default): in a match, Resume / Restart / Quit to menu. `menu` (P2-23): opened from
   * the main menu, titled SETTINGS with a single Close button (calls `onResume`).
   */
  context?: 'pause' | 'menu';
  /** P3-22: the meta service. In the `menu` context it adds Copy / Import Save Code. */
  saveCodes?: SaveCodeMeta;
  /**
   * P3-22: "Quit without saving" (pause context): the match is given up, drops used are consumed
   * and only the tower XP earned so far is paid (P5-56, `MatchSession.abandon()`). The button is hidden when this is missing.
   */
  onQuitNoSave?: () => void;
}

type Container = Phaser.GameObjects.Container;

export class SettingsPanel {
  private root: Container | null = null;
  private dragging: { move: (x: number) => void } | null = null;
  private readonly redraws: (() => void)[] = [];
  private readonly offStore: () => void;
  private readonly offMotion: () => void;
  /** P3-22: "Quit without saving" asks once before it fires. */
  private confirmingAbandon = false;
  /** P4-25: the open "How to play" panel, if any (closed with this panel). */
  private help: HelpPanelHandle | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly opts: SettingsPanelOptions,
  ) {
    this.offStore = opts.store.subscribe(() => {
      for (const fn of this.redraws) fn();
    });
    this.offMotion = sharedReduceMotion().subscribe(() => {
      for (const fn of this.redraws) fn();
    });
    scene.input.on('pointermove', this.onMove, this);
    scene.input.on('pointerup', this.endDrag, this);
    scene.input.on('pointerupoutside', this.endDrag, this);
  }

  /** Horizontal centre: the play area in a match, the whole screen from the main menu. */
  private get cx(): number {
    return this.opts.context === 'menu' ? 800 : U.centerX;
  }

  get isOpen(): boolean {
    return this.root !== null;
  }

  open(): void {
    if (this.root) return;
    this.build();
  }

  close(): void {
    this.help?.close();
    this.help = null;
    this.confirmingAbandon = false;
    this.dragging = null;
    this.redraws.length = 0;
    this.root?.destroy();
    this.root = null;
  }

  /** Rebuild in place (after the "Quit without saving" confirm toggles). */
  private rebuild(): void {
    this.dragging = null;
    this.redraws.length = 0;
    this.root?.destroy();
    this.root = null;
    this.build();
  }

  destroy(): void {
    this.close();
    closeDialogs();
    this.offStore();
    this.offMotion();
    this.scene.input.off('pointermove', this.onMove, this);
    this.scene.input.off('pointerup', this.endDrag, this);
    this.scene.input.off('pointerupoutside', this.endDrag, this);
  }

  // ---------------------------------------------------------------- input

  private onMove(p: Phaser.Input.Pointer): void {
    this.dragging?.move(p.x);
  }

  private endDrag(): void {
    this.dragging = null;
  }

  // ---------------------------------------------------------------- build

  private build(): void {
    const s = this.scene;
    const { w, h } = U.panel;
    const x0 = this.cx - w / 2;
    const y0 = U.centerY - h / 2;
    const root = s.add.container(0, 0).setDepth(U.depth).setScrollFactor(0);
    this.root = root;

    // dim + input blocker over the whole screen
    const dim = s.add.rectangle(800, 450, 1600, 900, U.dimColor, U.dimAlpha);
    dim.setInteractive();
    root.add(dim);

    const g = s.add.graphics();
    roundedBox(g, x0, y0, w, h, C.panelFill, 24, C.cyan);
    g.lineStyle(OUTLINE_W, C.ink, 1);
    g.strokeRoundedRect(x0 - 3, y0 - 3, w + 6, h + 6, 26);
    root.add(g);
    // swallow clicks on the panel body so they never reach the dim's neighbours
    const body = s.add.rectangle(x0 + w / 2, y0 + h / 2, w, h, 0xffffff, 0.001).setInteractive();
    root.add(body);

    root.add(
      s.add
        .text(this.cx, y0 + 44, this.opts.context === 'menu' ? 'SETTINGS' : 'PAUSED', {
          fontFamily: FONT,
          fontSize: '48px',
          fontStyle: 'bold',
          color: T.white,
          stroke: T.ink,
          strokeThickness: 8,
        })
        .setOrigin(0.5),
    );

    const st = this.opts.store;
    const rowY = (i: number): number => y0 + U.firstRowY + i * U.rowH;
    this.slider(
      root,
      x0,
      rowY(0),
      'Music',
      () => st.get().musicVolume,
      (v) => st.set({ musicVolume: v }),
    );
    this.slider(
      root,
      x0,
      rowY(1),
      'Sound effects',
      () => st.get().sfxVolume,
      (v) => st.set({ sfxVolume: v }),
    );
    this.segmented(root, x0, rowY(2), 'Graphics');
    this.toggle(
      root,
      x0,
      rowY(3),
      'Auto-start default',
      () => st.get().autoStart,
      (v) => st.set({ autoStart: v }),
    );
    this.toggle(
      root,
      x0,
      rowY(4),
      'Unlock all (next match)',
      () => st.get().unlockAll,
      (v) => st.set({ unlockAll: v }),
    );
    // P5-53: Reduce motion. P5-58: written through this panel's store (Settings.reduceMotion),
    // so a later volume/graphics change can't write a stale value back; motion prefs follow live.
    this.toggle(
      root,
      x0,
      rowY(5),
      'Reduce motion',
      () => effectiveReduceMotion(st.get(), osPrefersReducedMotion()),
      (v) => {
        st.set({ reduceMotion: v });
        applySettingsToMotion(st.get());
      },
    );
    // P4-25: How to play (both contexts) and Replay tutorial (menu only).
    this.actionRow(root, x0, rowY(U.actionRowIndex), 'How to play', 'Open', () => {
      if (this.help?.isOpen) return;
      this.help = openHelpPanel(this.scene, { onClose: () => (this.help = null) });
    });
    if (this.opts.context === 'menu') {
      const note = s.add
        .text(
          x0 + U.padX,
          rowY(U.actionRowIndex + 1) + U.minTouch + 2,
          '',
          textStyle(FS_BODY - 4, T.green, false),
        )
        .setOrigin(0, 0);
      root.add(note);
      this.actionRow(root, x0, rowY(U.actionRowIndex + 1), 'Replay tutorial', 'Replay', () => {
        setTutorialDone(false);
        note.setText('The tutorial will show on your next Easy Dustfall game.');
      });
    }

    const by = settingsButtonRects(this.opts.context === 'menu' ? 'menu' : 'pause').primary.y; // P4-30
    const bw = w - U.padX * 2;
    root.add(
      makeButton(s, {
        x: x0 + U.padX,
        y: by,
        w: bw,
        h: U.buttonH,
        label: this.opts.context === 'menu' ? 'Close' : 'Resume',
        fontSize: FS_BIG,
        fill: C.green,
        shade: C.greenDark,
        onClick: () => this.opts.onResume(),
      }),
    );
    const half = (bw - 12) / 2;
    const row2 = by + U.buttonH + 12;
    if (this.opts.context === 'menu') {
      if (this.opts.saveCodes) this.saveCodeRow(root, x0 + U.padX, row2, half);
      return;
    }
    root.add(
      makeButton(s, {
        x: x0 + U.padX,
        y: row2,
        w: half,
        h: U.minTouch,
        label: 'Restart',
        fill: C.orange,
        shade: C.orangeDark,
        onClick: () => this.opts.onRestart(),
      }),
    );
    root.add(
      makeButton(s, {
        x: x0 + U.padX + half + 12,
        y: row2,
        w: half,
        h: U.minTouch,
        label: 'Quit to menu',
        fill: C.grey,
        shade: 0x5b6577,
        onClick: () => this.opts.onQuit(),
      }),
    );
    const abandon = this.opts.onQuitNoSave;
    if (!abandon) return;
    const row3 = row2 + U.minTouch + 12;
    if (!this.confirmingAbandon) {
      root.add(
        makeButton(s, {
          x: x0 + U.padX,
          y: row3,
          w: bw,
          h: U.minTouch,
          label: 'Quit without saving',
          fill: C.red,
          shade: 0xb02f2f,
          onClick: () => {
            this.confirmingAbandon = true;
            this.rebuild();
          },
        }),
      );
      return;
    }
    root.add(
      makeButton(s, {
        x: x0 + U.padX,
        y: row3,
        w: half,
        h: U.minTouch,
        label: 'Give up this match',
        fontSize: FS_BODY - 2,
        fill: C.red,
        shade: 0xb02f2f,
        onClick: () => abandon(),
      }),
    );
    root.add(
      makeButton(s, {
        x: x0 + U.padX + half + 12,
        y: row3,
        w: half,
        h: U.minTouch,
        label: 'Keep playing',
        fontSize: FS_BODY - 2,
        fill: C.green,
        shade: C.greenDark,
        onClick: () => {
          this.confirmingAbandon = false;
          this.rebuild();
        },
      }),
    );
  }

  /** P3-22: Copy Save Code / Import Save Code, with a status line under them. */
  private saveCodeRow(root: Container, x: number, y: number, half: number): void {
    const s = this.scene;
    const meta = this.opts.saveCodes;
    if (!meta) return;
    const status = s.add
      .text(this.cx, y + U.minTouch + 18, '', {
        ...textStyle(FS_BODY - 2, T.green, false),
        align: 'center',
        wordWrap: { width: U.panel.w - U.padX * 2 },
      })
      .setOrigin(0.5, 0);
    const say = (t: string): void => void status.setText(t);
    root.add(
      makeButton(s, {
        x,
        y,
        w: half,
        h: U.minTouch,
        label: 'Copy Save Code',
        fontSize: FS_BODY - 2,
        fill: C.cyan,
        shade: C.cyanDark,
        onClick: () => void copySaveCode(meta).then(say),
      }),
    );
    root.add(
      makeButton(s, {
        x: x + half + 12,
        y,
        w: half,
        h: U.minTouch,
        label: 'Import Save Code',
        fontSize: FS_BODY - 2,
        fill: C.orange,
        shade: C.orangeDark,
        onClick: () => openImportDialog(meta, say),
      }),
    );
    root.add(status);
  }

  /** P4-25: a label on the left and an action button on the right. */
  private actionRow(
    root: Container,
    x0: number,
    y: number,
    label: string,
    action: string,
    onClick: () => void,
  ): void {
    this.label(root, x0, y, label);
    root.add(
      makeButton(this.scene, {
        x: x0 + U.panel.w - U.padX - U.actionW,
        y,
        w: U.actionW,
        h: U.minTouch,
        label: action,
        fontSize: FS_BODY + 2,
        fill: C.orange,
        shade: C.orangeDark,
        onClick,
      }),
    );
  }

  private label(root: Container, x: number, y: number, text: string): void {
    root.add(
      this.scene.add
        .text(x + U.padX, y + U.minTouch / 2, text, textStyle(FS_BODY + 2, T.white))
        .setOrigin(0, 0.5),
    );
  }

  private slider(
    root: Container,
    x0: number,
    y: number,
    label: string,
    get: () => number,
    set: (v: number) => void,
  ): void {
    const s = this.scene;
    this.label(root, x0, y, label);
    const trackX = x0 + U.panel.w - U.padX - 80 - U.trackW;
    const cy = y + U.minTouch / 2;
    const g = s.add.graphics();
    const pct = s.add
      .text(x0 + U.panel.w - U.padX, cy, '', textStyle(FS_BODY, T.yellow))
      .setOrigin(1, 0.5);
    const redraw = (): void => {
      const v = get();
      g.clear();
      g.fillStyle(C.panelDeep, 1);
      g.fillRoundedRect(trackX, cy - U.trackH / 2, U.trackW, U.trackH, U.trackH / 2);
      g.fillStyle(C.cyan, 1);
      g.fillRoundedRect(
        trackX,
        cy - U.trackH / 2,
        Math.max(U.trackH, v * U.trackW),
        U.trackH,
        U.trackH / 2,
      );
      g.lineStyle(OUTLINE_W, C.ink, 1);
      g.strokeRoundedRect(trackX, cy - U.trackH / 2, U.trackW, U.trackH, U.trackH / 2);
      const hx = sliderXFromValue(v, trackX, U.trackW);
      g.fillStyle(C.white, 1);
      g.fillCircle(hx, cy, U.handleR);
      g.strokeCircle(hx, cy, U.handleR);
      pct.setText(formatVolume(v));
    };
    this.redraws.push(redraw);
    redraw();
    root.add([g, pct]);
    const apply = (px: number): void => set(sliderValueFromX(px, trackX, U.trackW, U.volumeStep));
    const hit = s.add
      .rectangle(
        trackX + U.trackW / 2,
        cy,
        U.trackW + U.handleR * 2 + 16,
        U.minTouch,
        0xffffff,
        0.001,
      )
      .setInteractive({ useHandCursor: true });
    hit.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.dragging = { move: apply };
      apply(p.x);
    });
    root.add(hit);
  }

  private segmented(root: Container, x0: number, y: number, label: string): void {
    const s = this.scene;
    this.label(root, x0, y, label);
    const segW = 110; // P5-30: three segments (Auto / Low / High)
    const sx = x0 + U.panel.w - U.padX - segW * GRAPHICS_OPTIONS.length;
    const g = s.add.graphics();
    const texts = GRAPHICS_OPTIONS.map((k, i) =>
      s.add
        .text(
          sx + segW * i + segW / 2,
          y + U.minTouch / 2,
          GRAPHICS_LABELS[k],
          textStyle(FS_BODY, T.white),
        )
        .setOrigin(0.5),
    );
    const redraw = (): void => {
      const cur = this.opts.store.get().graphics;
      g.clear();
      GRAPHICS_OPTIONS.forEach((k, i) => {
        const on = cur === k;
        roundedBox(
          g,
          sx + segW * i,
          y,
          segW,
          U.minTouch,
          on ? C.cyanDark : C.panelDeep,
          14,
          on ? C.cyan : C.ink,
        );
        (texts[i] as Phaser.GameObjects.Text).setColor(on ? T.white : T.grey);
      });
    };
    this.redraws.push(redraw);
    redraw();
    root.add([g, ...texts]);
    GRAPHICS_OPTIONS.forEach((k, i) => {
      const hit = s.add
        .rectangle(sx + segW * i + segW / 2, y + U.minTouch / 2, segW, U.minTouch, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerup', () => this.opts.store.set({ graphics: k }));
      root.add(hit);
    });
  }

  private toggle(
    root: Container,
    x0: number,
    y: number,
    label: string,
    get: () => boolean,
    set: (on: boolean) => void,
  ): void {
    const s = this.scene;
    this.label(root, x0, y, label);
    const sw = { w: 84, h: U.minTouch - 8 };
    const sx = x0 + U.panel.w - U.padX - sw.w;
    const sy = y + 4;
    const g = s.add.graphics();
    const redraw = (): void => {
      const on = get();
      g.clear();
      roundedBox(g, sx, sy, sw.w, sw.h, on ? C.green : C.panelDeep, sw.h / 2);
      const kx = on ? sx + sw.w - sw.h / 2 : sx + sw.h / 2;
      g.fillStyle(C.white, 1);
      g.fillCircle(kx, sy + sw.h / 2, sw.h / 2 - 7);
      g.lineStyle(2, C.ink, 1);
      g.strokeCircle(kx, sy + sw.h / 2, sw.h / 2 - 7);
    };
    this.redraws.push(redraw);
    redraw();
    root.add(g);
    const hit = s.add
      .rectangle(
        x0 + U.panel.w / 2,
        y + U.minTouch / 2,
        U.panel.w - U.padX * 2,
        U.minTouch,
        0xffffff,
        0.001,
      )
      .setInteractive({ useHandCursor: true });
    hit.on('pointerup', () => set(!get()));
    root.add(hit);
  }
}
