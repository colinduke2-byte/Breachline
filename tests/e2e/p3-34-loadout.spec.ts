import { expect, test, type Page } from '@playwright/test';
import { shotDir } from './shotDir';
import { profileDiagnostics, seedProfileBeforeBoot } from './helpers-profile';

/**
 * P3-34: Menu -> MapSelect -> Loadout (pick a hero) -> Game shows the hero card; a Challenge
 * starts with its banner and no Cash Crate. Needs hero / challenge content in `standardContent`
 * (P3-30, P3-31 / P3-32): the tests skip themselves while those lists are empty.
 * `PW_SCREENSHOTS=1` writes docs/screens/p3-34-*.png. Run with
 * `PW_CHANNEL=chrome PW_PORT=4301 npx playwright test tests/e2e/p3-34-loadout.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape`.
 */

// Logical (1600x900) button positions: Menu Play (scenes/Menu.ts), MapSelect Start / Challenges
// (scenes/MapSelect.ts), Loadout hero cards (ui/loadout/config.ts).
const PLAY = { x: 800, y: 435 };
const MAP_START = { x: 1355, y: 834 };
const MAP_CHALLENGES = { x: 805, y: 734 };
const CHALLENGE_PLAY = (row: number) => ({ x: 1340, y: 96 + row * 132 + 59 });
const LOADOUT_START = { x: 1260, y: 844 };
const HERO_CARD = (i: number, n: number) => {
  const w = 360;
  const gap = 28;
  const left = (1600 - (n * w + (n - 1) * gap)) / 2;
  return { x: left + i * (w + gap) + w / 2, y: 120 + 165 };
};

async function press(page: Page, touch: boolean, p: { x: number; y: number }): Promise<void> {
  const box = await page.locator('#game canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  const q = { x: box.x + (p.x * box.width) / 1600, y: box.y + (p.y * box.height) / 900 };
  if (touch) await page.touchscreen.tap(q.x, q.y);
  else await page.mouse.click(q.x, q.y);
}

const activeScene = (page: Page) =>
  page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const g = (window as any).__breachline;
    const a = g?.scene.getScenes(true).map((s: { scene: { key: string } }) => s.scene.key) ?? [];
    return a.join(',');
  });

/** G5-D2: whether MapSelect's challenge list is up (false while another scene is active). */
const challengesOpen = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const g = (window as any).__breachline;
    const s = g?.scene.getScene('MapSelect');
    return !!s && s.sys.isActive() && s.challengesOpen === true;
  });

/**
 * G6-E1: a level-10 profile with a Medium win on Dustfall Mine and drops, seeded BEFORE the app
 * boots (helpers-profile.ts). The old seed wrote IndexedDB after boot and reloaded; on WebKit the
 * app's own first-boot write of the default profile could land after it (or the reload fell back
 * to localStorage, which never had the seed), so Challenges stayed locked.
 */
async function seedProfile(page: Page): Promise<void> {
  await seedProfileBeforeBoot(page, {
    xp: 100000,
    level: 10,
    shards: 500,
    medals: { 'dustfall-mine/medium/standard': { wins: 1, bestRound: 60 } },
    supportDrops: {
      'spike-strip': 2,
      'orbital-strike': 2,
      'shield-patch': 2,
      'cash-crate': 2,
    },
  });
  await page.goto('/');
  await page.waitForSelector('#game canvas');
}

/** G6-E1: runs `step`; on failure, rethrows with the profile / scene diagnostics attached. */
async function withDiagnostics(page: Page, what: string, step: () => Promise<void>) {
  try {
    await step();
  } catch (e) {
    const diag = await profileDiagnostics(page);
    const text = JSON.stringify(diag, null, 1);
    await test
      .info()
      .attach(`${what}-diagnostics`, { body: text, contentType: 'application/json' });
    throw new Error(`${what}: ${(e as Error).message.split('\n')[0]}\nDiagnostics: ${text}`, {
      cause: e,
    });
  }
}

async function toLoadout(page: Page, touch: boolean, challengeRow: number | null) {
  await expect.poll(() => activeScene(page), { timeout: 20_000 }).toContain('Menu');
  await press(page, touch, PLAY);
  await expect.poll(() => activeScene(page)).toContain('MapSelect');
  if (challengeRow === null) await press(page, touch, MAP_START);
  else {
    await press(page, touch, MAP_CHALLENGES);
    await page.waitForTimeout(300);
    await press(page, touch, CHALLENGE_PLAY(challengeRow));
  }
  await expect.poll(() => activeScene(page)).toContain('Loadout');
}

