/**
 * Match-end rewards panel (P3-20, PLAN §1.7 / §1.12). Draws the won / lost overlay body into a
 * container the HUD owns: title, rounds / pops, then (when rewards were paid) an animated XP bar
 * with level-up callouts, shards, research points, the medal, unlocks and opened tower tiers.
 * Sandbox shows "Sandbox: no rewards". Restart / Menu / Continue (Freeplay) always render.
 * Display only: all numbers come from the `MatchEndSummary`.
 */
import type Phaser from 'phaser';
import type { MatchEndSummary } from '../../../meta/progression';
import { GAME_HEIGHT, PLAY_AREA } from '../../layout';
import { C, FONT, FS_BIG, FS_BODY, FS_TITLE, OUTLINE_W, T } from '../hud/theme';
import { makeBadge, makeButton, makeIcon, roundedBox, textStyle } from '../hud/widgets';
import { JUICE } from '../../views/juiceConfig';
import { addPressSpring, countUpInto } from '../transitions';
import { MatchEndFx } from './MatchEndFx'; // P7-21
import {
  locate,
  MATCH_END_LAYOUT,
  MAX_ACHIEVEMENT_LINES,
  matchEndRows,
  planMatchEnd,
  unlockFit,
  xpBarSegments,
  type MatchEndPlan,
} from './model';

const L = MATCH_END_LAYOUT;
type Container = Phaser.GameObjects.Container;

export interface MatchEndOptions {
  won: boolean;
  roundReached: number;
  pops: number;
  summary: MatchEndSummary | null;
  canContinueFreeplay: boolean;
  onRestart: () => void;
  onMenu: () => void;
  onContinue: () => void;
  /** Icon key for a tower id (the shop's `iconKey`); unknown ids fall back to a placeholder. */
  towerIconKey: (id: string) => string;
  /** Skip the XP bar animation (tests / screenshots). */
  instant?: boolean;
}

