/**
 * Daily reward crate overlay (P5-65). `claimAndShowCrate(scene)` claims today's crate when it is
 * unclaimed (shards and a drop go to the Profile, the streak and the XP boost token to the extras)
 * and shows a short, skippable opening. The UI layer's one clock read happens here (`Date.now()`);
 * the claim itself is pure (src/meta/dailyReward.ts).
 *
 * Cheap on purpose: one container, one 350 ms tween for the lid, no particles. Tap the crate (or
 * Skip) to open it; tap anywhere or Continue to close.
 * TODO(P5-53, docs/requests.md "Daily crate on launch"): Menu calls `claimAndShowCrate(this)` once
 * from `create()`. Until then the Stats screen offers the same crate with a button.
 */
import type Phaser from 'phaser';
import { standardContent } from '@data/standard';
import { unlockAfterClaim } from '@meta/achievements'; // P5-66
import { claimInto, utcDay, type CrateReward } from '@meta/dailyReward';
import { loadExtras, saveExtras } from '@meta/extras';
import { sharedMeta } from '@meta/service';
import { GAME_HEIGHT, GAME_WIDTH } from '../../layout';
import { C, DEPTH, FS_BIG, FS_BODY, T } from '../hud/theme';
import { makeButton, makeIcon, roundedBox, textStyle } from '../hud/widgets';
import { crateHeading, crateLines } from './lines';
import { motionPrefs } from '../transitions'; // P5-58

const CX = GAME_WIDTH / 2;
const CRATE = { y: 400, w: 220, h: 150, lidH: 46, openMs: 350 } as const;

export interface CrateOverlay {
  container: Phaser.GameObjects.Container;
  /** True once the reward text is showing. */
  readonly opened: boolean;
  open(): void;
  close(): void;
}

const dropNameOf = (id: string): string =>
  (standardContent.supportDrops ?? []).find((d) => d.id === id)?.name ?? id;

const dropIconOf = (id: string): string | null =>
  (standardContent.supportDrops ?? []).find((d) => d.id === id)?.iconKey ?? null;

