import Phaser from 'phaser';
import { research } from '@data/research';
import { standardContent } from '@data/standard';
import { sharedMeta, type MetaService } from '@meta/service';
import { GAME_HEIGHT, GAME_WIDTH } from '../layout';
import { BRANCHES, RESEARCH_UI as U } from '../ui/research/config';
import { REJECT_TEXT, effectLines } from '../ui/research/format';
import { branchContentHeight, clampScroll, layoutResearch } from '../ui/research/layout';
import { rankInfo } from '../ui/research/ranks';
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

/**
 * Research tree (P3-21, 2.0 in P5-62): a tab per branch, a pannable tree (drag, wheel or arrow
 * keys), a detail panel with the current and next rank, buy, and a free respec with a confirm.
 */
export class ResearchScene extends Phaser.Scene {
  /** Exposed for e2e / debugging (`__breachline.scene.getScene('Research')`). */
  host: MetaService | null = null;
  model: ResearchModel | null = null;
  selected: string | null = null;
  /** The branch tab shown (`BranchId`). */
  branch: string = BRANCHES[0].id;
  /** Vertical scroll of the tree viewport, px. */
  scroll = 0;
  private treeLayer: Phaser.GameObjects.Container | null = null;
  private maskGfx: Phaser.GameObjects.Graphics | null = null;
  private dragStart: { y: number; scroll: number; moved: boolean } | null = null;
  private lastDragEnd = 0;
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
    this.input.keyboard?.on('keydown-UP', () => this.scrollBy(-U.rowPitch / 2));
    this.input.keyboard?.on('keydown-DOWN', () => this.scrollBy(U.rowPitch / 2));
    this.input.on('wheel', (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
      if (this.inViewport(p.x, p.y)) this.scrollBy(Math.sign(dy) * U.rowPitch * U.wheelStep * 0.6);
    });
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (!this.confirm && this.inViewport(p.x, p.y))
        this.dragStart = { y: p.y, scroll: this.scroll, moved: false };
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const d = this.dragStart;
      if (!d || !p.isDown) return;
      if (Math.abs(p.y - d.y) > U.dragThreshold) d.moved = true;
      if (d.moved) this.setScroll(d.scroll - (p.y - d.y));
    });
    const endDrag = (): void => {
      if (this.dragStart?.moved) this.lastDragEnd = this.time.now;
      this.dragStart = null;
    };
    this.input.on('pointerup', endDrag);
    this.input.on('pointerupoutside', endDrag);
    const token = ++this.token;
    void sharedMeta().then((meta) => {
      if (token !== this.token || !this.sys.isActive()) return;
      this.host = meta;
      this.model = new ResearchModel(research, meta);
      const refunded = this.model.sync();
      if (refunded > 0) this.toastText = 'Research updated: some points were refunded.';
      this.selected = this.model.defaultSelection();
      const sel = this.selected ? this.model.node(this.selected) : undefined;
      if (sel) this.branch = sel.branch;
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
    this.drawTabs(ui, model);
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
        label: 'Respec',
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

  /** Centre of branch tab `i` (logical coords). */
  tabCenter(i: number): { x: number; y: number } {
    return { x: U.tabs.x + i * U.tabs.pitch + U.tabs.w / 2, y: U.tabs.y + U.tabs.h / 2 };
  }

  private drawTabs(ui: Phaser.GameObjects.Container, model: ResearchModel): void {
    BRANCHES.forEach((b, i) => {
      const sum = model.branchSummary(b.id);
      const active = this.branch === b.id;
      const x = U.tabs.x + i * U.tabs.pitch;
      const g = this.add.graphics();
      roundedBox(
        g,
        x,
        U.tabs.y,
        U.tabs.w,
        U.tabs.h,
        active ? C.panelFill : C.panelDeep,
        16,
        b.color,
      );
      if (active) {
        g.fillStyle(b.color, 1);
        g.fillRoundedRect(x + 14, U.tabs.y + U.tabs.h - 8, U.tabs.w - 28, 5, 2);
      }
      ui.add(g);
      ui.add(this.branchIcon(b.id, x + 30, U.tabs.y + U.tabs.h / 2));
      ui.add(
        this.add
          .text(x + 60, U.tabs.y + 20, b.label, textStyle(FS_BODY + 2, active ? b.text : T.grey))
          .setOrigin(0, 0.5),
      );
      ui.add(
        this.add
          .text(
            x + 60,
            U.tabs.y + 44,
            sum.total === 0 ? 'Coming soon' : `${sum.owned} / ${sum.total}`,
            textStyle(FS_BODY - 4, T.grey, false),
          )
          .setOrigin(0, 0.5),
      );
      const hit = this.add
        .rectangle(x + U.tabs.w / 2, U.tabs.y + U.tabs.h / 2, U.tabs.w, U.tabs.h, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerdown', () => this.selectBranch(b.id));
      ui.add(hit);
    });
  }

  /** Switch the branch tab: scroll to the top and select its first buyable node. */
  selectBranch(id: string): void {
    const model = this.model;
    if (!model || this.branch === id) return;
    this.branch = id;
    this.scroll = 0;
    const list = model.branchNodes(id);
    this.selected = list.find((n) => model.status(n.id) === 'available')?.id ?? list[0]?.id ?? null;
    this.toastText = null;
    this.refresh();
  }

  private inViewport(x: number, y: number): boolean {
    const v = U.viewport;
    return x >= v.x && x <= v.x + v.w && y >= v.y && y <= v.y + v.h;
  }

  private contentHeight(): number {
    return this.model ? branchContentHeight(this.model.nodes, this.branch) : 0;
  }

  scrollBy(dy: number): void {
    this.setScroll(this.scroll + dy);
  }

  /** Pan the tree (no rebuild: only the layer moves). */
  setScroll(v: number): void {
    this.scroll = clampScroll(v, this.contentHeight());
    this.treeLayer?.setY(U.viewport.y - this.scroll);
  }

  /** Where a node is on screen right now (logical coords), for input and e2e. */
  nodeScreenPos(id: string): { x: number; y: number } | null {
    if (!this.model) return null;
    const p = layoutResearch(this.model.nodes).get(id);
    return p ? { x: U.viewport.x + p.x, y: U.viewport.y + p.y - this.scroll } : null;
  }

  private drawTree(ui: Phaser.GameObjects.Container, model: ResearchModel): void {
    const v = U.viewport;
    const b = BRANCHES.find((x) => x.id === this.branch) ?? BRANCHES[0];
    const frame = this.add.graphics();
    frame.fillStyle(C.panelDeep, 0.78);
    frame.fillRoundedRect(v.x, v.y, v.w, v.h, 18);
    frame.lineStyle(3, b.color, 0.7);
    frame.strokeRoundedRect(v.x, v.y, v.w, v.h, 18);
    ui.add(frame);
    const list = model.branchNodes(b.id);
    if (list.length === 0) {
      ui.add(
        this.add
          .text(
            v.x + v.w / 2,
            v.y + v.h / 2,
            `${b.label} orders are coming soon:\nhero and ability upgrades.`,
            { ...textStyle(FS_BIG, T.grey), align: 'center', lineSpacing: 8 },
          )
          .setOrigin(0.5),
      );
      this.treeLayer = null;
      return;
    }
    const pos = layoutResearch(model.nodes);
    const layer = this.add.container(v.x, v.y - this.scroll);
    this.treeLayer = layer;
    ui.add(layer);
    this.maskGfx?.destroy();
    const m = this.make.graphics({}, false);
    m.fillStyle(0xffffff, 1);
    m.fillRect(v.x, v.y + 4, v.w, v.h - 8);
    this.maskGfx = m;
    layer.setMask(m.createGeometryMask());
    const g = this.add.graphics();
    layer.add(g);
    // links first, nodes on top
    for (const n of list) {
      const to = pos.get(n.id);
      if (!to) continue;
      for (const r of n.requires) {
        const from = pos.get(r);
        if (!from) continue;
        const done = model.status(r) === 'owned';
        g.lineStyle(done ? 8 : 6, done ? C.green : 0x44536b, 1);
        g.lineBetween(from.x, from.y + U.nodeSize / 2 - 6, to.x, to.y - U.nodeSize / 2 + 6);
      }
    }
    for (const n of list) {
      const p = pos.get(n.id);
      if (p) layer.add(this.drawNode(model, n.id, p.x, p.y));
    }
  }

  private branchIcon(branch: string, x: number, y: number): Phaser.GameObjects.GameObject {
    const key = `research-${branch}`;
    if (this.textures.exists(key)) return this.add.image(x, y, key).setDisplaySize(40, 40);
    return this.add.circle(x, y, 18, BRANCHES.find((b) => b.id === branch)?.color ?? C.grey);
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
    const ranks = rankInfo(model.nodes, id);
    if (ranks) {
      const b = this.add.graphics();
      roundedBox(b, -size / 2 - 8, -size / 2 - 8, 34, 34, C.panelFill, 17, branch?.color ?? C.cyan);
      c.add(b);
      c.add(
        this.add
          .text(
            -size / 2 + 9,
            -size / 2 + 9,
            `${ranks.rank}/${ranks.total}`,
            textStyle(FS_BODY - 6, T.white),
          )
          .setOrigin(0.5),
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
    // Select on release, and only if the pointer did not pan the tree (a drag is a pan).
    hit.on('pointerup', (p: Phaser.Input.Pointer) => {
      const panned = this.dragStart?.moved === true || this.time.now - this.lastDragEnd < 60;
      if (!panned && this.inViewport(p.x, p.y)) this.select(id);
    });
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
    const ranks = rankInfo(model.nodes, node.id);
    if (ranks) {
      add(
        this.add
          .text(
            px,
            y,
            `Rank ${ranks.rank} of ${ranks.total}`,
            textStyle(FS_BODY + 2, branch?.text ?? T.grey),
          )
          .setOrigin(0, 0),
      );
    }
    add(
      this.add
        .text(px, y, ranks ? 'THIS RANK' : 'EFFECT', textStyle(FS_BODY, T.grey))
        .setOrigin(0, 0),
    );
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
    const nextRank = ranks?.next ? model.node(ranks.next) : undefined;
    if (nextRank) {
      y += 6;
      add(
        this.add.text(px, y, `NEXT: ${nextRank.name}`, textStyle(FS_BODY, T.grey)).setOrigin(0, 0),
      );
      for (const line of effectLines(nextRank, TOWER_NAMES)) {
        add(
          this.add
            .text(px, y, line, {
              ...textStyle(FS_BODY + 2, T.cyan),
              wordWrap: { width: wrap },
              lineSpacing: 2,
            })
            .setOrigin(0, 0),
        );
      }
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
    c.add(this.add.text(800, 340, 'Respec research?', titleStyle(48)).setOrigin(0.5));
    c.add(
      this.add
        .text(
          800,
          435,
          `All ${model.points.spent} spent points are refunded.\nRespec is free: research again right away.`,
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
        label: 'Respec',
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
