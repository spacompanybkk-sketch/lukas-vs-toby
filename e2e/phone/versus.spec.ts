import { mkdirSync } from 'node:fs';
import { expect, expectClean, test } from '../fixtures';
import type { Page } from '../fixtures';
import {
  FAKEDB_URL, closeVersusPage, commonHashes, fakeReset, logIn, mySide, openVersusPage, placeUnit, recordHashes,
  tilePoint, unitCount, versusProblems, waitLive,
} from '../helpers';
import { auditFit } from './fit';
import type { AuditOptions } from './fit';
import {
  PRO_MAX, SE, closePhone, expectFullBleed, logInByTaps, newPhonePage, press, settle,
} from './helpers';
import type { PhonePage, PhoneSize } from './helpers';

// Mobile Task 14 (spec §6.4, §6.5): Versus on a phone. Every Versus screen passes the fit audit
// (the big buttons at 64, everything else at the 44 floor) and the full-bleed check, at rest, at
// 667x375, at 844x390 and at 932x430 with the notch insets:
// - a two-device match (phone-chromium only, as Versus specs run on one project): Lukas on a
//   phone, Toby on an iPad-sized page, over the stand-in Realtime Database (tools/fake-rtdb-server.ts,
//   started by playwright.config.ts). The empty bench; the iPad's invite comes down on the phone and
//   is refused; then the phone's who-is-here → invite card → waiting → refused → asked again → the match (a plant put down by taps,
//   Toby's pause) → the result → Toby's rematch offer, with equal sim hashes on both pages;
// - the overlays on their own (`?scene=hud-gallery&view=versus`): getting ready, the hourglass,
//   the sleeping face, the white flag, the other's pause and the four notices.

/** An iPhone 12–15 in landscape: its notch insets (t0/r47/b21/l47). */
const MID: PhoneSize = { name: '844x390 notch', width: 844, height: 390, insets: { t: 0, r: 47, b: 21, l: 47 } };
const SIZES = [SE, MID, PRO_MAX];

