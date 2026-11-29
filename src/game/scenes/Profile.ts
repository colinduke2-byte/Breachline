import Phaser from 'phaser';
import { sharedAudio } from '@audio/index';
import { standardContent } from '@data/standard';
import { sharedMeta, type MetaService } from '@meta/service';
import { SettingsStore } from '@meta/settings';
import { GAME_WIDTH } from '../layout';
import { C, FS_BIG, FS_BODY, OUTLINE_W, T } from '../ui/hud/theme';
import { makeButton, makeIcon, roundedBox, textStyle } from '../ui/hud/widgets';
import { MEDAL_BOARD_UI as MB, PROFILE_UI as P } from '../ui/profile/config';
import { medalBoardView } from '../ui/profile/medalBoardView';
import { drawMedal } from '../ui/profile/medalDraw';
import { loadModeRecords } from '@meta/modeRecords';
import { MapDefSchema } from '@data/schemas';
import {
  dropOwnedLabel,
  dropRows,
  fmtInt,
  levelView,
  statRows,
  tryBuyDrop,
  unlockRows,
  type ProfileContent,
} from '../ui/profile/view';
import { installRotateOverlay } from '../ui/rotateOverlay';
import { drawMenuBackdrop, titleStyle } from './MenuBackdrop';
import { installSceneTransitions } from '../ui/transitions'; // P5-51

/** The content lists the profile reads. `supportDrops` fills in with P3-02's content. */
export function defaultProfileContent(): ProfileContent {
  const c = standardContent as unknown as Partial<ProfileContent>;
  return {
    towers: c.towers ?? [],
    heroes: c.heroes ?? [],
    supportDrops: c.supportDrops ?? [],
  };
}

export interface ProfileSceneData {
  /** Tests and screenshots inject content; the game uses `standardContent`. */
  content?: ProfileContent;
}

/**
 * Profile (P3-22), opened from the main menu: level badge + XP bar, Shards, stats, the tower
 * unlock list with per-tower XP toward T3 / T4, and the Support Drop shop.
 */
export class ProfileScene extends Phaser.Scene {
  private content: ProfileContent = defaultProfileContent();
  private meta: MetaService | null = null;
  private ui!: Phaser.GameObjects.Container;
  private message = '';
  private showMedals = false; // P5-67
  private token = 0;

  constructor() {
    super('Profile');
  }

  init(data: ProfileSceneData): void {
    this.content = data?.content ?? defaultProfileContent();
    this.message = '';
    this.showMedals = false;
  }

