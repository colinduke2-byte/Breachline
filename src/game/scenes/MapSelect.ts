import Phaser from 'phaser';
import { sharedAudio } from '@audio/index';
import { breachDifficulty, difficulties } from '@data/difficulties';
import { breachUnlocked, standardMedals } from '@meta/medals'; // P5-58 (P5-64)
import { standardContent } from '@data/standard';
import { PROGRESSION, medalEarned } from '@meta/progression';
import { sharedMeta, sharedMetaIfReady } from '@meta/service';
import { MapDefSchema, type MapDef } from '@data/schemas';
import type { Profile } from '@meta/schema';
import { loadBackground, thumbKey } from '../assets/manifest'; // G7 F8
import { GAME_WIDTH } from '../layout';
import { DEFAULT_MATCH_CONFIG, type MatchConfig, type MatchMode } from '../matchContent';
import {
  MAP_PAGING,
  clampPage,
  fitScale,
  mapPageCount,
  pageOfIndex,
  pageSlice,
  tierLabel,
} from '../ui/loadout/mapPaging';
import { C, FS_BIG, FS_BODY, OUTLINE_W, T } from '../ui/hud/theme';
import { makeButton, roundedBox, textStyle } from '../ui/hud/widgets';
import { drawChallengeList } from '../ui/loadout/ChallengeList';
import { challengeConfig, challengeRows, type LoadoutContent } from '../ui/loadout/model';
import { challengeEntry } from '../ui/profile/mapMedals';
import { challengeModeMedal } from '../ui/profile/medalBoardView'; // P5-67
import { loadModeRecords } from '@meta/modeRecords';
import { openReplaceConfirm } from '../ui/matchEnd/ReplaceConfirm';
import { installRotateOverlay } from '../ui/rotateOverlay';
import { defaultLoadoutContent } from './Loadout';
import { drawMenuBackdrop, titleStyle } from './MenuBackdrop';
import { installSceneTransitions } from '../ui/transitions'; // P5-51

/**
 * Map cards, difficulty and mode picks, then Start (P2-23). Start opens the Loadout (P3-34), Sandbox
 * goes straight to the match. The Challenges button opens the challenge list once the map's
 * Challenges are unlocked; picking one goes to the Loadout with that challenge applied.
 */
/** Every map in the content, so new maps appear here without a code change (P5-53). */
const MAPS: readonly MapDef[] = (standardContent.maps ?? []).map((m) => MapDefSchema.parse(m));

/** Keyed by string: P5 adds the "expert" tier id to the schema (Opus); it works before that too. */
const TIER: Record<string, { label: string; fill: number }> = {
  beginner: { label: 'BEGINNER', fill: C.green },
  intermediate: { label: 'INTERMEDIATE', fill: C.orange },
  advanced: { label: 'ADVANCED', fill: C.red },
  expert: { label: 'EXPERT', fill: 0xb46bff },
};

/** Shown on a map card's thumbnail (G4 decision 1: the advanced map assumes a hero and research). */
const TIER_HINT: Record<string, string> = {
  advanced: 'A hero and research recommended', // the badge already says ADVANCED
  expert: 'Bring a hero and research',
};
/**
 * G4-fix-2: the hint text uses at most this fraction of the pill's width (so ≥ 15% of it is
 * padding), measured after layout so a wider fallback font shrinks the text instead of touching
 * the pill's edge.
 */
const HINT_MAX_FILL = 0.85;
/** The difficulty stats line uses at most this fraction of its button's width. */
const DIFF_STATS_MAX_FILL = 0.92;

const MODES: readonly { id: MatchMode; label: string; blurb: string }[] = [
  { id: 'standard', label: 'Standard', blurb: 'Survive every round to win.' },
  { id: 'sandbox', label: 'Sandbox', blurb: 'Infinite cash and lives. Spawn anything.' },
];

const L = {
  card: { w: 460, h: 440, gap: 40, y: 96, thumbW: 420, thumbH: 295 },
  diffY: 560,
  diffH: 108,
  modeY: 702,
  modeH: 64,
  bottomY: 796,
} as const;

