import { standardContent } from '@data/standard';
import { GAME_VERSION } from '@data/tutorial';
import Phaser from 'phaser';
import { sharedAudio } from '@audio/index';
import { SettingsStore } from '@meta/settings';
import { sharedMeta, sharedMetaIfReady, type MetaService } from '@meta/service'; // P3-01
import { loadBackground } from '../assets/manifest';
import { GAME_HEIGHT, GAME_WIDTH } from '../layout';
import { C, FS_BIG, FS_BODY, T } from '../ui/hud/theme';
import { makeButton, textStyle } from '../ui/hud/widgets';
import { SettingsPanel } from '../ui/settings';
import { openHelpPanel, type HelpPanelHandle } from '../ui/help'; // P4-25
import { installRotateOverlay } from '../ui/rotateOverlay';
import { startScene } from './lazy';
import { openCreditsPanel } from './Credits';
import { claimAndShowCrate } from '../ui/daily/crate'; // P5-58
import { addTitleGlint, drawMenuBackdrop, titleStyle } from './MenuBackdrop';
import { installSceneTransitions } from '../ui/transitions'; // P5-51

/** P4-11: the storage warning's font size (small, bottom, centred). */
const STORAGE_WARNING_FONT = 20;

/** Menu music (G2b-F2): the shared audio plays the menu loop at the saved volume. */
function startMenuMusic(): void {
  const audio = sharedAudio();
  const st = new SettingsStore().get();
  audio.setMusicVolume(st.musicVolume);
  audio.setSfxVolume(st.sfxVolume);
  audio.setMusicMode('menu');
}

/** Main menu (P2-23): Play → map select, Settings (the shared panel), Credits (stub). */
export class MenuScene extends Phaser.Scene {
  private settingsPanel: SettingsPanel | null = null;
  private credits: Phaser.GameObjects.Container | null = null;
  private help: HelpPanelHandle | null = null; // P4-25

  constructor() {
    super('Menu');
  }

  create(): void {
    installSceneTransitions(this); // P5-51
    startMenuMusic();
    drawMenuBackdrop(this, { live: true }); // P7-21
    const removeRotate = installRotateOverlay();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, removeRotate);
    const title = this.add
      .text(GAME_WIDTH / 2, 190, 'BREACHLINE', {
        ...titleStyle(150),
        color: T.yellow,
      })
      .setOrigin(0.5)
      .setDepth(5);
    addTitleGlint(this, title); // P7-21
    this.add
      .text(GAME_WIDTH / 2, 300, 'Hold the line. Pop the swarm.', textStyle(FS_BIG, T.cyan))
      .setOrigin(0.5)
      .setDepth(5);

    const w = 440;
    const x = GAME_WIDTH / 2 - w / 2;
    const btn = (
      y: number,
      h: number,
      label: string,
      fill: number,
      shade: number,
      fn: () => void,
    ) =>
      makeButton(this, {
        x,
        y,
        w,
        h,
        label,
        fontSize: h > 90 ? 44 : FS_BIG,
        fill,
        shade,
        onClick: fn,
      }).setDepth(5);
    btn(380, 110, 'Play', C.green, C.greenDark, () => this.scene.start('MapSelect'));
    // P3-21 + P3-22: Research and Profile share the row under Play; Settings and Credits share
    // the next row, so the Continue button (y 704) keeps its place.
    const half = (w - 12) / 2;
    const halfBtn = (
      dx: number,
      y: number,
      label: string,
      fill: number,
      shade: number,
      fn: () => void,
    ) =>
      makeButton(this, {
        x: x + dx,
        y,
        w: half,
        h: 76,
        label,
        fontSize: FS_BIG,
        fill,
        shade,
        onClick: fn,
      }).setDepth(5);
    halfBtn(0, 512, 'Research', C.orange, C.orangeDark, () => startScene(this, 'Research')); // P4-02 lazy
    halfBtn(half + 12, 512, 'Profile', C.orange, C.orangeDark, () => this.openProfile());
    halfBtn(0, 608, 'Settings', C.cyan, C.cyanDark, () => this.openSettings());
    halfBtn(half + 12, 608, 'Credits', C.grey, 0x5b6577, () => this.openCredits());
    // P5-58: Labs (P5-63), Stats and Bestiary (P5-65) in a side column right of the main one
    // (rows 512 / 608 / 704, so Continue keeps its place). All lazy scenes with their own Back.
    const side = (y: number, label: string, key: 'Labs' | 'Stats' | 'Bestiary') =>
      makeButton(this, {
        x: x + w + 24,
        y,
        w: 220,
        h: 76,
        label,
        fontSize: FS_BIG,
        fill: C.cyan,
        shade: C.cyanDark,
        onClick: () => startScene(this, key),
      }).setDepth(5);
    side(512, 'Labs', 'Labs');
    side(608, 'Stats', 'Stats');
    side(704, 'Bestiary', 'Bestiary');
    // end P5-58

    // P4-25: "How to play" (round "?" button, top right; also reachable from Settings).
    makeButton(this, {
      x: GAME_WIDTH - 20 - 76,
      y: 20,
      w: 76,
      h: 76,
      label: '?',
      fontSize: 44,
      fill: C.cyan,
      shade: C.cyanDark,
      onClick: () => this.openHelp(),
    }).setDepth(5);

