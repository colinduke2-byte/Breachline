/**
 * "How to play" panel (P4-25): a paginated modal reached from the main menu and the pause /
 * settings panel. It only draws `HelpPage` blocks (see `helpPages.ts`); content that tuning can
 * change is generated from the data. Every page is sized to fit the content area (checked in the e2e).
 */
import Phaser from 'phaser';
import type { DamageType } from '@data/schemas';
import { C, FONT, FS_BIG, OUTLINE_W, T } from '../hud/theme';
import { makeButton, makeDamageTypeIcon, roundedBox, textStyle } from '../hud/widgets';
import { HELP_UI as U } from './helpConfig';
import { HELP_TEXT } from './helpContent';
import { buildHelpPages, type HelpBlock, type HelpInput, type HelpPage } from './helpPages';
import { typeName } from './threatGuide';

type Container = Phaser.GameObjects.Container;

export interface HelpPanelOptions {
  onClose?: () => void;
  /** Override for tests; defaults to the standard content. */
  input?: HelpInput;
  depth?: number;
}

export interface HelpPanelHandle {
  readonly isOpen: boolean;
  readonly page: number;
  readonly pageCount: number;
  close(): void;
  /** Current page's content height and the room available (for the overflow check). */
  readonly usedHeight: number;
  readonly contentHeight: number;
}

const TONES = { plain: T.white, good: T.green, warn: T.orange, dim: T.grey } as const;

export function openHelpPanel(scene: Phaser.Scene, opts: HelpPanelOptions = {}): HelpPanelHandle {
  const pages = buildHelpPages(opts.input);
  return new HelpPanel(scene, pages, opts);
}

