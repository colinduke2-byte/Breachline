import { expect, test, type Page } from '@playwright/test';

/**
 * P3-01 meta smoke: a fresh profile gates towers by level, a round end autosaves to IndexedDB,
 * and after a reload ("closed tab") the menu's Continue button resumes the match in the build
 * phase of that round. Writes no files. Run with
 * `PW_CHANNEL=chrome npx playwright test tests/e2e/meta.spec.ts --project=desktop-chromium --project=pixel-7-landscape`.
 */

/** Logical centre of the Menu's "Continue match" button (scenes/Menu.ts showMeta). */
const CONTINUE = { x: 800, y: 742 };

async function press(page: Page, touch: boolean, x: number, y: number): Promise<void> {
  const box = await page.locator('#game canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  const p = { x: box.x + (x * box.width) / 1600, y: box.y + (y * box.height) / 900 };
  if (touch) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

async function scenes(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const g = (window as any).__breachline;
    return g ? g.scene.getScenes(true).map((s: { scene: { key: string } }) => s.scene.key) : [];
  });
}

interface State {
  ready: boolean;
  round: number;
  phase: string;
  towers: number;
  map: string;
  difficulty: string;
}

async function state(page: Page): Promise<State> {
  return page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const h = (window as any).__breachlineTest;
    const w = h?.world;
    if (!w) return { ready: false, round: -1, phase: '', towers: 0, map: '', difficulty: '' };
    return {
      ready: true,
      round: w.state.round,
      phase: w.state.phase,
      towers: w.towerList().length,
      map: w.content.map.id,
      difficulty: w.content.difficulty.id,
    };
  });
}

test('fresh profile gates towers; round-end autosave resumes after a reload', async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const touch = info.project.use.hasTouch === true;

  await page.goto('/?map=dustfall-mine&difficulty=easy&touch=0');
  await expect.poll(async () => (await state(page)).ready, { timeout: 20_000 }).toBe(true);

  const gates = await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = (window as any).__breachlineTest.world;
    const at = { x: 1000, y: 265 };
    return {
      missile: w.check({ type: 'placeTower', towerType: 'missile-battery', ...at }),
      pulse: w.check({ type: 'placeTower', towerType: 'pulse-turret', ...at }),
    };
  });
  expect(gates.missile).toMatchObject({ ok: false, reason: 'towerLocked' });
  expect(gates.pulse).toMatchObject({ ok: true });

  await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = (window as any).__breachlineTest.world;
    w.enqueue({ type: 'placeTower', towerType: 'pulse-turret', x: 1000, y: 265 });
    w.enqueue({ type: 'setSpeed', speed: 3 });
    w.enqueue({ type: 'startRound' });
  });
  await expect
    .poll(
      async () => {
        const s = await state(page);
        return `${s.round}:${s.phase}`;
      },
      { timeout: 60_000 },
    )
    .toBe('1:build');
  await page.waitForTimeout(500); // let the IndexedDB write land

  // "Close the tab": reload to the menu, which offers Continue.
  await page.goto('/');
  await expect.poll(() => scenes(page), { timeout: 20_000 }).toContain('Menu');
  await page.waitForTimeout(500);
  if (process.env.META_SHOT) await page.screenshot({ path: process.env.META_SHOT });
  await press(page, touch, CONTINUE.x, CONTINUE.y);
  await expect.poll(() => scenes(page), { timeout: 20_000 }).toContain('Game');
  await expect.poll(async () => (await state(page)).ready, { timeout: 20_000 }).toBe(true);
  expect(await state(page)).toEqual({
    ready: true,
    round: 1,
    phase: 'build',
    towers: 1,
    map: 'dustfall-mine',
    difficulty: 'easy',
  });
  expect(errors).toEqual([]);
});
