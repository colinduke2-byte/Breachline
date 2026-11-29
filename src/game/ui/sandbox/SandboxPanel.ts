/**
 * Sandbox panel (PLAN §1.8, P2-23): pick any unit type, toggle camo / regen / flying / fortified,
 * choose a lane and spawn it; skip to round N. Collapsible, over the left of the play area.
 * It only calls the `SandboxBackend` it is given (stubbed until the sim has the commands) and
 * rebuilds itself on every state change (it is a handful of buttons). All controls are >= 48 px.
 */
import type Phaser from 'phaser';
import type { LaneDef, ModifierKey, UnitDef } from '@data/schemas';
import { C, FONT, FS_BODY, T } from '../hud/theme';
import { makeButton, roundedBox, textStyle } from '../hud/widgets';
import type { SandboxBackend } from './sandboxBackend';
import { SANDBOX_UI as U } from './sandboxConfig';
import {
  allowedLanes,
  allowedModifiers,
  chooseLane,
  clampRound,
  laneChipLayout,
  normalizeSpawn,
  toggleModifier,
  type SpawnRequest,
} from './sandboxSpawn';

export interface SandboxInfo {
  units: readonly UnitDef[];
  lanes: readonly Pick<LaneDef, 'id' | 'kind'>[];
  /** The round the match is on (starting value of the stepper). */
  round: number;
}

export interface SandboxPanelOptions {
  /** Read fresh each render (the world is replaced on restart). */
  getInfo: () => SandboxInfo;
  backend: SandboxBackend;
}

type Container = Phaser.GameObjects.Container;

const MOD_LABEL: Record<ModifierKey, string> = {
  camo: 'Camo',
  regen: 'Regen',
  flying: 'Flying',
  fortified: 'Fortified',
};

