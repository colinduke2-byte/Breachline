import Phaser from 'phaser';
import { exampleDroneBay, exampleOreExtractor } from '@data/examples';
import { standardContent } from '@data/standard';
import { loadContent } from '@data/validate';
import { createWorld, type World } from '@sim/world';
// Dev tool only (like HudPreview): the preview cheats cash and spawns units on purpose.
import { internals } from '@sim/testing';
import { preloadAll } from '@game/assets/manifest';
import { DEPTHS } from '@game/config';
import { COLORS, PLAY_AREA } from '@game/layout';
import { FixedStepper } from '@game/loop/stepper';
import { DT } from '@sim/constants';
import { Effects } from '@game/views/Effects';
import { DroneViews } from '@game/views/DroneView';
import { PickupViews } from '@game/views/PickupViews';
import { ProjectileViews } from '@game/views/ProjectileViews';
import { TowerViews } from '@game/views/TowerViews';
import { UnitViews } from '@game/views/UnitViews';
import { Hud } from '@game/ui/hud/Hud';
import { SimUiPort } from '@game/ui/simPort';

/**
 * Dev-only scene (`?scene=view-preview`, P2-22): the real views over a world with a Drone Bay, two
 * Ore Extractors and a hand-placed set of modifier units and bosses, for screenshots. `warm=N`
 * simulates N seconds of round 1 first (drones patrol, pickups accumulate).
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
  private hud!: Hud;
  private readonly stepper = new FixedStepper({
    stepMs: DT * 1000,
    maxFrameMs: 250,
    maxStepsPerSpeed: 4,
  });
  private run = false;

  constructor() {
    super('ViewPreview');
  }

  preload(): void {
    preloadAll(this);
  }

  create(): void {
    const params = new URLSearchParams(window.location.search);
    const warm = Number(params.get('warm') ?? 14);
    const content = loadContent(
      {
        ...standardContent,
        towers: [
          ...(standardContent.towers ?? []),
          // The example drone art key is the manifest's `tower-drone-craft`.
          {
            ...exampleDroneBay,
            base: {
              ...exampleDroneBay.base,
              behaviors: (exampleDroneBay.base.behaviors ?? []).map((b) =>
                b.kind === 'drone' ? { ...b, visualKey: 'tower-drone-craft' } : b,
              ),
            },
          },
          exampleOreExtractor,
        ],
      },
      { partial: true },
    );
    this.port = new SimUiPort({
      createWorld: () => {
        const w = createWorld({ content, mapId: 'dustfall-mine', difficultyId: 'medium' }, 7);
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

    this.add
      .image(PLAY_AREA.x, PLAY_AREA.y, 'bg-dustfall-mine')
      .setOrigin(0)
      .setDisplaySize(PLAY_AREA.w, PLAY_AREA.h)
      .setDepth(DEPTHS.background);
    this.towers = new TowerViews(this);
    this.units = new UnitViews(this);
    this.projectiles = new ProjectileViews(this);
    this.drones = new DroneViews(this);
    this.pickups = new PickupViews(this, (id) => this.port.collect(id));
    this.effects = new Effects(this, false);
    this.units.setWorld(w);
    this.projectiles.setWorld(w);
    this.drones.setWorld(w);
    this.pickups.setWorld();
    this.effects.setWorld(w);
    this.hud = new Hud(this, this.port, {
      touch: false,
      ghostAnchor: () => null,
      onSettings: () => {},
      isBlocked: () => false,
    });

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

  override update(time: number, delta: number): void {
    const w = this.world;
    this.effects.update(time);
    if (this.run) {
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