  create(): void {
    installSceneTransitions(this); // P5-51
    sharedAudio().setMusicMode('menu');
    drawMenuBackdrop(this);
    const removeRotate = installRotateOverlay();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, removeRotate);
    this.add
      .text(GAME_WIDTH / 2, P.title.y, 'PROFILE', titleStyle(54))
      .setOrigin(0.5)
      .setDepth(5);
    this.ui = this.add.container(0, 0).setDepth(10);
    this.input.keyboard?.on('keydown-ESC', () => this.back());
    const token = ++this.token;
    void sharedMeta().then((m) => {
      if (token !== this.token || !this.sys.isActive()) return;
      this.meta = m;
      this.render();
    });
  }

  private back(): void {
    this.scene.start('Menu');
  }

  private buy(dropId: string): void {
    const meta = this.meta;
    if (!meta) return;
    const r = tryBuyDrop(meta.profile, this.content, dropId, meta.now());
    if (r.ok) meta.commit(r.profile);
    this.message = r.text;
    this.render();
  }

  private panel(x: number, y: number, w: number, h: number): void {
    const g = this.add.graphics();
    roundedBox(g, x, y, w, h, C.panelFill, 20, C.ink, 0.94);
    this.ui.add(g);
  }

  private bar(x: number, y: number, w: number, h: number, frac: number, fill: number): void {
    const g = this.add.graphics();
    g.fillStyle(C.panelDeep, 1);
    g.fillRoundedRect(x, y, w, h, h / 2);
    if (frac > 0) {
      g.fillStyle(fill, 1);
      g.fillRoundedRect(x, y, Math.max(h, w * frac), h, h / 2);
    }
    g.lineStyle(OUTLINE_W, C.ink, 1);
    g.strokeRoundedRect(x, y, w, h, h / 2);
    this.ui.add(g);
  }

  private text(x: number, y: number, s: string, style: Phaser.Types.GameObjects.Text.TextStyle) {
    const t = this.add.text(x, y, s, style);
    this.ui.add(t);
    return t;
  }

  private icon(key: string, x: number, y: number, size: number, dim = false): void {
    const ic = makeIcon(this, key, size, dim);
    ic.setPosition(x, y);
    this.ui.add(ic);
  }

  private render(): void {
    this.ui.removeAll(true);
    const meta = this.meta;
    if (!meta) return;
    const profile = meta.profile;
    const unlockAll = new SettingsStore().get().unlockAll;

    if (this.showMedals) {
      this.renderMedals(profile);
    } else {
      this.renderLeft(profile);
      this.renderTowers(unlockRows(this.content, profile, unlockAll));
      this.renderShop(profile);
    }
    // P5-67: toggle between the profile and the medal board
    this.ui.add(
      makeButton(this, {
        ...MB.toggle,
        label: this.showMedals ? 'Profile' : 'Medals',
        fontSize: FS_BIG,
        fill: C.orange,
        shade: C.orangeDark,
        onClick: () => {
          this.showMedals = !this.showMedals;
          this.render();
        },
      }),
    );

    this.ui.add(
      makeButton(this, {
        ...P.back,
        label: 'Back',
        fontSize: FS_BIG,
        fill: C.grey,
        shade: 0x5b6577,
        onClick: () => this.back(),
      }),
    );
  }

  /** P5-67: maps x {Easy, Medium, Hard, Breach} plus the mode medals, from `medalBoard()`. */
  private renderMedals(profile: MetaService['profile']): void {
    const maps = ((standardContent.maps ?? []) as unknown[]).map((m) => {
      const d = MapDefSchema.parse(m);
      return { id: d.id, name: d.name };
    });
    const view = medalBoardView(profile, loadModeRecords(), maps);
    const a = MB.maps;
    this.panel(a.x, a.y, a.w, a.h);
    this.text(a.nameX, 134, 'MEDALS', textStyle(FS_BODY, T.cyan)).setOrigin(0, 0.5);
    this.text(
      a.x + a.w - 24,
      134,
      `${view.earned} / ${view.total} earned`,
      textStyle(FS_BODY - 2, T.grey, false),
    ).setOrigin(1, 0.5);
    view.headers.forEach((h, k) => {
      this.text(
        a.slotsX + k * MB.slotW + MB.slotW / 2,
        a.headY,
        h,
        textStyle(FS_BODY - 4, h === 'Breach' ? T.orange : T.grey, false),
      ).setOrigin(0.5);
    });
    const rowH = Math.min(a.maxRowH, (a.y + a.h - a.firstY - 16) / Math.max(1, view.rows.length));
    view.rows.forEach((r, i) => {
      const y = a.firstY + i * rowH;
      this.text(
        a.nameX,
        y + rowH / 2,
        r.name,
        textStyle(FS_BODY, r.highest ? T.white : T.grey),
      ).setOrigin(0, 0.5);
      r.slots.forEach((s, k) => {
        const x = a.slotsX + k * MB.slotW + MB.slotW / 2;
        drawMedal(
          this,
          this.ui,
          s.locked ? 'icon-lock' : s.textureKey,
          x - 34,
          y + rowH / 2,
          Math.min(MB.slotIcon, rowH - 8),
          { dim: s.dim },
        );
        if (s.caption)
          this.text(
            x + 10,
            y + rowH / 2,
            s.caption,
            textStyle(FS_BODY - 8, s.style ? T.green : T.grey, false),
          ).setOrigin(0, 0.5);
      });
    });
    const b = MB.modes;
    this.panel(b.x, b.y, b.w, b.h);
    this.text(b.x + 24, 134, 'MODE MEDALS', textStyle(FS_BODY, T.cyan)).setOrigin(0, 0.5);
    view.modes.forEach((m, i) => {
      const y = b.firstY + i * (b.cardH + 14);
      const g = this.add.graphics();
      roundedBox(g, b.x + 14, y, b.w - 28, b.cardH, C.panelDeep, 14);
      this.ui.add(g);
      drawMedal(this, this.ui, m.textureKey, b.x + 70, y + b.cardH / 2, MB.modeIcon, {
        dim: m.style === null,
        ringStyle: m.style,
      });
      this.text(b.x + 136, y + 28, m.name, textStyle(FS_BIG, T.white)).setOrigin(0, 0);
      this.text(
        b.x + 136,
        y + 72,
        m.label,
        textStyle(FS_BODY, m.style ? T.green : T.grey),
      ).setOrigin(0, 0);
      this.text(b.x + 136, y + 104, m.progress, textStyle(FS_BODY - 4, T.grey, false)).setOrigin(
        0,
        0,
      );
    });
  }

  private renderLeft(profile: MetaService['profile']): void {
    const { x, w } = P.left;
    this.panel(x, 110, w, 670);
    const lv = levelView(profile);
    if (this.textures.exists('badge-level')) {
      this.ui.add(this.add.image(x + 80, 200, 'badge-level').setDisplaySize(112, 112));
    }
    this.text(x + 80, 202, String(lv.level), textStyle(46, T.white)).setOrigin(0.5);
    this.text(x + 160, 160, 'LEVEL', textStyle(FS_BODY, T.grey)).setOrigin(0, 0.5);
    this.text(
      x + 160,
      196,
      lv.maxed ? 'Max level' : `Level ${lv.level}`,
      textStyle(FS_BIG),
    ).setOrigin(0, 0.5);
    this.bar(x + 24, 268, w - 48, P.bar.h, lv.frac, C.cyan);
    this.text(x + w / 2, 306, lv.label, textStyle(FS_BODY - 2, T.white, false)).setOrigin(0.5);

    // Shards
    this.icon('icon-shard', x + 50, 372, 52);
    this.text(x + 94, 372, fmtInt(profile.shards), textStyle(FS_BIG + 6, T.yellow)).setOrigin(
      0,
      0.5,
    );
    this.text(x + w - 24, 372, 'Shards', textStyle(FS_BODY, T.grey)).setOrigin(1, 0.5);

    // Stats
    let y = 430;
    this.text(x + 24, y, 'STATS', textStyle(FS_BODY, T.cyan)).setOrigin(0, 0.5);
    y += 34;
    for (const [label, value] of statRows(profile)) {
      this.text(x + 24, y, label, textStyle(FS_BODY, T.grey, false)).setOrigin(0, 0.5);
      this.text(x + w - 24, y, value, textStyle(FS_BODY, T.white)).setOrigin(1, 0.5);
      y += 38;
    }
  }

  private renderTowers(rows: ReturnType<typeof unlockRows>): void {
    const { x, w, rowH, firstY } = P.mid;
    this.panel(x, 110, w, 670);
    this.text(x + 24, 134, 'ARSENAL', textStyle(FS_BODY, T.cyan)).setOrigin(0, 0.5);
    this.text(
      x + w - 24,
      134,
      'XP to Tier 3 / Tier 4',
      textStyle(FS_BODY - 4, T.grey, false),
    ).setOrigin(1, 0.5);
    rows.forEach((r, i) => {
      const y = firstY + 10 + i * rowH;
      if (y + rowH > 770) return;
      this.icon(r.iconKey, x + 44, y + rowH / 2 - 4, P.iconSize, !r.unlocked);
      this.text(x + 84, y + 8, r.name, textStyle(FS_BODY, r.unlocked ? T.white : T.grey)).setOrigin(
        0,
        0,
      );
      this.text(
        x + 84,
        y + 34,
        r.unlocked
          ? r.kind === 'hero'
            ? 'Hero unlocked'
            : 'Unlocked'
          : `Unlocks at level ${r.unlockLevel}`,
        textStyle(FS_BODY - 4, r.unlocked ? T.green : T.orange, false),
      ).setOrigin(0, 0);
      r.gates.forEach((g, k) => {
        const bx = x + w - 24 - P.gateBar.w * 2 - 14 + k * (P.gateBar.w + 14);
        const dim = !r.unlocked;
        this.bar(
          bx,
          y + 14,
          P.gateBar.w,
          P.gateBar.h,
          dim ? 0 : g.frac,
          g.done ? C.green : C.orange,
        );
        this.text(
          bx + P.gateBar.w / 2,
          y + 40,
          g.done
            ? `T${g.tier} open`
            : `T${g.tier}: ${fmtInt(Math.min(r.xp, g.need))}/${fmtInt(g.need)}`,
          textStyle(FS_BODY - 6, dim ? T.grey : T.white, false),
        ).setOrigin(0.5, 0);
      });
    });
  }

  private renderShop(profile: MetaService['profile']): void {
    const { x, w, rowH, firstY } = P.right;
    this.panel(x, 110, w, 670);
    this.text(x + 24, 134, 'SUPPORT DROPS', textStyle(FS_BODY, T.cyan)).setOrigin(0, 0.5);
    this.icon('icon-shard', x + w - 100, 134, 32);
    this.text(x + w - 24, 134, fmtInt(profile.shards), textStyle(FS_BODY, T.yellow)).setOrigin(
      1,
      0.5,
    );
    const rows = dropRows(this.content, profile);
    if (rows.length === 0) {
      this.text(x + w / 2, 300, 'No drops in the shop yet.', {
        ...textStyle(FS_BODY, T.grey, false),
        wordWrap: { width: w - 60 },
        align: 'center',
      }).setOrigin(0.5);
    }
    rows.forEach((r, i) => {
      const y = firstY + 6 + i * (rowH - 20);
      const g = this.add.graphics();
      roundedBox(g, x + 14, y, w - 28, rowH - 30, C.panelDeep, 14);
      this.ui.add(g);
      this.icon(r.iconKey, x + 56, y + (rowH - 30) / 2, 56);
      this.text(x + 100, y + 10, r.name, textStyle(FS_BODY, T.white)).setOrigin(0, 0);
      this.text(
        x + 100,
        y + 38,
        dropOwnedLabel(r),
        textStyle(FS_BODY - 6, T.grey, false),
      ).setOrigin(0, 0);
      this.text(
        x + 100,
        y + 62,
        `${fmtInt(r.cost)} Shards`,
        textStyle(FS_BODY - 2, T.yellow),
      ).setOrigin(0, 0);
      const can = r.affordable && !r.full;
      this.ui.add(
        makeButton(this, {
          x: x + w - 28 - P.buyBtn.w,
          y: y + (rowH - 30 - P.buyBtn.h) / 2 + 10,
          w: P.buyBtn.w,
          h: P.buyBtn.h,
          label: 'Buy',
          fontSize: FS_BODY + 2,
          fill: can ? C.green : C.panelFill,
          shade: can ? C.greenDark : C.ink,
          dim: !can,
          onClick: () => this.buy(r.id),
        }),
      );
    });
    this.text(x + w / 2, 756, this.message, {
      ...textStyle(FS_BODY - 2, T.green, false),
      wordWrap: { width: w - 40 },
      align: 'center',
    }).setOrigin(0.5, 1);
  }
}