export class SandboxPanel {
  private readonly root: Container;
  private open = true;
  private unitIdx = 0;
  private req: SpawnRequest;
  private round: number;
  private status: { text: string; ok: boolean } | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly opts: SandboxPanelOptions,
  ) {
    this.root = scene.add.container(0, 0).setDepth(U.depth).setScrollFactor(0);
    const info = opts.getInfo();
    this.round = clampRound(info.round, U.maxRound);
    const u = info.units[0];
    this.req = u
      ? normalizeSpawn({ unit: u.id, modifiers: [], lane: 0 }, u, info.lanes)
      : { unit: '', modifiers: [], lane: 0 };
    this.render();
  }

  destroy(): void {
    this.root.destroy();
  }

  /** Test hook: the current spawn request. */
  get request(): Readonly<SpawnRequest> {
    return this.req;
  }

  private render(): void {
    const s = this.scene;
    const info = this.opts.getInfo();
    this.root.removeAll(true);
    const { tab, panel: p, pad, rowH, gap } = U;

    this.root.add(
      makeButton(s, {
        x: tab.x,
        y: tab.y,
        w: tab.w,
        h: tab.h,
        label: this.open ? 'SANDBOX  ▾' : 'SANDBOX  ▸',
        fontSize: FS_BODY,
        fill: C.yellow,
        shade: 0xc9a21c,
        onClick: () => {
          this.open = !this.open;
          this.render();
        },
      }),
    );
    if (!this.open) return;

    // G5 F6: a map with 3+ lanes wraps its chips onto a second row, so the panel grows by one row
    const ph = p.h + (info.lanes.length > 2 ? 48 + gap : 0);
    const g = s.add.graphics();
    roundedBox(g, p.x, p.y, p.w, ph, C.panelFill, 20, C.yellow);
    this.root.add(g);
    // swallow clicks on the panel body
    this.root.add(
      s.add.rectangle(p.x + p.w / 2, p.y + ph / 2, p.w, ph, 0xffffff, 0.001).setInteractive(),
    );

    const x = p.x + pad;
    const w = p.w - pad * 2;
    let y = p.y + pad;
    const head = (text: string): void => {
      this.root.add(s.add.text(x, y, text, textStyle(FS_BODY - 2, T.yellow)).setOrigin(0, 0));
      y += 30;
    };
    const unit = info.units[this.unitIdx] ?? info.units[0];
    if (!unit) return;

    // Unit: ◀ name ▶
    head('Unit');
    const step = (d: number): void => {
      const n = info.units.length;
      this.unitIdx = (this.unitIdx + d + n) % n;
      const nu = info.units[this.unitIdx] as UnitDef;
      this.req = normalizeSpawn({ ...this.req, unit: nu.id }, nu, info.lanes);
      this.status = null;
      this.render();
    };
    this.arrow(x, y, '◀', () => step(-1));
    this.arrow(x + w - 64, y, '▶', () => step(1));
    this.root.add(
      s.add
        .text(x + w / 2, y + rowH / 2, `${unit.name}${unit.boss ? ' (boss)' : ''}`, {
          fontFamily: FONT,
          fontSize: '26px',
          fontStyle: 'bold',
          color: T.white,
          stroke: T.ink,
          strokeThickness: 5,
        })
        .setOrigin(0.5),
    );
    y += rowH + gap;

    // Modifiers: 2x2 toggles
    head('Modifiers');
    const allowed = new Set(allowedModifiers(unit));
    const mw = (w - gap) / 2;
    (['camo', 'regen', 'flying', 'fortified'] as const).forEach((m, i) => {
      const mx = x + (i % 2) * (mw + gap);
      const my = y + Math.floor(i / 2) * (48 + gap);
      const on = this.req.modifiers.includes(m);
      const ok = allowed.has(m);
      this.root.add(
        makeButton(s, {
          x: mx,
          y: my,
          w: mw,
          h: 48,
          label: MOD_LABEL[m],
          fontSize: FS_BODY,
          fill: on ? C.green : C.panelDeep,
          shade: on ? C.greenDark : C.ink,
          dim: !ok,
          onClick: () => {
            if (!ok) return;
            this.req = toggleModifier(this.req, m, unit, info.lanes);
            this.status = null;
            this.render();
          },
        }),
      );
    });
    y += 2 * (48 + gap);

    // Lane chips
    head('Lane');
    const lanes = allowedLanes(unit, info.lanes);
    const chips = laneChipLayout(lanes.length, w, gap); // G5 F6: wraps, never overlaps
    lanes.forEach((li, i) => {
      const on = this.req.lane === li;
      const cr = chips.rects[i] ?? { x: 0, y: 0, w, h: 48 };
      this.root.add(
        makeButton(s, {
          x: x + cr.x,
          y: y + cr.y,
          w: cr.w,
          h: cr.h,
          label: info.lanes[li]?.id ?? String(li),
          fontSize: FS_BODY - 2,
          fill: on ? C.cyan : C.panelDeep,
          shade: on ? C.cyanDark : C.ink,
          onClick: () => {
            this.req = chooseLane(this.req, li, unit, info.lanes);
            this.status = null;
            this.render();
          },
        }),
      );
    });
    y += chips.total + gap;

    this.root.add(
      makeButton(s, {
        x,
        y,
        w,
        h: rowH,
        label: 'Spawn',
        fontSize: FS_BODY + 4,
        fill: C.orange,
        shade: C.orangeDark,
        onClick: () => this.report(this.opts.backend.spawn(this.req)),
      }),
    );
    y += rowH + gap + 4;

    // Round skip
    head(`Skip to round ${this.round}`);
    const bw = (w - gap * 3) / 4;
    U.roundSteps.forEach((d, i) => {
      this.root.add(
        makeButton(s, {
          x: x + i * (bw + gap),
          y,
          w: bw,
          h: 48,
          label: d > 0 ? `+${d}` : String(d),
          fontSize: FS_BODY,
          fill: C.panelDeep,
          shade: C.ink,
          onClick: () => {
            this.round = clampRound(this.round + d, U.maxRound);
            this.render();
          },
        }),
      );
    });
    y += 48 + gap;
    this.root.add(
      makeButton(s, {
        x,
        y,
        w,
        h: 52,
        label: `Go to round ${this.round}`,
        fontSize: FS_BODY,
        fill: C.cyan,
        shade: C.cyanDark,
        onClick: () => this.report(this.opts.backend.skipToRound(this.round)),
      }),
    );
    y += 52 + gap;

    if (this.status) {
      this.root.add(
        s.add
          .text(x + w / 2, y + 4, this.status.text, {
            ...textStyle(FS_BODY - 2, this.status.ok ? T.green : T.orange, false),
            wordWrap: { width: w },
            align: 'center',
          })
          .setOrigin(0.5, 0),
      );
    }
  }

  private arrow(x: number, y: number, label: string, onClick: () => void): void {
    this.root.add(
      makeButton(this.scene, {
        x,
        y,
        w: 64,
        h: U.rowH,
        label,
        fontSize: 26,
        fill: C.cyan,
        shade: C.cyanDark,
        onClick,
      }),
    );
  }

  private report(r: { ok: boolean; message: string }): void {
    this.status = { text: r.message, ok: r.ok };
    this.render();
  }
}
