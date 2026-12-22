import { safely } from '../shutdownStep';
import Phaser from 'phaser';
import { standardContent } from '@data/standard';
import { DT } from '@sim/constants';
import { createWorld, type World } from '@sim/world';
import { attachSimAudio, musicModeForMap, sharedAudio, type AudioManager } from '@audio/index';
import { SettingsStore, type Settings } from '@meta/settings';
// P3-01 meta: profile → world inputs, autosave/resume, match-end summary
import { MATCH_DISCARD_TEXT, restoreMatch, type MatchProgress } from '@meta/matchSave';
import type { MatchEndSummary } from '@meta/progression';
import { sharedMeta, sharedMetaIfReady } from '@meta/service';
import { MatchSession } from '@meta/session';
import { worldInputsFor, type MetaWorldInputs } from '@meta/worldInputs';
import { AUTO_GRAPHICS, DEPTHS, FEEL, LOW_TIER, MATCH } from '../config';
import { RENDER } from '../render/renderConfig'; // G7-D3: tower art size (cash pop-up)
import { FrameOverlay, type FrameStats } from '../debug/FrameOverlay';
import { confirmAnchor, ghostFromPointer, pickTower, type Point } from '../input/placement';
import { loadBackground } from '../assets/manifest'; // G7 F8
import { COLORS, GAME_HEIGHT, PLAY_AREA } from '../layout';
import { AutoGraphics, effectiveGraphicsLow, type AutoGraphicsSession } from '../loop/autoGraphics'; // P5-30
import { defaultHintStorage, loadAutoSession, saveAutoSession } from '../loop/autoGraphicsHint'; // G7 F1
import { LowTierDetector } from '../loop/lowTier';
import { FixedStepper } from '../loop/stepper';
import {
  buildMatchContent,
  contentForMatch,
  dailySeedOf,
  matchConfigFromParamsWithDaily,
  matchConfigFromSave,
  saveConfigOf,
  labsEnabled,
  withLoadoutInputs,
  worldConfigFor,
  type MatchConfig,
} from '../matchContent';
import { Hud } from '../ui/hud/Hud';
import { upgradeHotkeyPath } from '../ui/hud/shopLayout';
import { installRotateOverlay } from '../ui/rotateOverlay';
import { SettingsPanel } from '../ui/settings';
import { SimUiPort } from '../ui/simPort';
import { isTutorialDone, setTutorialDone, shouldRunTutorial, Tutorial } from '../ui/tutorial'; // P4-10
import { DroneViews } from '../views/DroneView';
import { installAmbient } from '../views/Ambient'; // P5-57
import { Effects } from '../views/Effects';
import { TowerFx } from '../views/TowerFx';
import { GhostView } from '../views/GhostView';
// P8-01 begin: map-side buff visuals
import {
  BuffOverlay,
  type BuffOverlayStats,
  type GhostBuffInput,
} from '../views/buffs/BuffOverlay';
import { BUFF_VIZ } from '../views/buffs/buffVizConfig';
import type { PlacementPreviewVM, SelectedBuffVM } from '../views/buffs/contract';
import { highlightSource } from '../views/buffs/highlight';
import { PreviewCache } from '../views/buffs/PreviewCache';
// P8-01 end
import { PickupViews } from '../views/PickupViews';
import { ProjectileViews } from '../views/ProjectileViews';
import { TowerViews } from '../views/TowerViews';
import { UnitViews } from '../views/UnitViews';
import { bindJuice } from '../views/Juice'; // P5-51
import { bossSlowMo } from '../views/boss/slowMo'; // P7-52
import { CombatLights } from '../render/CombatLights'; // P7-00
import { PostFx } from '../render/PostFx'; // P7-00
// P7-50 begin
import { CombatFx } from '../render/fx/CombatFx';
// P7-50 end
import {
  applySettingsToMotion,
  installSceneTransitions,
  motionPrefs,
  setEffectiveLow,
} from '../ui/transitions'; // P5-51

/** Geometry of the HUD's ✓ / ✕ pair (Hud.positionConfirm: buttons at anchor.y + 44, 56 px). */
const CONFIRM_LAYOUT = { dy: 44, size: 56, gap: 12, ghostRadius: FEEL.towerDisplay / 2 } as const;

/** P4-02: the Graphics: Low suggestion is shown at most once per page load. */
let lowTierSuggested = false;
/**
 * P5-30: Graphics Auto's decision, kept across matches; G7 F1: loaded once per page load from the
 * device hint (so a phone that needed Low starts on Low) and saved on every drop / raise.
 */
let autoGfxSession: AutoGraphicsSession | null = null;
function autoSession(): AutoGraphicsSession {
  autoGfxSession ??= loadAutoSession(defaultHintStorage(), Date.now());
  return autoGfxSession;
}

/** Scene data from the menus (P2-23) and the Menu's "Continue" (P3-01). */
export interface GameSceneData {
  config?: MatchConfig;
  /** Resume the saved match (`MetaService.matchSave`). */
  resume?: boolean;
}

/** G7 F8: the map-loading veil fades out over this long once the background is ready. */
const BG_VEIL = { fadeMs: 180 } as const;

