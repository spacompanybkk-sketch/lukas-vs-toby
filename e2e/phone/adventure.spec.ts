import { mkdirSync } from 'node:fs';
import { expect, test } from '../fixtures';
import type { Page } from '../fixtures';
import { auditFit } from './fit';
import type { AuditOptions } from './fit';
import {
  PRO_MAX, SE, closePhone, expectFullBleed, newPhonePage, openGame, press, settle,
} from './helpers';
import type { PhoneSize } from './helpers';

// Mobile Task 14 (spec §6.4, §6.5): the Adventure's own screens on a phone. The Map (both sides,
// a new player's world 1 with the padlock on the way on, a locked island, worlds 1 and 5 with
// every level won, the finale's trophy), the Marketplace (both tabs and a buy), the Almanac (the
// turntable, a unit's stats and levels, both rows) and both endings, replayed from the trophy.
// Each passes the fit audit (stones, the trophy, the Marketplace's "+" and the Almanac's tiles at
// 64; everything else at the 44 floor) and the full-bleed check, at rest, at 667x375, at 844x390
// and at 932x430 with the notch insets. Runs on the phone projects only (playwright.config.ts).

/** An iPhone 12–15 in landscape: its notch insets (t0/r47/b21/l47). */
const MID: PhoneSize = { name: '844x390 notch', width: 844, height: 390, insets: { t: 0, r: 47, b: 21, l: 47 } };
const SIZES = [SE, MID, PRO_MAX];

