import { expect, test } from '../fixtures';
import type { Page } from '../fixtures';
import { auditFit } from './fit';
import type { AuditOptions } from './fit';
import {
  PRO_MAX, SE, closePhone, expectFullBleed, newPhonePage, openGame, openPhoneTitle, press, settle, tapPin,
} from './helpers';
import type { PhoneSize } from './helpers';

// Mobile Task 13 (spec §6.4, §6.5): the players' screens on a phone. The players' grid (online,
// offline with the guest Play, a busy roster and a full one), the number pad (log in, choosing a
// number, typing it again, the hourglass), a new player (picture, name, number), the grown-ups'
// gate (code, confirm, list, delete, new number, the warning, no connection) and the Leaderboard
// (four tables, offline, a long board). Each passes the fit audit (picture tiles and the guest
// Play at 64, the number keys and the name keyboard at 56, everything else at the 44 floor) and
// the full-bleed check, at rest, at 667x375, at 844x390 and at 932x430 with the notch insets.
// The first run (a new player, then Lukas choosing his number, then a log-in) goes by taps.
// Runs on the phone projects only (playwright.config.ts).

/** An iPhone 12–15 in landscape: its notch insets (t0/r47/b21/l47). */
const MID: PhoneSize = { name: '844x390 notch', width: 844, height: 390, insets: { t: 0, r: 47, b: 21, l: 47 } };
const SIZES = [SE, MID, PRO_MAX];

/** Players' grid: picture tiles and "+" are the kid rule's (spec §6.4). */
const GRID: AuditOptions = { primary: ['[data-player]', '[data-action="new-player"]'] };
/** A number pad: its keys (and delete) give way to 56, never less (spec §6.4). */
const PAD: AuditOptions = { min: { '[data-key]': 56 } };
/** The name keyboard: letters, delete and OK held to the number keys' 56 (Ruling 3). */
const NAME: AuditOptions = { min: { '[data-letter]': 56, '[data-key]': 56, '[data-action="name-ok"]': 56 } };

/** The audit and the full-bleed check of the screen as it rests. */
async function fits(page: Page, options: AuditOptions = {}, swipe = false): Promise<void> {
  await settle(page);
  await auditFit(page, options);
  await expectFullBleed(page, { swipe });
}

/** Players made on the fake cloud as if on another device (logged out after), with `extra` save fields. */
async function makePlayers(page: Page, list: { name: string; picture: string; pin?: string; slot?: string; extra?: Record<string, number> }[]): Promise<void> {
  await page.evaluate(async (all) => {
    const s = (window.__lvt as any).players;
    for (const p of all) {
      const r = await s.create(p.name, p.picture, p.pin ?? '111', p.slot);
      if (typeof r !== 'object') throw new Error(`create ${p.name}: ${r}`);
      if (p.extra) s.update((v: any) => ({ ...v, ...p.extra }));
      await s.flush();
      s.logout();
    }
  }, list);
}

const NAMES = ['Mia', 'Ana', 'Ben', 'Eva', 'Max', 'Ola', 'Tim', 'Zoe', 'Ida', 'Leo', 'Sam', 'Kai', 'Noa', 'Eli', 'Ava', 'Jon',
  'Uma', 'Ivo', 'Lia', 'Rex', 'Ema', 'Dan', 'Pia', 'Rob', 'Nel', 'Oto', 'Vik', 'Yan'];
const PICS = ['hotTopic', 'sunflower', 'brainEater', 'peashooter', 'cowboyZombie', 'kernelPult', 'necromancer', 'torchwood'];
const others = (n: number) => NAMES.slice(0, n).map((name, i) => ({ name, picture: PICS[i % PICS.length]! }));

/** Holds the grown-ups' lock for its two seconds (a finger held down), then the code pad is open. */
async function holdLock(page: Page): Promise<void> {
  await page.locator('[data-action="grownup"]').dispatchEvent('pointerdown', { isPrimary: true, pointerType: 'touch', button: 0 });
  await expect(page.locator('[data-screen="grownup"]')).toBeVisible({ timeout: 5_000 });
}