/** Test/debug hook on `window.__breachlineTest` (e2e drives and inspects the game through it). */
export interface GameTestHook {
  port: SimUiPort;
  readonly world: World;
  touch: boolean;
  stats(): FrameStats;
  counts(): { units: number; projectiles: number; towers: number; pops: number };
  /** Logical position of the touch ✓ button centre, or null when hidden. */
  confirmButton(): Point | null;
  /** P3-01: the latest match-end summary (null until a win / loss). */
  matchSummary(): MatchEndSummary | null;
  /** G3 F6: the current music mode ('game' | 'boss' | ...), null when silent. */
  musicMode(): string | null;
  /** P4-10: tutorial state (`active` false once finished or skipped). */
  tutorial(): {
    active: boolean;
    step: string | null;
    buttons: ReturnType<Tutorial['buttons']>;
  };
  /** P5-30: graphics setting, whether the views run Low, Auto's state, drawn overlay sprites. */
  graphics(): {
    setting: Settings['graphics'];
    low: boolean;
    autoActive: boolean;
    autoDrops: number;
    lastP95: number;
    /** G7 F1: p50 of Auto's last window and whether a steady-cap probe runs. */
    lastP50: number;
    probing: boolean;
    overlays: number;
    /** P7-00: the post stack (bloom / grade / vignette) is on, and lights drawn last frame. */
    post: boolean;
    lights: number;
    /**
     * G7 CI: the game runs on WebGL. False = Phaser's Canvas fallback (e.g. Firefox on a Linux box
     * with no GPU blocks software WebGL): the post stack is inert there, everything else runs.
     */
    webgl: boolean;
  };
  // P8-01 begin
  /** Buff visuals drawn last frame: rings (radius + "+N%" tag), ghost icons, links, glows. */
  buffViz(): BuffOverlayStats & {
    selectedRing: number;
    selectedTag: string;
    ghostRing: number;
    ghostTag: string;
    previewQueries: number;
  };
  // P8-01 end
}

/**
 * The match scene (P1-03): sim loop (fixed step × speed), views, input, HUD over `SimUiPort`,
 * audio and effects. The sim is only read here; every change goes through port actions →
 * `world.enqueue` (golden rule 3).
 *
 * Query flags: `debug=1` (frame overlay), `touch=1|0` (force the touch/PC placement flow),
 * `seed=N`, `stress=N` (dev: round 1 = N units, for the frame-time check).
 */
export class GameScene extends Phaser.Scene {
  private port!: SimUiPort;
  private hud!: Hud;
  private units!: UnitViews;
  private projectiles!: ProjectileViews;
  private drones!: DroneViews;
  private pickups!: PickupViews;
  private towers!: TowerViews;
  private ghost!: GhostView;
  // P8-01 begin
  private buffViz!: BuffOverlay;
  private previewCache!: PreviewCache;
  private readonly ghostBuff: GhostBuffInput = {
    x: 0,
    y: 0,
    type: '',
    preview: null,
    touch: false,
    labelH: 0,
    // the ✓ / ✕ pair above the ghost: ghostRadius + gap + size (confirmAnchor)
    confirmClear: CONFIRM_LAYOUT.ghostRadius + CONFIRM_LAYOUT.gap + CONFIRM_LAYOUT.size,
  };
  // P8-01 end
  private effects!: Effects;
  private towerFx!: TowerFx;
  // P7-50 begin: FX spec renderer (muzzles, impacts, trails, purchase juice, hit flashes)
  private combatFx!: CombatFx;
  // P7-50 end
  /** P7-00: combat light flashes and the world post stack. */
  private combatLights!: CombatLights;
  private post: PostFx | null = null;
  private overlay!: FrameOverlay;
  private audio!: AudioManager;
  private settings!: SettingsStore;
  private settingsPanel!: SettingsPanel;
  private tutorial: Tutorial | null = null; // P4-10
  private readonly stepper = new FixedStepper({
    stepMs: DT * 1000,
    maxFrameMs: FEEL.maxFrameMs,
    maxStepsPerSpeed: FEEL.maxStepsPerSpeed,
  });
  private touch = false;
  private dragging = false;
  private finger: Point | null = null;
  private userPaused = false;
  private hiddenPaused = false;
  private portraitPaused = false;
  private cleanup: (() => void)[] = [];
  /** P4-02: suggests Graphics: Low after a slow first few seconds (PLAN §2.5). */
  private lowTier: LowTierDetector | null = null;
  /** P5-30: Graphics Auto (null under automation without `?autogfx=1`). */
  private autoGfx: AutoGraphics | null = null;
  /** P5-30: the P5-57 ambient layer (follows the effective graphics level). */
  private ambient: ReturnType<typeof installAmbient> | null = null;
  /** P5-30: performance.now() of the previous frame (real frame interval). */
  private lastFrameAt = 0;

  /** Map, difficulty and mode from the menus; absent for `?scene=game` (query params / defaults). */
  private matchConfig: MatchConfig | null = null;
  /** P3-01: resume the saved match (Menu "Continue"). */
  private resume = false;
  private session: MatchSession | null = null;
  private matchSummary: MatchEndSummary | null = null;

  constructor() {
    super('Game');
  }

