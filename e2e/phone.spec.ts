import { expect, test } from './fixtures';
import { openTitle } from './helpers';

// A phone gets the game, marked `<html data-device="phone">`: decided by the device screen, once,
// before any chunk loads (spec Ruling 15 replaced the old notice tests with these).
// Chromium emulation: `screen` sets screen.width/height, hasTouch gives maxTouchPoints.
// A phone also has no fine pointer: Playwright has no switch for `(any-pointer: fine)`, so in
// case the host's mouse still shows through the touch emulation, this answers it as a phone does.

/** Makes `matchMedia('(any-pointer: fine)')` report no fine pointer, as on a phone. */
function noFinePointer(): void {
  const original = window.matchMedia.bind(window);
  window.matchMedia = ((query: string) => {
    const result = original(query);
    if (query.replace(/\s+/g, '') !== '(any-pointer:fine)') return result;
    return {
      matches: false, media: result.media, onchange: null,
      addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    } as MediaQueryList;
  }) as typeof window.matchMedia;
}

for (const [w, h] of [[390, 844], [320, 568], [667, 375]] as const) {
  test(`a ${w}x${h} phone gets the game, marked data-device="phone"`, async ({ browser }, info) => {
    test.skip(info.project.name !== 'desktop', 'one run is enough');
    const context = await browser.newContext({
      viewport: { width: w, height: h }, screen: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(noFinePointer);
    await page.goto('/?debug&cloud=fake');
    await expect(page.locator('html')).toHaveAttribute('data-device', 'phone');
    await page.evaluate(() => window.__lvt.ready);
    await expect(page.locator('canvas')).not.toHaveCount(0);
    await expect(page.locator('[data-screen="title"]')).toHaveCount(1);
    expect(errors).toEqual([]);
    await context.close();
  });
}

test('a desktop window of phone size (screen 1440x900) has no data-device', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'one run is enough');
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, screen: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await page.goto('/?debug&cloud=fake');
  await page.evaluate(() => window.__lvt.ready);
  expect(await page.evaluate(() => document.documentElement.hasAttribute('data-device'))).toBe(false);
  await context.close();
});

test('a small window on a big screen still gets the game', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 700 }); // window only; the screen stays desktop-sized
  await openTitle(page);
  await expect(page.locator('[data-screen="phone"]')).toHaveCount(0);
});

test('the base stylesheet loads with the page, before the game chunk\'s, so the screens\' rules win ties', async ({ page }) => {
  await openTitle(page);
  const order = await page.evaluate(() => {
    const sheets = [...document.styleSheets];
    const has = (sheet: CSSStyleSheet, selector: string): boolean =>
      [...sheet.cssRules].some((rule) => rule instanceof CSSStyleRule && rule.selectorText === selector);
    return {
      base: sheets.findIndex((s) => has(s, '.btn')),
      screens: sheets.findIndex((s) => has(s, '.home__door')),
      baseInHead: sheets.find((s) => has(s, '.btn'))?.ownerNode?.parentNode === document.head,
    };
  });
  expect(order.base).toBeGreaterThanOrEqual(0);
  expect(order.screens).toBeGreaterThan(order.base);
  expect(order.baseInHead).toBe(true);
});
