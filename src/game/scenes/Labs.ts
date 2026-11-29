import Phaser from 'phaser';
import { LAB_TUNING } from '@data/labs';
import { standardContent } from '@data/standard';
import { sharedMeta, type MetaService } from '@meta/service';
import { GAME_HEIGHT, GAME_WIDTH } from '../layout';
import { LABS_UI as U } from '../ui/labs/config';
import { LAB_REJECT_TEXT, LabsModel } from '../ui/labs/model';
import { C, FS_BIG, FS_BODY, T } from '../ui/hud/theme';
import { makeButton, roundedBox, textStyle } from '../ui/hud/widgets';
import { installRotateOverlay } from '../ui/rotateOverlay';
import { installSceneTransitions } from '../ui/transitions';
import { drawMenuBackdrop, titleStyle } from './MenuBackdrop';

/**
 * Tower Labs (P5-63): one Lab per tower, five levels bought with Shards. A grid of Lab cards, a
 * detail panel with every level's exact effect, and a buy button. Lazy like Research (scenes/lazy.ts).
 */
export class LabsScene extends Phaser.Scene {
  /** Exposed for e2e / debugging (`__breachline.scene.getScene('Labs')`). */
  host: MetaService | null = null;
  model: LabsModel | null = null;
  selected: string | null = null;
  private ui: Phaser.GameObjects.Container | null = null;
  private toastText: string | null = null;
  private token = 0;

  constructor() {
    super('Labs');
  }

