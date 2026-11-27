import Phaser from 'phaser';

/** First scene: will load the atlas manifest (Phase 1). For now it goes straight to Game. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    this.scene.start('Game');
  }
}
