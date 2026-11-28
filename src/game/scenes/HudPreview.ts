import Phaser from 'phaser';
import type { MatchEndSummary } from '../../meta/progression';
import { COLORS, PLAY_AREA } from '../layout';
import { Hud } from '../ui/hud/Hud';
import {
  SAMPLE_SUMMARY_LOSS,
  SAMPLE_SUMMARY_SANDBOX,
  SAMPLE_SUMMARY_WIN,
} from '../../meta/fixtures';
import { createMockUiPort, type MockUiPort } from '../ui/mockPort';

const MATCH_SUMMARIES: Record<string, MatchEndSummary> = {
  win: SAMPLE_SUMMARY_WIN,
  loss: SAMPLE_SUMMARY_LOSS,
  sandbox: SAMPLE_SUMMARY_SANDBOX,
};

/**
 * Dev-only scene (`?scene=hud-preview`): the HUD over an empty play area, driven by the mock port.
 * Query flags: `touch=1` forces the touch flow, `state=tower|upgraded|placing|boss|won|lost|toast`
 * pre-arranges a state (used for the committed screenshots).
 */
export class HudPreviewScene extends Phaser.Scene {
  private port!: MockUiPort;
  private hud!: Hud;
  private ghostGfx!: Phaser.GameObjects.Graphics;
  private towerGfx!: Phaser.GameObjects.Graphics;
  private lastTowerCount = -1;
  private lastSel: number | null = null;

  constructor() {
    super('HudPreview');
  }

  create(): void {
    const params = new URLSearchParams(window.location.search);
    const touch = params.get('touch') === '1' || this.sys.game.device.input.touch;
    this.port = createMockUiPort();

    const g = this.add.graphics();
    g.fillStyle(COLORS.playArea, 1);
    g.fillRect(PLAY_AREA.x, PLAY_AREA.y, PLAY_AREA.w, PLAY_AREA.h);
    g.lineStyle(1, 0x2a3550, 1);
    for (let x = 0; x <= PLAY_AREA.w; x += 80) g.lineBetween(x, 0, x, PLAY_AREA.h);
    for (let y = 0; y <= PLAY_AREA.h; y += 80) g.lineBetween(0, y, PLAY_AREA.w, y);
    this.towerGfx = this.add.graphics().setDepth(10);
    this.ghostGfx = this.add.graphics().setDepth(20);

    this.hud = new Hud(this, this.port, {
      touch,
      ghostAnchor: () => this.port.ghost(),
      onSettings: () => this.port.debugToast('Settings (stub)'),
      // P3-20: `summary=win|loss|sandbox` renders the match-end rewards from the fixtures.
      matchSummary: () => MATCH_SUMMARIES[params.get('summary') ?? ''] ?? null,
    });

    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (p.x < PLAY_AREA.w) this.port.setGhost(p.x, p.y);
    });
    this.input.on(
      'pointerdown',
      (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
        if (p.x >= PLAY_AREA.w || over.length > 0) return;
        const vm = this.port.getViewModel();
        if (vm.result) return;
        if (vm.placing) {
          this.port.setGhost(p.x, p.y);
          if (!touch) this.port.confirmPlacement();
          return;
        }
        const hit = this.port.towers().find((t) => Math.hypot(t.x - p.x, t.y - p.y) < 30);
        this.port.selectTower(hit ? hit.id : null);
      },
    );

    this.applyState(params.get('state'));
    (window as unknown as { __hudPreview?: MockUiPort }).__hudPreview = this.port;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.hud.destroy());
  }

  private applyState(state: string | null): void {
    const p = this.port;
    if (!state) return;
    if (state === 'placing') {
      p.setGhost(560, 380);
      p.beginPlacement('pulse-turret');
      return;
    }
    p.debugGrantCash(900);
    const id = p.debugPlace('pulse-turret', 500, 400);
    p.debugPlace('pulse-turret', 760, 520);
    if (state === 'upgraded') {
      p.debugGrantCash(4000);
      p.debugBuy(id, 0);
      p.debugBuy(id, 0);
      p.debugBuy(id, 1);
    }
    if (state === 'tower' || state === 'upgraded') p.selectTower(id);
    if (state === 'boss') p.debugBoss(true);
    if (state === 'toast') {
      p.debugToast('Not enough cash', 'error');
      p.debugToast('Round 4 cleared');
    }
    if (state === 'won') p.debugResult(true);
    if (state === 'lost') p.debugResult(false);
  }

  override update(_time: number, delta: number): void {
    this.port.update(delta);
    this.hud.update();
    const towers = this.port.towers();
    const vm = this.port.getViewModel();
    const sel = vm.selected?.towerId ?? null;
    if (towers.length !== this.lastTowerCount || sel !== this.lastSel) {
      this.lastTowerCount = towers.length;
      this.lastSel = sel;
      const g = this.towerGfx;
      g.clear();
      for (const t of towers) {
        g.fillStyle(0xf2fbff, 1);
        g.fillCircle(t.x, t.y, 20);
        g.lineStyle(3, 0x0b1020, 1);
        g.strokeCircle(t.x, t.y, 20);
        g.fillStyle(0x4fd6ff, 1);
        g.fillCircle(t.x, t.y, 9);
        if (t.id === sel) {
          g.lineStyle(2, 0xffffff, 0.8);
          g.strokeCircle(t.x, t.y, 160);
        }
      }
    }
    const ghost = this.port.ghost();
    this.ghostGfx.clear();
    if (ghost) {
      const ok = this.port.pendingPlacementValid();
      this.ghostGfx.fillStyle(ok ? 0x4fd6ff : 0xff5d5d, 0.4);
      this.ghostGfx.fillCircle(ghost.x, ghost.y, 20);
      this.ghostGfx.lineStyle(2, ok ? 0xffffff : 0xff5d5d, 0.8);
      this.ghostGfx.strokeCircle(ghost.x, ghost.y, 160);
    }
  }
}
