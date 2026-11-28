/**
 * FPS / frame-time overlay (toggle with the backtick key, or start visible with `?debug=1`).
 *
 * Measures, per frame, with `performance.now()`:
 * - frame: the interval between frames (what the player feels; 16.7 ms at 60 fps)
 * - cpu: time from Phaser's PRE_STEP to POST_RENDER (our update + Phaser's render submission;
 *   excludes GPU time and browser compositing)
 * - sim: time spent in `world.tick()` calls this frame (reported by the Game scene)
 * - update (P4-02): the Game scene's whole `update()` (sim + views + HUD), pure JS. In headless
 *   Chrome with software GL, `cpu` also absorbs GPU back-pressure; `update` does not.
 * Values are averaged over a rolling window; `stats()` is also exposed to e2e via the test hook.
 */
import Phaser from 'phaser';
import { DEPTHS } from '../config';

const WINDOW = 60;

export interface FrameStats {
  fps: number;
  frameMs: number;
  cpuMs: number;
  simMs: number;
  maxCpuMs: number;
  /** P4-02: Game scene update() time (JS only), average and max over the window. */
  updateMs: number;
  maxUpdateMs: number;
  samples: number;
}

export class FrameOverlay {
  private readonly text: Phaser.GameObjects.Text;
  private readonly frame = new Float64Array(WINDOW);
  private readonly cpu = new Float64Array(WINDOW);
  private readonly sim = new Float64Array(WINDOW);
  private readonly upd = new Float64Array(WINDOW);
  private updateStart = 0;
  private updateThisFrame = 0;
  private n = 0;
  private i = 0;
  private stepStart = 0;
  private lastFrame = 0;
  private simThisFrame = 0;
  private extra = '';
  private readonly onPre = (): void => {
    const t = performance.now();
    if (this.lastFrame > 0) this.frame[this.i] = t - this.lastFrame;
    this.lastFrame = t;
    this.stepStart = t;
  };
  private readonly onPost = (): void => {
    this.cpu[this.i] = performance.now() - this.stepStart;
    this.sim[this.i] = this.simThisFrame;
    this.simThisFrame = 0;
    this.upd[this.i] = this.updateThisFrame;
    this.updateThisFrame = 0;
    this.i = (this.i + 1) % WINDOW;
    if (this.n < WINDOW) this.n++;
  };
  private shownAt = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    visible: boolean,
  ) {
    this.text = scene.add
      .text(8, 8, '', {
        fontFamily: 'ui-monospace, Menlo, monospace',
        fontSize: '20px',
        color: '#7dff9b',
        backgroundColor: '#000000aa',
        padding: { x: 8, y: 6 },
      })
      .setDepth(DEPTHS.debug)
      .setVisible(visible);
    scene.game.events.on(Phaser.Core.Events.PRE_STEP, this.onPre);
    scene.game.events.on(Phaser.Core.Events.POST_RENDER, this.onPost);
  }

  /** P4-02: callers skip building the extra line while hidden (a string per frame). */
  get visible(): boolean {
    return this.text.visible;
  }

  toggle(): void {
    this.text.setVisible(!this.text.visible);
  }

  addSimTime(ms: number): void {
    this.simThisFrame += ms;
  }

  /** P4-02: bracket the scene's update() with these. */
  beginUpdate(): void {
    this.updateStart = performance.now();
  }

  endUpdate(): void {
    this.updateThisFrame += performance.now() - this.updateStart;
  }

  /** Extra line (unit/projectile counts), set by the scene. */
  setExtra(s: string): void {
    this.extra = s;
  }

  stats(): FrameStats {
    let f = 0;
    let c = 0;
    let s = 0;
    let maxC = 0;
    let u = 0;
    let maxU = 0;
    for (let k = 0; k < this.n; k++) {
      u += this.upd[k] as number;
      maxU = Math.max(maxU, this.upd[k] as number);
      f += this.frame[k] as number;
      c += this.cpu[k] as number;
      s += this.sim[k] as number;
      maxC = Math.max(maxC, this.cpu[k] as number);
    }
    const n = Math.max(1, this.n);
    const frameMs = f / n;
    return {
      fps: frameMs > 0 ? 1000 / frameMs : 0,
      frameMs,
      cpuMs: c / n,
      simMs: s / n,
      maxCpuMs: maxC,
      updateMs: u / n,
      maxUpdateMs: maxU,
      samples: this.n,
    };
  }

  update(nowMs: number): void {
    if (!this.text.visible || nowMs - this.shownAt < 250) return;
    this.shownAt = nowMs;
    const s = this.stats();
    this.text.setText(
      `${s.fps.toFixed(0)} fps  frame ${s.frameMs.toFixed(1)} ms\n` +
        `cpu ${s.cpuMs.toFixed(2)} ms (max ${s.maxCpuMs.toFixed(1)})  sim ${s.simMs.toFixed(2)} ms\n` +
        `update ${s.updateMs.toFixed(2)} ms (max ${s.maxUpdateMs.toFixed(1)})\n` +
        this.extra,
    );
  }

  destroy(): void {
    this.scene.game.events.off(Phaser.Core.Events.PRE_STEP, this.onPre);
    this.scene.game.events.off(Phaser.Core.Events.POST_RENDER, this.onPost);
    this.text.destroy();
  }
}
