/**
 * P7-00 post stack: bloom → per-map colour grade → vignette, over the WORLD only (the HUD at
 * depth 1000+ stays crisp and ungraded).
 *
 * How: the main camera renders through a framebuffer (`forceComposite`), a `CaptureFrame` at
 * `RENDER.post.depth` (999, just under the HUD) copies everything drawn so far into a texture,
 * and a full-screen Image of that texture, carrying the Phaser 4 filters, is drawn right on top.
 * The HUD is drawn after it. Screen-space (`scrollFactor 0`), so camera shake still works.
 *
 * - Bloom: threshold + blur, added back (`Phaser.Actions.AddEffectBloom`). The threshold is per
 *   channel (`bloomThresholdFor(mapId)`, G7 F2); non-glow art and map grounds keep every channel
 *   at or below it, so it only catches glow parts, the light pool and bright additive FX; the
 *   outlined cartoon art is not blurred.
 * - Grade: `ColorMatrix` from `gradeMatrix(gradeFor(mapId))` (render/mapStyle.ts).
 * - Vignette: centred on the play area (`RENDER.post.vignette`, per-map strength override).
 *
 * Graphics High = on; Low = off (no capture, no composite, no filter passes). Toggle live with
 * `setEnabled`. Without WebGL (or in unit tests) it is inert.
 *
 *   const post = new PostFx(scene, map.id);
 *   post.setEnabled(!low);
 *   // scene shutdown:
 *   post.destroy();
 */
import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../layout';
import { bloomThresholdFor, gradeFor, gradeMatrix, vignetteFor } from './mapStyle';
import { RENDER } from './renderConfig';

const P = RENDER.post;

export class PostFx {
  private capture: Phaser.GameObjects.CaptureFrame | null = null;
  private image: Phaser.GameObjects.Image | null = null;
  private enabled = false;

  constructor(
    private readonly scene: Phaser.Scene,
    mapId: string,
  ) {
    const renderer = scene.sys.game.renderer as { gl?: unknown } | null;
    if (!renderer?.gl) return; // Canvas renderer / tests: no post stack
    // a fresh key per scene run (the texture belongs to the CaptureFrame)
    const key = P.textureKey;
    if (scene.textures.exists(key)) scene.textures.remove(key);
    this.capture = scene.add.captureFrame(key).setDepth(P.depth).setVisible(false);
    const im = scene.add
      .image(0, 0, key)
      .setOrigin(0)
      .setScrollFactor(0)
      .setDepth(P.depth + 0.5)
      .setVisible(false);
    im.setDisplaySize(GAME_WIDTH, GAME_HEIGHT);
    im.enableFilters();
    const f = im.filters!.internal;
    Phaser.Actions.AddEffectBloom(im, {
      threshold: bloomThresholdFor(mapId, P.bloom.threshold),
      blurRadius: P.bloom.blurRadius,
      blurSteps: P.bloom.blurSteps,
      blurQuality: P.bloom.blurQuality,
      blendAmount: P.bloom.amount,
      useInternal: true,
    });
    const cm = f.addColorMatrix();
    cm.colorMatrix.set(gradeMatrix(gradeFor(mapId)));
    f.addVignette(
      P.vignette.x,
      P.vignette.y,
      P.vignette.radius,
      vignetteFor(mapId, P.vignette.strength),
    );
    this.image = im;
  }

  /** True when the stack exists (WebGL) and is switched on. */
  get active(): boolean {
    return this.enabled && this.image !== null;
  }

  /** High: on; Low: off. Live. */
  setEnabled(on: boolean): void {
    if (!this.capture || !this.image) return;
    if (on === this.enabled) return;
    this.enabled = on;
    this.scene.cameras?.main?.setForceComposite(on);
    this.capture.setVisible(on);
    this.image.setVisible(on);
  }

  destroy(): void {
    // 1.3.1 hotfix: on scene SHUTDOWN Phaser has already torn down the camera manager, so
    // `cameras.main` is undefined here; throwing aborted Game.shutdown and left a blank screen
    // on the way back to the menu (Graphics High only).
    if (this.enabled) this.scene.cameras?.main?.setForceComposite(false);
    this.enabled = false;
    this.image?.destroy();
    this.capture?.destroy();
    this.image = null;
    this.capture = null;
  }
}
