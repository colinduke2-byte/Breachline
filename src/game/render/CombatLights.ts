/**
 * P7-00: combat light flashes from sim events, colour-keyed per tower (`towerAccent`) or per
 * unit layer (`layerColor`), drawn by one `LightPool`. Read-only on the sim (golden rule 3).
 *
 * Sources → light kinds (RENDER.lights.kinds):
 * - `projectileFired` → `muzzle` at the muzzle, in the tower's accent.
 * - `projectileImpact` → `impact` (direct hit) or `explosion` (splash / expiry; forced, kept on Low).
 * - `towerFx` → `beam` at the far end of chains / beams / ramps; `burst` at the tower for
 *   burst / pull / cone (kept on Low).
 * - `layerPopped` → `pop` in the popped layer's colour.
 *
 * P7-50: every tower light is scaled by its FX spec `lights.intensity` (render/fx/towerFx.ts,
 * resolved per tier; 0 = no lights from that tower), passed to `flash` as the radius scale.
 *
 * 7B per-tower FX add sources the same way: subscribe in `setWorld`, call
 * `this.lights.flash(x, y, color, kind)`. Event payloads are pooled by the sim: read the fields
 * inside the handler, never keep the object.
 *
 *   const lights = new CombatLights(scene, low);
 *   lights.setWorld(world);           // per new world (Restart)
 *   lights.update(scene.time.now);    // per frame
 *   lights.setReducedEffects(low); lights.setReduceMotion(reduce);
 */
import type Phaser from 'phaser';
import type { World } from '@sim/world';
import { LightPool } from './LightPool';
import { towerAccent } from './towerStyle';
import { fxForWorld, type TowerFxCache } from './fx/resolveFx'; // P7-50

/** '#rrggbb' → 0xrrggbb (white on a parse failure). */
function hexColor(s: string): number {
  const n = Number.parseInt(s.replace('#', ''), 16);
  return Number.isFinite(n) ? n : 0xffffff;
}

export class CombatLights {
  readonly pool: LightPool;
  private offs: (() => void)[] = [];
  private world: World | null = null;
  private fx: TowerFxCache | null = null; // P7-50
  /** tower id → accent (filled lazily per world; ids are never reused within a world). */
  private readonly accentOf = new Map<number, number>();
  /** unit type id → layer colour. */
  private readonly layerColor = new Map<string, number>();

  constructor(scene: Phaser.Scene, low: boolean) {
    this.pool = new LightPool(scene);
    this.pool.setLow(low);
  }

  setReducedEffects(low: boolean): void {
    this.pool.setLow(low);
  }

  setReduceMotion(on: boolean): void {
    this.pool.setReduceMotion(on);
  }

  setWorld(world: World): void {
    for (const off of this.offs) off();
    this.world = world;
    this.fx = fxForWorld(world); // P7-50
    this.accentOf.clear();
    this.layerColor.clear();
    for (const u of world.content.units) this.layerColor.set(u.def.id, hexColor(u.def.layerColor));
    this.pool.clear();
    const ev = world.events;
    const L = this.pool;
    this.offs = [
      ev.on('projectileFired', (e) => {
        const k = this.intensity(e.towerId); // P7-50
        if (k > 0) L.flash(e.x, e.y, this.accent(e.towerId), 'muzzle', k);
      }),
      ev.on('projectileImpact', (e) => {
        const big = e.expired || e.visual.includes('missile') || e.visual.includes('mortar');
        const k = this.intensity(e.towerId); // P7-50
        if (k > 0) L.flash(e.x, e.y, this.accent(e.towerId), big ? 'explosion' : 'impact', k, big);
      }),
      ev.on('towerFx', (e) => {
        const c = this.accent(e.towerId);
        const k = this.intensity(e.towerId); // P7-50
        if (k <= 0) return;
        if (e.fx === 'chain' || e.fx === 'beam' || e.fx === 'ramp')
          L.flash(e.x1, e.y1, c, 'beam', k);
        else L.flash(e.x0, e.y0, c, 'burst', k);
      }),
      ev.on('layerPopped', (e) => {
        L.flash(e.x, e.y, this.layerColor.get(e.unitType) ?? 0xffffff, 'pop');
      }),
    ];
  }

  /** P7-50: the tower's spec light intensity (1 before a world is set). */
  private intensity(id: number): number {
    return this.fx ? this.fx.forTower(id).lights.intensity : 1;
  }

  /** Accent colour of tower `id` (heroes too); cached per world. */
  private accent(id: number): number {
    let c = this.accentOf.get(id);
    if (c !== undefined) return c;
    const w = this.world;
    const t = w?.getTower(id);
    const type = t?.state.type;
    const vk =
      type !== undefined
        ? (w!.content.towers.get(type)?.def.visualKey ?? w!.content.heroes.get(type)?.visualKey)
        : undefined;
    c = towerAccent(vk);
    if (t) this.accentOf.set(id, c);
    return c;
  }

  update(nowMs: number): void {
    this.pool.update(nowMs);
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.offs = [];
    this.pool.destroy();
  }
}