/** Remembered between visits (Back from a match returns to the same picks). */
let remembered: MatchConfig = { ...DEFAULT_MATCH_CONFIG };

export class MapSelectScene extends Phaser.Scene {
  private cfg: MatchConfig = { ...remembered };
  private ui!: Phaser.GameObjects.Container;
  /** P3-22: the Challenges line shown after pressing the Challenges button. */
  private challengeNote: string | null = null;
  private token = 0;
  /** P3-34: the Challenge list is open. */
  private challengesOpen = false;
  /** G7 F8: the background key already being prefetched (see `prefetchBackground`). */
  private prefetched: string | null = null;
  private content: LoadoutContent = defaultLoadoutContent();
  /** P5-53: the page of map cards on show. */
  private page = 0;

  constructor() {
    super('MapSelect');
  }

  create(): void {
    installSceneTransitions(this); // P5-51
    this.cfg = { ...remembered };
    this.page = pageOfIndex(MAPS.findIndex((m) => m.id === this.cfg.mapId));
    this.challengesOpen = false;
    this.confirm = null;
    this.prefetched = null; // G7 F8
    sharedAudio().setMusicMode('menu');
    drawMenuBackdrop(this);
    const removeRotate = installRotateOverlay();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, removeRotate);
    this.add
      .text(GAME_WIDTH / 2, 50, 'CHOOSE YOUR MISSION', titleStyle(54))
      .setOrigin(0.5)
      .setDepth(5);
    this.ui = this.add.container(0, 0).setDepth(10);
    this.render();
    this.input.keyboard?.on('keydown-LEFT', () => this.turnPage(-1));
    this.input.keyboard?.on('keydown-RIGHT', () => this.turnPage(1));
    this.input.keyboard?.on('keydown-ESC', () =>
      this.confirm ? this.closeConfirm() : this.back(),
    );
    // P3-22: medals need the profile; redraw once it has loaded (usually already has).
    const token = ++this.token;
    if (!sharedMetaIfReady())
      void sharedMeta().then(() => {
        if (token === this.token && this.sys.isActive()) this.render();
      });
  }

  /** A medal texture (or nothing when the art is missing) centred on (x, y). P5-67: `medal-black` is real art. */
  private medal(c: Phaser.GameObjects.Container, key: string, x: number, y: number, size: number) {
    if (this.textures.exists(key)) c.add(this.add.image(x, y, key).setDisplaySize(size, size));
  }

  /** P5-58: the difficulty choices: Easy, Medium, Hard, plus Breach once unlocked (P5-64). */
  private difficultyChoices(profile: Pick<Profile, 'medals'> | null) {
    return profile && breachUnlocked(profile) ? [...difficulties, breachDifficulty] : difficulties;
  }

  /** P5-58: challenge list page (rows per page: `LOADOUT_UI.challengeList.maxRows`). */
  private challengePage = 0;

  private back(): void {
    remembered = { ...this.cfg };
    this.scene.start('Menu');
  }

  private start(): void {
    remembered = { ...this.cfg };
    // Sandbox has no loadout (infinite everything, no meta inputs): it starts the match right
    // here, so it is where the saved match would be replaced. Standard asks at the Loadout's Start.
    if (this.cfg.mode === 'sandbox') {
      this.confirmReplace(() => this.scene.start('Game', { config: { ...this.cfg } }));
    } else this.scene.start('Loadout', { config: { ...this.cfg }, content: this.content });
  }

  /** P4-11: "Replace your saved match?" when a save exists, else just go. */
  private confirm: Phaser.GameObjects.Container | null = null;
  private confirmReplace(go: () => void): void {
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

  private turnPage(d: number): void {
    if (this.confirm || this.challengesOpen) return;
    const pages = mapPageCount(MAPS.length);
    if (pages < 2) return;
    this.page = (this.page + d + pages) % pages;
    this.render();
  }

  private set(patch: Partial<MatchConfig>): void {
    this.cfg = { ...this.cfg, ...patch };
    this.challengeNote = null;
    remembered = { ...this.cfg };
    this.render();
  }

  /**
   * G7 F8: starts loading the selected map's background while the player is still choosing (and
   * in the Loadout), so the match usually opens with its art already in memory. Only one
   * background stays resident (`loadBackground` evicts the others).
   */
  private prefetchBackground(): void {
    const key = MAPS.find((m) => m.id === this.cfg.mapId)?.backgroundKey;
    if (!key || key === this.prefetched) return;
    this.prefetched = key;
    loadBackground(this, key, () => undefined);
  }

  private render(): void {
    this.prefetchBackground();
    this.ui.removeAll(true);
    const c = this.ui;
    const { card } = L;
    const left = (GAME_WIDTH - (card.w * 3 + card.gap * 2)) / 2;
    const profile = sharedMetaIfReady()?.profile ?? null;

    const pages = mapPageCount(MAPS.length);
    this.page = clampPage(this.page, pages);
    if (pages > 1) this.pager(c, pages);
    pageSlice(MAPS, this.page).forEach((m, i) => {
      const x = left + i * (card.w + card.gap);
      const on = m.id === this.cfg.mapId;
      const g = this.add.graphics();
      roundedBox(g, x, card.y, card.w, card.h, C.panelFill, 22, on ? C.green : C.ink);
      if (on) {
        g.lineStyle(OUTLINE_W + 3, C.green, 1);
        g.strokeRoundedRect(x - 5, card.y - 5, card.w + 10, card.h + 10, 26);
      }
      c.add(g);
      const tx = x + (card.w - card.thumbW) / 2;
      const ty = card.y + 20;
      // G7 F8: the pre-rasterised thumbnail (Boot no longer loads the full backgrounds).
      const thumb = thumbKey(m.backgroundKey);
      if (this.textures.exists(thumb)) {
        c.add(this.add.image(tx, ty, thumb).setOrigin(0).setDisplaySize(card.thumbW, card.thumbH));
      } else {
        c.add(this.add.rectangle(tx, ty, card.thumbW, card.thumbH, C.panelDeep).setOrigin(0));
      }
      const frame = this.add.graphics();
      frame.lineStyle(OUTLINE_W, C.ink, 1);
      frame.strokeRect(tx, ty, card.thumbW, card.thumbH);
      c.add(frame);
      const tier = TIER[m.tier];
      const badge = this.add.graphics();
      roundedBox(badge, tx + 10, ty + 10, 190, 38, tier?.fill ?? C.grey, 12);
      c.add(badge);
      c.add(
        this.add
          .text(tx + 105, ty + 29, tier?.label ?? tierLabel(m.tier), {
            ...textStyle(FS_BODY - 2, T.ink),
            strokeThickness: 0,
          })
          .setOrigin(0.5),
      );
      const hint = TIER_HINT[m.tier];
      if (hint) {
        const hy = ty + card.thumbH - 46;
        const pillW = card.thumbW - 20;
        const pill = this.add.graphics();
        roundedBox(pill, tx + 10, hy, pillW, 36, C.ink, 10);
        c.add(pill);
        const text = this.add
          .text(tx + card.thumbW / 2, hy + 18, hint, textStyle(FS_BODY - 4, T.yellow, false))
          .setOrigin(0.5);
        const maxW = pillW * HINT_MAX_FILL;
        if (text.width > maxW) text.setScale(maxW / text.width);
        c.add(text);
      }
      c.add(
        this.add
          .text(x + 20, ty + card.thumbH + 12, m.name, textStyle(32, T.white))
          .setOrigin(0, 0),
      );
      // P3-22: bronze / silver / gold slots for this map (Standard mode); P5-58: + the Breach
      // (black) slot once Breach is unlocked (P5-64 `standardMedals`)
      const slots = profile
        ? standardMedals(
            profile,
            m.id,
            this.difficultyChoices(profile).map((d) => d.id),
          )
        : [];
      slots.forEach((slot, k) =>
        this.medal(
          c,
          slot.textureKey,
          x + card.w - 20 - (slots.length - k) * 44 + 22,
          ty + card.thumbH + 30,
          40,
        ),
      );
      c.add(
        this.add
          .text(x + 20, ty + card.thumbH + 56, m.flavor, {
            ...textStyle(FS_BODY - 2, T.grey, false),
            wordWrap: { width: card.w - 40 },
          })
          .setOrigin(0, 0),
      );
      const hit = this.add
        .rectangle(x + card.w / 2, card.y + card.h / 2, card.w, card.h, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerup', () => this.set({ mapId: m.id }));
      c.add(hit);
    });

    // Difficulty
    // P5-58: a fourth (Breach) button once unlocked; the row keeps its width.
    const diffs = this.difficultyChoices(profile);
    const dgap = 30;
    const dleft0 = (GAME_WIDTH - (470 * 3 + dgap * 2)) / 2;
    const dw =
      diffs.length > 3 ? (470 * 3 + dgap * 2 - dgap * (diffs.length - 1)) / diffs.length : 470;
    const dleft = dleft0;
    if (!diffs.some((d) => d.id === this.cfg.difficultyId)) this.cfg.difficultyId = 'medium';
    diffs.forEach((d, i) => {
      const on = d.id === this.cfg.difficultyId;
      const x = dleft + i * (dw + dgap);
      const fill =
        d.id === 'easy' ? C.green : d.id === 'medium' ? C.cyan : d.id === 'hard' ? C.red : 0x3a3f4f;
      const shade =
        d.id === 'easy'
          ? C.greenDark
          : d.id === 'medium'
            ? C.cyanDark
            : d.id === 'hard'
              ? 0xb02f2f
              : 0x15171e;
      c.add(
        makeButton(this, {
          x,
          y: L.diffY,
          w: dw,
          h: L.diffH,
          fill: on ? fill : C.panelDeep,
          shade: on ? shade : C.ink,
          onClick: () => this.set({ difficultyId: d.id }),
        }),
      );
      c.add(
        this.add.text(x + dw / 2, L.diffY + 28, d.name, textStyle(FS_BIG, T.white)).setOrigin(0.5),
      );
      if (profile) {
        const slot = standardMedals(profile, this.cfg.mapId, [d.id])[0];
        if (slot) this.medal(c, slot.textureKey, x + dw - 38, L.diffY + 32, 44);
      }
      const stats = this.add
        .text(
          x + dw / 2,
          L.diffY + 72,
          `${d.lives} lives  |  $${d.startCash}  |  Round ${d.finalRound}  |  prices x${d.priceMultiplier}`,
          textStyle(FS_BODY - 2, on ? T.white : T.grey, false),
        )
        .setOrigin(0.5);
      // G4 note: measure after layout and shrink so wide fonts never overflow the button.
      stats.setScale(fitScale(stats.width, dw * DIFF_STATS_MAX_FILL));
      c.add(stats);
    });

    // Mode
    const mw = 280;
    MODES.forEach((m, i) => {
      const on = m.id === this.cfg.mode;
      c.add(
        makeButton(this, {
          x: dleft + i * (mw + 20),
          y: L.modeY,
          w: mw,
          h: L.modeH,
          label: m.label,
          fontSize: FS_BIG - 4,
          fill: on ? C.yellow : C.panelDeep,
          shade: on ? 0xc9a21c : C.ink,

          onClick: () => this.set({ mode: m.id }),
        }),
      );
    });
    // P3-22: Challenges entry. Locked until a Medium win on the map; the list itself is P3-23.
    const map = MAPS.find((m) => m.id === this.cfg.mapId) ?? MAPS[0];
    const diffName = difficulties.find((d) => d.id === PROGRESSION.challengeUnlockDifficulty)?.name;
    const available = this.content.challenges.length;
    const entry = profile
      ? challengeEntry(profile, map?.id ?? '', map?.name ?? '', diffName ?? 'Medium', available)
      : null;
    const locked = !entry?.unlocked;
    const challengeOn = this.challengeNote !== null;
    c.add(
      makeButton(this, {
        x: dleft + (mw + 20) * 2,
        y: L.modeY,
        w: mw,
        h: L.modeH,
        label: locked ? 'Challenges  (locked)' : 'Challenges',
        fontSize: locked ? FS_BODY + 2 : FS_BIG - 4,
        fill: challengeOn ? C.orange : C.panelDeep,
        shade: challengeOn ? C.orangeDark : C.ink,
        dim: locked,
        onClick: () => {
          if (profile && entry?.unlocked && available > 0) {
            this.challengesOpen = true;
            this.challengePage = 0; // P5-58
          } else {
            this.challengeNote = entry?.text ?? 'Loading your profile...';
          }
          this.render();
        },
      }),
    );
    const cur = MODES.find((m) => m.id === this.cfg.mode);
    c.add(
      this.add
        .text(
          dleft + (mw + 20) * 3 + 10,
          L.modeY + L.modeH / 2,
          this.challengeNote ?? cur?.blurb ?? '',
          {
            ...textStyle(
              FS_BODY,
              this.challengeNote !== null && locked ? T.orange : T.white,
              false,
            ),
            wordWrap: { width: 440 },
          },
        )
        .setOrigin(0, 0.5),
    );

    // Back / Start
    c.add(
      makeButton(this, {
        x: dleft,
        y: L.bottomY,
        w: 240,
        h: 76,
        label: 'Back',
        fontSize: FS_BIG,
        fill: C.grey,
        shade: 0x5b6577,
        onClick: () => this.back(),
      }),
    );
    c.add(
      makeButton(this, {
        x: dleft + dw * 3 + dgap * 2 - 360,
        y: L.bottomY - 6,
        w: 360,
        h: 88,
        label: 'Start',
        fontSize: 44,
        fill: C.green,
        shade: C.greenDark,
        onClick: () => this.start(),
      }),
    );
    if (this.challengesOpen && profile) this.challengeList(profile, map);
  }

  /** P5-53: previous / next page buttons either side of the title, with a page counter. */
  private pager(c: Phaser.GameObjects.Container, pages: number): void {
    const { btn } = MAP_PAGING;
    for (const [x, label, d] of [
      [btn.margin, '◀', -1],
      [GAME_WIDTH - btn.margin - btn.w, '▶', 1],
    ] as const) {
      c.add(
        makeButton(this, {
          x,
          y: btn.y,
          w: btn.w,
          h: btn.h,
          label,
          fontSize: FS_BIG,
          fill: C.cyan,
          shade: C.cyanDark,
          onClick: () => this.turnPage(d),
        }),
      );
    }
    c.add(
      this.add
        .text(
          // G5 F6: beside the title row (left of the next arrow), not over the planet art below
          GAME_WIDTH - btn.margin - btn.w - 56,
          btn.y + btn.h / 2,
          `${this.page + 1}/${pages}`,
          textStyle(FS_BODY, T.white),
        )
        .setOrigin(0.5),
    );
  }

  /** P3-34: the Challenge list over the screen. */
  private challengeList(profile: Pick<Profile, 'medals'>, map: MapDef | undefined): void {
    const mapId = map?.id ?? '';
    const diffName = (id: string): string => difficulties.find((d) => d.id === id)?.name ?? id;
    const modeRecords = loadModeRecords();
    drawChallengeList(this, this.ui, {
      mapName: map?.name ?? '',
      // P5-58: paging (9+ challenges)
      page: this.challengePage,
      onPage: (p) => {
        this.challengePage = p;
        this.render();
      },
      rows: challengeRows(this.content.challenges, diffName),
      modeMedal: (id) => challengeModeMedal(id, modeRecords), // P5-67
      won: (challengeId) =>
        medalEarned(profile, {
          mapId,
          difficultyId: '',
          mode: 'challenge',
          challengeId,
        }) !== null,
      onPick: (row) => {
        remembered = { ...this.cfg };
        this.challengesOpen = false;
        this.scene.start('Loadout', {
          config: challengeConfig(mapId, row.challenge),
          content: this.content,
        });
      },
      onClose: () => {
        this.challengesOpen = false;
        this.render();
      },
    });
  }
}