    // P3-01: "Continue match" once the profile has loaded, plus one-shot save notices.
    const token = ++this.createToken;
    void sharedMeta().then((meta) => {
      if (token !== this.createToken || !this.sys.isActive()) return; // 1.4.1: menu already left
      // P4-11 N4: a failed read / write is retried on entering the menu and when the tab returns.
      if (meta.storageWarning) void meta.retryStorage();
      const onVisible = () => {
        if (!document.hidden && meta.storageWarning) void meta.retryStorage();
      };
      document.addEventListener('visibilitychange', onVisible);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
        document.removeEventListener('visibilitychange', onVisible),
      );
      this.showMeta(meta);
    });
    // P5-58 (P5-65): the daily reward crate, once per UTC day, over the menu
    if (!navigator.webdriver) void claimAndShowCrate(this);

    this.add
      .text(GAME_WIDTH - 20, GAME_HEIGHT - 16, GAME_VERSION, textStyle(18, T.grey, false))
      .setOrigin(1, 1)
      .setDepth(5);
    this.input.keyboard?.on('keydown-ESC', () => {
      this.help?.close();
      this.settingsPanel?.close();
      this.closeCredits();
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.help?.close();
      this.help = null;
      this.settingsPanel?.destroy();
      this.settingsPanel = null;
      this.credits = null;
      this.storageLine = null; // 1.4.1: died with the scene; the next menu makes its own
    });
  }

  private createToken = 0;

  /** P3-01: the Continue button (when a match save exists) and save notices as a toast. */
  private showMeta(meta: MetaService): void {
    const save = meta.matchSave;
    if (save) {
      // 1.4.1: fetch its map art now, so Continue opens without the "Loading map" veil
      const map = standardContent.maps?.find((m) => m.id === save.config.mapId);
      if (map) loadBackground(this, map.backgroundKey, () => undefined);
      const w = 640;
      makeButton(this, {
        x: GAME_WIDTH / 2 - w / 2,
        y: 704,
        w,
        h: 76,
        label: `Continue match (${save.label.mapName}, Round ${save.label.round})`,
        fontSize: FS_BODY + 4,
        fill: C.yellow,
        shade: 0xc9a21c,
        onClick: () => this.scene.start('Game', { resume: true }),
      }).setDepth(5);
    }
    // P4-11: persistent while progress isn't being saved (re-read: it can clear after a retry).
    this.showStorageWarning(meta);
    const notes = meta.takeNotices();
    if (notes.length > 0) {
      const t = this.add
        .text(GAME_WIDTH / 2, 830, notes.join('\n'), {
          ...textStyle(FS_BODY, T.white),
          align: 'center',
          wordWrap: { width: 1200 },
        })
        .setOrigin(0.5)
        .setDepth(6);
      this.time.delayedCall(6000, () => t.destroy());
    }
  }

  private storageLine: Phaser.GameObjects.Text | null = null;

  private showStorageWarning(meta: MetaService): void {
    const sync = () => {
      const text = meta.storageWarning;
      if (!text) {
        this.storageLine?.destroy();
        this.storageLine = null;
        return;
      }
      if (!this.storageLine)
        this.storageLine = this.add
          .text(GAME_WIDTH / 2, GAME_HEIGHT - 16, text, {
            ...textStyle(STORAGE_WARNING_FONT, T.orange, false),
            align: 'center',
            wordWrap: { width: 1200 },
          })
          .setOrigin(0.5, 1)
          .setDepth(6);
      else this.storageLine.setText(text);
    };
    sync();
    this.time.addEvent({ delay: 2000, loop: true, callback: sync });
  }

  private openHelp(): void {
    if (this.help?.isOpen || this.settingsPanel?.isOpen || this.credits) return;
    this.help = openHelpPanel(this, { onClose: () => (this.help = null) });
  }

  private openProfile(): void {
    if (this.settingsPanel?.isOpen || this.credits) return;
    startScene(this, 'Profile'); // P4-02 lazy chunk
  }

  private openSettings(): void {
    if (this.settingsPanel?.isOpen || this.credits) return;
    const menuStore = this.settingsPanel ? null : new SettingsStore();
    menuStore?.subscribe((st, changed) => {
      if (changed.includes('musicVolume')) sharedAudio().setMusicVolume(st.musicVolume);
      if (changed.includes('sfxVolume')) sharedAudio().setSfxVolume(st.sfxVolume);
    });
    this.settingsPanel ??= new SettingsPanel(this, {
      store: menuStore ?? new SettingsStore(),
      context: 'menu',
      saveCodes: sharedMetaIfReady() ?? undefined, // P3-22: Copy / Import Save Code
      onResume: () => this.settingsPanel?.close(),
      onRestart: () => {},
      onQuit: () => {},
    });
    this.settingsPanel.open();
  }

  private openCredits(): void {
    if (this.credits || this.settingsPanel?.isOpen) return;
    this.credits = openCreditsPanel(this, () => this.closeCredits()); // P4-10: scenes/Credits.ts
  }

  private closeCredits(): void {
    this.credits?.destroy();
    this.credits = null;
  }
}
