/**
 * P8-01: map-side buff visuals that are not range rings (those are `RangeRing`, drawn by
 * `TowerViews` / `GhostView`). Shown only while placing or selecting (Colin 2026-12-01: no
 * always-on map icons):
 * - placement ghost: a row of stat icons above it (below on touch) in source colours, at most
 *   `icons.max` plus "+N"; faint dashed link lines to each on-map source whose buff it would get
 *   (research / drops: icon only);
 * - support ghost: the towers it WOULD buff get an outline glow and a link line;
 * - selected support tower: the towers it buffs NOW get the glow and lines;
 * - G8 F1: selected buffed tower: the same icon row as the ghost (above the tower) and link
 *   lines plus a source glow to each on-map source of its applied buffs (`sel.buffs`);
 * - G8 F6: a support tower with no aura yet (a T0 Radar ghost, or a placed one; category
 *   `support` and an aura on some path): the towers inside its range get a faint dashed white
 *   "in range" outline, never the "would buff" glow, and no chips (nothing is faked);
 * - `highlightSource(id)` (./highlight.ts, called by the HUD chips): that source's outline pulses.
 *
 * Everything is preallocated (3 Graphics, `icons.max` images, one label); the static layer is
 * redrawn only when its numeric key changes, the highlight every frame while one is set.
 * Graphics Low: solid lines, single-ring glows. Reduce motion: the highlight does not pulse.
 *
 * Usage (Game.ts): `overlay.update(world, frameMs, selected, ghost)` once per frame after the
 * tower draw; `markTowersChanged()` on towerPlaced / towerSold / towerUpgraded.
 */
import type Phaser from 'phaser';
import type { World } from '@sim/world';
import { DEPTHS } from '../../config';
import { PLAY_AREA } from '../../layout';
import { accentForDef } from '../../render/accents';
import { RENDER } from '../../render/renderConfig';
import { BUFF_VIZ } from './buffVizConfig';
import { ensureBuffIcons, buffIconKey } from './BuffIcons';
import {
  collectInRange,
  collectMapSources,
  forEachArcDash,
  forEachLineDash,
  iconRowCenter,
  iconRowWidth,
  iconSlots,
  mixKey,
  pulse01,
  type MapSource,
} from './buffVizMath';
import { highlightedSource } from './highlight';
import type { BuffChipVM, PlacementPreviewVM, SelectedBuffVM } from './contract';
import type { TowerLoadout } from '@data/schemas';

/** True when a loadout has an aura behavior (null / undefined: false). */
function hasAura(l: TowerLoadout | null | undefined): boolean {
  if (!l) return false;
  for (let i = 0; i < l.behaviors.length; i++) if (l.behaviors[i]!.kind === 'aura') return true;
  return false;
}

const ART_R = RENDER.tower.artSize / 2;
const FALLBACK_ACCENT = 0xffffff;

/** The ghost as the overlay needs it (null = not placing). */
export interface GhostBuffInput {
  x: number;
  y: number;
  /** The tower type being placed (its accent colours a support ghost's links). */
  type: string;
  preview: PlacementPreviewVM | null;
  touch: boolean;
  /** Height of the ghost's reject label when it shows (the row goes above it), else 0. */
  labelH: number;
  /** Touch: px above the ghost centre taken by the ✓ / ✕ pair (`confirmAnchor` geometry). */
  confirmClear: number;
}

/** What the overlay drew last frame (test hook, e2e). */
export interface BuffOverlayStats {
  icons: number;
  extra: number;
  links: number;
  glows: number;
  /** G8 F6: neutral "in range" outlines drawn. */
  inRange: number;
  highlight: number | null;
}

/** Where an icon row goes: above a ghost / selected tower (below on touch ghosts). */
interface IconAnchor {
  x: number;
  y: number;
  touch: boolean;
  labelH: number;
  confirmClear: number;
}

export class BuffOverlay {
  private readonly links: Phaser.GameObjects.Graphics;
  private readonly glows: Phaser.GameObjects.Graphics;
  private readonly hi: Phaser.GameObjects.Graphics;
  private readonly plate: Phaser.GameObjects.Graphics;
  private readonly icons: Phaser.GameObjects.Image[] = [];
  private readonly extra: Phaser.GameObjects.Text;
  private readonly sources: MapSource[] = [];
  private readonly near: { x: number; y: number }[] = [];
  private readonly selAnchor: IconAnchor = { x: 0, y: 0, touch: false, labelH: 0, confirmClear: 0 };
  /** G8 F6: type id → "support tower that gains an aura on some path" (content is fixed). */
  private readonly supportAura = new Map<string, boolean>();
  private key = 0;
  private clock = 0;
  private low = false;
  private reduce = false;
  private towerVersion = 0;
  private readonly last: BuffOverlayStats = {
    icons: 0,
    extra: 0,
    links: 0,
    glows: 0,
    inRange: 0,
    highlight: null,
  };