const SHOTS = process.env.LVT_SHOTS;
async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS === undefined) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png`, scale: 'css' });
}

/** The audit and the full-bleed check of the screen as it rests (its picture first, with LVT_SHOTS). */
async function fits(page: Page, options: AuditOptions, name: string): Promise<void> {
  await settle(page);
  await shot(page, name);
  await auditFit(page, options);
  await expectFullBleed(page, { swipe: false });
}

/** A phone page on the Versus test address (fake cloud, the stand-in database, quick timeouts, bases of `hp`). */
async function versusPhone(browser: Parameters<typeof newPhonePage>[0], size: PhoneSize, hp: number): Promise<PhonePage> {
  const phone = await newPhonePage(browser, test.info(), size);
  await phone.context.addInitScript(() => {
    try { localStorage.setItem('lvt2_settings', JSON.stringify({ music: 0, sfx: 0, muted: true, quality: 'low' })); } catch { /* none */ }
  });
  const { page } = phone;
  await page.goto(`/?debug&cloud=fake&fakedb=${FAKEDB_URL}&vsquick&vstest=${hp}`);
  await expect(page.locator('html')).toHaveAttribute('data-device', 'phone');
  await page.evaluate(() => window.__lvt.ready);
  await page.evaluate(() => window.__lvt.portraits);
  await expect(page.locator('[data-screen="title"]')).toBeVisible();
  return phone;
}

/** A finger on a lawn tile. */
async function tapTile(page: Page, lane: number, col: number): Promise<void> {
  const at = await tilePoint(page, lane, col);
  await page.touchscreen.tap(at.x, at.y);
}

/** The cheapest card in this boy's tray that he can pay for now. */
async function cheapest(page: Page): Promise<string> {
  const cards = await page.locator('[data-hud="tray"] [data-card]:not(.is-disabled):not(.is-recharging)').evaluateAll(
    (els) => els.map((e) => ({ key: (e as HTMLElement).dataset.card as string, price: Number((e.getAttribute('aria-label') ?? '').split(',').pop()) })),
  );
  expect(cards.length, 'a card he can use').toBeGreaterThan(0);
  return cards.sort((a, b) => a.price - b.price)[0]!.key;
}

for (const size of SIZES) {
  test(`${size.name}: a match against an iPad, by taps on the phone: the invite panel, who is here, the invite card, waiting, the other's pause, the result and his rematch offer fit; the hashes agree`, async ({ browser }, info) => {
    test.skip(info.project.name !== 'phone-chromium', 'Versus is proven on one project (phone-chromium)');
    test.setTimeout(240_000);
    await fakeReset();
    const phone = await versusPhone(browser, size, 40);
    const lukas = phone.page;
    const toby = await openVersusPage(browser, { testBaseHp: 40 });
    try {
      await logInByTaps(lukas, '123', 'p01');
      // Nobody else is here yet: the empty bench and the hourglass.
      await press(lukas.locator('[data-home="play"]'));
      await press(lukas.locator('[data-play="versus"]'));
      await expect(lukas.locator('[data-screen="whoishere"]')).toBeVisible();
      await expect(lukas.locator('[data-face]')).toHaveCount(0);
      await fits(lukas, {}, `${size.width}-vs-bench`);
      await press(lukas.locator('[data-screen="whoishere"] [data-action="back"]'));
      await expect(lukas.locator('[data-screen="play"]')).toBeVisible();
      await logIn(toby, '123', 'p02');

      // Toby's invite comes down over the phone's Play menu: a tick and a cross, both big. Lukas says no.
      await toby.locator('[data-home="play"]').click();
      await toby.locator('[data-play="versus"]').click();
      await toby.locator('[data-face="p01"]').click();
      await toby.locator('[data-invite-card] [data-action="send"]').click();
      await expect(lukas.locator('[data-invite-panel] [data-from] [data-face-of="p02"]')).toBeVisible();
      await fits(lukas, { primary: ['[data-invite-panel] [data-action="accept"]', '[data-invite-panel] [data-action="decline"]'] }, `${size.width}-vs-panel`);
      await press(lukas.locator('[data-invite-panel] [data-action="decline"]'));
      await expect(toby.locator('[data-invite-card][data-state="refused"]')).toBeVisible();
      await expect(lukas.locator('[data-invite-panel]')).toHaveCount(0);
      await toby.locator('[data-screen="whoishere"]').waitFor();
      await toby.locator('[data-screen="whoishere"] [data-action="back"]').click();

      // Who is here: Toby's face, big.
      await press(lukas.locator('[data-play="versus"]'));
      await expect(lukas.locator('[data-screen="whoishere"] [data-face="p02"]')).toBeVisible();
      await fits(lukas, { primary: ['[data-face]'] }, `${size.width}-vs-here`);
      // The invite card: the swords (send), the swap and the head start are big; then waiting.
      await press(lukas.locator('[data-face="p02"]'));
      await expect(lukas.locator('[data-invite-card][data-state="draft"]')).toBeVisible();
      const card = ['send', 'swap', 'head-minus', 'head-plus'].map((a) => `[data-invite-card] [data-action="${a}"]`);
      // The close button sits inside the card's corner on a phone, clear of the faces and the swords.
      const closeApart: [string, string][] = [['[data-invite-card] [data-action="close"]', '[data-invite-card] .vs-card__faces']];
      await fits(lukas, { primary: card, apart: [...closeApart, ['[data-invite-card] [data-action="close"]', card[0]!]] }, `${size.width}-vs-card`);
      await press(lukas.locator('[data-invite-card] [data-action="send"]'));
      await expect(lukas.locator('[data-invite-card][data-state="waiting"]')).toBeVisible();
      await fits(lukas, { apart: closeApart }, `${size.width}-vs-waiting`);
      // Toby says no first: the cross stamped over his face. Then the phone asks again.
      await toby.locator('[data-invite-panel] [data-action="decline"]').click();
      await expect(lukas.locator('[data-invite-card][data-state="refused"] [data-stamp]')).toBeVisible();
      await fits(lukas, { apart: closeApart }, `${size.width}-vs-refused`);
      await expect(lukas.locator('[data-invite-card]')).toHaveCount(0, { timeout: 5000 });
      await press(lukas.locator('[data-face="p02"]'));
      await press(lukas.locator('[data-invite-card] [data-action="send"]'));

      // Toby says yes: both in the same battle, Lukas the plants.
      await toby.locator('[data-invite-panel] [data-action="accept"]').click();
      await Promise.all([waitLive(lukas), waitLive(toby)]);
      expect(await mySide(lukas)).toBe('plants');
      await Promise.all([recordHashes(lukas), recordHashes(toby)]);
      // Lukas puts a plant down by taps: the card, then a tile.
      const plant = await cheapest(lukas);
      await press(lukas.locator(`[data-hud="tray"] [data-card="${plant}"]`));
      await tapTile(lukas, 1, 1);
      await placeUnit(toby, await cheapest(toby), 3, 9);
      await expect.poll(async () => Math.min(await unitCount(lukas), await unitCount(toby)), { timeout: 3000, intervals: [50] }).toBeGreaterThanOrEqual(2);
      await auditFit(lukas);
      await shot(lukas, `${size.width}-vs-battle`);

      // Toby pauses: his face and the pause sign on the phone; ▶ is big and plays on for both.
      await toby.locator('[data-hud="pause"]').click();
      await expect(lukas.locator('[data-screen="vs-paused"] [data-pause-sign]')).toBeVisible();
      await fits(lukas, { primary: ['[data-screen="vs-paused"] [data-action="resume"]'] }, `${size.width}-vs-paused`);
      await press(lukas.locator('[data-screen="vs-paused"] [data-action="resume"]'));
      await expect(lukas.locator('[data-screen="vs-paused"]')).toHaveCount(0);

      // Toby's zombies come until the plants' base falls; the winner's face is big on the phone.
      await expect.poll(async () => {
        if (await lukas.locator('[data-versus-result]').count() > 0) return true;
        try { await placeUnit(toby, await cheapest(toby), 2, 9); } catch { /* nothing affordable yet */ }
        return false;
      }, { timeout: 100_000, intervals: [1500] }).toBe(true);
      await expect(toby.locator('[data-versus-result]')).toBeVisible({ timeout: 15_000 });
      const result = ['[data-versus-result] [data-action="rematch"]', '[data-versus-result] [data-action="home"]'];
      await fits(lukas, { primary: result }, `${size.width}-vs-result`);
      // Toby asks for a rematch: a tick on his face on the phone.
      await toby.locator('[data-versus-result] [data-action="rematch"]').click();
      await expect(lukas.locator('[data-versus-result][data-rematch="theirs"] [data-answer="yes"]').first()).toBeVisible();
      await fits(lukas, { primary: result }, `${size.width}-vs-rematch`);

      const agree = await commonHashes(lukas, toby);
      expect(agree.common, 'ticks both pages hashed').toBeGreaterThan(20);
      expect(agree.differing, 'ticks where the hashes differ').toEqual([]);
      expectClean(versusProblems(toby));
    } finally {
      await closeVersusPage(toby);
    }
    await closePhone(phone);
  });

  test(`${size.name}: the Versus overlays on their own (getting ready, waiting, asleep, the white flag, his pause, the notices) fit`, async ({ browser }) => {
    test.setTimeout(120_000);
    const phone = await newPhonePage(browser, test.info(), size);
    const { page } = phone;
    const OVERLAYS: readonly [overlay: string, shown: string, primary: string[]][] = [
      ['ready', '[data-screen="vs-ready"] [data-block]', []],
      ['hourglass', '[data-stall="hourglass"]', []],
      ['face', '[data-stall="face"] [data-zzz]', []],
      ['flag', '[data-stall="flag"] [data-action="flag"]', ['[data-action="flag"]']],
      ['paused', '[data-screen="vs-paused"] [data-pause-sign]', ['[data-action="resume"]']],
      ['update', '[data-notice="update"]', ['[data-notice] [data-action="home"]']],
      ['broken', '[data-notice="broken"]', ['[data-notice] [data-action="home"]']],
      ['shrug', '[data-notice="shrug"]', ['[data-notice] [data-action="home"]']],
      ['gone', '[data-notice="gone"]', ['[data-notice] [data-action="home"]']],
    ];
    for (const side of ['plants', 'zombies'] as const) {
      for (const [overlay, shown, primary] of OVERLAYS) {
        await page.goto(`/?scene=hud-gallery&debug&cloud=fake&view=versus&overlay=${overlay}&side=${side}`);
        await page.waitForFunction(() => (window.__lvt as { hudReady?: Promise<void> }).hudReady?.then(() => true));
        await expect(page.locator(shown).first(), overlay).toBeVisible();
        await fits(page, { primary }, `${size.width}-vs-gallery-${overlay}-${side}`);
        if (['face', 'flag', 'paused'].includes(overlay)) {
          // The face, its Zzz or pause sign, the line and the button sit between the top strip and the card tray.
          const tray = (await page.locator('[data-hud="tray"]').boundingBox())!;
          const strip = (await page.locator('[data-hud="pause"]').boundingBox())!;
          const parts = await page.locator('.vs-stall [data-face-pic], .vs-stall [data-zzz], .vs-stall [data-pause-sign], .vs-stall [data-line], .vs-stall [data-action]').evaluateAll(
            (els) => els.map((e) => { const r = e.getBoundingClientRect(); return { name: e.getAttribute('class') ?? '', top: r.top, bottom: r.bottom }; }),
          );
          for (const part of parts) {
            expect(part.bottom, `${overlay}: ${part.name} stays above the tray`).toBeLessThanOrEqual(tray.y + 1);
            expect(part.top, `${overlay}: ${part.name} stays below the top strip`).toBeGreaterThanOrEqual(strip.y + strip.height - 1);
          }
        }
      }
    }
    await closePhone(phone);
  });
}