  create(): void {
    installSceneTransitions(this);
    drawMenuBackdrop(this);
    this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x05070d, 0.6);
    const removeRotate = installRotateOverlay();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, removeRotate);
    this.input.keyboard?.on('keydown-ESC', () => this.scene.start('Menu'));
    const token = ++this.token;
    void sharedMeta().then((meta) => {
      if (token !== this.token || !this.sys.isActive()) return;
      this.host = meta;
      this.model = new LabsModel(
        (standardContent.towers ?? []).map((t) => ({
          id: t.id,
          name: t.name,
          visualKey: t.visualKey,
        })),
        meta,
      );
      this.selected = this.model.defaultSelection();
      this.refresh();
    });
  }

  /** Centre of Lab card `i` (logical coords), for input and e2e. */
  cardCenter(i: number): { x: number; y: number } {
    const g = U.grid;
    const col = i % g.cols;
    const row = Math.floor(i / g.cols);
    return {
      x: g.x + col * (g.cardW + g.gap) + g.cardW / 2,
      y: g.y + row * (g.cardH + g.gap) + g.cardH / 2,
    };
  }

  /** Centre of the buy button, for input and e2e. */
  buyCenter(): { x: number; y: number } {
    const d = U.detail;
    return { x: d.x + d.w / 2, y: d.y + d.h - U.buyBtn.h / 2 - 28 };
  }

  refresh(): void {
    const model = this.model;
    if (!model) return;
    this.ui?.destroy();
    const ui = this.add.container(0, 0).setDepth(5);
    this.ui = ui;
    ui.add(
      makeButton(this, {
        ...U.backBtn,
        label: 'Back',
        fontSize: FS_BIG,
        fill: C.grey,
        shade: 0x5b6577,
        onClick: () => this.scene.start('Menu'),
      }),
    );
    ui.add(this.add.text(GAME_WIDTH / 2, 56, 'TOWER LABS', titleStyle(64)).setOrigin(0.5));
    ui.add(
      this.add
        .text(1570, 56, `Shards  ${model.shards}`, textStyle(FS_BIG + 4, T.yellow))
        .setOrigin(1, 0.5),
    );
    const pr = model.progress;
    ui.add(
      this.add
        .text(
          40,
          118,
          `Permanent buffs for every tower of a type. Toggle Labs per match on the Loadout screen.   ${pr.owned} / ${pr.total} levels`,
          textStyle(FS_BODY - 2, T.grey, false),
        )
        .setOrigin(0, 0.5),
    );
    model.rows().forEach((r, i) => {
      const { x, y } = this.cardCenter(i);
      const left = x - U.grid.cardW / 2;
      const top = y - U.grid.cardH / 2;
      const sel = this.selected === r.lab.id;
      const g = this.add.graphics();
      roundedBox(
        g,
        left,
        top,
        U.grid.cardW,
        U.grid.cardH,
        C.panelFill,
        18,
        sel ? C.yellow : C.cyan,
      );
      ui.add(g);
      if (r.iconKey && this.textures.exists(r.iconKey)) {
        ui.add(this.add.image(left + 56, top + 62, r.iconKey).setDisplaySize(72, 72));
      }
      ui.add(
        this.add
          .text(left + 108, top + 28, r.lab.name, textStyle(FS_BODY + 2, T.white))
          .setOrigin(0, 0.5),
      );
      ui.add(
        this.add
          .text(left + 108, top + 58, r.towerName, textStyle(FS_BODY - 6, T.cyan, false))
          .setOrigin(0, 0.5),
      );
      for (let n = 0; n < LAB_TUNING.maxLevel; n++) {
        const pg = this.add.graphics();
        const px = left + 108 + n * (U.pipSize + 8);
        pg.fillStyle(
          n < r.level ? (n === LAB_TUNING.maxLevel - 1 ? C.yellow : C.green) : C.panelDeep,
          1,
        );
        pg.fillRoundedRect(px, top + 82, U.pipSize, U.pipSize, 6);
        ui.add(pg);
      }
      ui.add(
        this.add
          .text(
            left + 20,
            top + U.grid.cardH - 26,
            r.cost === null ? 'Maxed' : `Next: ${r.cost} shards`,
            textStyle(
              FS_BODY - 4,
              r.status === 'unaffordable' ? T.grey : r.cost === null ? T.yellow : T.green,
            ),
          )
          .setOrigin(0, 0.5),
      );
      const hit = this.add
        .rectangle(x, y, U.grid.cardW, U.grid.cardH, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerup', () => this.select(r.lab.id));
      ui.add(hit);
    });
    this.drawDetail(ui, model);
  }

  select(id: string): void {
    this.selected = id;
    this.toastText = null;
    this.refresh();
  }

  buy(): void {
    const model = this.model;
    const id = this.selected;
    if (!model || !id) return;
    const r = model.buy(id);
    this.toastText = r.ok ? null : LAB_REJECT_TEXT[r.reason];
    this.refresh();
  }

  private drawDetail(ui: Phaser.GameObjects.Container, model: LabsModel): void {
    const d = U.detail;
    const g = this.add.graphics();
    roundedBox(g, d.x, d.y, d.w, d.h, C.panelFill, 24, C.cyan);
    ui.add(g);
    const row = this.selected ? model.row(this.selected) : undefined;
    if (!row) return;
    const px = d.x + 28;
    ui.add(
      this.add.text(px, d.y + 28, row.lab.name, textStyle(FS_BIG + 4, T.white)).setOrigin(0, 0),
    );
    ui.add(
      this.add
        .text(px, d.y + 76, row.lab.blurb, {
          ...textStyle(FS_BODY - 4, T.grey, false),
          wordWrap: { width: d.w - 56 },
        })
        .setOrigin(0, 0),
    );
    let y = d.y + 140;
    for (const l of model.levelLines(row.lab.id)) {
      const color = l.owned ? T.green : l.next ? T.yellow : T.grey;
      ui.add(
        this.add
          .text(
            px,
            y,
            `${l.owned ? '✔ ' : ''}${l.title}${l.perk ? '  (perk)' : ''}`,
            textStyle(FS_BODY - 2, color),
          )
          .setOrigin(0, 0),
      );
      ui.add(
        this.add
          .text(d.x + d.w - 28, y, `${l.cost}`, textStyle(FS_BODY - 4, color, false))
          .setOrigin(1, 0),
      );
      ui.add(
        this.add
          .text(px + 16, y + 28, l.lines.join('\n'), textStyle(FS_BODY - 6, color, false))
          .setOrigin(0, 0),
      );
      y += l.perk ? 100 : 84;
    }
    const b = this.buyCenter();
    const label =
      row.cost === null
        ? 'Maxed'
        : row.status === 'available'
          ? `Upgrade  ${row.cost}`
          : `Need ${row.cost}`;
    ui.add(
      makeButton(this, {
        x: b.x - (d.w - 56) / 2,
        y: b.y - U.buyBtn.h / 2,
        w: d.w - 56,
        h: U.buyBtn.h,
        label,
        fontSize: FS_BIG,
        fill: row.status === 'available' ? C.green : C.grey,
        shade: row.status === 'available' ? C.greenDark : 0x5b6577,
        dim: row.status !== 'available',
        onClick: () => this.buy(),
      }),
    );
    if (this.toastText) {
      ui.add(
        this.add
          .text(d.x + d.w / 2, d.y + d.h - 8, this.toastText, textStyle(FS_BODY - 4, T.yellow))
          .setOrigin(0.5, 1),
      );
    }
  }
}