/** Draws the opening for `reward`; `onClose` fires once when the player dismisses it. */
export function showCrateOverlay(
  scene: Phaser.Scene,
  reward: CrateReward,
  onClose: () => void,
): CrateOverlay {
  const c = scene.add.container(0, 0).setDepth(DEPTH.result + 50);
  const dim = scene.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x050810, 0.82).setOrigin(0, 0);
  dim.setInteractive();
  c.add(dim);
  const panel = scene.add.graphics();
  roundedBox(panel, CX - 330, 150, 660, 600, C.panelFill, 28, C.ink, 0.97);
  c.add(panel);
  c.add(
    scene.add.text(CX, 205, crateHeading(reward), textStyle(FS_BIG + 8, T.yellow)).setOrigin(0.5),
  );

  const body = scene.add.graphics();
  roundedBox(body, CX - CRATE.w / 2, CRATE.y, CRATE.w, CRATE.h, C.orange, 16);
  body.fillStyle(C.orangeDark, 1);
  body.fillRect(CX - CRATE.w / 2 + 12, CRATE.y + 60, CRATE.w - 24, 10);
  const lid = scene.add.container(0, 0);
  const lidG = scene.add.graphics();
  roundedBox(
    lidG,
    CX - CRATE.w / 2 - 10,
    CRATE.y - CRATE.lidH + 12,
    CRATE.w + 20,
    CRATE.lidH,
    C.orangeDark,
    14,
  );
  lid.add(lidG);
  c.add([body, lid]);
  const hint = scene.add
    .text(CX, 640, 'Tap the crate to open', textStyle(FS_BODY, T.grey, false))
    .setOrigin(0.5);
  c.add(hint);

  const rewardC = scene.add.container(0, 0).setAlpha(0).setVisible(false);
  c.add(rewardC);
  let y = 320;
  for (const line of crateLines(reward, dropNameOf)) {
    const col = line.tone === 'good' ? T.green : line.tone === 'warn' ? T.orange : T.white;
    rewardC.add(scene.add.text(CX, y, line.text, textStyle(FS_BIG, col)).setOrigin(0.5));
    y += 50;
  }
  if (reward.drop !== null && !reward.dropFull) {
    const key = dropIconOf(reward.drop);
    if (key) rewardC.add(makeIcon(scene, key, 64).setPosition(CX, y + 40));
  }

  let opened = false;
  let closed = false;
  let skipBtn: Phaser.GameObjects.Container | null = null;
  let doneBtn: Phaser.GameObjects.Container | null = null;

  const showReward = (): void => {
    rewardC.setVisible(true);
    scene.tweens.add({ targets: rewardC, alpha: 1, duration: 200 });
    doneBtn?.setVisible(true);
  };
  const overlay: CrateOverlay = {
    container: c,
    get opened() {
      return opened;
    },
    open() {
      if (opened) return;
      opened = true;
      hint.setVisible(false);
      skipBtn?.setVisible(false);
      body.setVisible(false);
      // P5-58: Reduce motion skips the lid animation
      if (motionPrefs().reduce) {
        lid.setVisible(false);
        showReward();
        return;
      }
      scene.tweens.add({
        targets: lid,
        y: -CRATE.lidH,
        alpha: 0,
        duration: CRATE.openMs,
        onComplete: () => {
          lid.setVisible(false);
          showReward();
        },
      });
    },
    close() {
      if (closed) return;
      closed = true;
      c.destroy();
      onClose();
    },
  };
  // a skipped opening shows the reward at once
  const skip = (): void => {
    if (opened) return;
    opened = true;
    hint.setVisible(false);
    skipBtn?.setVisible(false);
    body.setVisible(false);
    lid.setVisible(false);
    rewardC.setAlpha(1).setVisible(true);
    doneBtn?.setVisible(true);
  };
  const crateHit = scene.add.zone(CX, CRATE.y + CRATE.h / 2 - 10, CRATE.w + 40, CRATE.h + 60);
  crateHit.setInteractive({ useHandCursor: true });
  crateHit.on('pointerup', () => overlay.open());
  c.add(crateHit);
  skipBtn = makeButton(scene, {
    x: CX - 110,
    y: 664,
    w: 220,
    h: 64,
    label: 'Skip',
    fontSize: FS_BODY + 2,
    fill: C.grey,
    shade: 0x5b6577,
    onClick: skip,
  });
  doneBtn = makeButton(scene, {
    x: CX - 130,
    y: 664,
    w: 260,
    h: 64,
    label: 'Continue',
    fontSize: FS_BODY + 4,
    fill: C.green,
    shade: C.greenDark,
    onClick: () => overlay.close(),
  }).setVisible(false);
  c.add([skipBtn, doneBtn]);
  return overlay;
}

/**
 * Claims today's crate (if unclaimed) and shows it. Resolves with the reward, or null when there
 * was nothing to claim (already opened today, or the meta store is not ready). `onClose` fires
 * when the player dismisses the overlay.
 */
export async function claimAndShowCrate(
  scene: Phaser.Scene,
  onClose: () => void = () => undefined,
): Promise<CrateReward | null> {
  const meta = await sharedMeta();
  if (!scene.sys.isActive()) return null;
  const now = Date.now(); // the UI layer's clock read; the sim never sees it
  const r = claimInto(meta.profile as Parameters<typeof claimInto>[0], loadExtras(), now);
  if (!r) return null;
  // P5-66: the new streak may unlock Daily Habit (shards paid in the same commit)
  const ach = unlockAfterClaim(r.profile, r.extras, utcDay(now), now);
  meta.commit(ach.profile);
  saveExtras(ach.extras);
  showCrateOverlay(scene, r.reward, onClose);
  return r.reward;
}
