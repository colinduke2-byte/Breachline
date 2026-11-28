import type Phaser from 'phaser';
import { CREDITS, creditsLines } from '@data/tutorial';
import { setTutorialDone } from '../ui/tutorial/store';
import { C, FONT, FS_BIG, FS_BODY, T } from '../ui/hud/theme';
import { makeButton, roundedBox, textStyle } from '../ui/hud/widgets';
import { titleStyle } from './MenuBackdrop';

/**
 * The credits panel (P4-10), opened from the Menu. Returns the container; `onClose` runs when
 * Close is pressed. Also holds "Replay tutorial" (the Settings panel belongs to another card, see
 * docs/requests.md): it clears the `tutorialDone` flag.
 */
export function openCreditsPanel(
  scene: Phaser.Scene,
  onClose: () => void,
): Phaser.GameObjects.Container {
  const c = scene.add.container(0, 0).setDepth(1400);
  const dim = scene.add.rectangle(800, 450, 1600, 900, 0x05070d, 0.75).setInteractive();
  const g = scene.add.graphics();
  roundedBox(g, 400, 110, 800, 680, C.panelFill, 24, C.cyan);
  c.add([dim, g]);
  c.add(scene.add.text(800, 170, CREDITS.title, titleStyle(48)).setOrigin(0.5));
  c.add(
    scene.add
      .text(800, 400, creditsLines().join('\n'), {
        fontFamily: FONT,
        fontSize: `${FS_BODY + 2}px`,
        color: T.white,
        align: 'center',
        lineSpacing: 10,
        wordWrap: { width: 720 },
      })
      .setOrigin(0.5),
  );
  const note = scene.add.text(800, 610, '', textStyle(FS_BODY, T.green)).setOrigin(0.5);
  c.add(note);
  c.add(
    makeButton(scene, {
      x: 800 - 330,
      y: 664,
      w: 320,
      h: 72,
      label: CREDITS.replayLabel,
      fontSize: FS_BODY + 2,
      fill: C.orange,
      shade: C.orangeDark,
      onClick: () => {
        setTutorialDone(false);
        note.setText(CREDITS.replayDone);
      },
    }),
  );
  c.add(
    makeButton(scene, {
      x: 800 + 10,
      y: 664,
      w: 320,
      h: 72,
      label: 'Close',
      fontSize: FS_BIG,
      fill: C.green,
      shade: C.greenDark,
      onClick: onClose,
    }),
  );
  return c;
}
