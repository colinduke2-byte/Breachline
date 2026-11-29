import Phaser from 'phaser';
import { sharedAudio } from '@audio/index';
import { standardContent } from '@data/standard';
import { UnitDefSchema, type UnitDef } from '@data/schemas';
import { loadExtras } from '@meta/extras';
import { GAME_WIDTH } from '../layout';
import { BESTIARY_PAGE_SIZE, BESTIARY_UI as B } from '../ui/bestiary/config';
import {
  paginate,
  seenSummary,
  speedLabel,
  towerEntries,
  unitEntries,
  type TowerEntry,
  type TowerLikeFull,
  type UnitEntry,
} from '../ui/bestiary/view';
import { C, FS_BIG, FS_BODY, T } from '../ui/hud/theme';
import { makeButton, roundedBox, textStyle } from '../ui/hud/widgets';
import { installRotateOverlay } from '../ui/rotateOverlay';
import { installSceneTransitions } from '../ui/transitions';
import { drawMenuBackdrop, titleStyle } from './MenuBackdrop';

export interface BestiaryContent {
  units: readonly UnitDef[];
  towers: readonly TowerLikeFull[];
}

export function defaultBestiaryContent(): BestiaryContent {
  return {
    // standardContent holds authoring inputs: parse to fill the defaults (children, immunities, hp)
    units: (standardContent.units ?? []).map((u) => UnitDefSchema.parse(u)),
    towers: (standardContent.towers ?? []) as unknown as readonly TowerLikeFull[],
  };
}

export interface BestiarySceneData {
  /** Tests inject content and the seen list; the game uses `standardContent` and the extras. */
  content?: BestiaryContent;
  seen?: readonly string[];
  tab?: 'units' | 'towers';
}

type Tab = 'units' | 'towers';

/** Silhouette tint for units the player has not met (Phaser 4: a FILL-mode tint). */
const SILHOUETTE = 0x0b1020;
function silhouette(img: Phaser.GameObjects.Image): void {
  img.setTint(SILHOUETTE).setTintMode(Phaser.TintModes.FILL).setAlpha(0.9);
}

/**
 * Bestiary (P5-65): a tile grid of every unit (silhouettes until met) or tower, and a detail panel
 * for the selected entry. All data comes from the content bundle, so new content shows up on its
 * own. Lazy scene (see lazy.ts). Entry button: docs/requests.md "Stats and Bestiary buttons".
 */
export class BestiaryScene extends Phaser.Scene {
  private content: BestiaryContent = defaultBestiaryContent();
  private seen: ReadonlySet<string> = new Set();
  private tab: Tab = 'units';
  private page = 0;
  private selected = 0;
  private ui!: Phaser.GameObjects.Container;

  constructor() {
    super('Bestiary');
  }

  init(data: BestiarySceneData): void {
    this.content = data?.content ?? defaultBestiaryContent();
    this.seen = new Set(data?.seen ?? loadExtras().seenUnits);
    this.tab = data?.tab ?? 'units';
    this.page = 0;
    this.selected = 0;
  }

