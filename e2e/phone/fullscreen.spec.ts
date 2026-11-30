import { expect, test } from '../fixtures';
import type { Page } from '../fixtures';
import { forceResult, frames, waitLive } from '../helpers';
import { auditFit } from './fit';
import {
  PRO_MAX, SE, closePhone, expectFullBleed, logInByTaps, mapByTaps, neutralPoint, newPhonePage, openGame,
  openPhoneTitle, ownSize, press,
} from './helpers';
import type { PhoneSize } from './helpers';

// The one requirement (spec §1, §2, §12.1): on a phone the game fills the screen edge to edge, with
// no scroll and no strips, at every size, on every screen visited, after an address-bar resize,
// after a rotation and after entering or leaving full screen. Android Chrome goes full screen on
// the first tap; an iPhone tab shows the install guide instead.
// Runs on the phone projects only (playwright.config.ts): phone-chromium (Pixel 7), and the opt-in
// phone-webkit (iPhone SE, spec Risk 1).

const isWebkit = (): boolean => test.info().project.use.browserName === 'webkit';

/** SE, the notched Pro Max and the project's own size; the own size is skipped where it is SE's. */
const SIZES: { label: string; size: () => PhoneSize }[] = [
  { label: SE.name, size: () => SE },
  { label: PRO_MAX.name, size: () => PRO_MAX },
  { label: 'the project size', size: () => ownSize(test.info()) },
];

function skipRepeat(size: PhoneSize, label: string): void {
  test.skip(label === 'the project size' && size.width === SE.width && size.height === SE.height, 'the project size is SE: tested above');
}

for (const { label, size: sizeOf } of SIZES) {
  test(`${label}: Title, Home and Map fill the screen edge to edge`, async ({ browser }) => {
    const size = sizeOf();
    skipRepeat(size, label);
    const phone = await newPhonePage(browser, test.info(), size);
    const { page } = phone;
    await openPhoneTitle(page);
    await expectFullBleed(page, { strips: true });
    await logInByTaps(page);
    await expectFullBleed(page, { strips: true });
    await mapByTaps(page);
    await expectFullBleed(page);
    await closePhone(phone);
  });

  test(`${label}: a battle, Pause and Result fill the screen edge to edge`, async ({ browser }) => {
    const size = sizeOf();
    skipRepeat(size, label);
    const phone = await newPhonePage(browser, test.info(), size);
    const { page } = phone;
    await openGame(page, '&scene=battle');
    await waitLive(page);
    await expectFullBleed(page);
    await press(page.locator('[data-hud="pause"]'));
    await expect(page.locator('[data-screen="pause"]')).toBeVisible();
    await expectFullBleed(page);
    await press(page.locator('[data-screen="pause"] [data-action="resume"]'));
    await expect(page.locator('[data-screen="pause"]')).toHaveCount(0);
    await forceResult(page, 'zombies');
    await expect(page.locator('[data-screen="result"]')).toBeVisible();
    await expectFullBleed(page);
    await closePhone(phone);
  });
}

/** What follows the window in a battle: the canvas box, the camera's aspect, and the tray's gap to the bottom. */
async function battleFit(page: Page): Promise<{ w: number; h: number; canvas: { w: number; h: number }; buffer: { w: number; h: number }; aspect: number; trayGap: number; trayTop: number }> {
  return page.evaluate(() => {
    const game = document.getElementById('game') as HTMLCanvasElement;
    const c = game.getBoundingClientRect();
    const tray = document.querySelector('[data-hud="tray"]')!.getBoundingClientRect();
    return {
      w: window.innerWidth, h: window.innerHeight,
      canvas: { w: c.width, h: c.height },
      buffer: { w: game.width, h: game.height },
      aspect: (window.__lvt as any).stage.camera.aspect as number,
      trayGap: window.innerHeight - tray.bottom,
      trayTop: tray.top,
    };
  });
}

