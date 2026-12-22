import Phaser from 'phaser';
import {
  exampleAbilityPatterns,
  exampleArcCoil,
  exampleCryoEmitter,
  exampleHeroes,
  exampleSupportDrops,
  exampleLaserLance,
  exampleRailBeam,
  exampleStatusPatterns,
} from '@data/examples';
import { standardContent } from '@data/standard';
import { loadContent } from '@data/validate';
import { createWorld, type World } from '@sim/world';
// Dev tool only (like HudPreview): the preview cheats cash and spawns units on purpose.
import { internals } from '@sim/testing';
import { loadBackground, preloadAll } from '@game/assets/manifest';
import { DEPTHS } from '@game/config';
import { COLORS, PLAY_AREA } from '@game/layout';
import { FixedStepper } from '@game/loop/stepper';
import { DT } from '@sim/constants';
import { Effects } from '@game/views/Effects';
import { DroneViews } from '@game/views/DroneView';
import { PickupViews } from '@game/views/PickupViews';
import { ProjectileViews } from '@game/views/ProjectileViews';
import { TowerViews } from '@game/views/TowerViews';
import { TowerFx } from '@game/views/TowerFx';
import { UnitViews } from '@game/views/UnitViews';
import { Hud } from '@game/ui/hud/Hud';
import { SimUiPort } from '@game/ui/simPort';

/** P2-31 `?fx=1`: tower example id -> [x, y, path-0 upgrades, path-1 upgrades]. */
const FX_TOWERS: readonly [string, number, number, number, number][] = [
  ['cryo-example', 220, 218, 4, 0],
  ['arc-example', 460, 218, 4, 2],
  ['lance-example', 960, 270, 0, 0],
  ['rail-example', 860, 270, 0, 3],
  ['status-example', 330, 490, 2, 2],
  ['ability-example', 1180, 400, 0, 0],
];

const FX_EXAMPLES = [
  exampleCryoEmitter,
  exampleArcCoil,
  exampleLaserLance,
  exampleRailBeam,
  exampleStatusPatterns,
  exampleAbilityPatterns,
];
/** The examples have no art of their own: borrow a shipped tower's. */
const FX_ART: Record<string, string> = {
  'cryo-example': 'tower-cryo',
  'arc-example': 'tower-arc',
  'lance-example': 'tower-laser',
  'rail-example': 'tower-sniper',
  'status-example': 'tower-missile',
  'ability-example': 'tower-pulse',
};

const P3_DROPS = { 'spike-strip': 3, 'orbital-strike': 3, 'shield-patch': 3, 'cash-crate': 3 };
const P3_HEROES: Record<string, string> = {
  rook: 'example-support-hero',
  vega: 'example-damage-hero',
};

/** Ability id -> the example tower that owns it (for the `__fxPreview.cast` dev hook). */
const FX_ABILITY_OWNER: Record<string, string> = {
  orbital: 'ability-example',
  maelstrom: 'ability-example',
  bunker: 'ability-example',
  tempest: 'arc-example',
  'absolute-zero': 'cryo-example',
};

/**
 * Dev-only scene (`?scene=view-preview`, P2-22): the real views over a world with a Drone Bay, two
 * Ore Extractors and a hand-placed set of modifier units and bosses, for screenshots. `warm=N`
 * simulates N seconds of round 1 first (drones patrol, pickups accumulate). `fx=1` (P2-31) instead
 * places the cryo / arc / laser / rail / status / ability example towers over a stream of tough
 * units and runs live; `window.__fxPreview` exposes `cast(abilityId, x, y)` and the active FX counts.
 */
export class ViewPreviewScene extends Phaser.Scene {
  private world!: World;
  private port!: SimUiPort;
  private towers!: TowerViews;
  private units!: UnitViews;
  private projectiles!: ProjectileViews;
  private drones!: DroneViews;
  private pickups!: PickupViews;
  private effects!: Effects;
  private towerFx!: TowerFx;
  private hud!: Hud;
  private readonly stepper = new FixedStepper({
    stepMs: DT * 1000,
    maxFrameMs: 250,
    maxStepsPerSpeed: 4,
  });
  private run = false;
  /** Freeze the FX clock and the sim (screenshots): set by `__fxPreview.hold`. */
  private holdAt: number | null = null;
  private lastTime = 0;

  constructor() {
    super('ViewPreview');
  }

  preload(): void {
    preloadAll(this);
  }