  constructor(private readonly scene: Phaser.Scene) {
    ensureBuffIcons(scene);
    this.links = scene.add.graphics().setDepth(DEPTHS.rangeUnder + 1);
    this.glows = scene.add.graphics().setDepth(DEPTHS.towers + 2);
    this.hi = scene.add.graphics().setDepth(DEPTHS.towers + 3);
    this.plate = scene.add.graphics().setDepth(DEPTHS.ghost + 3);
    const size = BUFF_VIZ.icons.size;
    for (let i = 0; i < BUFF_VIZ.icons.max; i++) {
      this.icons.push(
        scene.add
          .image(0, 0, buffIconKey('range'))
          .setDisplaySize(size, size)
          .setDepth(DEPTHS.ghost + 4)
          .setVisible(false),
      );
    }
    this.extra = scene.add
      .text(0, 0, '', {
        fontFamily: 'system-ui, "Segoe UI", Roboto, sans-serif',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#0b1020',
        strokeThickness: 4,
      })
      .setOrigin(0, 0.5)
      .setDepth(DEPTHS.ghost + 4)
      .setVisible(false);
  }

  /** Graphics Low: solid lines and single-ring glows. */
  setLow(low: boolean): void {
    if (low === this.low) return;
    this.low = low;
    this.key = 0;
  }

  /** Reduce motion: the source highlight stays steady. */
  setReduceMotion(reduce: boolean): void {
    this.reduce = reduce;
  }

  /** Towers placed / sold / upgraded: the ghost preview must be re-queried. */
  markTowersChanged(): void {
    this.towerVersion++;
    this.key = 0;
  }

  /** Bumped by `markTowersChanged` (the ghost's `PreviewCache` keys on it). */
  get version(): number {
    return this.towerVersion;
  }

  stats(): Readonly<BuffOverlayStats> {
    return this.last;
  }

  reset(): void {
    this.key = 0;
    this.towerVersion++;
    this.clear();
    this.hi.clear();
    this.last.highlight = null;
  }

  update(
    world: World,
    frameMs: number,
    sel: SelectedBuffVM | null,
    ghost: GhostBuffInput | null,
  ): void {
    this.clock += frameMs / 1000;
    this.drawHighlight(world);
    const key = this.keyOf(world, sel, ghost);
    if (key === this.key) return;
    this.key = key;
    this.clear();
    if (ghost) this.drawGhost(world, ghost);
    else if (sel) this.drawSelected(world, sel);
  }

  private keyOf(world: World, sel: SelectedBuffVM | null, ghost: GhostBuffInput | null): number {
    let h = mixKey(17, this.towerVersion);
    h = mixKey(h, this.low ? 1 : 0);
    if (ghost) {
      h = mixKey(h, 2);
      h = mixKey(h, ghost.x);
      h = mixKey(h, ghost.y);
      h = mixKey(h, ghost.labelH);
      const p = ghost.preview;
      if (p) {
        for (let i = 0; i < p.buffs.length; i++) {
          const c = p.buffs[i]!;
          h = mixKey(h, c.sourceId);
          h = mixKey(h, c.stat.length + c.color);
          h = mixKey(h, c.sourceX ?? -1);
          h = mixKey(h, c.sourceY ?? -1);
        }
        for (let i = 0; i < p.recipients.length; i++) h = mixKey(h, p.recipients[i]!.id);
        h = mixKey(h, p.effectiveRange);
      }
      return h | 1; // never 0 (0 = "redraw")
    }
    if (sel) {
      h = mixKey(h, 3);
      h = mixKey(h, sel.towerId);
      const rs = sel.recipients;
      if (rs) for (let i = 0; i < rs.length; i++) h = mixKey(h, rs[i]!.id);
      // G8 F1: its own buffs (icons, sources) and range (F6 outlines)
      const bs = sel.buffs;
      if (bs)
        for (let i = 0; i < bs.length; i++) {
          const c = bs[i]!;
          h = mixKey(h, c.sourceId);
          h = mixKey(h, c.stat.length + c.color);
          h = mixKey(h, c.sourceX ?? -1);
          h = mixKey(h, c.sourceY ?? -1);
        }
      h = mixKey(h, sel.stats?.range[1] ?? -1);
      const t = world.getTower(sel.towerId);
      if (t) {
        h = mixKey(h, t.state.x);
        h = mixKey(h, t.state.y);
      }
    }
    return h | 1;
  }

  private clear(): void {
    this.links.clear();
    this.glows.clear();
    this.plate.clear();
    for (let i = 0; i < this.icons.length; i++) this.icons[i]!.setVisible(false);
    this.extra.setVisible(false);
    this.last.icons = 0;
    this.last.extra = 0;
    this.last.links = 0;
    this.last.glows = 0;
    this.last.inRange = 0;
  }

