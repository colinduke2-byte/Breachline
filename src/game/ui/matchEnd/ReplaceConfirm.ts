/**
 * P4-11: "Replace your saved match?" confirm. Shared by MapSelect (Sandbox goes straight to the
 * match) and Loadout (Standard / Challenge start). It lives here because that is the nearest
 * directory the save-UX card owns. Text and sizes are pure (`replaceConfirmText`, `REPLACE_CONFIRM` in model.ts), the overlay is Phaser.
 */
import type Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../../layout';
import { C, FS_BIG, FS_BODY, T } from '../hud/theme';
import { REPLACE_CONFIRM, replaceConfirmText } from './model';
import { makeButton, roundedBox, textStyle } from '../hud/widgets';

/** Dim overlay with Replace / Cancel. Returns the container; destroy it to close. */
export function openReplaceConfirm(
  scene: Phaser.Scene,
  label: { mapName: string; round: number },
  onReplace: () => void,
  onCancel: () => void,
): Phaser.GameObjects.Container {
  const R = REPLACE_CONFIRM;
  const c = scene.add.container(0, 0).setDepth(1400);
  const dim = scene.add.rectangle(
    GAME_WIDTH / 2,
    GAME_HEIGHT / 2,
    GAME_WIDTH,
    GAME_HEIGHT,
    0x05070d,
    0.78,
  );
  dim.setInteractive(); // swallows clicks behind
  const x = GAME_WIDTH / 2 - R.panelW / 2;
  const y = GAME_HEIGHT / 2 - R.panelH / 2;
  const g = scene.add.graphics();
  roundedBox(g, x, y, R.panelW, R.panelH, C.panelFill, 24, C.yellow);
  c.add([dim, g]);
  c.add(
    scene.add.text(GAME_WIDTH / 2, y + 62, R.title, textStyle(FS_BIG + 6, T.yellow)).setOrigin(0.5),
  );
  c.add(
    scene.add
      .text(
        GAME_WIDTH / 2,
        y + 128,
        `(${replaceConfirmText(label)})`,
        textStyle(FS_BODY + 2, T.white),
      )
      .setOrigin(0.5),
  );
  const by = y + R.panelH - R.buttonH - 40;
  const gap = 40;
  c.add(
    makeButton(scene, {
      x: GAME_WIDTH / 2 - R.buttonW - gap / 2,
      y: by,
      w: R.buttonW,
      h: R.buttonH,
      label: R.replace,
      fontSize: FS_BIG,
      fill: C.red,
      shade: 0xb23a3a,
      onClick: onReplace,
    }),
  );
  c.add(
    makeButton(scene, {
      x: GAME_WIDTH / 2 + gap / 2,
      y: by,
      w: R.buttonW,
      h: R.buttonH,
      label: R.cancel,
      fontSize: FS_BIG,
      fill: C.green,
      shade: C.greenDark,
      onClick: onCancel,
    }),
  );
  return c;
}
