import Phaser from 'phaser';
import { sharedAudio } from '@audio/index';
import { achievements as ACHIEVEMENT_DEFS } from '@data/progression'; // P5-66
import { standardContent } from '@data/standard';
import { loadExtras, type Extras } from '@meta/extras';
import { sharedMeta, type MetaService } from '@meta/service';
import { GAME_WIDTH } from '../layout';
import { ACH_UI } from '../ui/achievements/config'; // P5-66
import { achievementRows, pageCount, pageSlice, unlockedCount } from '../ui/achievements/view'; // P5-66
import { claimAndShowCrate } from '../ui/daily/crate';
import { C, FS_BIG, FS_BODY, OUTLINE_W, T } from '../ui/hud/theme';
import { makeButton, makeIcon, roundedBox, textStyle } from '../ui/hud/widgets';
import { installRotateOverlay } from '../ui/rotateOverlay';
import { STATS_UI as S } from '../ui/stats/config';
import {
  dailyView,
  fmtInt,
  lifetimeRows,
  resultsGrid,
  towerPopRows,
  type StatsContent,
} from '../ui/stats/view';
import { installSceneTransitions } from '../ui/transitions';
import { drawMenuBackdrop, titleStyle } from './MenuBackdrop';

export function defaultStatsContent(): StatsContent {
  const c = standardContent;
  return {
    towers: c.towers ?? [],
    heroes: c.heroes ?? [],
    maps: c.maps ?? [],
    difficulties: c.difficulties ?? [],
  };
}

export interface StatsSceneData {
  /** Tests inject content and the clock; the game uses `standardContent` and `Date.now()`. */
  content?: StatsContent;
  now?: number;
}

/**
 * Stats (P5-65): lifetime numbers, pops per tower type, results per map and difficulty, favourites,
 * play time, boss kills and the daily crate streak (with a button to open an unclaimed crate).
 * Lazy scene (see lazy.ts). Entry button: docs/requests.md "Stats and Bestiary buttons".
 */
export class StatsScene extends Phaser.Scene {
  private content: StatsContent = defaultStatsContent();
  private meta: MetaService | null = null;
  private ui!: Phaser.GameObjects.Container;
  private now: number | undefined;
  private token = 0;
  // P5-66: the Achievements tab and its page
  private tab: 'stats' | 'achievements' = 'stats';
  private achPage = 0;

  constructor() {
    super('Stats');
  }

  init(data: StatsSceneData): void {
    this.content = data?.content ?? defaultStatsContent();
    this.now = data?.now;
  }