  init(data?: GameSceneData): void {
    this.matchConfig = data?.config ?? null;
    this.resume = data?.resume === true;
    // 1.4.1: Phaser reuses this instance for every match, so per-match state starts clean here.
    // Quitting from the pause panel used to leave `userPaused` set and freeze the next match.
    this.userPaused = false;
    this.portraitPaused = false;
    this.dragging = false;
    this.finger = null;
    this.lastFrameAt = 0;
    this.matchSummary = null;
    this.stepper.reset();
    // G7 F8: start fetching the background now, so it overlaps create() (`lazyBackground` picks
    // the same load up). Resume and deep links resolve their map in create().
    const bgKey = standardContent.maps?.find(
      (m) => m.id === this.matchConfig?.mapId,
    )?.backgroundKey;
    if (bgKey) loadBackground(this, bgKey, () => undefined);
  }

  create(): void {
    // P3-01: the profile must be loaded (normally done by the Menu); a direct `?scene=game`
    // boot waits for it, then restarts this scene with the same data.
    const meta = sharedMetaIfReady();
    if (!meta) {
      const data: GameSceneData = { resume: this.resume };
      if (this.matchConfig) data.config = this.matchConfig;
      void sharedMeta().then(() => this.scene.restart(data));
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const dev = this.sys.game.device;
    const touchParam = params.get('touch');
    this.touch =
      touchParam === '1' ? true : touchParam === '0' ? false : dev.input.touch && !dev.os.desktop;
    const stress = Number(params.get('stress') ?? 0) || 0;
    let seed = Number(params.get('seed') ?? NaN);
    if (!Number.isFinite(seed)) seed = Math.floor(Math.random() * 0x7fffffff);

    // P3-01 resume: the saved config wins over menu/query picks.
    const save = this.resume ? meta.matchSave : null;
    // P5-58: `?challenge=daily-YYYY-MM-DD` resolves (P5-41 Daily)
    let config = this.matchConfig ?? matchConfigFromParamsWithDaily(params, standardContent);
    // P3-34: includes the challenge; G3 F3: and the Loadout (Restart keeps hero + drops)
    if (save) config = matchConfigFromSave(save.config, save.inputs);
    // P5-58: the day's generated challenge joins the bundle, so the world, Restart and Continue
    // all find it; a Daily plays on its fixed seed and keeps it on Restart.
    const content = buildMatchContent(contentForMatch(standardContent, config), {
      finalRound: MATCH.finalRound,
      stressUnits: stress,
    });
    const dailySeed = dailySeedOf(config);
    if (dailySeed !== null && !params.has('seed')) seed = dailySeed;
    const fixedSeed = dailySeed !== null; // end P5-58

    this.settings = new SettingsStore();
    installSceneTransitions(this); // P5-51
    this.audio = sharedAudio();
    this.audio.setMusicVolume(this.settings.get().musicVolume);
    this.audio.setSfxVolume(this.settings.get().sfxVolume);

    // P3-01: each world is either the resumed save (first world only) or a new match whose
    // inputs come from the profile (unlocks, tower XP, research, Support Drops).
    let pendingResume = save && save.config.mode === config.mode ? save : null;
    let inputs: MetaWorldInputs = {};
    let progress: MatchProgress | undefined;
    let matchId: string | undefined; // G3 F4: kept across a resume, new on Restart
    let discardText: string | null = null;
    let resumedMidRound = false;
    const makeWorld = (inp: MetaWorldInputs, s: number): World =>
      createWorld(worldConfigFor(content, config, inp), s);
    const nextWorld = (): World => {
      progress = undefined;
      matchId = undefined;
      if (pendingResume) {
        const sv = pendingResume;
        pendingResume = null;
        const saved: MetaWorldInputs = { hero: null, ...sv.inputs }; // pre-Loadout saves: no hero
        const r = restoreMatch(sv, (s) => makeWorld(saved, s));
        if (r.ok) {
          inputs = saved;
          progress = sv.progress;
          matchId = sv.matchId;
          resumedMidRound = r.world.state.phase === 'round'; // P4-11 N1
          return r.world;
        }
        meta.discardMatch(); // G5 F12: settle it like a quit (its unpaid tower XP), then clear
        discardText = MATCH_DISCARD_TEXT[r.reason];
      }
      this.session?.abandon(); // Restart: the running match is given up (P5-56: only its tower XP is paid)
      meta.beginNewMatch(); // a stale save this match replaces
      // P3-34: the Loadout's hero and Support Drops on top of the profile's inputs.
      inputs = withLoadoutInputs(
        // P5-63: Tower Labs (off in Challenges / Daily / Sandbox or when toggled off on Loadout)
        worldInputsFor(
          meta.profile,
          content,
          config.mode,
          this.settings.get(),
          labsEnabled(config) ? meta.labs : undefined,
        ),
        config,
      );
      return makeWorld(inputs, (fixedSeed ? seed : seed++) >>> 0); // P5-58: Daily = same seed
    };

    this.port = new SimUiPort({
      createWorld: nextWorld,
      toastMs: FEEL.toastMs,
      softRefreshMs: FEEL.softRefreshMs,
      popsRefreshMs: FEEL.popsRefreshMs,
      playSound: (s) => void this.audio.play(s),
    });

    // Background: the map's art, loaded per match (G7 F8); flat play-area fill until it lands.
    const bgKey = this.port.world.content.map.backgroundKey;
    const fill = this.add
      .rectangle(PLAY_AREA.x, PLAY_AREA.y, PLAY_AREA.w, PLAY_AREA.h, COLORS.playArea)
      .setOrigin(0)
      .setDepth(DEPTHS.background);
    if (bgKey) this.lazyBackground(bgKey, fill);

    this.towers = new TowerViews(this);
    this.units = new UnitViews(this);
    this.projectiles = new ProjectileViews(this);
    this.drones = new DroneViews(this);
    this.pickups = new PickupViews(this, (id) => this.port.collect(id));
    // P5-57 ambient layer; P5-30 keeps the handle so Auto's level reaches it too.
    this.ambient = installAmbient(this, this.port.world.content.map, this.settings);
    // P5-30: Auto runs unless automated (e2e is software GL); `?autogfx=1` forces it on.
    this.autoGfx =
      !navigator.webdriver || params.get('autogfx') === '1'
        ? new AutoGraphics(AUTO_GRAPHICS, autoSession())
        : null;
    const low = this.graphicsLow();
    this.effects = new Effects(this, low);
    this.towerFx = new TowerFx(this, low);
    this.combatLights = new CombatLights(this, low); // P7-00
    // P7-50 begin
    this.combatFx = new CombatFx(this, low);
    this.effects.setSpecFx(true);
    // P7-50 end
    this.combatLights.setReduceMotion(motionPrefs().reduce);
    this.post = new PostFx(this, this.port.world.content.map.id); // P7-00
    this.ghost = new GhostView(this);
    // P8-01 begin
    this.buffViz = new BuffOverlay(this);
    this.buffViz.setReduceMotion(motionPrefs().reduce);
    this.previewCache = new PreviewCache((t, x, y) => this.previewPlacement(t, x, y), {
      movePx: BUFF_VIZ.requeryMovePx,
      settleMs: BUFF_VIZ.requerySettleMs,
      refreshMs: BUFF_VIZ.requeryRefreshMs,
    });
    // P8-01 end
    this.units.setReduceMotion(motionPrefs().reduce); // P5-58
    // P5-54: tier-art recoil from P5-50 Effects, and the Low-graphics T4 glow
    this.towers.setRecoilSource((id, now) => this.effects.recoilFor(id, now));
    this.applyGraphics(); // P5-30: units, projectiles, towers
    // P4-02: no suggestion under automation (e2e runs on software GL); P5-30: only for a manual
    // High (Auto decides by itself, Low is already low).
    this.lowTier =
      lowTierSuggested || navigator.webdriver || this.settings.get().graphics !== 'high'
        ? null
        : new LowTierDetector(LOW_TIER);

    let offAudio: (() => void) | null = null;
    let offTowers: (() => void)[] = [];
    this.cleanup.push(
      this.port.onWorld((w) => {
        offAudio?.();
        const bossTypes = new Set<string>();
        for (const u of w.content.units) if (u.def.boss) bossTypes.add(u.def.id);
        // P5-58: the map's own track (P5-52) and the boss theme layer over it
        const mapId = w.content.map.id;
        this.audio.setMusicMode(musicModeForMap(mapId, false));
        this.audio.setBossLayer(false);
        offAudio = attachSimAudio(w.events, this.audio, {
          isBossType: (t) => bossTypes.has(t),
          onBossChange: (alive) => {
            this.audio.setMusicMode(musicModeForMap(mapId, alive));
            this.audio.setBossLayer(alive);
          },
          towerTypeOf: (id) => w.getTower(id)?.state.type,
        });
        for (const off of offTowers) off();
        const dirty = (): void => {
          this.towers.markDirty();
          this.buffViz.markTowersChanged(); // P8-01
        };
        offTowers = [
          w.events.on('towerPlaced', dirty),
          w.events.on('towerSold', dirty),
          w.events.on('towerUpgraded', dirty),
          // G7-D3 begin: economy payouts float a HUD cash pop-up over the paying tower (screen
          // space through the main camera's scroll; Effects no longer floats its own)
          w.events.on('towerCash', (e) => {
            if (e.amount <= 0 || !this.hud) return;
            const cam = this.cameras.main;
            this.hud.cashPopup(
              e.x - cam.scrollX,
              e.y - cam.scrollY - RENDER.tower.artSize / 2,
              e.amount,
            );
          }),
          // G7-D3 end
        ];
        this.towers.reset();
        // P8-01 begin
        this.buffViz.reset();
        this.previewCache.reset();
        highlightSource(null);
        // P8-01 end
        this.units.setWorld(w);
        this.projectiles.setWorld(w);
        this.drones.setWorld(w);
        this.pickups.setWorld();
        this.effects.setWorld(w);
        this.towerFx.setWorld(w);
        this.combatLights.setWorld(w); // P7-00
        this.combatFx.setWorld(w); // P7-50
        this.stepper.reset();
        // The auto-start default applies to every new match (also after Restart).
        if (this.settings.get().autoStart) this.port.setAutoStart(true);
        // P3-01: meta session (tower XP, autosave at round end, match-end award).
        this.session?.detach();
        this.matchSummary = null;
        this.session = new MatchSession(meta, {
          config: saveConfigOf(config), // G3 F3: with the Loadout pick
          inputs,
          ...(matchId !== undefined ? { matchId } : {}),
          autosave: config.mode !== 'sandbox' && stress === 0,
          ...(progress ? { progress } : {}),
          onSummary: (sum) => (this.matchSummary = sum),
        });
        this.session.attach(w);
      }),
      () => {
        offAudio?.();
        for (const off of offTowers) off();
        this.session?.detach();
      },
    );
    if (discardText) this.port.toast(discardText, 'error');

    this.settingsPanel = new SettingsPanel(this, {
      store: this.settings,
      onResume: () => this.closeSettings(),
      onRestart: () => {
        this.port.restart();
        this.closeSettings();
      },
      onQuit: () => this.leaveToMenu(),
      // P3-22: give up the match without saving (no autosave; P5-56: only the tower XP earned is paid).
      onQuitNoSave: () => {
        this.session?.abandon();
        this.scene.start('Menu');
      },
    });
    this.hud = new Hud(this, this.port, {
      touch: this.touch,
      ghostAnchor: () => this.confirmAnchorPoint(),
      onSettings: () => this.toggleSettings(),
      isBlocked: () => this.settingsPanel.isOpen,
      onMenu: () => this.leaveToMenu(),
      matchSummary: () => this.matchSummary,
    });
    bindJuice(this, this.port, this.settings); // P5-51
    // P4-10: first-run tutorial (first Easy Dustfall game; `?tutorial=1` forces it)
    if (
      shouldRunTutorial({
        hasConfig: this.matchConfig !== null,
        resume: this.resume,
        done: isTutorialDone(),
        forced: params.get('tutorial') === '1',
        ...(this.matchConfig
          ? {
              mapId: this.matchConfig.mapId,
              difficultyId: this.matchConfig.difficultyId,
              mode: this.matchConfig.mode,
            }
          : {}),
      })
    ) {
      this.tutorial = new Tutorial(this, this.port, {
        touch: this.touch,
        towerPos: () => {
          const t = this.tutorialTowers()[0];
          return t ? { x: t.state.x, y: t.state.y } : null;
        },
        isBlocked: () => this.settingsPanel.isOpen,
        onEnd: () => {
          setTutorialDone(true);
          this.tutorial = null;
        },
      });
    }
    if (config.mode === 'sandbox') this.scene.launch('Sandbox', { port: this.port });
    this.cleanup.push(this.settings.subscribe((st, changed) => this.applySettings(st, changed)));

    this.overlay = new FrameOverlay(this, params.get('debug') === '1');
    this.installInput();
    this.installPauses();
    // P4-11 N1: a Nonstop Continue restores mid-round; open it paused so it doesn't tick at once.
    if (resumedMidRound) this.openSettings();

    const port = this.port;
    const hook: GameTestHook = {
      port,
      get world() {
        return port.world;
      },
      touch: this.touch,
      stats: () => this.overlay.stats(),
      counts: () => ({
        units: this.port.world.units.count,
        projectiles: this.port.world.projectiles.count,
        towers: this.port.world.towerList().length,
        pops: this.port.getViewModel().result?.pops ?? 0,
      }),
      confirmButton: () => {
        const a = this.confirmAnchorPoint();
        if (!a || !this.touch) return null;
        // Mirrors Hud.positionConfirm: holder x clamped, ✓ at +6..+62, top at anchor.y + 44.
        const s = CONFIRM_LAYOUT.size;
        const x = Math.min(PLAY_AREA.w - s - 12, Math.max(s + 12, a.x));
        const y = Math.min(GAME_HEIGHT - s - 12, a.y + CONFIRM_LAYOUT.dy);
        return { x: x + 6 + s / 2, y: y + s / 2 };
      },
      matchSummary: () => this.matchSummary,
      musicMode: () => this.audio.musicMode,
      tutorial: () => ({
        active: this.tutorial !== null,
        step: this.tutorial?.stepId ?? null,
        buttons: this.tutorial?.buttons() ?? null,
      }),
      graphics: () => ({
        setting: this.settings.get().graphics,
        low: this.graphicsLow(),
        autoActive: this.autoGfx !== null,
        autoDrops: this.autoGfx?.drops ?? 0,
        lastP95: this.autoGfx?.lastP95 ?? -1,
        lastP50: this.autoGfx?.lastP50 ?? -1, // G7 F1
        probing: this.autoGfx?.probing ?? false, // G7 F1
        overlays: this.units.overlaysDrawn,
        post: this.post?.active ?? false,
        lights: this.combatLights.pool.drawn,
        webgl: this.sys.game.renderer.type === Phaser.WEBGL, // G7 CI
      }),
      // P8-01 begin
      buffViz: () => ({
        ...this.buffViz.stats(),
        selectedRing: this.towers.ringRadius,
        selectedTag: this.towers.ringTag,
        ghostRing: this.ghost.ringRadius,
        ghostTag: this.ghost.ringTag,
        previewQueries: this.previewCache.queries,
      }),
      // P8-01 end
    };
    (window as unknown as { __breachlineTest?: GameTestHook }).__breachlineTest = hook;

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.shutdown());
  }

