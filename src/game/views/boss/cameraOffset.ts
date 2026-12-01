/**
 * P7-52: polite camera offsets (the entrance nudge, the death shake). They move the main camera's
 * SCROLL, like Effects' shake, so the HUD (scroll factor 0) stays still; Phaser's built-in
 * `camera.shake` would shake the HUD too.
 *
 * Effects (P7-50) also writes the scroll while its own shake runs. To never fight it, an offset
 * only writes while the scroll still holds exactly what it wrote last (or 0); once someone else
 * moved the camera it yields until `release`. Allocation-free.
 *
 * Example:
 *   const off = new CameraOffset();
 *   off.apply(cam, dx, dy);   // every frame of the effect
 *   off.release(cam);         // when it ends: back to 0 if the camera is still ours
 */
export interface ScrollCamera {
  scrollX: number;
  scrollY: number;
}

export class CameraOffset {
  private x = 0;
  private y = 0;
  private yielded = false;
  private active = false;

  /** True while an effect holds (or held and yielded) the camera, until `release`. */
  get engaged(): boolean {
    return this.active || this.yielded;
  }

  /** Write the offset (dx, dy) if the camera is still ours. Returns false when it yielded. */
  apply(cam: ScrollCamera | undefined, dx: number, dy: number): boolean {
    if (!cam) return false; // 1.3.1: the camera is gone during scene shutdown
    if (this.yielded) return false;
    if (cam.scrollX !== this.x || cam.scrollY !== this.y) {
      if (!this.active && cam.scrollX === 0 && cam.scrollY === 0) {
        // fresh start from a clean camera
      } else {
        this.yielded = true;
        return false;
      }
    }
    cam.scrollX = this.x = dx;
    cam.scrollY = this.y = dy;
    this.active = true;
    return true;
  }

  /** End the effect: reset the scroll to 0 if it is still ours, and forget any yield. */
  release(cam: ScrollCamera | undefined): void {
    if (!cam) return; // 1.3.1: the camera is gone during scene shutdown
    if (this.active && !this.yielded && cam.scrollX === this.x && cam.scrollY === this.y) {
      cam.scrollX = 0;
      cam.scrollY = 0;
    }
    this.x = this.y = 0;
    this.yielded = false;
    this.active = false;
  }
}
