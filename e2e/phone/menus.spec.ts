import { expect, test } from '../fixtures';
import type { Page } from '../fixtures';
import { forceResult, waitLive } from '../helpers';
import { auditFit } from './fit';
import {
  PRO_MAX, SE, closePhone, expectFullBleed, newIphonePage, newPhonePage, openGame, openPhoneTitle, press, settle,
} from './helpers';
import type { PhoneSize } from './helpers';

// Mobile Task 12 (spec §6.4, §6.5): the menus on a phone. Title, Settings, Home, the Play menu,
// the Quick Battle side pick, the Adventure and Free Play side pictures, the level cards (open,
// boss, clock, conveyor, locked), the Free Play result and a level result's ▶ next, and the
// iPhone install guide with the Title's way back to it. Each passes the fit audit with its primary
// buttons held to 64 px, and the full-bleed check, at 667x375, at 844x390 and at 932x430 with the
// notch insets. Every screen is audited at rest: once its pop and slide-in animations are over.
// Runs on the phone projects only (playwright.config.ts).

/** An iPhone 12–15 in landscape: its notch insets (t0/r47/b21/l47). */
const MID: PhoneSize = { name: '844x390 notch', width: 844, height: 390, insets: { t: 0, r: 47, b: 21, l: 47 } };
const SIZES = [SE, MID, PRO_MAX];

/** The Title's primary (spec §6.4: PLAY is the kid rule's). */
const TITLE_PRIMARY = ['[data-screen="title"] [data-action="play"]'];
/** Home: the huge Play and the three picture tiles. */
const HOME_PRIMARY = ['[data-home="play"]', '[data-home="marketplace"]', '[data-home="almanac"]', '[data-home="leaderboard"]'];

/**
 * Lukas on the fake cloud, on Home. With `stars`, every level of both sides is open (2 stars each)
 * and every lesson learnt; without, a new player (only the first level of each side open).
 */
async function lukasHome(page: Page, stars: boolean): Promise<void> {
  await openGame(page);
  await page.evaluate(async (withStars) => {
    const lvt = window.__lvt as any;
    const r = await lvt.players.create('Lukas', 'peashooter', '123', 'p01');
    if (typeof r !== 'object') throw new Error(`create: ${r}`);
    if (withStars) {
      const all = lvt.levels as { id: string; teaches: { id: string }[] | null }[];
      const of = (l: string) => Object.fromEntries(all.filter((d) => d.id.startsWith(l)).map((d) => [d.id, 2]));
      lvt.players.update((s: any) => ({
        ...s,
        plants: { stars: of('p'), unlocked: ['potatoMine', 'kernelPult', 'mangoPult', 'avocadoBunker', 'torchwood', 'cherryBomber'] },
        zombies: { stars: of('z'), unlocked: ['desertZombie', 'skeletonArcher', 'hotTopic', 'cowboyZombie', 'necromancer', 'tridentZombie'] },
        teached: all.flatMap((d) => (d.teaches ?? []).map((t) => t.id)),
      }));
    }
    lvt.go({ name: 'home' });
  }, stars);
  await expect(page.locator('[data-screen="home"]')).toBeVisible();
}

/** The audit and the full-bleed check of the screen as it rests. */
async function fits(page: Page, primary: string[], swipe = false, apart: [string, string][] = []): Promise<void> {
  await settle(page);
  await auditFit(page, { primary, apart });
  await expectFullBleed(page, { swipe });
}

/**
 * The Map is Task 14's, so a level's stone is reached by its own click: the side's map, then the
 * world of `id` (arrows back), then the stone. Returns once the level card is open.
 */
async function openCard(page: Page, id: string): Promise<void> {
  const map = page.locator('[data-screen="map"]');
  await expect(map).toBeVisible();
  for (let i = 0; i < 4 && await map.getAttribute('data-world') !== id[1]; i++) {
    await page.locator('[data-action="world-prev"]').first().dispatchEvent('click');
  }
  await expect(map).toHaveAttribute('data-world', id[1]!);
  await page.locator(`[data-stone="${id}"]`).first().dispatchEvent('click');
  await expect(page.locator(`[data-screen="level-card"][data-level="${id}"]`)).toBeVisible();
}