  create(): void {
    installSceneTransitions(this);
    sharedAudio().setMusicMode('menu');
    drawMenuBackdrop(this);
    const removeRotate = installRotateOverlay();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, removeRotate);
    this.add
      .text(GAME_WIDTH / 2, S.title.y, 'STATS', titleStyle(54))
      .setOrigin(0.5)
      .setDepth(5);
    this.ui = this.add.container(0, 0).setDepth(10);
    this.input.keyboard?.on('keydown-ESC', () => this.scene.start('Menu'));
    const token = ++this.token;
    void sharedMeta().then((m) => {
      if (token !== this.token || !this.sys.isActive()) return;
      this.meta = m;
      this.render();
    });
  }

  private panel(x: number, y: number, w: number, h: number): void {
    const g = this.add.graphics();
    roundedBox(g, x, y, w, h, C.panelFill, 20, C.ink, 0.94);
    this.ui.add(g);
  }

  private text(x: number, y: number, s: string, style: Phaser.Types.GameObjects.Text.TextStyle) {
    const t = this.add.text(x, y, s, style);
    this.ui.add(t);
    return t;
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

  private render(): void {
    this.ui.removeAll(true);
    const meta = this.meta;
    if (!meta) return;
    const ex: Extras = loadExtras();
    const clock = this.now ?? Date.now(); // UI layer clock read
    const rows = achievementRows(ex, ACHIEVEMENT_DEFS);
    const { done, total } = unlockedCount(rows);
    if (this.tab === 'achievements') this.renderAchievements(rows, done, total);
    else {
      this.renderLeft(meta, ex, clock);
      this.renderTowers(ex);
      this.renderResults(ex);
    }
    this.ui.add(
      makeButton(this, {
        ...ACH_UI.toggleBtn,
        label: this.tab === 'stats' ? `Achievements ${done}/${total}` : 'Stats',
        fontSize: FS_BODY + 2,
        fill: C.orange,
        shade: C.orangeDark,
        onClick: () => {
          this.tab = this.tab === 'stats' ? 'achievements' : 'stats';
          this.render();
        },
      }),
    );
    this.ui.add(
      makeButton(this, {
        ...S.back,
        label: 'Back',
        fontSize: FS_BIG,
        fill: C.grey,
        shade: 0x5b6577,
        onClick: () => this.scene.start('Menu'),
      }),
    );
  }

  /** P5-66: the achievements list (two columns, progress bars on locked counters, paged). */
  private renderAchievements(
    rows: ReturnType<typeof achievementRows>,
    done: number,
    total: number,
  ): void {
    const A = ACH_UI;
    this.panel(A.panel.x, A.panel.y, A.panel.w, A.panel.h);
    this.text(
      A.panel.x + A.pad,
      A.panel.y + 28,
      `ACHIEVEMENTS  ${done} / ${total}`,
      textStyle(FS_BODY, T.cyan),
    ).setOrigin(0, 0.5);
    const pages = pageCount(rows.length);
    this.achPage = Math.min(this.achPage, pages - 1);
    const colW = (A.panel.w - A.pad * 2 - A.colGap * (A.cols - 1)) / A.cols;
    pageSlice(rows, this.achPage).forEach((r, i) => {
      const col = i % A.cols;
      const row = Math.floor(i / A.cols);
      const x = A.panel.x + A.pad + col * (colW + A.colGap);
      const y = A.firstY + row * A.rowH;
      const g = this.add.graphics();
      roundedBox(
        g,
        x,
        y,
        colW,
        A.rowH - 10,
        r.unlocked ? C.panelDeep : C.panelFill,
        12,
        r.unlocked ? C.green : C.ink,
        0.95,
      );
      this.ui.add(g);
      const nameCol = r.unlocked ? T.green : T.white;
      this.text(x + 16, y + 22, r.name, textStyle(FS_BODY - 2, nameCol)).setOrigin(0, 0.5);
      this.text(
        x + colW - 16,
        y + 22,
        r.unlocked ? r.date : `+${r.shards} Shards`,
        textStyle(FS_BODY - 6, r.unlocked ? T.grey : T.yellow, false),
      ).setOrigin(1, 0.5);
      this.text(x + 16, y + 48, r.description, {
        ...textStyle(FS_BODY - 6, T.grey, false),
        wordWrap: { width: colW - 32 },
      }).setOrigin(0, 0.5);
      if (r.progressText !== '') {
        const bw = colW - 32 - 130;
        this.bar(x + 16, y + 66, bw, A.bar.h, r.frac, r.unlocked ? C.green : C.cyan);
        this.text(
          x + 16 + bw + 12,
          y + 66 + A.bar.h / 2,
          r.progressText,
          textStyle(FS_BODY - 8, T.white, false),
        ).setOrigin(0, 0.5);
      }
    });
    if (pages > 1) {
      const turn = (d: number) => () => {
        this.achPage = (this.achPage + d + pages) % pages;
        this.render();
      };
      for (const [cfg, label, d] of [
        [A.prevBtn, 'Prev', -1],
        [A.nextBtn, 'Next', 1],
      ] as const)
        this.ui.add(
          makeButton(this, {
            ...cfg,
            label,
            fontSize: FS_BODY,
            fill: C.grey,
            shade: 0x5b6577,
            onClick: turn(d),
          }),
        );
      this.text(
        1350,
        780,
        `${this.achPage + 1} / ${pages}`,
        textStyle(FS_BODY - 6, T.grey, false),
      ).setOrigin(0.5, 1);
    }
  }

  private renderLeft(meta: MetaService, ex: Extras, clock: number): void {
    const { x, w, y, h, rowH, firstY } = S.left;
    this.panel(x, y, w, h);
    this.text(x + 24, y + 28, 'LIFETIME', textStyle(FS_BODY, T.cyan)).setOrigin(0, 0.5);
    let ry = firstY;
    for (const [label, value] of lifetimeRows(meta.profile, ex, this.content)) {
      this.text(x + 24, ry, label, textStyle(FS_BODY, T.grey, false)).setOrigin(0, 0.5);
      this.text(x + w - 24, ry, value, textStyle(FS_BODY, T.white)).setOrigin(1, 0.5);
      ry += rowH;
    }
    const d = dailyView(ex, clock);
    this.text(x + 24, ry + 18, 'DAILY CRATE', textStyle(FS_BODY, T.cyan)).setOrigin(0, 0.5);
    this.text(x + 24, ry + 56, d.text, {
      ...textStyle(FS_BODY - 3, d.claimable ? T.green : T.white, false),
      wordWrap: { width: w - 48 },
    }).setOrigin(0, 0.5);
    if (d.boost)
      this.text(x + 24, ry + 92, d.boost, textStyle(FS_BODY - 3, T.yellow, false)).setOrigin(
        0,
        0.5,
      );
    if (d.claimable) {
      this.ui.add(
        makeButton(this, {
          ...S.crateBtn,
          label: 'Open today’s crate',
          fontSize: FS_BODY + 2,
          fill: C.orange,
          shade: C.orangeDark,
          onClick: () => {
            void claimAndShowCrate(this, () => this.render());
          },
        }),
      );
    }
  }

  private renderTowers(ex: Extras): void {
    const { x, w, rowH, firstY, bar, maxRows } = S.mid;
    this.panel(x, 110, w, 670);
    this.text(x + 24, 138, 'POPS BY TOWER', textStyle(FS_BODY, T.cyan)).setOrigin(0, 0.5);
    const rows = towerPopRows(ex, this.content.towers, maxRows);
    if (rows.length === 0) {
      this.text(x + w / 2, 400, 'Play a match to see which towers do the popping.', {
        ...textStyle(FS_BODY, T.grey, false),
        wordWrap: { width: w - 80 },
        align: 'center',
      }).setOrigin(0.5);
      return;
    }
    rows.forEach((r, i) => {
      const y = firstY + i * rowH;
      const ic = makeIcon(this, r.iconKey, S.iconSize);
      ic.setPosition(x + 44, y + rowH / 2 - 4);
      this.ui.add(ic);
      this.text(x + 78, y + rowH / 2 - 4, r.name, textStyle(FS_BODY - 2, T.white)).setOrigin(
        0,
        0.5,
      );
      this.bar(x + bar.x, y + rowH / 2 - 14, bar.w, bar.h, r.frac, C.cyan);
      this.text(
        x + bar.x + bar.w / 2,
        y + rowH / 2 + 12,
        fmtInt(r.pops),
        textStyle(FS_BODY - 6, T.white, false),
      ).setOrigin(0.5, 0);
    });
  }

  private renderResults(ex: Extras): void {
    const { x, w, firstY, rowH, colW, nameW } = S.right;
    this.panel(x, 110, w, 670);
    this.text(x + 24, 138, 'RESULTS', textStyle(FS_BODY, T.cyan)).setOrigin(0, 0.5);
    const grid = resultsGrid(ex, this.content);
    grid.columns.forEach((c, i) =>
      this.text(
        x + nameW + 20 + i * colW + colW / 2,
        176,
        c.name,
        textStyle(FS_BODY - 4, T.grey),
      ).setOrigin(0.5),
    );
    grid.rows.forEach((r, ri) => {
      const y = firstY + ri * rowH;
      if (y + rowH > 770) return;
      const g = this.add.graphics();
      roundedBox(g, x + 12, y, w - 24, rowH - 10, C.panelDeep, 12);
      this.ui.add(g);
      this.text(x + 24, y + (rowH - 10) / 2, r.mapName, {
        ...textStyle(FS_BODY - 4, T.white),
        wordWrap: { width: nameW - 10 },
      }).setOrigin(0, 0.5);
      r.cells.forEach((cell, ci) => {
        const cx = x + nameW + 20 + ci * colW + colW / 2;
        this.text(
          cx,
          y + 22,
          cell.text,
          textStyle(FS_BODY - 5, cell.played ? T.green : T.grey, false),
        ).setOrigin(0.5);
        if (cell.played)
          this.text(
            cx,
            y + 50,
            `best r${cell.bestRound}`,
            textStyle(FS_BODY - 8, T.grey, false),
          ).setOrigin(0.5);
      });
    });
  }
}