for (const size of SIZES) {
  test(`${size.name}: first run by taps: a new player (picture, name, number twice), Lukas choosing his number, a log-in; every step fits`, async ({ browser }) => {
    test.setTimeout(120_000);
    const phone = await newPhonePage(browser, test.info(), size);
    const { page } = phone;
    await openPhoneTitle(page);
    await press(page.locator('[data-screen="title"] [data-action="play"]'));
    await expect(page.locator('[data-player="p02"]')).toBeVisible();
    await fits(page, GRID, true);

    // A new player: + → a picture (the twenty, plants then zombies) → a name → a number twice.
    await press(page.locator('[data-action="new-player"]'));
    await expect(page.locator('[data-screen="create"][data-step="picture"]')).toBeVisible();
    await expect(page.locator('[data-pick]')).toHaveCount(20);
    await fits(page, { primary: ['[data-pick]'] });
    await press(page.locator('[data-pick="hotTopic"]'));
    await expect(page.locator('[data-screen="create"][data-step="name"]')).toBeVisible();
    await fits(page, NAME);
    for (const ch of 'MIA') await press(page.locator(`[data-letter="${ch}"]`));
    await expect(page.locator('[data-name-field]')).toHaveText('Mia');
    await fits(page, NAME);
    await press(page.locator('[data-action="name-ok"]'));
    await expect(page.locator('[data-pin-step="1"]')).toBeVisible();
    await fits(page, PAD);
    await tapPin(page, '321');
    await expect(page.locator('[data-pin-step="2"]')).toBeVisible();
    await fits(page, PAD);
    await tapPin(page, '321');
    await expect(page.locator('[data-screen="home"]')).toBeVisible();

    // Out by the door: Mia first, ringed. Lukas chooses his number (twice).
    await press(page.locator('[data-action="logout"]'));
    await expect(page.locator('[data-player]').first()).toHaveAttribute('data-player', 'p03');
    await expect(page.locator('[data-player="p03"]')).toHaveClass(/is-last/);
    await fits(page, GRID);
    await press(page.locator('[data-player="p01"]'));
    await expect(page.locator('[data-pin-step="1"]')).toBeVisible();
    await fits(page, PAD);
    await tapPin(page, '123');
    await expect(page.locator('[data-pin-step="2"]')).toBeVisible();
    await fits(page, PAD);
    await tapPin(page, '123');
    await expect(page.locator('[data-screen="home"]')).toBeVisible();

    // A log-in: Mia's picture, her number once.
    await press(page.locator('[data-action="logout"]'));
    await press(page.locator('[data-player="p03"]'));
    await expect(page.locator('[data-screen="pinpad"]')).toBeVisible();
    await fits(page, PAD, true);
    await tapPin(page, '321');
    await expect(page.locator('[data-screen="home"]')).toBeVisible();
    await expect(page.locator('[data-me]')).toHaveAttribute('data-me', 'p03');
    await closePhone(phone);
  });

  test(`${size.name}: three wrong numbers: the hourglass over the keys fits; a mismatch while choosing starts again`, async ({ browser }) => {
    test.setTimeout(90_000);
    const phone = await newPhonePage(browser, test.info(), size);
    const { page } = phone;
    await openPhoneTitle(page);
    await makePlayers(page, [{ name: 'Lukas', picture: 'peashooter', pin: '123', slot: 'p01' }]);
    await press(page.locator('[data-screen="title"] [data-action="play"]'));
    await press(page.locator('[data-player="p01"]'));
    for (const pin of ['111', '222', '333']) {
      await expect(page.locator('[data-pin-box].is-filled')).toHaveCount(0);
      await tapPin(page, pin);
      await expect(page.locator('[data-pin-boxes]')).toHaveClass(/is-wrong/);
    }
    await expect(page.locator('[data-lock]')).toBeVisible();
    await fits(page, PAD);
    await press(page.locator('[data-action="back"]'));
    await expect(page.locator('[data-player="p01"] [data-locked]')).toBeVisible();
    await fits(page, GRID);

    // Toby chooses 555, then types 556: the boxes shake and choosing starts again.
    await press(page.locator('[data-player="p02"]'));
    await tapPin(page, '555');
    await expect(page.locator('[data-pin-step="2"]')).toBeVisible();
    await tapPin(page, '556');
    await expect(page.locator('[data-pin-step="1"]')).toBeVisible();
    await fits(page, PAD);
    await closePhone(phone);
  });

  test(`${size.name}: the players' grid: a busy roster holds 64, a full one gives way to the floor; offline: the guest Play and the crossed cloud`, async ({ browser }) => {
    test.setTimeout(90_000);
    const phone = await newPhonePage(browser, test.info(), size);
    const { page } = phone;
    await openPhoneTitle(page);
    // Lukas, Toby, 13 more and "+": sixteen tiles, all at the kid rule (Ruling 4).
    await makePlayers(page, others(13));
    await press(page.locator('[data-screen="title"] [data-action="play"]'));
    await expect(page.locator('[data-player]')).toHaveCount(15);
    await fits(page, GRID);
    // Thirty (the cloud's most): no "+", and the tiles give way, never under the 44 floor.
    await press(page.locator('[data-action="back"]'));
    await makePlayers(page, others(28).slice(13));
    await press(page.locator('[data-screen="title"] [data-action="play"]'));
    await expect(page.locator('[data-player]')).toHaveCount(30);
    await expect(page.locator('[data-action="new-player"]')).toHaveCount(0);
    await fits(page);
    await closePhone(phone);

    // A fresh phone with no connection: Lukas and Toby, the crossed cloud and the guest Play.
    const off = await newPhonePage(browser, test.info(), size);
    await openPhoneTitle(off.page);
    await off.page.evaluate(() => {
      (window.__lvt as any).players.configure({
        cloud: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : async () => 'offline') }),
        mode: 'fake',
      });
    });
    await press(off.page.locator('[data-screen="title"] [data-action="play"]'));
    await expect(off.page.locator('[data-offline]')).toBeVisible();
    await fits(off.page, { primary: [...GRID.primary!, '[data-action="guest"]'] });
    // "+" without a connection: the crossed cloud, try again, and the guest Play.
    await press(off.page.locator('[data-action="new-player"]'));
    await expect(off.page.locator('[data-screen="create"][data-step="offline"]')).toBeVisible();
    await fits(off.page, { primary: ['[data-action="retry"]', '[data-action="guest"]'] });
    await closePhone(off);
  });

  test(`${size.name}: the grown-ups' gate: code, confirm, list, delete, the warning, a new number and no connection fit`, async ({ browser }) => {
    test.setTimeout(120_000);
    const phone = await newPhonePage(browser, test.info(), size);
    const { page } = phone;
    await openPhoneTitle(page);
    await makePlayers(page, [
      { name: 'Lukas', picture: 'peashooter', pin: '123', slot: 'p01' },
      { name: 'Toby', picture: 'brainEater', pin: '456', slot: 'p02' },
      { name: 'Mia', picture: 'hotTopic' },
    ]);
    // Mia was made on another device: this phone holds no copy of her save.
    await page.evaluate(() => {
      for (const k of Object.keys(localStorage)) if (k.includes('p03')) localStorage.removeItem(k);
    });
    await press(page.locator('[data-screen="title"] [data-action="play"]'));
    await expect(page.locator('[data-player="p03"]')).toBeVisible();
    await holdLock(page);
    // The first code: six boxes, typed twice; a mismatch asks again (a longer line of words).
    await fits(page, PAD);
    await tapPin(page, '246810');
    await expect(page.locator('[data-pin-step="2"]')).toBeVisible();
    await fits(page, PAD);
    // The padlock stays a picture under the longer words (not a blank stone square).
    expect((await page.locator('.grown__lock svg').boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(40);
    await tapPin(page, '999999');
    await expect(page.locator('[data-pin-step="1"]')).toBeVisible();
    await fits(page, PAD);
    expect((await page.locator('.grown__lock svg').boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(40);
    await tapPin(page, '246810');
    await expect(page.locator('[data-pin-step="2"]')).toBeVisible();
    await tapPin(page, '246810');
    await expect(page.locator('[data-screen="grownup"][data-step="list"]')).toBeVisible();
    await expect(page.locator('[data-row]')).toHaveCount(3);
    await fits(page);

    // Delete Mia? The code again over her picture: back out of it.
    await press(page.locator('[data-row="p03"] [data-action="delete"]'));
    await expect(page.locator('.grown__confirm')).toBeVisible();
    await fits(page, PAD);
    await press(page.locator('[data-action="back"]'));
    // A new number for Mia here: the warning first (no copy of her coins and stars on this phone).
    await press(page.locator('[data-row="p03"] [data-action="new-number"]'));
    await expect(page.locator('[data-screen="grownup"][data-step="warn"]')).toBeVisible();
    await fits(page);
    await press(page.locator('[data-action="warn-go"]'));
    await expect(page.locator('[data-action="warn-go"]')).toHaveAttribute('aria-pressed', 'true');
    await fits(page);
    await press(page.locator('[data-action="warn-back"]'));
    // A new number for Lukas (this phone has his save): choose it, then type it again.
    await press(page.locator('[data-row="p01"] [data-action="new-number"]'));
    await expect(page.locator('[data-pin-step="1"]')).toBeVisible();
    await fits(page, PAD);
    await tapPin(page, '789');
    await expect(page.locator('[data-pin-step="2"]')).toBeVisible();
    await fits(page, PAD);
    await tapPin(page, '789');
    await expect(page.locator('[data-note]')).toBeVisible();
    await fits(page);

    // No connection: the list cannot open.
    await press(page.locator('[data-action="back"]'));
    await page.evaluate(() => {
      (window.__lvt as any).players.configure({
        cloud: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : async () => 'offline') }),
        mode: 'fake',
      });
    });
    await page.evaluate(() => (window.__lvt as any).go({ name: 'grownup' }));
    await tapPin(page, '246810');
    await expect(page.locator('[data-pin-offline]').or(page.locator('[data-screen="grownup"][data-step="offline"]'))).toBeVisible();
    await closePhone(phone);
  });

  test(`${size.name}: the Leaderboard: four tables of five players, offline; a long board scrolls inside its panel only`, async ({ browser }) => {
    test.setTimeout(120_000);
    const phone = await newPhonePage(browser, test.info(), size);
    const { page } = phone;
    await openGame(page);
    await makePlayers(page, [
      { name: 'Mia', picture: 'hotTopic', extra: { computerWins: 4, bestWave: 9, versusWins: 1 } },
      { name: 'Ana', picture: 'sunflower', extra: { computerWins: 2, bestWave: 3 } },
      { name: 'Ben', picture: 'brainEater', extra: { computerWins: 7, versusWins: 3 } },
      { name: 'Toby', picture: 'brainEater', pin: '456', slot: 'p02', extra: { computerWins: 1, bestWave: 12 } },
      { name: 'Lukas', picture: 'peashooter', pin: '123', slot: 'p01', extra: { computerWins: 3, bestWave: 5, versusWins: 2 } },
    ]);
    // Lukas logged in, on Home: the Leaderboard tile.
    await page.evaluate(async () => {
      const s = (window.__lvt as any).players;
      const r = await s.login('p01', '123');
      if (typeof r !== 'object') throw new Error(`login: ${r}`);
      (window.__lvt as any).go({ name: 'home' });
    });
    await press(page.locator('[data-home="leaderboard"]'));
    await expect(page.locator('[data-screen="leaderboard"]')).toBeVisible();
    await expect(page.locator('[data-row]').first()).toBeVisible();
    for (const t of ['stars', 'wave', 'versus', 'computer']) {
      await press(page.locator(`[data-tab="${t}"]`));
      await expect(page.locator('[data-screen="leaderboard"]')).toHaveAttribute('data-table', t);
      await fits(page);
    }
    await expect(page.locator('[data-row]')).toHaveCount(5);

    // Offline: the copy kept here, with the crossed-out cloud.
    await press(page.locator('[data-action="back"]'));
    await page.evaluate(() => {
      (window.__lvt as any).board.configure({ cloud: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : async () => 'offline') }) });
    });
    await press(page.locator('[data-home="leaderboard"]'));
    await expect(page.locator('[data-offline]')).toBeVisible();
    await fits(page);
    await closePhone(phone);

    // A long board (Ruling 5): twenty players (Toby is not on it). The list scrolls inside its panel; the page never
    // does, and Lukas's ringed row is in view.
    const long = await newPhonePage(browser, test.info(), size);
    await openGame(long.page);
    await makePlayers(long.page, [
      ...others(19).map((p, i) => ({ ...p, extra: { computerWins: 20 - i } })),
      { name: 'Lukas', picture: 'peashooter', pin: '123', slot: 'p01', extra: { computerWins: 1 } },
    ]);
    await long.page.evaluate(async () => {
      const r = await (window.__lvt as any).players.login('p01', '123');
      if (typeof r !== 'object') throw new Error(`login: ${r}`);
      (window.__lvt as any).go({ name: 'home' });
    });
    await press(long.page.locator('[data-home="leaderboard"]'));
    await press(long.page.locator('[data-tab="computer"]'));
    await expect(long.page.locator('[data-row]')).toHaveCount(20);
    await settle(long.page);
    await expectFullBleed(long.page);
    await expect(long.page.locator('[data-row][data-me]')).toBeInViewport({ ratio: 1 });
    await closePhone(long);
  });
}