test('the address bar comes and goes (the window 56 px shorter, then back): the canvas, the camera and the tray follow within two frames', async ({ page }) => {
  const own = page.viewportSize()!;
  await openGame(page, '&scene=battle');
  await waitLive(page);
  const before = await battleFit(page);
  for (const height of [own.height - 56, own.height]) {
    await page.setViewportSize({ width: own.width, height });
    await frames(page, 2);
    const now = await battleFit(page);
    expect(now.h).toBe(height);
    expect(now.canvas).toEqual({ w: own.width, h: height });
    expect(now.aspect).toBeCloseTo(own.width / height, 3);
    // The drawing buffer is re-fitted too (Renderer.setSize), not only the CSS box: its shape is
    // the window's (to a pixel of rounding at the render scale), and its height changed with it.
    expect(Math.abs(now.buffer.w / now.buffer.h - own.width / height)).toBeLessThan(0.01);
    if (height !== own.height) expect(now.buffer.h).toBeLessThan(before.buffer.h);
    // The tray stays on the bottom gutter, so it moves with the window's bottom edge.
    expect(Math.abs(now.trayGap - before.trayGap)).toBeLessThanOrEqual(1);
    expect(Math.abs(now.trayTop - (before.trayTop + height - own.height))).toBeLessThanOrEqual(1);
    // No swipe yet: on Chromium its touchend is a tap, which takes the page full screen, and a
    // full-screen window has no address bar to come and go (nor can Playwright resize it).
    await expectFullBleed(page, { swipe: false });
  }
  await expectFullBleed(page);
});

test('turned to portrait: the rotate picture covers the screen and the app is inert; turned back, full bleed again', async ({ page }) => {
  const own = page.viewportSize()!;
  await openPhoneTitle(page);
  await page.setViewportSize({ width: own.height, height: own.width });
  const rotate = page.locator('[data-screen="rotate"]');
  await expect(rotate).toBeVisible();
  await expect(page.locator('[data-app]')).toHaveAttribute('inert', '');
  const box = (await rotate.boundingBox())!;
  expect(box).toEqual({ x: 0, y: 0, width: own.height, height: own.width });
  await expectFullBleed(page, { swipe: false });
  await page.setViewportSize(own);
  await expect(rotate).toHaveCount(0);
  await expect(page.locator('[data-app]')).not.toHaveAttribute('inert', /.*/);
  await expectFullBleed(page);
});

test('the manifest and the icons are served, with the right types and fields', async ({ page }) => {
  const manifest = await page.request.get('/manifest.webmanifest');
  expect(manifest.status()).toBe(200);
  expect(manifest.headers()['content-type']).toMatch(/^application\/manifest\+json(;|$)/);
  const body = await manifest.json() as { display: string; orientation: string; start_url: string; icons: { src: string }[] };
  expect(body).toMatchObject({ display: 'fullscreen', orientation: 'landscape', start_url: '/' });
  await openGame(page);
  const linked = await page.evaluate(() => [...document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]')]
    .map((l) => new URL(l.href).pathname));
  expect(linked).toEqual(expect.arrayContaining(['/manifest.webmanifest', '/icons/apple-touch-icon.png']));
  for (const src of new Set([...body.icons.map((i) => i.src), ...linked.filter((p) => p.endsWith('.png'))])) {
    const icon = await page.request.get(src);
    expect(icon.status(), src).toBe(200);
    expect(icon.headers()['content-type'], src).toBe('image/png');
  }
});

// Android Chrome (phone-chromium): full screen on the first tap, then the landscape lock; again after an exit.

