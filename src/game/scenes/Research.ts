import Phaser from 'phaser';
import { research } from '@data/research';
import { standardContent } from '@data/standard';
import { sharedMeta, type MetaService } from '@meta/service';
import { GAME_HEIGHT, GAME_WIDTH } from '../layout';
import { BRANCHES, RESEARCH_UI as U } from '../ui/research/config';
import { REJECT_TEXT, effectLines } from '../ui/research/format';
import { layoutResearch } from '../ui/research/layout';
import { ResearchModel, type NodeStatus } from '../ui/research/model';
import { C, DEPTH, FONT, FS_BIG, FS_BODY, T } from '../ui/hud/theme';
import { makeButton, roundedBox, textStyle } from '../ui/hud/widgets';
import { installRotateOverlay } from '../ui/rotateOverlay';
import { drawMenuBackdrop, titleStyle } from './MenuBackdrop';
import { installSceneTransitions } from '../ui/transitions'; // P5-51

const FRAME_KEY: Record<NodeStatus, string> = {
  owned: 'research-node-owned',
  available: 'research-node-available',
  unaffordable: 'research-node-available',
  locked: 'research-node-locked',
};

const STATUS_TEXT: Record<NodeStatus, string> = {
  owned: 'Researched',
  available: 'Ready to research',
  unaffordable: 'Not enough points',
  locked: 'Locked',
};

const TOWER_NAMES: ReadonlyMap<string, string> = new Map(
  (standardContent.towers ?? []).map((t) => [t.id, t.name]),
);

/** Research tree (P3-21): four branch columns, node frames, a detail panel, buy and reset. */
export class ResearchScene extends Phaser.Scene {
  /** Exposed for e2e / debugging (`__breachline.scene.getScene('Research')`). */
  host: MetaService | null = null;
  model: ResearchModel | null = null;
  selected: string | null = null;
  private ui: Phaser.GameObjects.Container | null = null;
  private confirm: Phaser.GameObjects.Container | null = null;
  private toastText: string | null = null;
  private token = 0;

  constructor() {
    super('Research');
  }