const loadoutState = (page: Page) =>
  page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const s = (window as any).__breachline.scene.getScene('Loadout');
    return s.debugState();
  });

async function shot(page: Page, name: string, project: string) {
  if (process.env.PW_SCREENSHOTS)
    await page.screenshot({ path: shotDir(`docs/screens/p3-34-${name}-${project}.png`) });
}

test('loadout: pick a hero, start, the hero card is in the shop', async ({ page }, info) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const touch = info.project.use.hasTouch === true;
  const project = touch ? 'pixel7' : 'desktop';
  await seedProfile(page);
  await toLoadout(page, touch, null);
  const st = await loadoutState(page);
  test.skip(st.heroes.length === 0, 'no heroes in standardContent yet');
  await page.waitForTimeout(300);
  await shot(page, 'loadout', project);
  const idx = Math.max(
    0,
    st.heroes.findIndex((h: { id: string }) => h.id === 'commander-rook'),
  );
  await press(page, touch, HERO_CARD(idx + 1, st.heroes.length + 1));
  const want = st.heroes[idx].id as string;
  await expect.poll(async () => (await loadoutState(page)).pick.hero).toBe(want);
  await press(page, touch, LOADOUT_START);
  await expect.poll(() => activeScene(page)).toContain('Game');
  await expect
    .poll(() =>
      page.evaluate(() => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const h = (window as any).__breachlineTest;
        const vm = h?.port.getViewModel();
        return h
          ? {
              choices: [...h.world.heroChoices],
              card: vm.shop.filter((s: { isHero?: boolean }) => s.isHero).length,
            }
          : null;
      }),
    )
    .toEqual({ choices: [want], card: 1 });
  await page.waitForTimeout(500);
  await shot(page, 'game-hero', project);
  expect(errors).toEqual([]);
});

test('challenge: starts with its banner, no Cash Crate on the loadout', async ({ page }, info) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const touch = info.project.use.hasTouch === true;
  const project = touch ? 'pixel7' : 'desktop';
  await seedProfile(page);
  await expect.poll(() => activeScene(page), { timeout: 20_000 }).toContain('Menu');
  await press(page, touch, PLAY);
  await expect.poll(() => activeScene(page)).toContain('MapSelect');
  // G6-E1: first the LOADED profile must show the unlock (the label drops "(locked)" once the
  // seeded profile has loaded); a failure here is the profile, not the tap.
  await withDiagnostics(page, 'Challenges button never unlocked', () =>
    expect
      .poll(async () => (await profileDiagnostics(page)).mapSelect?.buttonLabel ?? null, {
        timeout: 20_000,
      })
      .toBe('Challenges'),
  );
  // G5-D2: a tap during a scene's first frames can be lost; press until the list is open.
  await withDiagnostics(page, 'Challenges list never opened', () =>
    expect(async () => {
      if (!(await challengesOpen(page))) await press(page, touch, MAP_CHALLENGES);
      expect(await challengesOpen(page)).toBe(true);
    }).toPass({ timeout: 20_000, intervals: [250, 500, 1000] }),
  );
  await page.waitForTimeout(400);
  await shot(page, 'challenges', project);
  const hasList = await activeScene(page);
  expect(hasList).toContain('MapSelect');
  const n = await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (window as any).__breachline.scene.getScene('MapSelect').content.challenges.length;
  });
  test.skip(n === 0, 'no challenges in standardContent yet');
  // G5-D2: retry the row tap while the list is still up (a tap during the list's first frame
  // can land before its buttons are interactive).
  await expect(async () => {
    if ((await activeScene(page)).includes('MapSelect') && (await challengesOpen(page)))
      await press(page, touch, CHALLENGE_PLAY(0));
    expect(await activeScene(page)).toContain('Loadout');
  }).toPass({ timeout: 20_000, intervals: [500, 1000] });
  const st = await loadoutState(page);
  expect(st.config.mode).toBe('challenge');
  expect(st.drops.some((d: { id: string }) => d.id === 'cash-crate')).toBe(false);
  await page.waitForTimeout(300);
  await shot(page, 'loadout-challenge', project);
  await press(page, touch, LOADOUT_START);
  await expect.poll(() => activeScene(page)).toContain('Game');
  await expect
    .poll(() =>
      page.evaluate(() => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const h = (window as any).__breachlineTest;
        return h
          ? { mode: h.world.mode, banner: h.port.getViewModel().challenge?.name ?? null }
          : null;
      }),
    )
    .toMatchObject({ mode: 'challenge', banner: expect.any(String) });
  await page.waitForTimeout(500);
  await shot(page, 'game-challenge', project);
  expect(errors).toEqual([]);
});