/** The level card's close button sits inside the card's corner on a phone: clear of the head row (Task 12 review M3). */
const CLOSE_APART: [string, string][] = [['[data-action="close-card"]', '.lcard__head']];

async function closeCard(page: Page): Promise<void> {
  await press(page.locator('[data-action="close-card"]'));
  await expect(page.locator('[data-screen="level-card"]')).toHaveCount(0);
}

for (const size of SIZES) {
  test(`${size.name}: the Title and Settings fit; PLAY is a big button`, async ({ browser }) => {
    const phone = await newPhonePage(browser, test.info(), size);
    const { page } = phone;
    await openPhoneTitle(page);
    await fits(page, TITLE_PRIMARY, true);
    // Not on an Android phone: its first tap goes full screen by itself.
    await expect(page.locator('[data-action="full-screen"]')).toHaveCount(0);
    await press(page.locator('[data-screen="title"] [data-action="settings"]'));
    await expect(page.locator('[data-screen="settings"]')).toBeVisible();
    await fits(page, []);
    await press(page.locator('[data-action="close-settings"]'));
    await expect(page.locator('[data-screen="settings"]')).toHaveCount(0);
    // A guest's Play menu (offline, GuestPlay): three tiles carry a padlock badge on their corner.
    await page.evaluate(() => (window.__lvt as any).go({ name: 'play' }));
    await expect(page.locator('[data-screen="play"] [data-player-lock]')).toHaveCount(3);
    await fits(page, ['[data-play]']);
    await closePhone(phone);
  });

  test(`${size.name}: Home, the Play menu, the side pick and the side pictures fit, by taps`, async ({ browser }) => {
    test.setTimeout(90_000);
    const phone = await newPhonePage(browser, test.info(), size);
    const { page } = phone;
    await lukasHome(page, false);
    await fits(page, HOME_PRIMARY, true);

    await press(page.locator('[data-home="play"]'));
    await expect(page.locator('[data-screen="play"]')).toBeVisible();
    await fits(page, ['[data-play]']);

    // Quick Battle: the two boys, the three difficulties and START.
    await press(page.locator('[data-play="quick"]'));
    await expect(page.locator('[data-screen="sidepick"]')).toBeVisible();
    await fits(page, ['[data-screen="sidepick"] [data-side]', '[data-action="start"]']);
    await press(page.locator('[data-screen="sidepick"] [data-side="zombies"]'));
    await expect(page.locator('[data-screen="sidepick"] [data-side="zombies"]')).toHaveAttribute('aria-pressed', 'true');
    await fits(page, ['[data-screen="sidepick"] [data-side]', '[data-action="start"]']);
    await press(page.locator('[data-screen="sidepick"] [data-action="back"]'));

    for (const mode of ['adventure', 'free'] as const) {
      if (await page.locator('[data-screen="play"]').count() === 0) {
        await expect(page.locator('[data-screen="home"]').or(page.locator('[data-screen="title"]'))).toBeVisible();
        if (await page.locator('[data-screen="home"]').count() > 0) await press(page.locator('[data-home="play"]'));
      }
      await press(page.locator(`[data-play="${mode}"]`));
      await expect(page.locator(`[data-screen="side"][data-mode="${mode}"]`)).toBeVisible();
      await fits(page, ['[data-screen="side"] [data-side]']);
      await press(page.locator('[data-screen="side"] [data-action="back"]'));
      await expect(page.locator('[data-screen="play"]')).toBeVisible();
    }
    await closePhone(phone);
  });

  test(`${size.name}: the level cards (open, boss, clock, conveyor, locked) fit; level PLAY and ▶ next are big`, async ({ browser }) => {
    test.setTimeout(120_000);
    let phone = await newPhonePage(browser, test.info(), size);
    let { page } = phone;
    await lukasHome(page, true);
    await press(page.locator('[data-home="play"]'));
    await press(page.locator('[data-play="adventure"]'));
    await press(page.locator('[data-screen="side"] [data-side="plants"]'));
    // p1-1 teaches (the glove's replay button shows), p1-8 has the boss, p1-5 the conveyor.
    for (const id of ['p1-1', 'p1-8', 'p1-5']) {
      await openCard(page, id);
      await fits(page, ['[data-action="start-level"]'], false, CLOSE_APART);
      await closeCard(page);
    }
    await page.locator('[data-screen="map"] [data-action="back"]').dispatchEvent('click');
    await press(page.locator('[data-play="adventure"]'));
    await press(page.locator('[data-screen="side"] [data-side="zombies"]'));
    await openCard(page, 'z1-3'); // a clock level
    await fits(page, ['[data-action="start-level"]'], false, CLOSE_APART);
    await closeCard(page);
    await closePhone(phone);

    // A new player: the third stone is closed, its card points the way to the first.
    phone = await newPhonePage(browser, test.info(), size);
    ({ page } = phone);
    await lukasHome(page, false);
    await press(page.locator('[data-home="play"]'));
    await press(page.locator('[data-play="adventure"]'));
    await press(page.locator('[data-screen="side"] [data-side="plants"]'));
    await openCard(page, 'p1-3');
    await expect(page.locator('[data-screen="level-card"][data-locked]')).toBeVisible();
    await fits(page, ['[data-action="go-next"]'], false, [['[data-action="close-card"]', '.lcard__locked']]);
    await closeCard(page);
    await closePhone(phone);
  });

  test(`${size.name}: a level won (▶ next) and the Free Play result fit`, async ({ browser }) => {
    test.setTimeout(120_000);
    let phone = await newPhonePage(browser, test.info(), size);
    let { page } = phone;
    await lukasHome(page, true);
    await press(page.locator('[data-home="play"]'));
    await press(page.locator('[data-play="adventure"]'));
    await press(page.locator('[data-screen="side"] [data-side="plants"]'));
    await openCard(page, 'p1-4');
    await press(page.locator('[data-action="start-level"]'));
    await waitLive(page);
    await page.evaluate(() => (window.__lvt as any).fastForward(300));
    await forceResult(page, 'zombies');
    await expect(page.locator('[data-level-result] [data-action="next-level"]')).toBeVisible({ timeout: 30_000 });
    // The stars, the coins and the next card have all come in.
    await page.waitForTimeout(5_500);
    await fits(page, ['[data-level-result] [data-action="next-level"]', '[data-level-result] [data-action="replay"]', '[data-level-result] [data-action="map"]']);
    await closePhone(phone);

    phone = await newPhonePage(browser, test.info(), size);
    ({ page } = phone);
    await lukasHome(page, false);
    await press(page.locator('[data-home="play"]'));
    await press(page.locator('[data-play="free"]'));
    await press(page.locator('[data-screen="side"] [data-side="plants"]'));
    await waitLive(page);
    await page.evaluate(() => (window.__lvt as any).fastForward(30 * 20));
    await forceResult(page, 'plants');
    const result = page.locator('[data-free-result="plants"]');
    await expect(result).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(1_500);
    await fits(page, ['[data-free-result] [data-action="play-again"]', '[data-free-result] [data-action="menu"]']);
    await closePhone(phone);
  });
}