  create(): void {
    const params = new URLSearchParams(window.location.search);
    const warm = Number(params.get('warm') ?? 14);
    const p3Mode = params.get('p3') === '1';
    const content = loadContent(
      {
        ...standardContent,
        // P3-32: heroes + Support Drops are not in standardContent yet.
        ...(p3Mode ? { heroes: exampleHeroes, supportDrops: exampleSupportDrops } : {}),
        towers: [
          ...(standardContent.towers ?? []),
          // drone-bay and ore-extractor now ship in standardContent (Wave 2.1).
          ...FX_EXAMPLES.map((t) => ({ ...t, visualKey: FX_ART[t.id] ?? t.visualKey })),
        ],
      },
      { partial: true },
    );
    this.port = new SimUiPort({
      createWorld: () => {
        const w = createWorld(
          {
            content,
            mapId: 'dustfall-mine',
            difficultyId: 'medium',
            ...(p3Mode ? { supportDropInventory: P3_DROPS } : {}),
          },
          7,
        );
        this.world = w;
        return w;
      },
      toastMs: 2600,
      softRefreshMs: 100,
      popsRefreshMs: 500,
    });
    const w = this.world;
    const cheat = internals(w);
    cheat.state.cash = 100_000;

    loadBackground(this, 'bg-dustfall-mine', () =>
      this.add
        .image(PLAY_AREA.x, PLAY_AREA.y, 'bg-dustfall-mine')
        .setOrigin(0)
        .setDisplaySize(PLAY_AREA.w, PLAY_AREA.h)
        .setDepth(DEPTHS.background),
    );
    this.towers = new TowerViews(this);
    this.units = new UnitViews(this);
    this.projectiles = new ProjectileViews(this);
    this.drones = new DroneViews(this);
    this.pickups = new PickupViews(this, (id) => this.port.collect(id));
    this.effects = new Effects(this, false);
    this.towerFx = new TowerFx(this, params.get('low') === '1');
    this.units.setWorld(w);
    this.projectiles.setWorld(w);
    this.drones.setWorld(w);
    this.pickups.setWorld();
    this.effects.setWorld(w);
    this.towerFx.setWorld(w);
    this.hud = new Hud(this, this.port, {
      touch: false,
      ghostAnchor: () => null,
      onSettings: () => {},
      isBlocked: () => false,
    });

    if (p3Mode) {
      this.setupP3(w, params);
      this.run = params.get('run') === '1';
      return;
    }
    const fxMode = params.get('fx') === '1';
    if (fxMode) {
      this.setupFx(w);
      this.run = true;
      return;
    }
    w.enqueue({ type: 'placeTower', towerType: 'drone-bay', x: 900, y: 500 });
    w.enqueue({ type: 'placeTower', towerType: 'ore-extractor', x: 880, y: 270 });
    w.enqueue({ type: 'placeTower', towerType: 'ore-extractor', x: 300, y: 500 });
    w.enqueue({ type: 'startRound' });
    for (let i = 0; i < Math.round(warm * 60); i++) w.tick();

    // Hand-placed units along ground-0 (leg 1: x = distance at y = 150) and the air lane.
    const spawn = (
      type: string,
      d: number,
      mods: ('camo' | 'regen' | 'flying' | 'fortified')[] = [],
      lane?: number,
    ): number => cheat.spawn(type, d, mods, lane);
    spawn('spark', 120);
    spawn('drone', 190, ['camo']);
    spawn('striker', 260, ['regen']);
    spawn('racer', 330, ['camo', 'regen']);
    spawn('swarmer', 420);
    spawn('bulwark', 500, ['fortified']);
    spawn('bulwark', 580);
    const air = w.content.lanes.findIndex((l) => l.kind === 'air');
    for (let k = 0; k < 4; k++) {
      const mods: ('camo' | 'flying')[] = k % 2 ? ['flying', 'camo'] : ['flying'];
      spawn(['spark', 'drone', 'striker', 'racer'][k] as string, 250 + k * 150, mods, air);
    }
    const hurt = (id: number, frac: number): void => {
      const i = w.units.indexOf(id);
      const hp = w.units.hp[i] as number;
      cheat.hit(
        i,
        {
          amount: 1,
          type: 'kinetic',
          bypassImmunity: [],
          vsBoss: 1,
          vsFlying: 1,
          ignoreFortified: false,
        },
        hp * (1 - frac),
        -1,
      );
    };
    const boss1 = spawn('carrier', 760);
    const boss2 = spawn('carrier', 960, ['fortified']);
    spawn('dreadnought', 1060 + 0);
    hurt(boss1, 0.7);
    hurt(boss2, 0.4);
    // The boss HUD bar tracks the first boss in the store.
    this.run = params.get('run') === '1';
    this.input.keyboard?.on('keydown-SPACE', () => (this.run = !this.run));
    this.add.rectangle(0, 0, 1, 1, COLORS.playArea).setVisible(false);
  }