  create(): void {
    installSceneTransitions(this); // P5-51
    drawMenuBackdrop(this);
    this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x05070d, 0.6);
    const removeRotate = installRotateOverlay();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, removeRotate);
    this.input.keyboard?.on('keydown-ESC', () => {
      if (this.confirm) this.closeConfirm();
      else this.scene.start('Menu');
    });
    const token = ++this.token;
    void sharedMeta().then((meta) => {
      if (token !== this.token || !this.sys.isActive()) return;
      this.host = meta;
      this.model = new ResearchModel(research, meta);
      this.selected = this.model.defaultSelection();
      this.refresh();
    });
  }

  /** Redraw everything from the model (cheap: ~100 objects, on interaction only). */
  refresh(): void {
    const model = this.model;
    if (!model) return;
    this.ui?.destroy();
    const ui = this.add.container(0, 0).setDepth(5);
    this.ui = ui;
    this.drawHeader(ui, model);
    this.drawTree(ui, model);
    this.drawDetail(ui, model);
    if (this.toastText) {
      const t = this.add
        .text(U.detail.x + U.detail.w / 2, 880, this.toastText, textStyle(FS_BODY, T.yellow))
        .setOrigin(0.5);
      ui.add(t);
    }
  }

  private drawHeader(ui: Phaser.GameObjects.Container, model: ResearchModel): void {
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
    ui.add(this.add.text(GAME_WIDTH / 2, 56, 'RESEARCH', titleStyle(64)).setOrigin(0.5));
    const p = model.points;
    ui.add(
      this.add
        .text(1340, 56, `Points  ${p.available} / ${p.total}`, textStyle(FS_BIG + 4, T.yellow))
        .setOrigin(1, 0.5),
    );
    ui.add(
      makeButton(this, {
        ...U.resetBtn,
        x: U.resetBtn.x,
        label: 'Reset',
        fontSize: FS_BIG,
        fill: model.points.spent > 0 ? C.orange : C.grey,
        shade: model.points.spent > 0 ? C.orangeDark : 0x5b6577,
        dim: model.points.spent === 0,
        onClick: () => {
          if (model.points.spent > 0) this.openConfirm(model);
        },
      }),
    );
  }

  private drawTree(ui: Phaser.GameObjects.Container, model: ResearchModel): void {
    const pos = layoutResearch(model.nodes);
    const g = this.add.graphics();
    ui.add(g);
    BRANCHES.forEach((b, col) => {
      const x = U.columns.x + col * U.columns.pitch;
      g.fillStyle(C.panelDeep, 0.78);
      g.fillRoundedRect(x + 6, U.columns.headerY - 20, U.columns.pitch - 12, 740, 18);
      g.lineStyle(3, b.color, 0.7);
      g.strokeRoundedRect(x + 6, U.columns.headerY - 20, U.columns.pitch - 12, 740, 18);
      const cx = x + U.columns.pitch / 2;
      const ownedInBranch = model.nodes.filter(
        (n) => n.branch === b.id && model.status(n.id) === 'owned',
      ).length;
      const total = model.nodes.filter((n) => n.branch === b.id).length;
      ui.add(this.branchIcon(b.id, cx - 62, U.columns.headerY + 8));
      ui.add(
        this.add
          .text(cx - 34, U.columns.headerY + 8, b.label, textStyle(FS_BIG - 2, b.text))
          .setOrigin(0, 0.5),
      );
      ui.add(
        this.add
          .text(
            cx,
            U.columns.headerY + 50,
            `${ownedInBranch} / ${total} researched`,
            textStyle(FS_BODY - 2, T.grey, false),
          )
          .setOrigin(0.5),
      );
    });
    // links first, nodes on top
    for (const n of model.nodes) {
      const to = pos.get(n.id);
      if (!to) continue;
      for (const r of n.requires) {
        const from = pos.get(r);
        if (!from) continue;
        const both = model.status(r) === 'owned';
        g.lineStyle(both ? 8 : 6, both ? C.green : 0x44536b, 1);
        g.lineBetween(from.x, from.y + U.nodeSize / 2 - 6, to.x, to.y - U.nodeSize / 2 + 6);
      }
    }
    for (const n of model.nodes) {
      const p = pos.get(n.id);
      if (p) ui.add(this.drawNode(model, n.id, p.x, p.y));
    }
  }

  private branchIcon(branch: string, x: number, y: number): Phaser.GameObjects.GameObject {
    const key = `research-${branch}`;
    if (this.textures.exists(key)) return this.add.image(x, y, key).setDisplaySize(48, 48);
    return this.add.circle(x, y, 22, BRANCHES.find((b) => b.id === branch)?.color ?? C.grey);
  }

  private drawNode(
    model: ResearchModel,
    id: string,
    x: number,
    y: number,
  ): Phaser.GameObjects.Container {
    const node = model.node(id);
    const st = model.status(id);
    const branch = BRANCHES.find((b) => b.id === node?.branch);
    const c = this.add.container(x, y);
    const size = U.nodeSize;
    if (this.selected === id) {
      const ring = this.add.graphics();
      ring.lineStyle(6, C.yellow, 1);
      ring.strokeCircle(0, 0, size / 2 + 8);
      c.add(ring);
    }
    const frameKey = FRAME_KEY[st];
    if (this.textures.exists(frameKey)) {
      const f = this.add.image(0, 0, frameKey).setDisplaySize(size, size);
      if (st === 'unaffordable') f.setAlpha(0.6);
      c.add(f);
    } else {
      const g = this.add.graphics();
      roundedBox(
        g,
        -size / 2,
        -size / 2,
        size,
        size,
        st === 'owned' ? C.green : st === 'locked' ? C.cardDim : C.cyan,
        18,
      );
      c.add(g);
    }
    const iconKey = `research-${node?.branch ?? ''}`;
    if (this.textures.exists(iconKey)) {
      const ic = this.add.image(0, 0, iconKey).setDisplaySize(size * 0.52, size * 0.52);
      if (st === 'locked') ic.setTint(0x777777);
      if (st === 'unaffordable') ic.setAlpha(0.6);
      c.add(ic);
    }
    if ((node?.cost ?? 1) > 1) {
      const b = this.add.graphics();
      roundedBox(b, size / 2 - 26, size / 2 - 26, 34, 34, C.yellow, 17);
      c.add(b);
      c.add(
        this.add
          .text(size / 2 - 9, size / 2 - 9, String(node?.cost), textStyle(FS_BODY, T.ink))
          .setOrigin(0.5)
          .setStroke('#ffffff', 0),
      );
    }
    c.add(
      this.add
        .text(0, size / 2 + 10, node?.name ?? id, {
          ...textStyle(U.labelFont, st === 'locked' ? T.grey : (branch?.text ?? T.white)),
          align: 'center',
          wordWrap: { width: U.labelWidth },
        })
        .setOrigin(0.5, 0),
    );
    const hit = this.add
      .rectangle(0, 0, U.labelWidth, size + 70, 0xffffff, 0.001)
      .setOrigin(0.5, 0.35);
    hit.setInteractive({ useHandCursor: true });
    hit.on('pointerover', (p: Phaser.Input.Pointer) => {
      if (!p.wasTouch && this.selected !== id) this.select(id);
    });
    hit.on('pointerdown', () => this.select(id));
    c.add(hit);
    return c;
  }

  select(id: string): void {
    this.selected = id;
    this.toastText = null;
    this.refresh();
  }

  private drawDetail(ui: Phaser.GameObjects.Container, model: ResearchModel): void {
    const d = U.detail;
    const g = this.add.graphics();
    roundedBox(g, d.x, d.y, d.w, d.h, C.panelFill, 24, C.cyan);
    ui.add(g);
    const node = this.selected ? model.node(this.selected) : undefined;
    if (!node) {
      ui.add(
        this.add
          .text(d.x + d.w / 2, d.y + d.h / 2, 'Select a node', textStyle(FS_BIG, T.grey))
          .setOrigin(0.5),
      );
      return;
    }
    const st = model.status(node.id);
    const branch = BRANCHES.find((b) => b.id === node.branch);
    const px = d.x + 28;
    const wrap = d.w - 56;
    let y = d.y + 30;
    const add = (t: Phaser.GameObjects.Text): Phaser.GameObjects.Text => {
      ui.add(t);
      y += t.height + 14;
      return t;
    };
    add(
      this.add
        .text(px, y, node.name, { ...textStyle(40, T.white), wordWrap: { width: wrap } })
        .setOrigin(0, 0),
    );
    add(
      this.add
        .text(
          px,
          y,
          `${branch?.label ?? node.branch} branch  -  ${node.cost} ${node.cost === 1 ? 'point' : 'points'}`,
          textStyle(FS_BODY, branch?.text ?? T.grey),
        )
        .setOrigin(0, 0),
    );
    add(
      this.add
        .text(px, y, node.description, {
          ...textStyle(FS_BODY + 2, T.white, false),
          wordWrap: { width: wrap },
          lineSpacing: 4,
        })
        .setOrigin(0, 0),
    );
    y += 6;
    add(this.add.text(px, y, 'EFFECT', textStyle(FS_BODY, T.grey)).setOrigin(0, 0));
    for (const line of effectLines(node, TOWER_NAMES)) {
      add(
        this.add
          .text(px, y, line, {
            ...textStyle(FS_BODY + 2, T.green),
            wordWrap: { width: wrap },
            lineSpacing: 2,
          })
          .setOrigin(0, 0),
      );
    }
    const missing = model.missingRequirements(node.id);
    if (missing.length > 0) {
      y += 6;
      add(
        this.add
          .text(px, y, `Requires: ${missing.join(', ')}`, {
            ...textStyle(FS_BODY, T.orange),
            wordWrap: { width: wrap },
          })
          .setOrigin(0, 0),
      );
    }
    // status + buy button pinned to the bottom of the panel
    const by = d.y + d.h - U.buyBtn.h - 28;
    ui.add(
      this.add
        .text(
          d.x + d.w / 2,
          by - 22,
          STATUS_TEXT[st],
          textStyle(FS_BODY, st === 'owned' ? T.green : T.grey),
        )
        .setOrigin(0.5),
    );
    const canBuy = st === 'available';
    ui.add(
      makeButton(this, {
        x: px,
        y: by,
        w: wrap,
        h: U.buyBtn.h,
        label: st === 'owned' ? 'Researched' : `Research  (${node.cost})`,
        fontSize: FS_BIG,
        fill: canBuy ? C.green : C.grey,
        shade: canBuy ? C.greenDark : 0x5b6577,
        dim: !canBuy,
        onClick: () => this.buy(node.id),
      }),
    );
  }

  buy(id: string): void {
    const model = this.model;
    if (!model) return;
    const r = model.buy(id);
    this.toastText = r.ok ? 'Researched!' : REJECT_TEXT[r.reason];
    this.refresh();
  }

  private openConfirm(model: ResearchModel): void {
    if (this.confirm) return;
    const c = this.add.container(0, 0).setDepth(DEPTH.result);
    const dim = this.add.rectangle(800, 450, 1600, 900, 0x05070d, 0.75).setInteractive();
    const g = this.add.graphics();
    roundedBox(g, 450, 270, 700, 360, C.panelFill, 24, C.orange);
    c.add([dim, g]);
    c.add(this.add.text(800, 340, 'Reset research?', titleStyle(48)).setOrigin(0.5));
    c.add(
      this.add
        .text(
          800,
          435,
          `All ${model.points.spent} spent points are refunded.\nYou can research again right away.`,
          {
            fontFamily: FONT,
            fontSize: `${FS_BODY + 4}px`,
            color: T.white,
            align: 'center',
            lineSpacing: 8,
          },
        )
        .setOrigin(0.5),
    );
    c.add(
      makeButton(this, {
        x: 490,
        y: 510,
        w: 300,
        h: 80,
        label: 'Cancel',
        fontSize: FS_BIG,
        fill: C.grey,
        shade: 0x5b6577,
        onClick: () => this.closeConfirm(),
      }),
    );
    c.add(
      makeButton(this, {
        x: 810,
        y: 510,
        w: 300,
        h: 80,
        label: 'Reset',
        fontSize: FS_BIG,
        fill: C.orange,
        shade: C.orangeDark,
        onClick: () => {
          const refunded = model.reset();
          this.closeConfirm();
          this.toastText = `Refunded ${refunded} ${refunded === 1 ? 'point' : 'points'}.`;
          this.refresh();
        },
      }),
    );
    this.confirm = c;
  }

  private closeConfirm(): void {
    this.confirm?.destroy();
    this.confirm = null;
  }
}