test('Chromium: the first tap asks for full screen with the bars hidden, then locks landscape; after an exit the next tap asks again; no install guide', async ({ page }) => {
  test.skip(isWebkit(), 'Android Chrome only (an iPhone has no element full screen)');
  await page.addInitScript(() => {
    const calls: { kind: string; arg: string | null; html: boolean; full: boolean }[] = [];
    (window as unknown as { __fs: typeof calls }).__fs = calls;
    const request = Element.prototype.requestFullscreen;
    Element.prototype.requestFullscreen = function (this: Element, options?: FullscreenOptions) {
      calls.push({ kind: 'request', arg: options?.navigationUI ?? null, html: this === document.documentElement, full: document.fullscreenElement !== null });
      return request.call(this, options);
    };
    const lock = (ScreenOrientation.prototype as unknown as { lock: (o: string) => Promise<void> }).lock;
    (ScreenOrientation.prototype as unknown as { lock: (o: string) => Promise<void> }).lock = function (this: ScreenOrientation, o: string) {
      calls.push({ kind: 'lock', arg: o, html: false, full: document.fullscreenElement === document.documentElement });
      return lock.call(this, o);
    };
  });
  const calls = (): Promise<{ kind: string; arg: string | null; html: boolean; full: boolean }[]> =>
    page.evaluate(() => (window as unknown as { __fs: { kind: string; arg: string | null; html: boolean; full: boolean }[] }).__fs);
  const inFullscreen = (): Promise<boolean> => page.evaluate(() => document.fullscreenElement === document.documentElement);

  await openPhoneTitle(page);
  await expect(page.locator('[data-screen="install"]')).toHaveCount(0);
  expect(await calls()).toEqual([]);
  expect(await inFullscreen()).toBe(false);

  const at = await neutralPoint(page);
  await page.touchscreen.tap(at.x, at.y);
  await expect.poll(inFullscreen).toBe(true);
  // One tap (pointerup, touchend, click) gives one request, on <html>, with the bars hidden, and
  // the lock only once full screen is on. The lock may be refused; that is swallowed.
  await expect.poll(calls).toEqual([
    { kind: 'request', arg: 'hide', html: true, full: false },
    { kind: 'lock', arg: 'landscape', html: false, full: true },
  ]);
  await expectFullBleed(page, { strips: true, swipe: false });

  // Leave full screen (the system back gesture); the next tap asks again.
  await page.evaluate(() => document.exitFullscreen());
  await expect.poll(inFullscreen).toBe(false);
  await expectFullBleed(page, { swipe: false });
  await page.touchscreen.tap(at.x, at.y);
  await expect.poll(inFullscreen).toBe(true);
  await expect.poll(async () => (await calls()).filter((c) => c.kind === 'request')).toHaveLength(2);
  // Taps while in full screen ask nothing more.
  await page.touchscreen.tap(at.x, at.y);
  await frames(page, 3);
  expect((await calls()).filter((c) => c.kind === 'request')).toHaveLength(2);
  await expectFullBleed(page, { swipe: false });
  await expect(page.locator('[data-screen="install"]')).toHaveCount(0);
});

// iPhone (phone-webkit, opt-in): a browser tab shows the install guide; a Home Screen launch does not.

for (const size of [SE, PRO_MAX]) {
  test(`WebKit ${size.name}: an iPhone tab opens on the install guide, which fits; ▶ goes to the Title; without element full screen a tap leaves the page as it is`, async ({ browser }) => {
    test.skip(!isWebkit(), 'iPhone (WebKit) only');
    const phone = await newPhonePage(browser, test.info(), size);
    const { page } = phone;
    await openGame(page);
    await expect(page.locator('[data-screen="install"]')).toBeVisible();
    await expect(page.locator('[data-screen="title"]')).toHaveCount(0);
    expect(await page.evaluate(() => typeof (document.documentElement as unknown as { requestFullscreen?: unknown }).requestFullscreen)).toBe('undefined');
    await auditFit(page, { primary: ['[data-action="play-here"]'] });
    await expectFullBleed(page, { strips: true });
    await press(page.locator('[data-action="play-here"]'));
    await expect(page.locator('[data-screen="title"]')).toBeVisible();
    await expect(page.locator('[data-screen="install"]')).toHaveCount(0);
    const at = await neutralPoint(page);
    await page.touchscreen.tap(at.x, at.y);
    await frames(page, 3);
    expect(await page.evaluate(() => document.fullscreenElement ?? (document as unknown as { webkitFullscreenElement?: Element | null }).webkitFullscreenElement ?? null)).toBeNull();
    await expectFullBleed(page, { strips: true });
    await closePhone(phone);
  });
}

test('WebKit: launched from the Home Screen (navigator.standalone true) there is no guide, the Title comes first', async ({ page }) => {
  test.skip(!isWebkit(), 'iPhone (WebKit) only');
  await openGame(page, '&standalone=1');
  expect(await page.evaluate(() => (navigator as Navigator & { standalone?: boolean }).standalone)).toBe(true);
  await expect(page.locator('[data-screen="title"]')).toBeVisible();
  await expect(page.locator('[data-screen="install"]')).toHaveCount(0);
  await expectFullBleed(page, { strips: true });
});
