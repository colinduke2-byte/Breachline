import { expect, test, type Page } from '@playwright/test';

/**
 * P5-56: live tower XP. A profile with Pulse Turret XP just under its T3 gate starts a Standard
 * match; the T3 button shows the XP still missing, round pops push the type over the gate DURING
 * the match, the "<Tower>: <Upgrade> unlocked!" toast shows and the T3 button is no longer
 * XP-locked. (The low starting XP is the "low threshold override": no dev flag needed.)
 *
 * Run: `PW_CHANNEL=chrome PW_PORT=5356 npx playwright test tests/e2e/p5-56-live-xp.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape`. `PW_SHOTS_DIR=/tmp/x` writes
 * screenshots of the panel there (not into docs/screens).
 */

const PULSE = 'pulse-turret';
const MISSING = 2; // XP below the T3 gate at match start (~10 pops at 0.2 XP per pop: round 1)
const SPOT = { x: 300, y: 265 };

/**
 * Seeds a level-10 profile whose Pulse XP is `xp` for every later navigation: an init script puts
 * it on the localStorage mirror (`breachline.kv.profile`) dated far in the future, so the meta
 * service prefers it over whatever IndexedDB holds (no write race with a running page).
 */
async function seedProfile(page: Page, xp: number): Promise<void> {
  await page.addInitScript(
    (towerXp) => {
      const profile = {
        version: 1,
        updatedAt: 4_102_444_800_000, // 2100: newer than anything a boot writes
        xp: 100000,
        level: 10,
        shards: 0,
        towerXp,
        unlocks: [],
        research: [],
        medals: {},
        supportDrops: {},
        settings: {},
        stats: {},
      };
      localStorage.setItem('breachline.kv.profile', JSON.stringify(profile));
    },
    { [PULSE]: xp },
  );
}

interface XpState {
  ready: boolean;
  liveXp: number;
  gate: number;
  lockReason: string | null | undefined;
  lockDetail: string | undefined;
  bar: { xp: number; nextGate: number | null } | undefined;
  toasts: string[];
  round: number;
  phase: string;
}

const xpState = (page: Page): Promise<XpState> =>
  page.evaluate((type) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const h = (window as any).__breachlineTest;
    if (!h?.world) return { ready: false } as XpState;
    const w = h.world;
    const vm = h.port.getViewModel();
    const def = w.content.towers.get(type).def;
    const next = vm.selected?.paths[0].next;
    return {
      ready: true,
      liveXp: w.towerXp(type),
      gate: def.paths[0].tiers[2].xpRequired,
      lockReason: next?.lockReason,
      lockDetail: next?.lockDetail,
      bar: vm.selected?.towerXp,
      toasts: vm.toasts.map((t: { text: string }) => t.text),
      round: w.state.round,
      phase: w.state.phase,
    };
  }, PULSE);

test('live tower XP unlocks T3 mid-match: toast, then the button is no longer locked', async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const shots = process.env.PW_SHOTS_DIR;
  const tag = info.project.name;

  // the gate comes from the data: read it from a first load, then seed just below it
  await page.goto('/?scene=game&mode=standard&map=dustfall-mine&difficulty=medium&seed=1');
  await expect.poll(async () => (await xpState(page)).ready, { timeout: 60_000 }).toBe(true);
  const gate = (await xpState(page)).gate;
  await seedProfile(page, gate - MISSING);
  await page.goto('/?scene=game&mode=standard&map=dustfall-mine&difficulty=medium&seed=1');
  await expect.poll(async () => (await xpState(page)).ready, { timeout: 60_000 }).toBe(true);
  await expect.poll(async () => (await xpState(page)).liveXp).toBe(gate - MISSING);

  // Pulse to T2 (start cash covers it), selected: T3 shows the XP still missing
  await page.evaluate(
    ({ type, spot }) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const h = (window as any).__breachlineTest;
      h.port.beginPlacement(type);
      h.port.setGhost(spot.x, spot.y);
      h.port.confirmPlacement();
    },
    { type: PULSE, spot: SPOT },
  );
  const towers = (): Promise<number> =>
    page.evaluate(() => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (window as any).__breachlineTest.world.towerList().length as number;
    });
  await expect.poll(towers).toBe(1);
  for (let i = 0; i < 2; i++) {
    await page.evaluate(() => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const h = (window as any).__breachlineTest;
      const id = h.world.towerList()[0].state.id;
      h.port.upgrade(id, 0);
    });
    await page.waitForTimeout(150);
  }
  await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const h = (window as any).__breachlineTest;
    h.port.selectTower(h.world.towerList()[0].state.id);
  });
  await expect.poll(async () => (await xpState(page)).lockReason).toBe('needsXp');
  const before = await xpState(page);
  expect(before.lockDetail).toBe(`Needs ${MISSING} more XP`);
  expect(before.bar).toMatchObject({ xp: gate - MISSING, nextGate: gate });
  if (shots) await page.screenshot({ path: `${shots}/p5-56-locked-${tag}.png` });

  // play: auto-start + fast-forward until the type crosses the gate
  await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const h = (window as any).__breachlineTest;
    h.port.setAutoStart(true);
    h.port.startOrFastForward(); // start round 1
  });
  await expect.poll(async () => (await xpState(page)).phase).toBe('round');
  for (let i = 0; i < 2; i++) {
    // 1x → 2x → 3x
    await page.evaluate(() => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).__breachlineTest.port.startOrFastForward();
    });
    await page.waitForTimeout(100);
  }
  const unlockedToast = async (): Promise<boolean> =>
    (await xpState(page)).toasts.some((t) => /^Pulse Turret: .+ unlocked!$/.test(t));
  try {
    await expect.poll(unlockedToast, { timeout: 150_000, intervals: [250] }).toBe(true);
  } catch (e) {
    throw new Error(`no unlock toast; state ${JSON.stringify(await xpState(page))}`, { cause: e });
  }
  const after = await xpState(page);
  expect(after.liveXp).toBeGreaterThanOrEqual(gate);
  expect(after.phase).not.toBe('lost');
  await expect.poll(async () => (await xpState(page)).lockReason).toBeNull();
  if (shots) await page.screenshot({ path: `${shots}/p5-56-unlocked-${tag}.png` });
  expect(errors).toEqual([]);
});
