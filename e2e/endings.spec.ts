import { expect, test } from './fixtures';
import type { Locator } from '@playwright/test';
import type { Page } from './fixtures';
import { forceResult, glContexts, logIn, openTitle, waitLive } from './helpers';

// Step 5, Task 9 (the campaign endings): each side's ending, played through the real game on the fake cloud.
//   - the finale's first win plays the ending before the result (Lukas's after p5-8, Toby's after z5-8); HOME
//     goes on to the result; the result has no next-level button; the map stays on world 5 with the trophy;
//   - a reload in the middle of the ending keeps the win: the trophy is on the map after it;
//   - the trophy replays the ending on a tap, and HOME returns to the map;
//   - a second win of the finale does not replay it;
//   - an ending cannot freeze: a tap before 4 s does nothing, HOME works at once, a tap after 4 s goes on (the
//     scene's own clock is handed in, so no test waits on real seconds for it), and a real wait of 4 s does too.
// (A guest has Quick Battle only, so no guest ever reaches an Adventure ending; the players here are the
// signed-in ones on the fake cloud, as every e2e run is.) Every address carries `cloud=fake`.
//
// Screenshots, only when asked (iPad project): LVT_W5_SHOTS=<folder> npx playwright test e2e/endings.spec.ts
// --project ipad (each ending a few seconds apart, and the trophy on its island).

test.describe.configure({ mode: 'serial' });

const dir = process.env.LVT_W5_SHOTS;

async function press(target: Locator): Promise<void> {
  if (test.info().project.name === 'ipad') await target.tap();
  else await target.click();
}

async function snap(page: Page, name: string): Promise<void> {
  if (dir === undefined || test.info().project.name !== 'ipad') return;
  await page.screenshot({ path: `${dir}/${name}.png` });
}

interface Setup { side: 'plants' | 'zombies'; letter: 'p' | 'z'; finale: string; loser: 'plants' | 'zombies'; arena: string; unlocked: string[] }

const SETUPS: Setup[] = [
  {
    side: 'plants', letter: 'p', finale: 'p5-8', loser: 'zombies', arena: 'citadel',
    unlocked: ['potatoMine', 'kernelPult', 'mangoPult', 'avocadoBunker', 'torchwood', 'cherryBomber', 'pumpkinSquash'],
  },
  {
    side: 'zombies', letter: 'z', finale: 'z5-8', loser: 'plants', arena: 'backyard',
    unlocked: ['desertZombie', 'skeletonArcher', 'hotTopic', 'cowboyZombie', 'necromancer', 'tridentZombie', 'brainRot'],
  },
];

/** A player who has won worlds 1..4 and p5-1..7 (or z5-1..7): only the finale is left, with no stars on it. */
async function ready(page: Page, s: Setup): Promise<void> {
  await page.evaluate(([side, letter, unlocked]) => {
    const lvt = window.__lvt as any;
    const ids = (lvt.levels as { teaches: { id: string }[] | null }[]).flatMap((d) => (d.teaches ?? []).map((t) => t.id));
    const stars: Record<string, number> = {};
    for (let w = 1; w <= 5; w++) for (let n = 1; n <= (w === 5 ? 7 : 8); n++) stars[`${letter}${w}-${n}`] = 2;
    lvt.players.update((p: any) => ({ ...p, teached: ids, [side as string]: { ...p[side as string], stars, unlocked } }));
  }, [s.side, s.letter, s.unlocked] as const);
}

async function toMap(page: Page, s: Setup): Promise<void> {
  await press(page.locator('[data-home="play"]'));
  await press(page.locator('[data-play="adventure"]'));
  await press(page.locator(`[data-side="${s.side}"]`));
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window.__lvt as any).map?.isOpen)).toBe(true);
  await expect(page.locator('[data-screen="map"]')).toHaveAttribute('data-world', '5');
  await expect.poll(() => page.locator('[data-stone][data-placed]').count()).toBe(8);
}

/** The finale from the map by taps, played to a win by fast-forward and a fallen enemy base. */
async function winFinale(page: Page, s: Setup): Promise<void> {
  await press(page.locator(`[data-stone="${s.finale}"]`));
  await expect(page.locator(`[data-screen="level-card"][data-level="${s.finale}"]`)).toBeVisible();
  await press(page.locator('[data-action="start-level"]'));
  await waitLive(page);
  await page.evaluate(() => (window.__lvt as any).fastForward(20));
  await forceResult(page, s.loser);
}

const stars = (page: Page, s: Setup): Promise<number> => page.evaluate(
  ([side, id]) => ((window.__lvt as any).players.player.value[side as string].stars[id as string] ?? 0) as number, [s.side, s.finale] as const);

