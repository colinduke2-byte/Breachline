import type Phaser from 'phaser';
import { GAME_WIDTH } from '../../layout';
import { C, FS_BIG, FS_BODY, OUTLINE_W, T } from '../hud/theme';
import { makeButton, makeIcon, roundedBox, textStyle } from '../hud/widgets';
import { LOADOUT_UI } from './config';
import type { ChallengeRow } from './model';

export interface ChallengeListOpts {
  mapName: string;
  rows: readonly ChallengeRow[];
  /** True when this challenge has been won on this map (shows the challenge medal). */
  won: (challengeId: string) => boolean;
  onPick: (row: ChallengeRow) => void;
  onClose: () => void;
}

/**
 * The Challenge list shown over map select (P3-34): one row per Challenge with its text, the
 * difficulty it is played on, a medal when won and a Play button. Draws into `c`; a full-screen
 * blocker under it swallows taps meant for the cards behind.
 */
export function drawChallengeList(
  scene: Phaser.Scene,
  c: Phaser.GameObjects.Container,
  o: ChallengeListOpts,
): void {
  const L = LOADOUT_UI.challengeList;
  const blocker = scene.add
    .rectangle(0, 0, GAME_WIDTH, 900, 0x000000, 0.72)
    .setOrigin(0)
    .setInteractive();
  c.add(blocker);
  c.add(
    scene.add
      .text(GAME_WIDTH / 2, 48, `CHALLENGES: ${o.mapName.toUpperCase()}`, textStyle(44, T.white))
      .setOrigin(0.5),
  );
  o.rows.slice(0, L.maxRows).forEach((row, i) => {
    const y = L.y + i * (L.rowH + L.gap);
    const g = scene.add.graphics();
    roundedBox(g, L.x, y, L.w, L.rowH, C.panelFill, 20);
    c.add(g);
    const icon = makeIcon(
      scene,
      row.challenge.iconKey ?? 'medal-challenge',
      72,
      !o.won(row.challenge.id),
    );
    icon.setPosition(L.x + 56, y + L.rowH / 2);
    c.add(icon);
    c.add(
      scene.add
        .text(L.x + 120, y + 14, row.challenge.name, textStyle(FS_BIG, T.white))
        .setOrigin(0, 0),
    );
    c.add(
      scene.add
        .text(L.x + 120, y + 56, row.challenge.description, {
          ...textStyle(FS_BODY, T.grey, false),
          wordWrap: { width: 800 },
        })
        .setOrigin(0, 0),
    );
    c.add(
      scene.add
        .text(
          L.x + L.w - 330,
          y + L.rowH / 2,
          `${row.difficultyName}${o.won(row.challenge.id) ? '  (won)' : ''}`,
          textStyle(FS_BODY, o.won(row.challenge.id) ? T.green : T.cyan),
        )
        .setOrigin(1, 0.5),
    );
    c.add(
      makeButton(scene, {
        x: L.x + L.w - 300 + 30,
        y: y + (L.rowH - 64) / 2,
        w: 240,
        h: 64,
        label: 'Play',
        fontSize: FS_BIG - 4,
        fill: C.orange,
        shade: C.orangeDark,
        onClick: () => o.onPick(row),
      }),
    );
  });
  c.add(
    makeButton(scene, {
      x: L.x,
      y: 806,
      w: 240,
      h: 76,
      label: 'Close',
      fontSize: FS_BIG,
      fill: C.grey,
      shade: 0x5b6577,
      onClick: o.onClose,
    }),
  );
  void OUTLINE_W;
}