export class MatchEndPanel {
  private tween: Phaser.Tweens.Tween | null = null;
  /** P5-51: count-up tweens (stopped on destroy). */
  private readonly counts: (Phaser.Tweens.Tween | null)[] = [];
  private readonly objs: Phaser.GameObjects.GameObject[] = [];
  /** Everything but the dim layer: scaled as one when the content is too tall (planMatchEnd). */
  private body: Container | null = null;
  private plan!: MatchEndPlan;
  private fx: MatchEndFx | null = null; // P7-21

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly parent: Container,
    private readonly o: MatchEndOptions,
  ) {
    this.build();
  }

  destroy(): void {
    this.fx?.destroy();
    this.fx = null;
    this.tween?.stop();
    this.tween = null;
    for (const c of this.counts) c?.stop();
    this.counts.length = 0;
  }

  /** P5-51: a number in `text` counts up from 0, staggered by `order` (skipped when instant). */
  private countUp(text: Phaser.GameObjects.Text, template: string, order: number, nth = 0): void {
    const C = JUICE.countUp;
    this.counts.push(
      countUpInto(
        this.scene,
        text,
        template,
        C.ms,
        order * C.staggerMs,
        this.o.instant === true,
        nth,
      ),
    );
  }

  private add<T extends Phaser.GameObjects.GameObject>(obj: T): T {
    (this.body ?? this.parent).add(obj);
    this.objs.push(obj);
    return obj;
  }

  private build(): void {
    const s = this.scene;
    const o = this.o;
    const rows = o.summary ? matchEndRows(o.summary) : null;
    const accent = o.won ? C.green : C.red;
    const cx = PLAY_AREA.w / 2;

    const dim = s.add.rectangle(cx, GAME_HEIGHT / 2, PLAY_AREA.w, GAME_HEIGHT, 0x05070d, 0.74);
    dim.setInteractive(); // swallows clicks on the play area
    this.add(dim);
    // P7-21: confetti / edge pulse sit between the dim layer and the panel body
    this.fx = new MatchEndFx(s, o.won, o.instant === true);
    this.fx.addBackdrop(this.parent);

    const buttonCount = o.won && o.canContinueFreeplay ? 3 : 2;
    const plan = planMatchEnd(rows, buttonCount, cx);
    this.plan = plan;
    const showUnlocks = (rows?.unlocks.length ?? 0) > 0;
    const tierRows = (rows?.tiers.length ?? 0) > 0;
    const { h, top } = plan;
    const w = L.panelW;
    const x = cx - w / 2;
    let y = top;
    // Scale about the screen centre when the content is too tall; buttons stay pinned to the bottom.
    const body = s.add.container(cx * (1 - plan.k), (GAME_HEIGHT / 2) * (1 - plan.k));
    body.setScale(plan.k);
    this.parent.add(body);
    this.body = body;

    const g = s.add.graphics();
    roundedBox(g, x, top, w, h, C.panelFill, 24, accent);
    g.lineStyle(OUTLINE_W + 2, accent, 1);
    g.strokeRoundedRect(x + 6, top + 6, w - 12, h - 12, 20);
    this.add(g);

    y += L.pad;
    this.fx.addTitleDecor(body, cx, y + 48); // P7-21
    this.add(
      s.add
        .text(cx, y + 48, o.won ? 'VICTORY!' : 'DEFEAT', {
          fontFamily: FONT,
          fontSize: '84px',
          fontStyle: 'bold',
          color: o.won ? T.green : T.red,
          stroke: T.ink,
          strokeThickness: 9,
        })
        .setOrigin(0.5),
    );
    y += 128;
    const infoText = s.add.text(cx, y + 14, '', textStyle(FS_TITLE, T.white)).setOrigin(0.5);
    this.add(infoText);
    this.countUp(
      infoText,
      `Reached round ${o.roundReached}   |   Pops ${o.pops.toLocaleString('en-US')}`,
      0,
      1, // P5-51: the pops figure counts up, the round does not
    );
    y += 50;

    if (rows && !rows.awarded && rows.notice) {
      this.add(s.add.text(cx, y + 20, rows.notice, textStyle(FS_BIG, T.yellow)).setOrigin(0.5));
      y += 70;
    }

    if (o.summary && rows?.awarded) {
      y = this.buildXp(o.summary, rows.xpGained, rows.levelUp, x + L.pad, y, w - L.pad * 2);
      y = this.buildTiles(rows, x + L.pad, y, w - L.pad * 2);
      const achY = y + plan.bottomH; // P5-66
      if (plan.sideBySide) {
        const left = x + L.pad;
        const rightX = left + L.unlockColW + L.colGap;
        const rightW = w - L.pad * 2 - L.unlockColW - L.colGap;
        this.buildUnlocks(rows.unlocks, left + L.unlockColW / 2, y, L.unlockColW);
        this.buildTiers(rows.tiers, rightX + rightW / 2, y, rightW);
      } else {
        if (showUnlocks) y = this.buildUnlocks(rows.unlocks, cx, y, plan.unlockCols);
        if (tierRows) this.buildTiers(rows.tiers, cx, y, w - L.pad * 2);
      }
      // P5-66: "Achievement unlocked: <name>" lines under the unlock/tier row
      const shown = rows.achievements.slice(0, MAX_ACHIEVEMENT_LINES);
      shown.forEach((line, i) =>
        this.add(
          s.add.text(cx, achY + 24 + i * 34, line, textStyle(FS_BODY, T.yellow)).setOrigin(0.5),
        ),
      );
      if (rows.achievements.length > shown.length)
        this.add(
          s.add
            .text(
              cx,
              achY + 24 + shown.length * 34,
              `+${rows.achievements.length - shown.length} more`,
              textStyle(FS_BODY, T.grey, false),
            )
            .setOrigin(0.5),
        );
    }

    this.buildButtons();
  }

  // ------------------------------------------------------------------ XP

  private buildXp(
    sum: MatchEndSummary,
    gainedText: string,
    levelUpText: string | null,
    x: number,
    y: number,
    w: number,
  ): number {
    const s = this.scene;
    const segs = xpBarSegments(sum);
    const barX = x + 96;
    const barW = w - 96 - 230;
    const barY = y + 18;
    const barH = 44;

    // Level badge (art + live level number).
    const badge = makeIcon(s, 'badge-level', 80);
    badge.setPosition(x + 40, barY + barH / 2);
    this.add(badge);
    const lvlText = s.add
      .text(x + 40, barY + barH / 2 + 2, String(sum.xp.levelBefore), textStyle(FS_BIG, T.white))
      .setOrigin(0.5);
    this.add(lvlText);

    const xpIcon = makeIcon(s, 'icon-xp', 44);
    xpIcon.setPosition(barX + barW + 36, barY + barH / 2);
    this.add(xpIcon);
    const gainedT = s.add
      .text(barX + barW + 68, barY + barH / 2, '', textStyle(FS_BODY + 2, T.cyan))
      .setOrigin(0, 0.5);
    this.add(gainedT);
    this.countUp(gainedT, gainedText, 1);

    const bar = s.add.graphics();
    this.add(bar);
    const label = s.add
      .text(barX + barW / 2, barY + barH / 2, '', textStyle(FS_BODY, T.white))
      .setOrigin(0.5);
    this.add(label);
    const callout = s.add
      .text(barX + barW / 2, barY + barH + 34, levelUpText ?? '', textStyle(FS_BIG, T.yellow))
      .setOrigin(0.5)
      .setAlpha(0);
    this.add(callout);

    const draw = (frac: number): void => {
      bar.clear();
      bar.fillStyle(C.panelDeep, 1);
      bar.fillRoundedRect(barX, barY, barW, barH, 14);
      const fw = Math.max(0, Math.round((barW - 8) * frac));
      if (fw > 0) {
        bar.fillStyle(C.cyan, 1);
        bar.fillRoundedRect(barX + 4, barY + 4, Math.max(fw, 12), barH - 8, 10);
        bar.fillStyle(0xffffff, 0.3);
        bar.fillRoundedRect(barX + 4, barY + 6, Math.max(fw, 12), (barH - 8) * 0.35, 8);
      }
      bar.lineStyle(OUTLINE_W, C.ink, 1);
      bar.strokeRoundedRect(barX, barY, barW, barH, 14);
    };

    const last = segs[segs.length - 1];
    const finish = (): void => {
      if (!last) return;
      draw(last.to);
      label.setText(last.endLabel);
      lvlText.setText(String(last.level));
      if (levelUpText) callout.setAlpha(1).setScale(1);
    };

    const first = segs[0];
    if (!first) return y + 132;
    draw(first.from);
    lvlText.setText(String(first.level));
    label.setText('');

    if (this.o.instant || segs.every((sg) => sg.from === sg.to)) {
      finish();
    } else {
      const total = L.animBaseMs + (segs.length - 1) * L.animPerLevelMs;
      let shownLevel = first.level;
      this.tween = s.tweens.addCounter({
        from: 0,
        to: 1,
        duration: total,
        ease: 'Sine.easeOut',
        onUpdate: (tw) => {
          const { seg, frac } = locate(segs, tw.getValue() ?? 0);
          draw(frac);
          if (seg.level !== shownLevel) {
            shownLevel = seg.level;
            lvlText.setText(String(seg.level));
            callout.setText(`LEVEL UP! Level ${seg.level}`).setAlpha(1).setScale(1.4);
            s.tweens.add({ targets: callout, scale: 1, duration: 260, ease: 'Back.easeOut' });
          }
        },
        onComplete: finish,
      });
    }
    return y + 132;
  }

  // --------------------------------------------------------------- tiles

  private buildTiles(
    rows: ReturnType<typeof matchEndRows>,
    x: number,
    y: number,
    w: number,
  ): number {
    const s = this.scene;
    const gap = 16;
    const tw = (w - gap * 2) / 3;
    const h = L.tileH;
    const tile = (i: number): { tx: number; g: Phaser.GameObjects.Graphics } => {
      const tx = x + i * (tw + gap);
      const g = s.add.graphics();
      roundedBox(g, tx, y, tw, h, C.panelDeep, 16);
      this.add(g);
      return { tx, g };
    };
    const txt = (
      tx: number,
      ty: number,
      str: string,
      size: number,
      color: string,
      order = -1,
    ): void => {
      const t = s.add
        .text(tx, ty, order >= 0 ? '' : str, {
          ...textStyle(size, color),
          wordWrap: { width: tw - 96 },
        })
        .setOrigin(0, 0.5);
      this.add(t);
      if (order >= 0) this.countUp(t, str, order); // P5-51
    };

    // Shards (with the first-win bonus line)
    const a = tile(0);
    const shardIcon = makeIcon(s, 'icon-shard', 56).setPosition(a.tx + 14 + 28, y + h / 2);
    this.add(shardIcon);
    txt(a.tx + 86, y + 30, rows.shards.main, FS_BIG - 2, T.cyan, 2);
    if (rows.shards.sub) txt(a.tx + 86, y + 66, rows.shards.sub, FS_BODY - 2, T.yellow);
    txt(a.tx + 86, y + 92, rows.shards.balance, FS_BODY - 2, T.grey);

    // Research points
    const b = tile(1);
    this.add(makeIcon(s, 'research-tech', 56).setPosition(b.tx + 14 + 28, y + h / 2));
    if (rows.research) {
      txt(b.tx + 86, y + 40, rows.research, FS_BODY + 2, T.green, 3);
      txt(b.tx + 86, y + 78, 'Spend in Research', FS_BODY - 2, T.grey);
    } else {
      txt(b.tx + 86, y + h / 2, 'No research points', FS_BODY, T.grey);
    }

    // Medal
    const c = tile(2);
    const m = rows.medal;
    this.add(makeIcon(s, m ? m.icon : 'medal-empty', 64).setPosition(c.tx + 14 + 32, y + h / 2));
    if (m) {
      txt(c.tx + 98, y + 40, m.label, FS_BODY + 2, T.white);
      if (m.isNew) {
        const bd = makeBadge(s, 'New!', true, c.tx + 98, y + 62, 40);
        this.add(bd.obj);
      } else txt(c.tx + 98, y + 78, 'Already earned', FS_BODY - 2, T.grey);
    } else txt(c.tx + 98, y + h / 2, 'No medal', FS_BODY, T.grey);
    return y + h + 20;
  }

  // ------------------------------------------------------------- unlocks

  private buildUnlocks(
    unlocks: ReturnType<typeof matchEndRows>['unlocks'],
    cx: number,
    y: number,
    colW: number,
  ): number {
    const s = this.scene;
    const { shown, cw } = unlockFit(unlocks.length, colW);
    const extra = unlocks.length - shown;
    this.add(
      s.add
        .text(
          cx,
          y + 12,
          extra > 0 ? `New unlocks (+${extra} more)` : 'New unlocks',
          textStyle(FS_BODY + 2, T.yellow),
        )
        .setOrigin(0.5),
    );
    const gap = L.unlockGap;
    const n = shown;
    const total = n * cw + (n - 1) * gap;
    let ux = cx - total / 2;
    const uy = y + 34;
    for (const u of unlocks.slice(0, shown)) {
      const g = s.add.graphics();
      roundedBox(g, ux, uy, cw, L.unlockH, C.card, 14, C.yellow);
      this.add(g);
      const key = u.kind === 'hero' ? `hero-${u.id}-portrait` : this.o.towerIconKey(u.id);
      this.add(makeIcon(s, key, 56).setPosition(ux + cw / 2, uy + 40));
      this.add(
        s.add
          .text(ux + cw / 2, uy + 86, u.name, {
            fontFamily: FONT,
            fontSize: `${FS_BODY}px`,
            fontStyle: 'bold',
            color: '#0b1020',
            align: 'center',
            wordWrap: { width: cw - 12 },
          })
          .setOrigin(0.5),
      );
      this.add(
        s.add
          .text(ux + cw / 2, uy + 112, `Lvl ${u.level}`, {
            fontFamily: FONT,
            fontSize: '20px',
            fontStyle: 'bold',
            color: '#4a5a72',
          })
          .setOrigin(0.5),
      );
      const bd = makeBadge(s, 'New!', true, ux + cw - 8, uy - 10, 34);
      bd.obj.setX(ux + cw - bd.w + 6);
      this.add(bd.obj);
      ux += cw + gap;
    }
    return y + 34 + L.unlockH + 16;
  }

  // --------------------------------------------------------------- tiers

  private buildTiers(
    tiers: ReturnType<typeof matchEndRows>['tiers'],
    cx: number,
    y: number,
    colW: number,
  ): number {
    const s = this.scene;
    this.add(
      s.add.text(cx, y + 14, 'Tower tiers opened', textStyle(FS_BODY + 2, T.cyan)).setOrigin(0.5),
    );
    let ty = y + 50;
    for (const t of tiers.slice(0, L.maxTierLines)) {
      this.add(
        s.add
          .text(cx, ty, t.text, {
            ...textStyle(FS_BODY - 2, T.white),
            wordWrap: { width: colW },
            align: 'center',
          })
          .setOrigin(0.5),
      );
      ty += 34;
    }
    if (tiers.length > L.maxTierLines) {
      this.add(
        s.add
          .text(cx, ty, `+${tiers.length - L.maxTierLines} more`, textStyle(FS_BODY, T.grey))
          .setOrigin(0.5),
      );
      ty += 34;
    }
    return ty - 6;
  }

  // ------------------------------------------------------------- buttons

  private buildButtons(): void {
    const s = this.scene;
    const o = this.o;
    const defs: { label: string; fill: number; shade: number; onClick: () => void }[] = [
      { label: 'Restart', fill: C.orange, shade: C.orangeDark, onClick: o.onRestart },
      { label: 'Menu', fill: C.grey, shade: 0x5b6577, onClick: o.onMenu },
    ];
    if (o.won && o.canContinueFreeplay)
      defs.push({
        label: 'Continue (Freeplay)',
        fill: C.green,
        shade: C.greenDark,
        onClick: o.onContinue,
      });
    defs.forEach((d, i) => {
      const btn = makeButton(s, {
        x: this.plan.buttonsNominal[i]!.x,
        y: this.plan.buttonsNominal[i]!.y,
        w: this.plan.buttonsNominal[i]!.w,
        h: L.buttonH,
        label: d.label,
        fontSize: defs.length === 3 ? FS_BIG - 4 : FS_BIG,
        fill: d.fill,
        shade: d.shade,
        onClick: d.onClick,
      });
      addPressSpring(s, btn); // P5-51
      this.add(btn);
    });
  }
}