const SHOTS = process.env.LVT_SHOTS;
async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS === undefined) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png`, scale: 'css' });
}

/**
 * The Map as it shows: its stones, the finale's trophy and a locked island's padlock are the kid
 * rule's (spec §6.4); the world arrows, the tabs and back are held to the floor, as Back is.
 */
async function mapFits(page: Page, name: string, swipe = false): Promise<void> {
  const primary: string[] = [];
  for (const sel of ['[data-stone]', '[data-action="trophy"]', '[data-action="island-locked"]']) {
    if (await page.locator(sel).count() > 0) primary.push(sel);
  }
  await fits(page, { primary }, name, swipe);
  // Stones crowd on a small island: a finger on the middle of a stone's number lands on that stone.
  const missed = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-stone], [data-action="trophy"]')].flatMap((el) => {
    const r = (el.querySelector('.stone__badge') ?? el).getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return hit?.closest('[data-stone], [data-action="trophy"]') === el ? [] : [el.dataset.stone ?? 'trophy'];
  }));
  expect(missed, 'stones whose middle is under another').toEqual([]);
}

/** Lukas on the fake cloud, on Home; `won` = every level of both sides won (2 stars), or a new player. */
async function lukasHome(page: Page, won: boolean, coins = 0): Promise<void> {
  await openGame(page);
  await page.evaluate(async ([all, money]) => {
    const lvt = window.__lvt as any;
    const r = await lvt.players.create('Lukas', 'peashooter', '123', 'p01');
    if (typeof r !== 'object') throw new Error(`create: ${r}`);
    const defs = lvt.levels as { id: string; teaches: { id: string }[] | null }[];
    const of = (l: string) => Object.fromEntries(defs.filter((d) => d.id.startsWith(l)).map((d) => [d.id, 2]));
    lvt.players.update((s: any) => ({
      ...s,
      coins: money,
      ...(all ? {
        plants: { stars: of('p'), unlocked: ['potatoMine', 'kernelPult', 'mangoPult', 'avocadoBunker', 'torchwood', 'cherryBomber', 'pumpkinSquash'] },
        zombies: { stars: of('z'), unlocked: ['desertZombie', 'skeletonArcher', 'hotTopic', 'cowboyZombie', 'necromancer', 'tridentZombie', 'brainRot'] },
        teached: defs.flatMap((d) => (d.teaches ?? []).map((t) => t.id)),
      } : {}),
    }));
    lvt.go({ name: 'home' });
  }, [won, coins] as const);
  await expect(page.locator('[data-screen="home"]')).toBeVisible();
}

/** The audit and the full-bleed check of the screen as it rests (its picture first, with LVT_SHOTS). */
async function fits(page: Page, options: AuditOptions, name: string, swipe = false): Promise<void> {
  await settle(page);
  await shot(page, name);
  await auditFit(page, options);
  await expectFullBleed(page, { swipe });
}

/** Home → Play → Adventure → a side, by taps; once the 3D map has placed every stone of the island. */
async function toMap(page: Page, side: 'plants' | 'zombies'): Promise<void> {
  await press(page.locator('[data-home="play"]'));
  await press(page.locator('[data-play="adventure"]'));
  await press(page.locator(`[data-screen="side"] [data-side="${side}"]`));
  await mapReady(page);
}

/** The map is open on the stage and every stone (and the trophy, if any) is placed over its 3D twin. */
async function mapReady(page: Page): Promise<void> {
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window.__lvt as any).map?.isOpen)).toBe(true);
  if (await page.locator('[data-screen="map"][data-locked]').count() > 0) return;
  await expect.poll(() => page.locator('[data-stone][data-placed]').count()).toBe(8);
  if (await page.locator('[data-action="trophy"]').count() > 0) await expect(page.locator('[data-action="trophy"][data-placed]')).toHaveCount(1);
}

/** A world arrow by a tap; waits for the island it leads to. */
async function stepWorld(page: Page, dir: 'prev' | 'next', to: number): Promise<void> {
  await press(page.locator(`[data-action="world-${dir}"]`));
  await expect(page.locator('[data-screen="map"]')).toHaveAttribute('data-world', String(to));
  await mapReady(page);
}

for (const size of SIZES) {
  test(`${size.name}: a new player's Map (both sides, world 1, the padlock on the way on, a locked island) fits`, async ({ browser }) => {
    test.setTimeout(120_000);
    const phone = await newPhonePage(browser, test.info(), size);
    const { page } = phone;
    await lukasHome(page, false);
    for (const side of ['plants', 'zombies'] as const) {
      if (side === 'plants') await toMap(page, side);
      else {
        await press(page.locator('[data-screen="map"] [data-tab="zombies"]'));
        await expect(page.locator('[data-screen="map"]')).toHaveAttribute('data-side', 'zombies');
        await mapReady(page);
      }
      await expect(page.locator('[data-screen="map"]')).toHaveAttribute('data-world', '1');
      await expect(page.locator('[data-action="world-next"][data-locked]')).toBeVisible();
      await mapFits(page, `${size.width}-map-new-${side}-w1`, side === 'plants');
      // World 2 is locked: one big padlock, a tap is refused, the arrow back is there.
      await stepWorld(page, 'next', 2);
      await expect(page.locator('[data-action="island-locked"]')).toBeVisible();
      await mapFits(page, `${size.width}-map-new-${side}-w2-locked`);
      await stepWorld(page, 'prev', 1);
    }
    await closePhone(phone);
  });

  test(`${size.name}: every level won: worlds 1 and 5 of both sides and the finale's trophy fit`, async ({ browser }) => {
    test.setTimeout(150_000);
    const phone = await newPhonePage(browser, test.info(), size);
    const { page } = phone;
    await lukasHome(page, true);
    for (const side of ['plants', 'zombies'] as const) {
      if (side === 'plants') await toMap(page, side);
      else {
        await press(page.locator('[data-screen="map"] [data-tab="zombies"]'));
        await expect(page.locator('[data-screen="map"]')).toHaveAttribute('data-side', 'zombies');
        await mapReady(page);
      }
      // A finished campaign opens on world 5, with the trophy.
      await expect(page.locator('[data-screen="map"]')).toHaveAttribute('data-world', '5');
      await expect(page.locator(`[data-action="trophy"][data-trophy="${side}"]`)).toBeVisible();
      await mapFits(page, `${size.width}-map-won-${side}-w5`);
      for (let w = 4; w >= 1; w--) await stepWorld(page, 'prev', w);
      await mapFits(page, `${size.width}-map-won-${side}-w1`);
      for (let w = 2; w <= 5; w++) await stepWorld(page, 'next', w);
    }
    await closePhone(phone);
  });

  test(`${size.name}: both endings, replayed from the trophy by taps, fit and are not cut off`, async ({ browser }) => {
    test.setTimeout(150_000);
    const phone = await newPhonePage(browser, test.info(), size);
    const { page } = phone;
    await lukasHome(page, true);
    for (const side of ['plants', 'zombies'] as const) {
      if (side === 'plants') await toMap(page, side);
      else {
        await press(page.locator('[data-screen="map"] [data-tab="zombies"]'));
        await mapReady(page);
      }
      await press(page.locator(`[data-action="trophy"][data-trophy="${side}"]`));
      const ending = page.locator(`[data-ending="${side}"].ending`);
      await expect(ending).toBeVisible();
      // The portrait has dropped (or risen) into place; HOME is the kid rule's.
      await expect(page.locator(side === 'plants' ? '.ending.is-frame' : '.ending.is-flag')).toHaveCount(1, { timeout: 15_000 });
      await fits(page, { primary: ['[data-action="ending-home"]'] }, `${size.width}-ending-${side}`);
      // The portrait is whole on the screen.
      const portrait = page.locator(side === 'plants' ? '.ending__frame' : '.ending__flag');
      const box = (await portrait.boundingBox())!;
      expect(box.y, 'portrait top').toBeGreaterThanOrEqual(0);
      expect(box.y + box.height, 'portrait bottom').toBeLessThanOrEqual(size.height);
      await press(page.locator('[data-action="ending-home"]'));
      await expect(ending).toHaveCount(0);
      await mapReady(page);
    }
    await closePhone(phone);
  });

  test(`${size.name}: the Marketplace (both tabs, a buy) fits; the "+" is the kid rule's`, async ({ browser }) => {
    test.setTimeout(90_000);
    const phone = await newPhonePage(browser, test.info(), size);
    const { page } = phone;
    await lukasHome(page, false, 1000);
    await press(page.locator('[data-home="marketplace"]'));
    await expect(page.locator('[data-screen="marketplace"]')).toHaveAttribute('data-side', 'plants');
    await expect(page.locator('[data-card]')).toHaveCount(10);
    const market: AuditOptions = { primary: ['[data-buy]'] };
    await fits(page, market, `${size.width}-market-plants`, true);
    await press(page.locator('[data-buy="peashooter"]'));
    await expect(page.locator('[data-card="peashooter"] [data-pip].is-on')).toHaveCount(1);
    await expect(page.locator('[data-coins]')).toHaveAttribute('data-coins', '900');
    await fits(page, market, `${size.width}-market-bought`);
    await press(page.locator('[data-tab="zombies"]'));
    await expect(page.locator('[data-screen="marketplace"]')).toHaveAttribute('data-side', 'zombies');
    await fits(page, market, `${size.width}-market-zombies`);
    // A card at the top level: a gold frame and a coin where "+" was.
    await page.evaluate(() => (window.__lvt as any).players.update((v: any) => ({ ...v, upgrades: { ...v.upgrades, brainEater: 10 } })));
    await expect(page.locator('[data-card="brainEater"][data-max]')).toBeVisible();
    await fits(page, market, `${size.width}-market-max`);
    await closePhone(phone);
  });

  test(`${size.name}: the Almanac (the turntable, a unit's stats and levels, both rows) fits; tiles are the kid rule's`, async ({ browser }) => {
    test.setTimeout(90_000);
    const phone = await newPhonePage(browser, test.info(), size);
    const { page } = phone;
    await lukasHome(page, false);
    await press(page.locator('[data-home="almanac"]'));
    await expect.poll(() => page.evaluate(() => (window.__lvt as any).almanac?.isOpen)).toBe(true);
    // Eleven zombie tiles in a row: 64 where they fit across (844, 932), giving way at 667 (Ruling 2).
    const almanac: AuditOptions = size.width >= 844 ? { primary: ['[data-unit]'] } : { min: { '[data-unit]': 52 } };
    await fits(page, almanac, `${size.width}-almanac-peashooter`, true);
    for (const [unit, level] of [['cowboyZombie', 4], ['pumpkinSquash', 1], ['boneMinion', 1]] as const) {
      await press(page.locator(`[data-unit="${unit}"]`));
      if (level > 1) await press(page.locator(`[data-level="${level}"]`));
      await expect(page.locator('[data-screen="almanac"]')).toHaveAttribute('data-shown', unit);
      await fits(page, almanac, `${size.width}-almanac-${unit}`);
    }
    await closePhone(phone);
  });
}