  override update(time: number, delta: number): void {
    if (!this.port) return; // P3-01: waiting for the profile (see create)
    this.overlay.beginUpdate(); // P4-02: update-time metric
    this.frame(time, delta);
    this.overlay.endUpdate();
    this.overlay.update(time);
  }

  private frame(time: number, delta: number): void {
    const world = this.port.world;
    // P5-30: the real frame interval (as FrameOverlay measures it). Phaser's `delta` (and, in
    // this container, even `loop.rawDelta`) stays near 16.7 ms at a few fps, so the P4-02
    // detector and Auto never saw a slow frame with it.
    const nowMs = performance.now();
    const rawDelta = this.lastFrameAt > 0 ? nowMs - this.lastFrameAt : delta;
    this.lastFrameAt = nowMs;
    if (this.lowTier?.feed(rawDelta)) {
      lowTierSuggested = true;
      if (this.settings.get().graphics !== 'low') this.port.toast(LOW_TIER.toast);
    }
    if (this.lowTier?.finished) this.lowTier = null;
    this.effects.update(time);
    this.towerFx.update(time);
    this.combatLights.update(time); // P7-00 (before the ticks: opens this frame's light budget)
    this.combatFx.update(time); // P7-50 (before the ticks: opens this frame's FX budgets)

    // Hotfix 1.0.1: an ended match still steps when a command is queued (Continue → Freeplay).
    const over = world.isOver && !world.hasPendingCommands;
    const paused = this.userPaused || this.hiddenPaused || this.portraitPaused || over;
    // P5-30 / G7 F1: Graphics Auto measures every unpaused frame, build phase included (the post
    // stack's cost is fill-bound, so a slow phone shows it before the first unit spawns).
    if (this.autoGfx && !paused && this.settings.get().graphics === 'auto') {
      const sw = this.autoGfx.feed(rawDelta);
      if (sw) {
        this.applyGraphics();
        if (sw === 'low') this.port.toast(AUTO_GRAPHICS.toast);
        if (sw !== 'probe') saveAutoSession(defaultHintStorage(), autoSession(), Date.now());
      }
    }
    if (!paused) {
      // P7-52 begin: visual slow-mo on a boss's final kill (paces the stepper; sim untouched)
      const n = this.stepper.advance(delta * bossSlowMo.scale(this.time.now), world.state.speed);
      // P7-52 end
      if (n > 0) {
        const t0 = performance.now();
        for (let i = 0; i < n && (i === 0 || !world.isOver); i++) world.tick();
        this.overlay.addSimTime(performance.now() - t0);
        this.port.afterTicks();
      }
    }
    const alpha = paused ? 1 : this.stepper.alpha;

    this.port.update(delta);
    this.hud.update();
    this.tutorial?.update(time, this.tutorialTowers().length); // P4-10

    // P8-01 begin: the selection's effective range comes from the port (the sim's buff query)
    const selId = this.port.selectedTowerId;
    const vmSel: SelectedBuffVM | null = this.port.getViewModel().selected;
    const sel = vmSel && vmSel.towerId === selId ? vmSel : null;
    this.towers.draw(world, delta, selId, sel?.stats?.range ?? null);
    // P8-01 end
    this.units.draw(world, alpha);
    this.projectiles.draw(world, alpha);
    this.drones.draw(world, alpha);
    this.combatFx.lateUpdate(world, alpha, time); // P7-50 (after the draws: trails, hit flashes)
    this.pickups.draw(world, time);
    const g = this.port.ghost();
    const aim = this.port.aiming; // P2-01: point-ability reticle
    // P8-01 begin: placement preview (buffs this spot would get / towers it would buff)
    const placing = aim ? null : this.port.placingDef;
    let preview: PlacementPreviewVM | null = null;
    if (placing && g) {
      preview = this.previewCache.get(placing.id, g.x, g.y, this.buffViz.version, this.time.now);
    } else this.previewCache.reset();
    if (aim) this.ghost.drawAim(g, aim.radius);
    else this.ghost.draw(placing, g, g ? this.port.placementResult() : null, preview);
    let gb: GhostBuffInput | null = null;
    if (placing && g) {
      gb = this.ghostBuff;
      gb.x = g.x;
      gb.y = g.y;
      gb.type = placing.id;
      gb.preview = preview;
      gb.touch = this.touch;
      gb.labelH = this.ghost.labelHeight;
    }
    this.buffViz.update(world, delta, aim || placing ? null : sel, gb);
    // P8-01 end

    if (this.overlay.visible)
      this.overlay.setExtra(
        `units ${this.units.drawn}  proj ${this.projectiles.drawn}  fx ${this.effects.activePops}  x${world.state.speed}`,
      );
  }

