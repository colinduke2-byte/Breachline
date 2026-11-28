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
import type { Settings, SettingsStore } from '../../../meta/settings';
import { SETTINGS_UI as U } from './settingsConfig';
import { formatVolume, sliderValueFromX, sliderXFromValue } from './sliderMath';

export interface SettingsPanelOptions {
  store: SettingsStore;
  onResume: () => void;
  onRestart: () => void;
  /** Quit to menu. There is no menu scene yet, so the scene may leave this a no-op. */
  onQuit: () => void;
}

type Container = Phaser.GameObjects.Container;

export class SettingsPanel {
  private root: Container | null = null;
  private dragging: { move: (x: number) => void } | null = null;
  private readonly redraws: (() => void)[] = [];
  private note: Phaser.GameObjects.Text | null = null;
  private noteTimer: Phaser.Time.TimerEvent | null = null;
  private readonly offStore: () => void;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly opts: SettingsPanelOptions,
  ) {
    this.offStore = opts.store.subscribe(() => {
      for (const fn of this.redraws) fn();
    });
    scene.input.on('pointermove', this.onMove, this);
    scene.input.on('pointerup', this.endDrag, this);
    scene.input.on('pointerupoutside', this.endDrag, this);
  }

  get isOpen(): boolean {
    return this.root !== null;
  }

  open(): void {
    if (this.root) return;
    this.build();
  }

  close(): void {
    this.noteTimer?.remove();
    this.noteTimer = null;
    this.note = null;
    this.dragging = null;
    this.redraws.length = 0;
    this.root?.destroy();
    this.root = null;
  }

  destroy(): void {
    this.close();
    this.offStore();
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
    const x0 = U.centerX - w / 2;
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
        .text(U.centerX, y0 + 44, 'PAUSED', {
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
    this.toggle(root, x0, rowY(3), 'Auto-start default', 'autoStart');
    this.toggle(root, x0, rowY(4), 'Unlock all', 'unlockAll');

    const by = y0 + U.firstRowY + 5 * U.rowH + 14;
    const bw = w - U.padX * 2;
    root.add(
      makeButton(s, {
        x: x0 + U.padX,
        y: by,
        w: bw,
        h: U.buttonH,
        label: 'Resume',
        fontSize: FS_BIG,
        fill: C.green,
        shade: C.greenDark,
        onClick: () => this.opts.onResume(),
      }),
    );
    const half = (bw - 12) / 2;
    root.add(
      makeButton(s, {
        x: x0 + U.padX,
        y: by + U.buttonH + 12,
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
        y: by + U.buttonH + 12,
        w: half,
        h: U.minTouch,
        label: 'Quit to menu',
        fill: C.grey,
        shade: 0x5b6577,
        onClick: () => {
          // TODO(menu): there is no menu scene yet (Phase 3). The scene decides what Quit does.
          this.opts.onQuit();
          this.showNote('Main menu arrives in a later update');
        },
      }),
    );
    this.note = s.add
      .text(U.centerX, y0 + h - 22, '', textStyle(FS_BODY, T.orange, false))
      .setOrigin(0.5);
    root.add(this.note);
  }

  private showNote(text: string): void {
    if (!this.note) return;
    this.note.setText(text);
    this.noteTimer?.remove();
    this.noteTimer = this.scene.time.delayedCall(U.noteMs, () => this.note?.setText(''));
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
    const segW = 120;
    const sx = x0 + U.panel.w - U.padX - segW * 2;
    const g = s.add.graphics();
    const texts = (['low', 'high'] as const).map((k, i) =>
      s.add
        .text(
          sx + segW * i + segW / 2,
          y + U.minTouch / 2,
          k === 'low' ? 'Low' : 'High',
          textStyle(FS_BODY, T.white),
        )
        .setOrigin(0.5),
    );
    const redraw = (): void => {
      const cur = this.opts.store.get().graphics;
      g.clear();
      (['low', 'high'] as const).forEach((k, i) => {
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
    (['low', 'high'] as const).forEach((k, i) => {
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
    key: 'autoStart' | 'unlockAll',
  ): void {
    const s = this.scene;
    this.label(root, x0, y, label);
    const sw = { w: 84, h: U.minTouch - 8 };
    const sx = x0 + U.panel.w - U.padX - sw.w;
    const sy = y + 4;
    const g = s.add.graphics();
    const redraw = (): void => {
      const on = (this.opts.store.get() as Settings)[key];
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
    hit.on('pointerup', () =>
      this.opts.store.set({
        [key]: !(this.opts.store.get() as Settings)[key],
      } as Partial<Settings>),
    );
    root.add(hit);
  }
}