  create(): void {
    installSceneTransitions(this);
    sharedAudio().setMusicMode('menu');
    drawMenuBackdrop(this);
    const removeRotate = installRotateOverlay();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, removeRotate);
    this.add
      .text(GAME_WIDTH / 2, B.title.y, 'BESTIARY', titleStyle(54))
      .setOrigin(0.5)
      .setDepth(5);
    this.ui = this.add.container(0, 0).setDepth(10);
    this.input.keyboard?.on('keydown-ESC', () => this.scene.start('Menu'));
    this.render();
  }

  /** Test hooks. */
  get state(): { tab: Tab; page: number; selected: number } {
    return { tab: this.tab, page: this.page, selected: this.selected };
  }

  private units(): UnitEntry[] {
    return unitEntries(this.content.units, this.seen);
  }
  private towers(): TowerEntry[] {
    return towerEntries(this.content.towers);
  }

  private setTab(tab: Tab): void {
    if (tab === this.tab) return;
    this.tab = tab;
    this.page = 0;
    this.selected = 0;
    this.render();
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

  private render(): void {
    this.ui.removeAll(true);
    const { x, y, w, h, gap } = B.tabs;
    (['units', 'towers'] as const).forEach((t, i) => {
      const on = this.tab === t;
      this.ui.add(
        makeButton(this, {
          x: x + i * (w + gap),
          y,
          w,
          h,
          label: t === 'units' ? 'Units' : 'Towers',
          fontSize: FS_BODY + 2,
          fill: on ? C.cyan : C.panelFill,
          shade: on ? C.cyanDark : C.ink,
          onClick: () => this.setTab(t),
        }),
      );
    });
    const units = this.tab === 'units' ? this.units() : [];
    const towers = this.tab === 'towers' ? this.towers() : [];
    if (this.tab === 'units')
      this.text(
        x + 2 * (w + gap) + 10,
        y + h / 2,
        seenSummary(units),
        textStyle(FS_BODY, T.grey, false),
      ).setOrigin(0, 0.5);

    const total = this.tab === 'units' ? units.length : towers.length;
    const pg = paginate(
      Array.from({ length: total }, (_, i) => i),
      this.page,
      BESTIARY_PAGE_SIZE,
    );
    this.page = pg.page;
    this.selected = Math.min(this.selected, Math.max(0, total - 1));
    this.renderGrid(pg.items, units, towers);
    this.renderPager(pg.page, pg.pages);
    if (this.tab === 'units') this.renderUnit(units[this.selected]);
    else this.renderTower(towers[this.selected]);
    this.ui.add(
      makeButton(this, {
        ...B.back,
        label: 'Back',
        fontSize: FS_BIG,
        fill: C.grey,
        shade: 0x5b6577,
        onClick: () => this.scene.start('Menu'),
      }),
    );
  }

  private renderGrid(idx: number[], units: UnitEntry[], towers: TowerEntry[]): void {
    const g = B.grid;
    this.panel(g.x, g.y, g.w, g.h);
    idx.forEach((entryIdx, i) => {
      const col = i % g.cols;
      const row = Math.floor(i / g.cols);
      const tx = g.x + g.pad + col * (g.tile + g.gap);
      const ty = g.y + g.pad + row * (g.tile + g.gap);
      const on = entryIdx === this.selected;
      const box = this.add.graphics();
      roundedBox(
        box,
        tx,
        ty,
        g.tile,
        g.tile,
        on ? C.cyanDark : C.panelDeep,
        14,
        on ? C.cyan : C.ink,
      );
      this.ui.add(box);
      const key = this.tab === 'units' ? units[entryIdx]?.spriteKey : towers[entryIdx]?.iconKey;
      if (key && this.textures.exists(key)) {
        const img = this.add.image(tx + g.tile / 2, ty + g.tile / 2, key);
        img.setScale((g.tile - 24) / Math.max(img.width, img.height));
        if (this.tab === 'units' && !units[entryIdx]?.seen) silhouette(img);
        this.ui.add(img);
      }
      const hit = this.add.zone(tx + g.tile / 2, ty + g.tile / 2, g.tile, g.tile);
      hit.setInteractive({ useHandCursor: true });
      hit.on('pointerup', () => {
        this.selected = entryIdx;
        this.render();
      });
      this.ui.add(hit);
    });
  }

  private renderPager(page: number, pages: number): void {
    if (pages <= 1) return;
    const { y, w, h } = B.pager;
    const gx = B.grid.x;
    const mk = (x: number, label: string, to: number) =>
      this.ui.add(
        makeButton(this, {
          x,
          y,
          w,
          h,
          label,
          fontSize: FS_BODY,
          fill: C.cyan,
          shade: C.cyanDark,
          onClick: () => {
            this.page = to;
            this.selected = to * BESTIARY_PAGE_SIZE;
            this.render();
          },
        }),
      );
    if (page > 0) mk(gx + 20, 'Prev', page - 1);
    if (page < pages - 1) mk(gx + B.grid.w - w - 20, 'Next', page + 1);
    this.text(
      gx + B.grid.w / 2,
      y + h / 2,
      `${page + 1} / ${pages}`,
      textStyle(FS_BODY, T.grey, false),
    ).setOrigin(0.5);
  }

  private spriteBig(key: string, x: number, y: number, size: number, hidden: boolean): void {
    if (!this.textures.exists(key)) return;
    const img = this.add.image(x, y, key);
    img.setScale(size / Math.max(img.width, img.height));
    if (hidden) silhouette(img);
    this.ui.add(img);
  }

  private renderUnit(u: UnitEntry | undefined): void {
    const d = B.detail;
    this.panel(d.x, d.y, d.w, d.h);
    if (!u) return;
    this.spriteBig(u.spriteKey, d.x + 110, d.y + 120, 150, !u.seen);
    this.text(
      d.x + 220,
      d.y + 80,
      u.name,
      textStyle(FS_BIG + 10, u.seen ? T.white : T.grey),
    ).setOrigin(0, 0.5);
    if (!u.seen) {
      this.text(d.x + 220, d.y + 140, 'Not met yet. Face it in a match to learn more.', {
        ...textStyle(FS_BODY, T.grey, false),
        wordWrap: { width: d.w - 250 },
      }).setOrigin(0, 0.5);
      return;
    }
    if (u.boss)
      this.text(d.x + 220, d.y + 126, 'BOSS', textStyle(FS_BODY, T.red)).setOrigin(0, 0.5);
    const rows: [string, string][] = [
      ['Layers', `${u.layers} (outer layer ${u.hp} HP)`],
      ['Speed', speedLabel(u.speed)],
      ['Immune to', u.immunities.length > 0 ? u.immunities.join(', ') : 'Nothing'],
      ['Breaks into', u.children.length > 0 ? u.children.join(', ') : 'Nothing'],
    ];
    let y = d.y + 250;
    for (const [label, value] of rows) {
      this.text(d.x + 30, y, label, textStyle(FS_BODY, T.cyan)).setOrigin(0, 0.5);
      const t = this.text(d.x + 230, y, value, {
        ...textStyle(FS_BODY, T.white, false),
        wordWrap: { width: d.w - 260 },
      }).setOrigin(0, 0.5);
      y += Math.max(54, t.height + 20);
    }
    const traits = u.traits.filter((t) => t !== 'Boss');
    if (traits.length > 0) {
      this.text(d.x + 30, y, 'Traits', textStyle(FS_BODY, T.cyan)).setOrigin(0, 0.5);
      this.text(d.x + 230, y, traits.join('\n'), {
        ...textStyle(FS_BODY, T.orange, false),
        wordWrap: { width: d.w - 260 },
      }).setOrigin(0, 0.5);
    }
  }

  private renderTower(t: TowerEntry | undefined): void {
    const d = B.detail;
    this.panel(d.x, d.y, d.w, d.h);
    if (!t) return;
    this.spriteBig(t.iconKey, d.x + 100, d.y + 100, 130, false);
    this.text(d.x + 190, d.y + 62, t.name, textStyle(FS_BIG + 8, T.white)).setOrigin(0, 0.5);
    this.text(
      d.x + 190,
      d.y + 108,
      `${t.role}  |  $${t.cost}`,
      textStyle(FS_BODY, T.cyan),
    ).setOrigin(0, 0.5);
    this.text(d.x + 30, d.y + 190, t.flavor, {
      ...textStyle(FS_BODY - 2, T.grey, false),
      wordWrap: { width: d.w - 60 },
    }).setOrigin(0, 0.5);
    let y = d.y + 260;
    t.paths.forEach((p, i) => {
      this.text(
        d.x + 30,
        y,
        `Path ${i === 0 ? 'A' : 'B'}: ${p.name}`,
        textStyle(FS_BODY, T.orange),
      ).setOrigin(0, 0.5);
      y += 38;
      p.tiers.forEach((name, ti) => {
        this.text(
          d.x + 50,
          y,
          `T${ti + 1}  ${name}`,
          textStyle(FS_BODY - 3, T.white, false),
        ).setOrigin(0, 0.5);
        y += 32;
      });
      y += 22;
    });
  }
}