// The iPhone install guide (spec §5.3), in Chromium with an iPhone's UA and touch and no element
// full screen (as iPhone Safari): ▶ is big and nothing scrolls; after ▶ the Title has a big
// picture-only full-screen button that opens the guide again.
for (const size of SIZES) {
  test(`${size.name} iPhone tab: the install guide fits, ▶ plays, and the Title's full-screen button opens it again`, async ({ browser }) => {
    const phone = await newIphonePage(browser, test.info(), size);
    const { page } = phone;
    await openGame(page);
    const guide = page.locator('[data-screen="install"]');
    await expect(guide).toBeVisible();
    await fits(page, ['[data-action="play-here"]'], true);
    await expect(page.locator('[data-install-step]')).toHaveCount(3);
    await press(page.locator('[data-action="play-here"]'));
    await expect(page.locator('[data-screen="title"]')).toBeVisible();
    await fits(page, [...TITLE_PRIMARY, '[data-action="full-screen"]']);
    expect(await page.locator('[data-action="full-screen"]').textContent()).toBe('');
    await press(page.locator('[data-action="full-screen"]'));
    await expect(guide).toBeVisible();
    await press(page.locator('[data-action="play-here"]'));
    await expect(page.locator('[data-screen="title"]')).toBeVisible();
    // No element full screen on an iPhone: the taps asked for nothing.
    expect(await page.evaluate(() => document.fullscreenElement)).toBeNull();
    await closePhone(phone);
  });
}