  /** P2-31: example fx towers over a stream of tough units; running live. */
  private setupFx(w: World): void {
    const cheat = internals(w);
    for (const [type, x, y] of FX_TOWERS) w.enqueue({ type: 'placeTower', towerType: type, x, y });
    w.tick();
    for (const [type, , , a, b] of FX_TOWERS) {
      const t = w.towerList().find((q) => q.state.type === type);
      if (!t) continue;
      for (let k = 0; k < a; k++) w.enqueue({ type: 'upgradeTower', towerId: t.state.id, path: 0 });
      for (let k = 0; k < b; k++) w.enqueue({ type: 'upgradeTower', towerId: t.state.id, path: 1 });
    }
    w.tick();
    for (let d = 60; d <= 1200; d += 75) cheat.spawn('bulwark', d);
    cheat.state.cash = 100_000;
    w.enqueue({ type: 'startRound' });
    w.tick();
    const hook = {
      world: w,
      fx: this.towerFx,
      hold: (on: boolean): void => {
        this.holdAt = on ? this.lastTime : null;
      },
      cast: (abilityId: string, x?: number, y?: number): void => {
        const owner = FX_ABILITY_OWNER[abilityId];
        const t = w.towerList().find((q) => q.state.type === owner);
        if (!t) return;
        const cmd = { type: 'useAbility', towerId: t.state.id, abilityId } as const;
        w.enqueue(x === undefined ? cmd : { ...cmd, x, y: y ?? 0 });
        w.tick();
      },
    };
    (window as unknown as { __fxPreview?: typeof hook }).__fxPreview = hook;
  }

  /**
   * P3-32 `?p3=1&hero=rook|vega&level=N&select=1`: a hero levelled to N (each level fires its
   * burst) and a few towers. `window.__p3Preview` drops Support Drops / casts hero abilities.
   */
  private setupP3(w: World, params: URLSearchParams): void {
    const heroId = P3_HEROES[params.get('hero') ?? 'rook'] ?? 'example-support-hero';
    w.enqueue({ type: 'placeHero', heroType: heroId, x: 850, y: 250 });
    w.tick();
    const hero = w.towerList().find((q) => q.state.hero);
    const level = Number(params.get('level') ?? 1);
    if (hero) {
      for (let i = 0; i < 40 && (hero.state.hero?.level ?? 1) < level; i++) {
        w.enqueue({ type: 'buyHeroXp', towerId: hero.state.id });
        w.tick();
      }
      if (params.get('select') === '1') this.port.selectTower(hero.state.id);
    }
    const hook = {
      world: w,
      support: this.towerFx.support,
      hazards: this.towerFx.hazards,
      fx: this.towerFx,
      hold: (on: boolean): void => {
        this.holdAt = on ? this.lastTime : null;
      },
      drop: (dropId: string, x?: number, y?: number): void => {
        w.enqueue(
          x === undefined
            ? { type: 'useSupportDrop', dropId }
            : { type: 'useSupportDrop', dropId, x, y },
        );
        w.tick();
      },
      cast: (abilityId: string, x?: number, y?: number): void => {
        if (!hero) return;
        const cmd = { type: 'useAbility', towerId: hero.state.id, abilityId } as const;
        w.enqueue(x === undefined ? cmd : { ...cmd, x, y: y ?? 0 });
        w.tick();
      },
    };
    (window as unknown as { __p3Preview?: typeof hook }).__p3Preview = hook;
  }

  override update(time: number, delta: number): void {
    const w = this.world;
    this.lastTime = time;
    this.effects.update(time);
    this.towerFx.update(this.holdAt ?? time);
    if (this.run && this.holdAt === null) {
      const n = this.stepper.advance(delta, 1);
      for (let i = 0; i < n && !w.isOver; i++) w.tick();
      this.port.afterTicks();
    }
    const alpha = this.run ? this.stepper.alpha : 1;
    this.port.update(delta);
    this.hud.update();
    this.towers.draw(w, delta, this.port.selectedTowerId);
    this.units.draw(w, alpha);
    this.projectiles.draw(w, alpha);
    this.drones.draw(w, alpha);
    this.pickups.draw(w, time);
  }
}
