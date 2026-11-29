import type Phaser from 'phaser';
import { C, FS_BIG, FS_BODY, T } from '../ui/hud/theme';
import { makeButton, makeIcon, roundedBox, textStyle } from '../ui/hud/widgets';
import type { GameContentInput } from '@data/schemas';
import type { ModeRecords } from '@meta/modeRecords';
import { dailyCardModel, type DailyCardModel } from './dailyModel';

/** The UI layer's one clock read for the daily: today's (UTC) card. The sim never reads the date. */
export const currentDailyModel = (
  content: GameContentInput,
  records: Readonly<ModeRecords>,
): DailyCardModel => dailyCardModel(content, Date.now(), records);

export interface DailyCardOpts {
  /** Top-left of the card, logical px. Same width as a Challenge list row (1380). */
  x: number;
  y: number;
  w?: number;
  h?: number;
  model: DailyCardModel;
  onPlay: (model: DailyCardModel) => void;
}

/**
 * The "Today's challenge" card (P5-41), drawn in the Challenge list's row style so it can sit
 * above or among the rows: icon, title and the day's rules, the local best and the time to the next
 * daily, and a Play button (>= 44 px). Draws into `c`.
 * TODO(P5-53): MapSelect's challengeList calls this (docs/requests.md "Challenge list paging and
 * the daily card"); the clock is read by the caller (`dailyCardModel(content, Date.now(), ...)`).
 */
export function drawDailyCard(
  scene: Phaser.Scene,
  c: Phaser.GameObjects.Container,
  o: DailyCardOpts,
): void {
  const w = o.w ?? 1380;
  const h = o.h ?? 118;
  const g = scene.add.graphics();
  roundedBox(g, o.x, o.y, w, h, C.panelFill, 20);
  c.add(g);
  const icon = makeIcon(scene, 'medal-challenge', 72, false);
  icon.setPosition(o.x + 56, o.y + h / 2);
  c.add(icon);
  c.add(
    scene.add.text(o.x + 120, o.y + 10, o.model.title, textStyle(FS_BIG, T.yellow)).setOrigin(0, 0),
  );
  c.add(
    scene.add
      .text(o.x + 120, o.y + 52, o.model.description, {
        ...textStyle(FS_BODY, T.grey, false),
        wordWrap: { width: 800 },
      })
      .setOrigin(0, 0),
  );
  c.add(
    scene.add
      .text(
        o.x + 120,
        o.y + h - 8,
        `${o.model.best}   |   ${o.model.resets}`,
        textStyle(FS_BODY - 4, T.cyan, false),
      )
      .setOrigin(0, 1),
  );
  c.add(
    makeButton(scene, {
      x: o.x + w - 270,
      y: o.y + (h - 64) / 2,
      w: 240,
      h: 64,
      label: 'Play',
      fontSize: FS_BIG - 4,
      fill: C.orange,
      shade: C.orangeDark,
      onClick: () => o.onPlay(o.model),
    }),
  );
}
