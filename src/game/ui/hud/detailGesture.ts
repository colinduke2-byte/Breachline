/**
 * G6-D (G6 delta D1): the input state machine of the upgrade DETAIL popover (upgradeDetail.ts),
 * pulled out of `Hud.ts` so it can be unit-tested without Phaser (tests/ui/g6-d-detail-gesture).
 *
 * Gestures on a path card BODY (the buy button sits on top and keeps press = buy, hold = repeat):
 *   - mouse hover peeks: `over` opens an UNPINNED detail; `tick` closes it once the mouse leaves
 *     the card (polled, because a card rebuilt under a still pointer gets no pointerout);
 *   - a press + release on the SAME body (same pointer, same press) pins it, or closes it when it
 *     is already pinned there (`down` / `up`).
 *
 * Touch rules (Colin plays on an iPhone):
 *   - a touch pointer never peeks (`wasTouch`), and neither does a mouse event that arrives within
 *     `ghostMs` of a touch (the compatibility mouse events iOS sends after a tap whose touch events
 *     could not be cancelled);
 *   - `tick` closes an unpinned detail as soon as the active pointer is a touch;
 *   - a release only pins when it ends the press that STARTED on that body. Holding the buy button
 *     to MAXED removes the button, so the finger lifts over the bare body: that release is not a
 *     body press (nothing recorded, or a stale record from an earlier press that ended off the card,
 *     which `release` clears and `downTime` would reject anyway), so it never opens the detail.
 *
 * Pure: no Phaser, no clock of its own (the HUD passes `now` in ms). Every mutator returns true
 * when `open` changed, so the HUD knows to redraw.
 */
import type { PathIndexVM } from '../port';
import { DETAIL_GESTURE } from './qolConfig';

/** The fields of a Phaser pointer the gestures read. */
export interface GesturePointer {
  /** Phaser pointer id (0 = mouse, 1.. = touches). */
  id: number;
  wasTouch: boolean;
  /** Timestamp of this pointer's last press: identifies the press a release belongs to. */
  downTime: number;
  /** Game-space position (logical 1600×900). */
  x: number;
  y: number;
}

export interface DetailOpen {
  towerId: number;
  path: PathIndexVM;
  /** Pinned (tap / click) stays until closed; unpinned (hover peek) follows the mouse. */
  pinned: boolean;
}

export interface CardRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface BodyPress {
  towerId: number;
  path: PathIndexVM;
  pointerId: number;
  downTime: number;
}

export class DetailGesture {
  /** The open detail, or null. Read-only for callers (use the methods to change it). */
  open: DetailOpen | null = null;
  private press: BodyPress | null = null;
  private touchedAt = Number.NEGATIVE_INFINITY;

  constructor(private readonly ghostMs: number = DETAIL_GESTURE.ghostMouseMs) {}

  /** Any pointer press or release anywhere (scene-level listener): remembers touches. */
  notePointer(p: GesturePointer, now: number): void {
    if (p.wasTouch) this.touchedAt = now;
  }

  /** Pointer entered a card body. Mouse only: peeks (unpinned) unless a detail is pinned. */
  over(p: GesturePointer, towerId: number, path: PathIndexVM, now: number): boolean {
    if (p.wasTouch || now - this.touchedAt < this.ghostMs) return false;
    if (this.open?.pinned) return false;
    return this.set({ towerId, path, pinned: false });
  }

  /** Press on a card body (only fires when the body is the top object, i.e. not on the button). */
  down(p: GesturePointer, towerId: number, path: PathIndexVM): void {
    this.press = { towerId, path, pointerId: p.id, downTime: p.downTime };
  }

  /** Release over a card body: toggles the pin when it ends a press made on this same body. */
  up(p: GesturePointer, towerId: number, path: PathIndexVM): boolean {
    const pr = this.press;
    this.press = null;
    if (!pr || pr.towerId !== towerId || pr.path !== path) return false;
    if (pr.pointerId !== p.id || pr.downTime !== p.downTime) return false;
    const o = this.open;
    if (o && o.pinned && o.towerId === towerId && o.path === path) return this.close();
    return this.set({ towerId, path, pinned: true });
  }

  /** Any release anywhere, AFTER the object handlers (Phaser emits the scene event last). */
  release(): void {
    this.press = null;
  }

  /** Per frame: an unpinned detail closes when the active pointer is a touch or left its card. */
  tick(p: GesturePointer, rects: readonly (CardRect | undefined)[]): boolean {
    const o = this.open;
    if (!o || o.pinned) return false;
    const r = rects[o.path];
    const inside = !!r && p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
    if (p.wasTouch || !inside) return this.close();
    return false;
  }

  close(): boolean {
    this.press = null;
    if (!this.open) return false;
    this.open = null;
    return true;
  }

  private set(next: DetailOpen): boolean {
    const o = this.open;
    if (o && o.towerId === next.towerId && o.path === next.path && o.pinned === next.pinned) {
      return false;
    }
    this.open = next;
    return true;
  }
}