  private drawGhost(world: World, gh: GhostBuffInput): void {
    const p = gh.preview;
    if (!p) return;
    this.drawSourceLinks(gh.x, gh.y, p.buffs);
    // a support ghost: the towers it would buff
    if (p.recipients.length > 0) {
      const accent = accentForDef(p.type) ?? FALLBACK_ACCENT;
      for (let i = 0; i < p.recipients.length; i++) {
        const r = p.recipients[i]!;
        this.link(gh.x, gh.y, r.x, r.y, accent);
        this.glow(r.x, r.y, accent, false);
      }
    } else if (
      this.isSupportAura(world, p.type) &&
      !hasAura(world.content.towers.get(p.type)?.loadouts[0])
    ) {
      // G8 F6: a T0 support ghost with no aura yet: which towers its range covers
      this.drawInRange(world, gh.x, gh.y, p.effectiveRange, -1);
    }
    this.drawIcons(p.buffs, gh);
  }

  /** Link lines and source glows to the on-map sources of `chips` (ghost and selection). */
  private drawSourceLinks(x: number, y: number, chips: readonly BuffChipVM[]): void {
    const n = collectMapSources(chips, this.sources);
    for (let i = 0; i < n; i++) {
      const s = this.sources[i]!;
      if (s.x === x && s.y === y) continue; // its own self aura (includeSelf): no line to itself
      this.link(x, y, s.x, s.y, s.color);
      this.glow(s.x, s.y, s.color, true);
    }
  }

  private drawIcons(chips: readonly BuffChipVM[], at: IconAnchor): void {
    const c = BUFF_VIZ.icons;
    const { shown, extra } = iconSlots(chips.length, c.max);
    if (shown === 0) return;
    if (extra > 0) this.extra.setText(`+${extra}`);
    const extraW = extra > 0 ? this.extra.width : 0;
    const w = iconRowWidth(shown, extra, c.size, c.gap, extraW);
    const ctr = iconRowCenter(at, {
      touch: at.touch,
      labelH: at.labelH,
      artR: ART_R,
      rowW: w,
      size: c.size,
      margin: c.margin,
      area: PLAY_AREA,
      confirmClear: at.confirmClear,
    });
    const left = ctr.x - w / 2;
    this.plate.fillStyle(c.plateColor, c.plateAlpha);
    this.plate.fillRoundedRect(
      left - 4,
      ctr.y - c.size / 2 - 3,
      w + 8,
      c.size + 6,
      (c.size + 6) / 2,
    );
    for (let i = 0; i < shown; i++) {
      const chip = chips[i]!;
      this.icons[i]!.setTexture(buffIconKey(chip.stat))
        .setDisplaySize(c.size, c.size)
        .setTint(chip.color)
        .setPosition(left + c.size / 2 + i * (c.size + c.gap), ctr.y)
        .setVisible(true);
    }
    if (extra > 0) {
      this.extra.setPosition(left + shown * (c.size + c.gap), ctr.y).setVisible(true);
    }
    this.last.icons = shown;
    this.last.extra = extra;
  }

  private drawSelected(world: World, sel: SelectedBuffVM): void {
    const t = world.getTower(sel.towerId);
    if (!t) return;
    const x = t.state.x;
    const y = t.state.y;
    const rs = sel.recipients;
    if (rs && rs.length > 0) {
      const accent = accentForDef(sel.defId) ?? FALLBACK_ACCENT;
      for (let i = 0; i < rs.length; i++) {
        const r = rs[i]!;
        this.link(x, y, r.x, r.y, accent);
        this.glow(r.x, r.y, accent, false);
      }
    } else if (this.isSupportAura(world, sel.defId) && !hasAura(t.loadout)) {
      // G8 F6: a placed support tower with no aura yet
      this.drawInRange(world, x, y, sel.stats?.range[1] ?? t.loadout.range, sel.towerId);
    }
    // G8 F1: the selection's own buffs, as the ghost shows them (above the tower: the panel
    // owns the bottom of the screen and no ✓ / ✕ pair sits over a placed tower)
    const bs = sel.buffs;
    if (bs && bs.length > 0) {
      this.drawSourceLinks(x, y, bs);
      const a = this.selAnchor;
      a.x = x;
      a.y = y;
      this.drawIcons(bs, a);
    }
  }

  /** G8 F6: true for a `support` tower type that gains an aura on some path (cached). */
  private isSupportAura(world: World, type: string): boolean {
    let v = this.supportAura.get(type);
    if (v === undefined) {
      const c = world.content.towers.get(type);
      v = !!c && c.def.category === 'support' && c.loadouts.some((l) => hasAura(l));
      this.supportAura.set(type, v);
    }
    return v;
  }