for (const s of SETUPS) {
  test(`${s.side}: the finale's first win plays the ending, HOME goes on to a result with no next level, the map keeps world 5 and shows the trophy`, async ({ page }) => {
    test.setTimeout(240_000);
    await openTitle(page);
    await logIn(page);
    await ready(page, s);
    await toMap(page, s);
    await expect(page.locator('[data-action="trophy"]')).toHaveCount(0);
    expect(await stars(page, s)).toBe(0);
    await winFinale(page, s);
    // The ending covers the screen; the result waits behind it, hidden.
    const ending = page.locator(`[data-ending="${s.side}"].ending`);
    await expect(ending).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-action="ending-home"]')).toBeVisible();
    const box = await page.locator('[data-action="ending-home"]').boundingBox();
    expect(box!.width, 'HOME is at least 64 px').toBeGreaterThanOrEqual(64);
    expect(box!.height).toBeGreaterThanOrEqual(64);
    await expect(page.locator(`[data-screen="result"][data-level-result="${s.finale}"]`)).toBeHidden();
    await snap(page, `${s.side}-ending-start`);
    await page.waitForTimeout(3500);
    await snap(page, `${s.side}-ending-mid`);
    expect(await stars(page, s), 'the win is saved while the ending plays').toBeGreaterThan(0);
    // HOME goes on, at any moment.
    await press(page.locator('[data-action="ending-home"]'));
    await expect(ending).toHaveCount(0);
    const result = page.locator(`[data-level-result="${s.finale}"]`);
    await expect(result).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-action="next-level"]')).toHaveCount(0);
    await press(page.locator('[data-screen="result"] [data-action="map"]'));
    await expect(page.locator('[data-screen="map"]')).toHaveAttribute('data-world', '5');
    await expect(page.locator('[data-action="world-next"]')).toHaveCount(0);
    await expect(page.locator(`[data-action="trophy"][data-trophy="${s.side}"]`)).toBeVisible();
    await expect(page.locator('[data-stone][data-state="done"]')).toHaveCount(8);
    await snap(page, `${s.side}-trophy-on-map`);
    expect(await glContexts(page)).toBe(1);
  });

  test(`${s.side}: a reload in the middle of the ending keeps the win (the trophy is on the map); the trophy replays the ending; HOME returns to the map; a second win does not replay it`, async ({ page }) => {
    test.setTimeout(300_000);
    await openTitle(page);
    await logIn(page);
    await ready(page, s);
    await toMap(page, s);
    await winFinale(page, s);
    await expect(page.locator(`[data-ending="${s.side}"].ending`)).toBeVisible({ timeout: 30_000 });
    // The page is torn down mid-scene (the save is on the device and the fake cloud by then).
    await page.evaluate(() => (window.__lvt as any).players.flush());
    await page.reload();
    await page.evaluate(() => window.__lvt.ready);
    await logIn(page);
    expect(await stars(page, s)).toBeGreaterThan(0);
    await expect(page.locator('[data-ending]')).toHaveCount(0);
    await toMap(page, s);
    const trophy = page.locator(`[data-action="trophy"][data-trophy="${s.side}"]`);
    await expect(trophy).toBeVisible();
    // The trophy replays the ending (the map steps off the stage), and HOME is back on the map.
    await press(trophy);
    const ending = page.locator(`[data-ending="${s.side}"].ending`);
    await expect(ending).toBeVisible();
    await page.waitForTimeout(1500);
    await snap(page, `${s.side}-ending-replay`);
    await press(page.locator('[data-action="ending-home"]'));
    await expect(ending).toHaveCount(0);
    await expect(page.locator('[data-screen="map"]')).toHaveAttribute('data-world', '5');
    await expect.poll(() => page.evaluate(() => (window.__lvt as any).map?.isOpen)).toBe(true);
    await expect(trophy).toBeVisible();
    // A tap after 4 s goes on too (real seconds), and the map is back.
    await press(trophy);
    await expect(ending).toBeVisible();
    await expect(page.locator('[data-action="ending-home"].is-ready, .ending.is-ready')).toHaveCount(1, { timeout: 10_000 });
    await ending.click({ position: { x: 20, y: 20 } });
    await expect(ending).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => (window.__lvt as any).map?.isOpen)).toBe(true);
    // A second win of the finale: no ending, the result straight away.
    await winFinale(page, s);
    await expect(page.locator(`[data-level-result="${s.finale}"]`)).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-ending]')).toHaveCount(0);
    await expect(page.locator('[data-action="next-level"]')).toHaveCount(0);
    await press(page.locator('[data-screen="result"] [data-action="map"]'));
    await expect(page.locator('[data-screen="map"]')).toHaveAttribute('data-world', '5');
    expect(await glContexts(page)).toBe(1);
  });

  test(`${s.side}: an ending cannot freeze (a tap before 4 s does nothing, HOME works at once, a tap after 4 s goes on)`, async ({ page }) => {
    test.setTimeout(120_000);
    await openTitle(page);
    await logIn(page);
    const side = s.side;
    // A clock the test owns, so "4 s" is exact.
    const run = (onTap: string): Promise<{ doneBefore: boolean; doneAfter: boolean; stillThere: boolean }> => page.evaluate(([who, how]) => {
      const lvt = window.__lvt as any;
      let t = 1000;
      let done = 0;
      const handle = lvt.playEnding(who, { onDone: () => { done += 1; }, clock: () => t });
      const root = document.querySelector('.ending') as HTMLElement;
      const home = document.querySelector('[data-action="ending-home"]') as HTMLElement;
      let doneBefore = false;
      if (how === 'early-tap') {
        t += 3900;
        root.click();
        doneBefore = done > 0;
        t += 200;
        root.click();
      } else if (how === 'home') {
        home.click();
        doneBefore = done > 0;
      }
      const out = { doneBefore, doneAfter: done === 1, stillThere: document.querySelector('.ending') !== null };
      handle.dispose();
      return out;
    }, [side, onTap] as const);
    const early = await run('early-tap');
    expect(early.doneBefore, 'a tap at 3.9 s does nothing').toBe(false);
    expect(early.doneAfter, 'a tap at 4.1 s goes on, once').toBe(true);
    const home = await run('home');
    expect(home.doneBefore, 'HOME goes on at once').toBe(true);
    expect(home.doneAfter).toBe(true);
    await expect(page.locator('.ending')).toHaveCount(0);
  });
}
