import Phaser from 'phaser';
import { sharedAudio } from '@audio/index';
import { difficulties } from '@data/difficulties';
import { standardContent } from '@data/standard';
import { SettingsStore } from '@meta/settings';
import { sharedMeta, sharedMetaIfReady } from '@meta/service';
import { GAME_WIDTH } from '../layout';
import { DEFAULT_MATCH_CONFIG, labsEnabled, type MatchConfig } from '../matchContent'; // P5-58: labs
import { LOADOUT_UI } from '../ui/loadout/config';
import {
  clampLoadout,
  dropOptions,
  heroOptions,
  heroRowLayout,
  heroesAllowed,
  loadoutContentOf,
  rulesFor,
  stepDrop,
  withLoadout,
  type DropOption,
  type HeroOption,
  type Loadout,
  type LoadoutContent,
} from '../ui/loadout/model';
import { C, FS_BIG, FS_BODY, OUTLINE_W, T } from '../ui/hud/theme';
import { makeButton, makeIcon, roundedBox, textStyle } from '../ui/hud/widgets';
import { openReplaceConfirm } from '../ui/matchEnd/ReplaceConfirm';
import { installRotateOverlay } from '../ui/rotateOverlay';
import { drawMenuBackdrop, titleStyle } from './MenuBackdrop';
import { installSceneTransitions } from '../ui/transitions'; // P5-51

/** The lists the screen reads from `standardContent` (input-typed, so cast like the Profile scene). */
export function defaultLoadoutContent(): LoadoutContent {
  return loadoutContentOf(standardContent as unknown as Partial<LoadoutContent>);
}

export interface LoadoutSceneData {
  config?: MatchConfig;
  /** Tests and screenshots inject content; the game uses `standardContent`. */
  content?: LoadoutContent;
}

/** The pick is remembered between matches (clamped to what is legal next time). */
let remembered: Loadout | null = null;

/**
 * Loadout (P3-34), between map select and the match: hero picker (No hero / each hero, locked
 * ones show "Lvl N"), Support Drop picker (0..min(owned, max per match, 3) of each owned drop),
 * Start. In a Challenge the hero or the drops can be switched off by its rules and the Cash
 * Crate is hidden. Start hands `withLoadout(config, pick)` to the Game scene.
 */
export class LoadoutScene extends Phaser.Scene {
  private content: LoadoutContent = defaultLoadoutContent();
  private cfg: MatchConfig = { ...DEFAULT_MATCH_CONFIG };
  private pick: Loadout = { hero: null, drops: {} };
  private heroes: HeroOption[] = [];
  private drops: DropOption[] = [];
  private note = '';
  private ui!: Phaser.GameObjects.Container;
  private token = 0;

  constructor() {
    super('Loadout');
  }

  init(data?: LoadoutSceneData): void {
    this.cfg = data?.config ?? { ...DEFAULT_MATCH_CONFIG };
    this.content = data?.content ?? defaultLoadoutContent();
    this.note = '';
  }