  /** G8 F6: faint dashed outlines on the towers within `r` of (x, y) (`skipId` = itself). */
  private drawInRange(world: World, x: number, y: number, r: number, skipId: number): void {
    const n = collectInRange(world.towerList(), x, y, r, skipId, this.near);
    if (n === 0) return;
    const c = BUFF_VIZ.inRange;
    const g = this.glows;
    for (let i = 0; i < n; i++) {
      const p = this.near[i]!;
      this.arcX = p.x;
      this.arcY = p.y;
      this.arcR = ART_R + c.pad;
      if (this.low) {
        g.lineStyle(c.width, c.color, c.alpha);
        g.strokeCircle(p.x, p.y, this.arcR);
        continue;
      }
      g.lineStyle(c.width + c.shadowExtra, c.shadow, c.shadowAlpha);
      forEachArcDash(this.arcR, c.dash, c.gap, this.arc);
      g.lineStyle(c.width, c.color, c.alpha);
      forEachArcDash(this.arcR, c.dash, c.gap, this.arc);
    }
    this.last.inRange = n;
  }

  private arcX = 0;
  private arcY = 0;
  private arcR = 0;
  /** One arc dash of `drawInRange` (bound once: no closure per tower). */
  private readonly arc = (a0: number, a1: number): void => {
    this.glows.beginPath();
    this.glows.arc(this.arcX, this.arcY, this.arcR, a0, a1);
    this.glows.strokePath();
  };

  /** One dash (bound once: no closure per line). */
  private readonly seg = (ax: number, ay: number, bx: number, by: number): void => {
    this.links.lineBetween(ax, ay, bx, by);
  };

  private link(x0: number, y0: number, x1: number, y1: number, color: number): void {
    const l = BUFF_VIZ.links;
    if (this.last.links >= l.max) return;
    this.last.links++;
    const g = this.links;
    if (this.low) {
      g.lineStyle(l.width, color, l.alpha);
      forEachLineDash(x0, y0, x1, y1, 1e9, 0, l.endPad, l.endPad, this.seg);
      return;
    }
    g.lineStyle(l.width + l.shadowExtra, l.shadow, l.shadowAlpha);
    forEachLineDash(x0, y0, x1, y1, l.dash, l.gap, l.endPad, l.endPad, this.seg);
    g.lineStyle(l.width, color, l.alpha);
    forEachLineDash(x0, y0, x1, y1, l.dash, l.gap, l.endPad, l.endPad, this.seg);
    // a small dot where the line meets the far tower
    g.fillStyle(color, Math.min(1, l.alpha + 0.3));
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len > l.endPad * 2) g.fillCircle(x1 - (dx / len) * l.endPad, y1 - (dy / len) * l.endPad, 4);
  }

  /** Outline glow around a tower. `source` = a buff source (thinner, it is not the subject). */
  private glow(x: number, y: number, color: number, source: boolean): void {
    const c = BUFF_VIZ.glow;
    const r = ART_R + c.pad;
    const g = this.glows;
    if (!this.low) {
      g.lineStyle(c.outerWidth, color, source ? c.outerAlpha * 0.6 : c.outerAlpha);
      g.strokeCircle(x, y, r + 2);
    }
    g.lineStyle(
      source ? c.innerWidth - 1 : c.innerWidth,
      color,
      source ? c.innerAlpha * 0.8 : c.innerAlpha,
    );
    g.strokeCircle(x, y, r);
    this.last.glows++;
  }

  private drawHighlight(world: World): void {
    const id = highlightedSource();
    const g = this.hi;
    if (id === null) {
      if (this.last.highlight !== null) g.clear();
      this.last.highlight = null;
      return;
    }
    const t = world.getTower(id);
    if (!t) {
      if (this.last.highlight !== null) g.clear();
      this.last.highlight = null;
      return;
    }
    // steady highlight with Reduce motion: draw once
    if (this.reduce && this.last.highlight === id) return;
    this.last.highlight = id;
    const c = BUFF_VIZ.highlight;
    const k = pulse01(this.clock, c.rate, this.reduce);
    const color = accentForDef(t.state.type) ?? FALLBACK_ACCENT;
    g.clear();
    g.lineStyle(c.width + 6, color, 0.25 * (c.alphaMin + (c.alphaMax - c.alphaMin) * k));
    g.strokeCircle(t.state.x, t.state.y, ART_R + c.pad + c.swing * k + 3);
    g.lineStyle(c.width, color, c.alphaMin + (c.alphaMax - c.alphaMin) * k);
    g.strokeCircle(t.state.x, t.state.y, ART_R + c.pad + c.swing * k);
  }

  destroy(): void {
    this.links.destroy();
    this.glows.destroy();
    this.hi.destroy();
    this.plate.destroy();
    for (const i of this.icons) i.destroy();
    this.extra.destroy();
  }
}
