import Phaser from 'phaser';
import { SandboxPanel, createStubSandboxBackend, type SandboxBackend } from '../ui/sandbox';
import type { SimUiPort } from '../ui/simPort';

export interface SandboxSceneData {
  port: SimUiPort;
  /** Defaults to the stub until the sim has sandbox commands (docs/requests.md). */
  backend?: SandboxBackend;
}

/**
 * Overlay scene for Sandbox matches (P2-23), launched in parallel with `Game` (which stops it on
 * shutdown). It hosts the `SandboxPanel`; the match itself is unchanged.
 */
export class SandboxScene extends Phaser.Scene {
  private panel: SandboxPanel | null = null;

  constructor() {
    super('Sandbox');
  }

  create(data: SandboxSceneData): void {
    const { port } = data;
    const backend = data.backend ?? createStubSandboxBackend();
    this.panel = new SandboxPanel(this, {
      backend,
      getInfo: () => {
        const c = port.world.content;
        return {
          units: c.units.map((u) => u.def),
          lanes: c.map.lanes,
          round: port.world.state.round,
        };
      },
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.panel?.destroy();
      this.panel = null;
    });
  }
}