  create(): void {
    installSceneTransitions(this); // P5-51
    this.confirm = null;
    sharedAudio().setMusicMode('menu');
    drawMenuBackdrop(this);
    const removeRotate = installRotateOverlay();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, removeRotate);
    this.add
      .text(GAME_WIDTH / 2, LOADOUT_UI.title.y, 'LOADOUT', titleStyle(54))
      .setOrigin(0.5)
      .setDepth(5);
    this.ui = this.add.container(0, 0).setDepth(10);
    this.input.keyboard?.on('keydown-ESC', () =>
      this.confirm ? this.closeConfirm() : this.back(),
    );
    this.refresh();
    const token = ++this.token;
    if (!sharedMetaIfReady())
      void sharedMeta().then(() => {
        if (token === this.token && this.sys.isActive()) this.refresh();
      });
  }

  /** Test / debug view of what is on screen. */
  debugState(): {
    heroes: HeroOption[];
    drops: DropOption[];
    pick: Loadout;
    config: MatchConfig;
    confirmOpen: boolean;
  } {
    return {
      heroes: this.heroes,
      drops: this.drops,
      pick: this.pick,
      config: this.cfg,
      confirmOpen: this.confirm !== null,
    };
  }

  /** Rebuild options from the profile (also after it finishes loading) and redraw. */
  private refresh(): void {
    const profile = sharedMetaIfReady()?.profile ?? null;
    const challenge =
      this.cfg.challengeId !== undefined
        ? (this.content.challenges.find((c) => c.id === this.cfg.challengeId) ?? null)
        : null;
    const rules = rulesFor(challenge);
    const unlockAll = new SettingsStore().get().unlockAll;
    this.heroes = heroesAllowed(rules)
      ? heroOptions(this.content.heroes, profile?.level ?? 1, unlockAll)
      : [];
    this.drops = dropOptions(this.content.supportDrops, profile?.supportDrops ?? {}, rules);
    this.pick = clampLoadout(remembered, this.heroes, this.drops);
    remembered = this.pick;
    this.render(challenge?.name ?? null, !heroesAllowed(rules));
  }

  private back(): void {
    this.scene.start('MapSelect');
  }

  private start(): void {
    const go = () => {
      remembered = this.pick;
      this.scene.start('Game', { config: withLoadout(this.cfg, this.pick) });
    };
    // P4-11: starting replaces a saved match (Game calls `beginNewMatch`); ask first.
    const save = sharedMetaIfReady()?.matchSave ?? null;
    if (!save) return go();
    if (this.confirm) return;
    this.confirm = openReplaceConfirm(
      this,
      save.label,
      () => (this.closeConfirm(), go()),
      () => this.closeConfirm(),
    );
  }

  private closeConfirm(): void {
    this.confirm?.destroy();
    this.confirm = null;
  }

  /** P4-11: the open "Replace your saved match?" overlay (also read by e2e). */
  private confirm: Phaser.GameObjects.Container | null = null;

  private setPick(next: Loadout): void {
    this.pick = next;
    remembered = next;
    this.note = '';
    this.render(this.lastChallenge, this.lastNoHeroes);
  }

  private lastChallenge: string | null = null;
  private lastNoHeroes = false;

  private render(challengeName: string | null, noHeroes: boolean): void {
    this.lastChallenge = challengeName;
    this.lastNoHeroes = noHeroes;
    this.ui.removeAll(true);
    const c = this.ui;
    const mapName = standardContent.maps?.find((m) => m.id === this.cfg.mapId)?.name ?? '';
    const diffName = difficulties.find((d) => d.id === this.cfg.difficultyId)?.name ?? '';
    c.add(
      this.add
        .text(
          GAME_WIDTH / 2,
          96,
          challengeName
            ? `${mapName}  |  Challenge: ${challengeName}  |  ${diffName}`
            : `${mapName}  |  ${diffName}`,
          textStyle(FS_BODY, T.grey, false),
        )
        .setOrigin(0.5),
    );

    // Hero picker: "No hero" + every hero.
    const h = LOADOUT_UI.heroCard;
    const cards: { id: string | null; opt: HeroOption | null }[] = [
      { id: null, opt: null },
      ...this.heroes.map((o) => ({ id: o.id, opt: o })),
    ];
    const row = heroRowLayout(cards.length, GAME_WIDTH);
    if (noHeroes) {
      c.add(
        this.add
          .text(
            GAME_WIDTH / 2,
            h.y + 60,
            'Heroes are disabled in this Challenge.',
            textStyle(FS_BIG, T.orange),
          )
          .setOrigin(0.5),
      );
    } else {
      cards.forEach((card, i) => this.heroCard(c, row.xs[i] ?? 0, row.cardW, card.id, card.opt));
      if (this.heroes.length === 0)
        c.add(
          this.add
            .text(
              GAME_WIDTH / 2,
              h.y + h.h + 12,
              'No heroes available yet.',
              textStyle(FS_BODY, T.grey, false),
            )
            .setOrigin(0.5, 0),
        );
    }

    this.dropsPanel(c);

    // Back / Start
    const b = LOADOUT_UI.back;
    c.add(
      makeButton(this, {
        x: b.x,
        y: b.y,
        w: b.w,
        h: b.h,
        label: 'Back',
        fontSize: FS_BIG,
        fill: C.grey,
        shade: 0x5b6577,
        onClick: () => this.back(),
      }),
    );
    const s = LOADOUT_UI.start;
    c.add(
      makeButton(this, {
        x: GAME_WIDTH - b.x - s.w,
        y: s.y,
        w: s.w,
        h: s.h,
        label: 'Start',
        fontSize: 44,
        fill: C.green,
        shade: C.greenDark,
        onClick: () => this.start(),
      }),
    );
    // P5-58 (P5-63): "Labs: On / Off" writes `MatchConfig.labs`; where the mode does not allow
    // Labs (Challenges, the Daily, Sandbox) it is a grey label instead.
    const lb = LOADOUT_UI.labsToggle;
    const allowed = labsEnabled({ ...this.cfg, labs: true });
    if (allowed) {
      const on = this.cfg.labs !== false;
      c.add(
        makeButton(this, {
          x: lb.x,
          y: b.y,
          w: lb.w,
          h: b.h,
          label: on ? 'Labs: On' : 'Labs: Off',
          fontSize: FS_BIG,
          fill: on ? C.cyan : C.grey,
          shade: on ? C.cyanDark : 0x5b6577,
          onClick: () => {
            this.cfg = { ...this.cfg, labs: !on };
            this.render(this.lastChallenge, this.lastNoHeroes);
          },
        }),
      );
    } else {
      c.add(
        this.add
          .text(lb.x + lb.w / 2, b.y + b.h / 2, 'Labs: off here', textStyle(FS_BODY, T.grey, false))
          .setOrigin(0.5),
      );
    }
    // end P5-58
    if (this.note)
      c.add(
        this.add
          .text(GAME_WIDTH / 2, b.y - lb.noteAbove, this.note, textStyle(FS_BODY, T.orange, false))
          .setOrigin(0.5),
      );
  }

  private heroCard(
    c: Phaser.GameObjects.Container,
    x: number,
    cardW: number,
    id: string | null,
    opt: HeroOption | null,
  ): void {
    const h = { ...LOADOUT_UI.heroCard, w: cardW };
    const on = this.pick.hero === id;
    const locked = opt?.locked ?? false;
    const g = this.add.graphics();
    roundedBox(g, x, h.y, h.w, h.h, C.panelFill, 22, on ? C.green : C.ink);
    if (on) {
      g.lineStyle(OUTLINE_W + 3, C.green, 1);
      g.strokeRoundedRect(x - 5, h.y - 5, h.w + 10, h.h + 10, 26);
    }
    c.add(g);
    const cx = x + h.w / 2;
    if (opt) {
      const icon = makeIcon(this, opt.portraitKey, h.portrait, locked);
      icon.setPosition(cx, h.y + 20 + h.portrait / 2);
      c.add(icon);
    } else {
      const none = this.add.graphics();
      none.fillStyle(C.panelDeep, 1);
      none.fillRoundedRect(cx - h.portrait / 2, h.y + 20, h.portrait, h.portrait, 24);
      none.lineStyle(OUTLINE_W, C.grey, 1);
      none.strokeRoundedRect(cx - h.portrait / 2, h.y + 20, h.portrait, h.portrait, 24);
      none.lineBetween(
        cx - 40,
        h.y + 20 + h.portrait / 2 + 40,
        cx + 40,
        h.y + 20 + h.portrait / 2 - 40,
      );
      c.add(none);
    }
    const nameY = h.y + 20 + h.portrait + 12;
    c.add(
      this.add
        .text(cx, nameY, opt?.name ?? 'No hero', textStyle(32, locked ? T.grey : T.white))
        .setOrigin(0.5, 0),
    );
    c.add(
      this.add
        .text(cx, nameY + 44, opt?.flavor ?? 'Towers only. Nothing extra to place.', {
          ...textStyle(FS_BODY - 2, T.grey, false),
          wordWrap: { width: h.w - 40 },
          align: 'center',
        })
        .setOrigin(0.5, 0),
    );
    if (locked && opt) {
      const badge = this.add.graphics();
      roundedBox(badge, x + 14, h.y + 14, 110, 44, C.orange, 12);
      c.add(badge);
      c.add(
        this.add
          .text(x + 69, h.y + 36, opt.lockText, {
            ...textStyle(FS_BODY, T.ink),
            strokeThickness: 0,
          })
          .setOrigin(0.5),
      );
    }
    const hit = this.add
      .rectangle(cx, h.y + h.h / 2, h.w, h.h, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true });
    hit.on('pointerup', () => {
      if (opt?.locked) {
        this.note = `${opt.name} unlocks at level ${opt.unlockLevel}.`;
        this.render(this.lastChallenge, this.lastNoHeroes);
        return;
      }
      this.setPick({ ...this.pick, hero: id });
    });
    c.add(hit);
  }

  private dropsPanel(c: Phaser.GameObjects.Container): void {
    const d = LOADOUT_UI.dropRow;
    c.add(
      this.add
        .text(d.x, d.firstY - 44, 'Support Drops', textStyle(FS_BIG, T.white))
        .setOrigin(0, 0.5),
    );
    if (this.drops.length === 0) {
      c.add(
        this.add
          .text(
            d.x + 240,
            d.firstY - 44,
            this.lastChallenge && this.content.supportDrops.length > 0
              ? 'None you own can be used here.'
              : 'You own none yet. Buy some in Profile.',
            textStyle(FS_BODY, T.grey, false),
          )
          .setOrigin(0, 0.5),
      );
      return;
    }
    const colW = (d.w - 20) / 2;
    this.drops.forEach((opt, i) => {
      const x = d.x + (i % 2) * (colW + 20);
      const y = d.firstY + Math.floor(i / 2) * (d.h + d.gap);
      const n = this.pick.drops[opt.id] ?? 0;
      const g = this.add.graphics();
      roundedBox(g, x, y, colW, d.h, C.panelFill, 18, n > 0 ? C.green : C.ink);
      c.add(g);
      const icon = makeIcon(this, opt.iconKey, d.icon);
      icon.setPosition(x + 14 + d.icon / 2, y + d.h / 2);
      c.add(icon);
      c.add(
        this.add.text(x + 90, y + 10, opt.name, textStyle(FS_BODY + 4, T.white)).setOrigin(0, 0),
      );
      c.add(
        this.add
          .text(x + 90, y + 46, `Owned ${opt.owned}`, textStyle(FS_BODY - 2, T.grey, false))
          .setOrigin(0, 0),
      );
      const sb = LOADOUT_UI.stepBtn;
      const bx = x + colW - 14 - sb.w * 2 - 70;
      const by = y + (d.h - sb.h) / 2;
      c.add(
        makeButton(this, {
          x: bx,
          y: by,
          w: sb.w,
          h: sb.h,
          label: '-',
          fontSize: FS_BIG,
          fill: C.panelDeep,
          shade: C.ink,
          dim: n <= 0,
          onClick: () => this.setPick(stepDrop(this.pick, opt, -1)),
        }),
      );
      c.add(
        this.add
          .text(bx + sb.w + 35, y + d.h / 2, `${n}/${opt.max}`, textStyle(FS_BIG, T.white))
          .setOrigin(0.5),
      );
      c.add(
        makeButton(this, {
          x: bx + sb.w + 70,
          y: by,
          w: sb.w,
          h: sb.h,
          label: '+',
          fontSize: FS_BIG,
          fill: C.cyan,
          shade: C.cyanDark,
          dim: n >= opt.max,
          onClick: () => this.setPick(stepDrop(this.pick, opt, 1)),
        }),
      );
    });
  }
}