  // P8-01 begin
  /** The port's read-only placement preview (WAVE8 contract, sim-backed). */
  private previewPlacement(type: string, x: number, y: number): PlacementPreviewVM | null {
    return this.port.previewPlacement(type, x, y);
  }
  // P8-01 end

  /** P4-10: the towers the tutorial teaches with (heroes have no paths or targeting). */
  private tutorialTowers(): ReturnType<World['towerList']> {
    const w = this.port.world;
    return w.towerList().filter((t) => !w.content.heroes.has(t.state.type));
  }

  /** P3-01: a build-phase match is saved on the way out, so the menu can offer "Continue". */
  private leaveToMenu(): void {
    this.session?.saveNow();
    this.scene.start('Menu');
  }

  // ── input ──────────────────────────────────────────────────────────────────────────────

  private installInput(): void {
    this.input.mouse?.disableContextMenu();
    const inPlay = (p: Phaser.Input.Pointer): boolean =>
      p.x >= PLAY_AREA.x && p.x < PLAY_AREA.x + PLAY_AREA.w && p.y >= 0 && p.y < GAME_HEIGHT;

    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.port.placingDef && !this.port.aiming) return; // P2-01: aiming moves the ghost too
      if (p.wasTouch && this.touch) {
        // Touch: the ghost only follows a finger that started on the map.
        if (!this.dragging) return;
        this.finger = { x: p.x, y: p.y };
        const gp = ghostFromPointer(p.x, p.y, true, FEEL.touchGhostOffset, PLAY_AREA);
        this.port.setGhost(gp.x, gp.y);
        return;
      }
      if (inPlay(p)) this.port.setGhost(p.x, p.y);
      else if (!this.touch) this.port.clearGhost();
    });

    this.input.on(
      'pointerdown',
      (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
        if (over.length > 0 || !inPlay(p)) return;
        const vm = this.port.getViewModel();
        if (vm.result) return;
        if (p.rightButtonDown()) {
          if (vm.placing || vm.aiming) this.port.cancelPlacement();
          else this.port.selectTower(null);
          return;
        }
        if (vm.placing || vm.aiming) {
          const offset = p.wasTouch && this.touch;
          const gp = ghostFromPointer(p.x, p.y, offset, FEEL.touchGhostOffset, PLAY_AREA);
          this.port.setGhost(gp.x, gp.y);
          if (this.touch) {
            this.dragging = true;
            this.finger = { x: p.x, y: p.y };
          } else {
            this.port.confirmPlacement();
          }
          return;
        }
        const list = this.port.world.towerList();
        const picks = list.map((t) => ({
          x: t.state.x,
          y: t.state.y,
          footprint:
            this.port.world.content.towers.get(t.state.type)?.def.footprint ??
            this.port.world.content.heroes.get(t.state.type)?.footprint ?? // G3 F5
            20,
        }));
        const i = pickTower(picks, p.x, p.y, FEEL.selectSlop, FEEL.selectMinRadius);
        this.port.selectTower(i >= 0 ? (list[i]?.state.id ?? null) : null);
      },
    );

    const endDrag = (): void => {
      this.dragging = false;
    };
    this.input.on('pointerup', endDrag);
    this.input.on('pointerupoutside', endDrag);

    const onKey = (ev: KeyboardEvent): void => {
      if (ev.key === '`') {
        this.overlay.toggle();
        return;
      }
      if (ev.key === 'Escape' && this.settingsPanel.isOpen) {
        this.closeSettings();
        return;
      }
      if (this.settingsPanel.isOpen && ev.key !== 'p' && ev.key !== 'P') return;
      if (this.port.getViewModel().result) return;
      // 1.4.1: a held key never repeats a purchase, and browser shortcuts are not hotkeys
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const path = upgradeHotkeyPath(ev.key);
      // before the repeat check: a held Tab would move focus out, `/` opens Firefox Quick Find
      if (ev.key === 'Tab' || path !== null) ev.preventDefault();
      if (ev.repeat) return;
      const sel = this.port.selectedTowerId;
      if (ev.key === 'Tab') {
        this.port.cycleTargeting();
      } else if (path !== null && sel !== null) {
        const tiers = this.port.world.getTower(sel)?.state.tiers;
        if (tiers && path < tiers.length) this.port.upgrade(sel, path);
      } else if (ev.key === 'p' || ev.key === 'P') {
        this.toggleSettings();
      }
    };
    this.input.keyboard?.on('keydown', onKey);
    this.cleanup.push(() => this.input.keyboard?.off('keydown', onKey));
  }

  /** Where the HUD should put the touch ✓ / ✕ (hidden while the finger is still down). */
  private confirmAnchorPoint(): Point | null {
    const g = this.port.ghost();
    if (!g || this.dragging) return null;
    return confirmAnchor(g, this.finger, CONFIRM_LAYOUT);
  }

  // ── pauses ─────────────────────────────────────────────────────────────────────────────

  /** The pause button and `P`: pause the sim and show the settings panel (or resume). */
  private toggleSettings(): void {
    if (this.settingsPanel.isOpen) this.closeSettings();
    else this.openSettings();
  }

  private openSettings(): void {
    if (this.port.world.isOver) return;
    this.userPaused = true;
    this.stepper.reset();
    this.settingsPanel.open();
  }

  private closeSettings(): void {
    this.settingsPanel.close();
    this.userPaused = false;
    this.stepper.reset();
  }

  /** Push changed settings into audio, effects and the match. */
  private applySettings(st: Readonly<Settings>, changed: readonly (keyof Settings)[]): void {
    if (changed.includes('musicVolume')) this.audio.setMusicVolume(st.musicVolume);
    if (changed.includes('sfxVolume')) this.audio.setSfxVolume(st.sfxVolume);
    if (changed.includes('graphics')) this.applyGraphics(); // P5-30
    if (changed.includes('autoStart')) this.port.setAutoStart(st.autoStart);
    // P5-58: Reduce motion follows live (motion prefs, the T4 glow; Ambient subscribes itself)
    if (changed.includes('reduceMotion')) {
      applySettingsToMotion(st);
      this.towers.setReducedEffects(this.graphicsLow());
      this.units.setReduceMotion(motionPrefs().reduce);
      this.combatLights.setReduceMotion(motionPrefs().reduce); // P7-00
      this.buffViz.setReduceMotion(motionPrefs().reduce); // P8-01
    }
  }

  /**
   * G7 F8: Boot no longer rasterises the map backgrounds; this loads the match's one
   * (`loadBackground`, 1280x900) and swaps it in over the flat fill. While it loads, a veil with a
   * "Loading map" label covers the play area (above every world layer, below the HUD's own
   * depths) and swallows pointer presses, then fades out, so the art never pops in under the
   * player. A key with no bundled SVG (test maps) keeps the flat fill.
   */
  private lazyBackground(key: string, fill: Phaser.GameObjects.Rectangle): void {
    let veil: Phaser.GameObjects.Container | null = null;
    const show = (): void => {
      // `fill` dies with the scene; no isActive() check: during create() the scene is not yet
      // RUNNING and the 'ready' path calls this synchronously.
      if (!fill.active || !this.textures.exists(key)) return;
      this.add
        .image(PLAY_AREA.x, PLAY_AREA.y, key)
        .setOrigin(0)
        .setDisplaySize(PLAY_AREA.w, PLAY_AREA.h)
        .setDepth(DEPTHS.background);
      fill.destroy();
      const v = veil;
      if (!v) return;
      this.tweens.add({
        targets: v,
        alpha: 0,
        duration: BG_VEIL.fadeMs,
        onComplete: () => v.destroy(),
      });
    };
    // 1.4.1: a failed download lifts the veil (flat fill), else it would block the map for good
    const lift = (): void => {
      veil?.destroy();
      veil = null;
    };
    const state = loadBackground(this, key, show, lift);
    if (state !== 'loading') return;
    const rect = this.add
      .rectangle(0, 0, PLAY_AREA.w, PLAY_AREA.h, COLORS.playArea)
      .setOrigin(0)
      .setInteractive(); // swallows presses on the world while it loads
    const label = this.add
      .text(PLAY_AREA.w / 2, PLAY_AREA.h / 2, 'Loading map…', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '36px',
        fontStyle: 'bold',
        color: COLORS.text,
      })
      .setOrigin(0.5)
      .setAlpha(0.7);
    veil = this.add
      .container(PLAY_AREA.x, PLAY_AREA.y, [rect, label])
      .setName('bg-veil')
      .setDepth(DEPTHS.ghost + 1);
  }

  /** P5-30: whether the views run Graphics Low (chosen, or Auto has dropped). */
  private graphicsLow(): boolean {
    return effectiveGraphicsLow(this.settings.get().graphics, this.autoGfx?.low ?? false);
  }

  /**
   * P7-00: Graphics Auto under automation (e2e on software GL, where Auto itself is off) keeps
   * the full-screen post stack off, like Auto would on a slow device, so the existing e2e suites
   * keep their speed. An explicit High (the P7-00 e2e, tools/shots-p7.mjs) turns it on.
   */
  private automatedAuto(): boolean {
    return this.autoGfx === null && this.settings.get().graphics === 'auto';
  }

  /** P5-30: push the effective graphics level into every view (idempotent, live). */
  private applyGraphics(): void {
    const low = this.graphicsLow();
    this.effects?.setReducedEffects(low);
    this.towerFx?.setReducedEffects(low);
    this.combatLights?.setReducedEffects(low); // P7-00
    this.combatFx?.setReducedEffects(low); // P7-50
    this.post?.setEnabled(!low && !this.automatedAuto()); // P7-00: the post stack is High only
    this.units.setReducedEffects(low);
    this.projectiles.setReducedEffects(low);
    this.towers.setReducedEffects(low); // P5-54
    this.buffViz?.setLow(low); // P8-01
    this.ambient?.setLow(low); // P5-57 (its own settings listener only sees a manual Low)
    setEffectiveLow(low); // G5 F7: motion prefs follow Auto's effective level
  }

  private installPauses(): void {
    const onVis = (): void => {
      this.hiddenPaused = document.hidden;
      if (document.hidden) this.session?.saveNow(); // P3-01: iOS may kill a hidden tab
      this.stepper.reset();
    };
    document.addEventListener('visibilitychange', onVis);
    this.hiddenPaused = document.hidden;
    const removeOverlay = installRotateOverlay((portrait) => {
      this.portraitPaused = portrait;
      this.stepper.reset();
    });
    this.cleanup.push(() => document.removeEventListener('visibilitychange', onVis), removeOverlay);
  }

  private shutdown(): void {
    // 1.3.1: every step is isolated, so one throwing destroy() can never abort the rest of the
    // shutdown (and with it the scene manager's queue: the Menu would never start). Errors are
    // logged, not swallowed, so e2e specs (which fail on console errors) still catch them.
    const step = safely;
    step('audio', () => this.audio.setBossLayer(false)); // P5-58 (P5-52)
    step('session', () => this.session?.detach()); // P3-01
    this.session = null;
    for (const fn of this.cleanup) step('cleanup', fn);
    this.cleanup = [];
    step('sandbox', () => this.scene.stop('Sandbox'));
    step('tutorial', () => this.tutorial?.destroy()); // P4-10
    this.tutorial = null;
    step('hud', () => this.hud.destroy());
    step('settingsPanel', () => this.settingsPanel.destroy());
    step('units', () => this.units.destroy());
    step('projectiles', () => this.projectiles.destroy());
    step('drones', () => this.drones.destroy());
    step('pickups', () => this.pickups.destroy());
    step('towers', () => this.towers.destroy());
    step('ghost', () => this.ghost.destroy());
    step('buffViz', () => this.buffViz.destroy()); // P8-01
    step('highlight', () => highlightSource(null)); // P8-01
    step('effects', () => this.effects.destroy());
    step('towerFx', () => this.towerFx.destroy());
    step('combatLights', () => this.combatLights.destroy()); // P7-00
    step('combatFx', () => this.combatFx.destroy()); // P7-50
    step('post', () => this.post?.destroy());
    this.post = null;
    step('overlay', () => this.overlay.destroy());
  }
}