// Mobile Task 15 (Task 14 review M2): the Title's "back to the battle" button after the phone is
// reloaded mid-match.
for (const size of SIZES) {
  test(`${size.name}: reloaded mid-match, the phone's way back to the battle (the Title's rejoin button) fits and works by a tap`, async ({ browser }, info) => {
    test.skip(info.project.name !== 'phone-chromium', 'Versus is proven on one project (phone-chromium)');
    test.setTimeout(150_000);
    await fakeReset();
    const phone = await versusPhone(browser, size, 4000);
    const lukas = phone.page;
    const toby = await openVersusPage(browser, { testBaseHp: 4000 });
    try {
      await logInByTaps(lukas, '123', 'p01');
      await logIn(toby, '123', 'p02');
      await toby.locator('[data-home="play"]').click();
      await toby.locator('[data-play="versus"]').click();
      await toby.locator('[data-face="p01"]').click();
      await toby.locator('[data-invite-card] [data-action="send"]').click();
      await press(lukas.locator('[data-invite-panel] [data-action="accept"]'));
      await Promise.all([waitLive(lukas), waitLive(toby)]);
      // The phone is reloaded (the page dropped, the tab woken): the Title, logged out; Lukas logs in again by taps.
      await lukas.reload();
      await lukas.evaluate(() => window.__lvt.ready);
      await expect(lukas.locator('[data-screen="title"]')).toBeVisible();
      await logInByTaps(lukas, '123', 'p01');
      // The button shows on the Title while a player is logged in, and no menu leads back to the
      // Title while logged in (Home's door logs out first): found here, on every device, and
      // reported (task-15-report.md). So the Title is reached by the debug hook; the button itself
      // is then measured and pressed by a finger.
      await lukas.evaluate(() => (window.__lvt as any).go({ name: 'title' }));
      const rejoin = lukas.locator('[data-screen="title"] [data-action="rejoin"]');
      await expect(rejoin).toBeVisible();
      await fits(lukas, { primary: ['[data-action="rejoin"]'], apart: [['[data-action="rejoin"]', '[data-screen="title"] .logo']] }, `${size.width}-vs-rejoin`);
      await press(rejoin);
      await waitLive(lukas);
      expect(await mySide(lukas)).toBe('plants');
      await expect(lukas.locator('[data-hud="tray"]')).toBeVisible();
    } finally {
      await closeVersusPage(toby);
    }
    await closePhone(phone);
  });
}