class HelpPanel implements HelpPanelHandle {
  private root: Container | null;
  private body: Container | null = null;
  page = 0;
  /** Current layout scale (1 = default sizes; shrinks until the page fits with slack). */
  scale = 1;
  /** Height of the current page's content (must be <= contentHeight). */
  usedHeight = 0;
  private readonly keyHandler = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape') this.close();
    else if (ev.key === 'ArrowRight') this.go(1);
    else if (ev.key === 'ArrowLeft') this.go(-1);
  };
  constructor(
    private readonly scene: Phaser.Scene,
    private readonly pages: readonly HelpPage[],
    private readonly opts: HelpPanelOptions,
  ) {
    const depth = opts.depth ?? U.depth;
    const { x, y, w, h } = U.panel;
    const root = scene.add.container(0, 0).setDepth(depth).setScrollFactor(0);
    this.root = root;
    const dim = scene.add.rectangle(800, 450, 1600, 900, U.dimColor, U.dimAlpha);
    dim.setInteractive();
    root.add(dim);
    const g = scene.add.graphics();
    roundedBox(g, x, y, w, h, C.panelFill, 24, C.cyan);
    g.lineStyle(OUTLINE_W, C.ink, 1);
    g.strokeRoundedRect(x - 3, y - 3, w + 6, h + 6, 26);
    root.add(g);
    root.add(scene.add.rectangle(x + w / 2, y + h / 2, w, h, 0xffffff, 0.001).setInteractive());
    root.add(
      scene.add
        .text(800, y + U.titleY, HELP_TEXT.title, {
          fontFamily: FONT,
          fontSize: '44px',
          fontStyle: 'bold',
          color: T.white,
          stroke: T.ink,
          strokeThickness: 8,
        })
        .setOrigin(0.5),
    );
    scene.input.keyboard?.on('keydown', this.keyHandler);
    this.render();
  }

  private k(n: number): number {
    return Math.round(n * this.scale);
  }

  get isOpen(): boolean {
    return this.root !== null;
  }

  get contentHeight(): number {
    return U.panel.h - U.contentTop - U.footerH;
  }

  get pageCount(): number {
    return this.pages.length;
  }

  close(): void {
    if (!this.root) return;
    const s = this.scene;
    s.input.keyboard?.off('keydown', this.keyHandler);
    this.root.destroy();
    this.root = null;
    this.body = null;
    this.opts.onClose?.();
  }

  private go(d: number): void {
    const n = Phaser.Math.Clamp(this.page + d, 0, this.pages.length - 1);
    if (n === this.page || !this.root) return;
    this.page = n;
    this.render();
  }

  /** (Re)draw the page title, the page body and the footer. */
  private render(): void {
    const root = this.root;
    if (!root) return;
    const s = this.scene;
    root.getAll('name', 'page').forEach((o) => o.destroy());
    const tag = <T extends Phaser.GameObjects.GameObject>(o: T): T => o.setName('page');
    const { x, y, w, h } = U.panel;
    const page = this.pages[this.page]!;

    const heading = tag(
      s.add
        .text(
          800,
          y + U.pageTitleY,
          `${page.title}   ${this.page + 1} / ${this.pages.length}`,
          textStyle(FS_BIG, T.yellow),
        )
        .setOrigin(0.5),
    );
    root.add(heading);

    // content: each page is sized to fit; `used` is exposed for the e2e overflow check
    const areaW = w - U.padX * 2;
    const body = tag(s.add.container(x + U.padX, y + U.contentTop));
    this.body = body;
    // Font-independent fit: lay the page out, and while it uses more than (1 - slack) of the room
    // step the scale down (font sizes and spacing) and redo it. `system-ui` metrics differ per device.
    const limit = this.contentHeight * (1 - U.fitSlack);
    this.scale = 1;
    for (;;) {
      body.removeAll(true);
      this.usedHeight = this.layout(body, page.blocks, areaW) - this.k(U.blockGap);
      if (this.usedHeight <= limit || this.scale <= U.minScale + 1e-6) break;
      this.scale = Math.max(U.minScale, this.scale - U.scaleStep);
    }
    root.add(body);

    // footer: Back | Close | Next
    const by = y + h - U.footerH + (U.footerH - U.buttonH) / 2;
    const first = this.page === 0;
    const last = this.page === this.pages.length - 1;
    root.add(
      tag(
        makeButton(s, {
          x: x + U.padX,
          y: by,
          w: U.navW,
          h: U.buttonH,
          label: 'Back',
          fontSize: FS_BIG,
          fill: C.orange,
          shade: C.orangeDark,
          dim: first,
          onClick: () => this.go(-1),
        }),
      ),
    );
    root.add(
      tag(
        makeButton(s, {
          x: 800 - U.closeW / 2,
          y: by,
          w: U.closeW,
          h: U.buttonH,
          label: 'Close',
          fontSize: FS_BIG,
          fill: C.green,
          shade: C.greenDark,
          onClick: () => this.close(),
        }),
      ),
    );
    root.add(
      tag(
        makeButton(s, {
          x: x + w - U.padX - U.navW,
          y: by,
          w: U.navW,
          h: U.buttonH,
          label: 'Next',
          fontSize: FS_BIG,
          fill: C.cyan,
          shade: C.cyanDark,
          dim: last,
          onClick: () => this.go(1),
        }),
      ),
    );
  }

  // ---------------------------------------------------------------- layout

  /** Stack `blocks` top to bottom inside `c`; returns the total height used. */
  private layout(c: Container, blocks: readonly HelpBlock[], width: number): number {
    let y = 0;
    for (const b of blocks) {
      y += this.block(c, b, y, width) + this.k(U.blockGap);
    }
    return y;
  }

  private text(
    c: Container,
    x: number,
    y: number,
    str: string,
    width: number,
    color: string = T.white,
    size: number = U.fontBody,
    bold = false,
  ): number {
    size = this.k(size);
    const t = this.scene.add.text(x, y, str, {
      ...textStyle(size, color, bold),
      wordWrap: { width },
      lineSpacing: 2,
    });
    c.add(t);
    return t.height;
  }

  private bullets(
    c: Container,
    x: number,
    y: number,
    items: readonly string[],
    width: number,
  ): number {
    let used = 0;
    for (const item of items) {
      c.add(this.scene.add.text(x, y + used, '•', textStyle(this.k(U.fontBody), T.cyan)));
      used +=
        this.text(c, x + this.k(U.bulletIndent), y + used, item, width - this.k(U.bulletIndent)) +
        this.k(U.itemGap);
    }
    return Math.max(0, used - this.k(U.itemGap));
  }

  private block(c: Container, b: HelpBlock, y: number, width: number): number {
    switch (b.kind) {
      case 'text':
        return this.text(c, 0, y, b.text, width, TONES[b.tone ?? 'plain']);
      case 'heading':
        return this.text(c, 0, y, b.text, width, T.orange, U.fontHeading, true);
      case 'list':
        return this.bullets(c, 0, y, b.items, width);
      case 'columns': {
        const n = b.cols.length;
        const colW = (width - U.card.gap * (n - 1)) / n;
        // measure first so every card has the same height
        const heights = b.cols.map((col) => {
          const probe = this.scene.add.container(0, 0);
          const hh =
            this.text(probe, 0, 0, col.title, colW, T.yellow, U.fontHeading, true) +
            this.k(U.itemGap) +
            this.bullets(
              probe,
              0,
              0,
              col.items.length ? col.items : ['None'],
              colW - this.k(U.card.pad) * 2,
            );
          probe.destroy();
          return hh;
        });
        const cardH = Math.max(...heights) + this.k(U.card.pad) * 2;
        b.cols.forEach((col, i) => {
          const cx = i * (colW + U.card.gap);
          const g = this.scene.add.graphics();
          roundedBox(g, cx, y, colW, cardH, C.panelDeep, 16, C.cyanDark);
          c.add(g);
          const th = this.text(
            c,
            cx + this.k(U.card.pad),
            y + this.k(U.card.pad),
            col.title,
            colW,
            T.yellow,
            U.fontHeading,
            true,
          );
          this.bullets(
            c,
            cx + this.k(U.card.pad),
            y + this.k(U.card.pad) + th + this.k(U.itemGap),
            col.items.length ? col.items : ['None'],
            colW - this.k(U.card.pad) * 2,
          );
        });
        return cardH;
      }
      case 'damageTable':
        return this.damageTable(c, b, y, width);
    }
  }

  private damageTable(
    c: Container,
    b: Extract<HelpBlock, { kind: 'damageTable' }>,
    y: number,
    width: number,
  ): number {
    const s = this.scene;
    const nameW = this.k(U.table.nameW);
    const rowH = this.k(U.table.rowH);
    const iconSize = this.k(U.table.iconSize);
    const headH = this.k(U.table.headH);
    const fb = this.k(U.fontBody);
    const colW = (width - nameW) / b.types.length;
    const cx = (i: number): number => nameW + colW * i + colW / 2;
    // header: icon + type name
    b.types.forEach((t: DamageType, i) => {
      const icon = makeDamageTypeIcon(s, t, iconSize);
      icon.setPosition(cx(i) - this.k(64), y + headH / 2);
      c.add(icon);
      c.add(
        s.add
          .text(cx(i) - this.k(34), y + headH / 2, typeName(t), textStyle(fb, T.white))
          .setOrigin(0, 0.5),
      );
    });
    let ry = y + headH;
    for (const row of b.rows) {
      const g = s.add.graphics();
      g.fillStyle(C.panelDeep, 1);
      g.fillRoundedRect(0, ry, width, rowH - 6, 10);
      c.add(g);
      c.add(
        s.add.text(16, ry + (rowH - 6) / 2, row.name, textStyle(fb, T.white)).setOrigin(0, 0.5),
      );
      b.types.forEach((t, i) => {
        const immune = row.immune.includes(t);
        const cell = s.add.graphics();
        cell.fillStyle(immune ? 0x8c2f2f : 0x1f6e45, 1);
        cell.fillRoundedRect(cx(i) - colW / 2 + 12, ry + 6, colW - 24, rowH - 18, 8);
        c.add(cell);
        c.add(
          s.add
            .text(
              cx(i),
              ry + (rowH - 6) / 2,
              immune ? b.immuneLabel : b.hitsLabel,
              textStyle(fb - 2, T.white),
            )
            .setOrigin(0.5),
        );
      });
      ry += rowH;
    }
    return ry - y - 6;
  }
}
