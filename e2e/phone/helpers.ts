import { devices } from '@playwright/test';
import type { Browser, BrowserContext, Locator, Page, TestInfo } from '@playwright/test';
import { decodePng } from '../../tools/png.mjs';
import { expect, expectClean, watchPage } from '../fixtures';
import type { Problems } from '../fixtures';
import { frames } from '../helpers';
import { phoneInit } from './init';
import { bleedProblems, edgeBands } from './rules';
import type { BleedReading } from './rules';

// Helpers for the phone specs (e2e/phone/*.spec.ts, plan Tasks 10–16).

/** Notch insets in px, as `--safe-t/-r/-b/-l` (spec §5.5). */
export interface Insets { t: number; r: number; b: number; l: number }

export interface PhoneSize { name: string; width: number; height: number; insets?: Insets }

/** The smallest phone the game is held to: an iPhone SE in landscape, no notch. */
export const SE: PhoneSize = { name: '667x375', width: 667, height: 375 };
/**
 * The biggest: an iPhone Pro Max in landscape. Its notch sits at one side (59 px each side, as iOS
 * reports in landscape, either way round) and the home indicator at the bottom (21 px); the top
 * has no inset in landscape.
 */
export const PRO_MAX: PhoneSize = { name: '932x430 notch', width: 932, height: 430, insets: { t: 0, r: 59, b: 21, l: 59 } };

/** The project's own phone size (915×412 on phone-chromium, 667×375 on phone-webkit). */
export function ownSize(info: TestInfo): PhoneSize {
  const v = info.project.use.viewport ?? { width: 667, height: 375 };
  return { name: `${v.width}x${v.height} (${info.project.name})`, width: v.width, height: v.height };
}

/** SE, PRO_MAX and the project's own size, without a repeat (phone-webkit's own size is SE's). */
export function phoneSizes(info: TestInfo): PhoneSize[] {
  const own = ownSize(info);
  return [SE, PRO_MAX, ...(own.width === SE.width && own.height === SE.height ? [] : [own])];
}

/**
 * Simulates a notch: sets the four `--safe-*` tokens on `:root` (Playwright cannot emulate
 * `env(safe-area-inset-*)`; spec Risk 2), then fires `resize` so the HUD's viewport reading
 * (useViewport) measures the gutters again, as a rotation would.
 */
export async function simulateInsets(page: Page, insets: Insets): Promise<void> {
  await page.evaluate((i) => {
    const s = document.documentElement.style;
    s.setProperty('--safe-t', `${i.t}px`);
    s.setProperty('--safe-r', `${i.r}px`);
    s.setProperty('--safe-b', `${i.b}px`);
    s.setProperty('--safe-l', `${i.l}px`);
    window.dispatchEvent(new Event('resize'));
  }, insets);
}

/** The same insets from the first paint of every page in a context (before the app measures). */
function insetsInit(i: Insets): void {
  const apply = (): void => {
    const s = document.documentElement.style;
    s.setProperty('--safe-t', `${i.t}px`);
    s.setProperty('--safe-r', `${i.r}px`);
    s.setProperty('--safe-b', `${i.b}px`);
    s.setProperty('--safe-l', `${i.l}px`);
  };
  if (document.documentElement) apply();
  else new MutationObserver((_m, o) => { if (document.documentElement) { o.disconnect(); apply(); } }).observe(document, { childList: true });
}

export interface PhonePage { context: BrowserContext; page: Page; problems: Problems }

/**
 * A new page on a phone of `size`: the project's phone (its UA, pixel ratio, touch, isMobile) at
 * that viewport and screen, the phone init script, the size's insets from the first paint, and the
 * same watch for console errors as every test page. Close it with `closePhone`.
 */
export async function newPhonePage(browser: Browser, info: TestInfo, size: PhoneSize): Promise<PhonePage> {
  return phonePage(browser, info, size, false);
}

/** iPhone Safari's user agent (the phone-webkit project's). */
export const IPHONE_UA = devices['iPhone SE (3rd gen) landscape'].userAgent;

/**
 * A new page on an iPhone browser tab of `size`, in whatever browser the project runs: the iPhone's
 * user agent, touch, isMobile, pixel ratio 2, and the phone init script as on WebKit (no element
 * full screen, `navigator.standalone` false, or true with `standalone=1` in the URL). On
 * phone-chromium this is how the install guide is reached (phone-webkit cannot launch on every Mac,
 * spec Risk 1). Close it with `closePhone`.
 */
export async function newIphonePage(browser: Browser, info: TestInfo, size: PhoneSize): Promise<PhonePage> {
  return phonePage(browser, info, size, true);
}

async function phonePage(browser: Browser, info: TestInfo, size: PhoneSize, iphone: boolean): Promise<PhonePage> {
  const use = info.project.use;
  const context = await browser.newContext({
    userAgent: iphone ? IPHONE_UA : use.userAgent,
    deviceScaleFactor: iphone ? 2 : use.deviceScaleFactor,
    hasTouch: iphone ? true : use.hasTouch,
    isMobile: iphone ? true : use.isMobile,
    baseURL: use.baseURL,
    viewport: { width: size.width, height: size.height },
    screen: { width: size.width, height: size.height },
  });
  await context.addInitScript(phoneInit, { webkit: iphone || browser.browserType().name() === 'webkit' });
  if (size.insets) await context.addInitScript(insetsInit, size.insets);
  const page = await context.newPage();
  const problems = await watchPage(page);
  return { context, page, problems };
}

/** Closes a page from `newPhonePage`; the test fails if it had console or page errors. */
export async function closePhone({ context, problems }: PhonePage): Promise<void> {
  await context.close();
  expectClean(problems);
}

/** Opens the game (fake cloud, debug hooks) with `extra` query parameters, and waits until it is ready. */
export async function openGame(page: Page, extra = ''): Promise<void> {
  await page.goto(`/?debug&cloud=fake${extra}`);
  await expect(page.locator('html')).toHaveAttribute('data-device', 'phone');
  await page.evaluate(() => window.__lvt.ready);
}

/**
 * Brings the screen to rest, so the audit measures the boxes a child sees once the screen has come
 * in, never a frame of an animation:
 * - every animation that ends (a pop, a drop, a slide-in) is waited for (a button popping in from
 *   scale 0.6 is 0.6 of its size for a moment);
 * - every animation that loops for ever (the gentle 1.04 breathe on PLAY, START, level PLAY, a
 *   picked side) is then paused at time 0: in its delay or at its first keyframe, scale 1, so a
 *   62 px button cannot pass a 64 px rule by being caught mid-breathe. They stay paused.
 * Throws if the ending animations have not ended after `timeoutMs`, naming them, rather than
 * measuring mid-animation.
 */
export async function settle(page: Page, timeoutMs = 5_000): Promise<void> {
  const late = await page.evaluate(async (ms) => {
    const ending = document.getAnimations().filter((a) => {
      const t = a.effect?.getComputedTiming();
      return t !== undefined && t.iterations !== Infinity && a.playState !== 'finished';
    });
    const done = await Promise.race([
      Promise.all(ending.map((a) => a.finished.catch(() => undefined))).then(() => true),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms)),
    ]);
    if (!done) {
      return ending.filter((a) => a.playState !== 'finished' && a.playState !== 'idle')
        .map((a) => `${(a as CSSAnimation).animationName ?? 'animation'} on ${(a.effect as KeyframeEffect | null)?.target?.className ?? '?'}`);
    }
    for (const a of document.getAnimations()) {
      if (a.effect?.getComputedTiming().iterations === Infinity) { a.pause(); a.currentTime = 0; }
    }
    return [];
  }, timeoutMs);
  if (late.length > 0) throw new Error(`settle: still animating after ${timeoutMs} ms: ${late.join('; ')}`);
  await frames(page, 2);
}

/** A finger tap: every phone project has touch. */
export async function press(target: Locator): Promise<void> {
  await target.tap();
}

/**
 * The Title on a phone. In an iPhone tab (phone-webkit) the install guide comes first: ▶ plays
 * here. Waits for the card portraits too, as `openTitle` does.
 */
export async function openPhoneTitle(page: Page, extra = ''): Promise<void> {
  await openGame(page, extra);
  await page.evaluate(() => window.__lvt.portraits);
  const guide = page.locator('[data-screen="install"]');
  const title = page.locator('[data-screen="title"]');
  await expect(guide.or(title)).toBeVisible();
  if (await guide.isVisible()) await press(page.locator('[data-action="play-here"]'));
  await expect(title).toBeVisible();
}

/** Somewhere on the screen with nothing tappable under it (a swipe or a stray tap there does nothing). */
export async function neutralPoint(page: Page): Promise<{ x: number; y: number }> {
  const at = await page.evaluate(() => {
    const busy = 'button, [role=button], .card, [data-hit], [data-action], [data-card], a, input, select, textarea';
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (const fy of [0.5, 0.35, 0.65, 0.2, 0.8]) {
      for (const fx of [0.5, 0.3, 0.7, 0.15, 0.85]) {
        const x = Math.round(w * fx);
        const y = Math.round(h * fy);
        const el = document.elementFromPoint(x, y);
        if (el && !el.closest(busy)) return { x, y };
      }
    }
    return null;
  });
  expect(at, 'a point with nothing tappable under it').not.toBeNull();
  return at!;
}

/**
 * A finger swipe up the screen from `from`, by 150 px. Chromium gets real touch events (CDP);
 * WebKit has no touch input in Playwright beyond a tap, so it gets a wheel scroll at the same
 * place, which is what moves a page that can scroll.
 */
export async function swipe(page: Page, from: { x: number; y: number }): Promise<void> {
  const to = { x: from.x, y: Math.max(1, from.y - 150) };
  if (page.context().browser()?.browserType().name() === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number, y?: number) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y: y as number, id: 1 }] });
    await touch('touchStart', from.x, from.y);
    for (let i = 1; i <= 6; i++) await touch('touchMove', from.x, from.y + ((to.y - from.y) * i) / 6);
    await touch('touchEnd');
    await cdp.detach();
  } else {
    await page.mouse.move(from.x, from.y);
    await page.mouse.wheel(0, 300);
  }
  await frames(page, 2);
}

/** Reads the four boxes and the scroll sizes, then tries to scroll the page (scrollTo) and reads where it went. */
function readBleed(page: Page): Promise<BleedReading> {
  return page.evaluate(() => {
    const box = (el: Element | null) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    };
    const root = document.documentElement;
    const body = document.body;
    const scroller = document.scrollingElement ?? root;
    window.scrollTo(400, 400);
    scroller.scrollTop = 400;
    scroller.scrollLeft = 400;
    body.scrollTop = 400;
    body.scrollLeft = 400;
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      boxes: { html: box(root), body: box(body), canvas: box(document.getElementById('game')), ui: box(document.getElementById('ui')) },
      scrollWidth: Math.max(root.scrollWidth, body.scrollWidth),
      scrollHeight: Math.max(root.scrollHeight, body.scrollHeight),
      scrolled: {
        scrollX: window.scrollX, scrollY: window.scrollY,
        'scrollingElement.scrollTop': scroller.scrollTop, 'scrollingElement.scrollLeft': scroller.scrollLeft,
        'body.scrollTop': body.scrollTop, 'body.scrollLeft': body.scrollLeft,
      },
    };
  });
}

/** The page background while the strips are looked for: a colour the game never draws. */
const SENTINEL = [255, 0, 255] as const;

/**
 * Bands of page background along the screen's edges: the page background is painted magenta,
 * the screen shot in CSS pixels, and its outer rows and columns searched for magenta.
 */
export async function edgeStrips(page: Page): Promise<string[]> {
  await page.evaluate((c) => {
    for (const el of [document.documentElement, document.body]) el.style.setProperty('background', `rgb(${c.join(',')})`, 'important');
  }, [...SENTINEL]);
  try {
    await frames(page, 2);
    return edgeBands(decodePng(await page.screenshot({ scale: 'css' })), SENTINEL);
  } finally {
    await page.evaluate(() => {
      for (const el of [document.documentElement, document.body]) el.style.removeProperty('background');
    });
  }
}

export interface BleedOptions {
  /** Also look for strips of page background along the edges (spec §12.1: on Title and Home). */
  strips?: boolean;
  /** Swipe up at a point with nothing tappable under it (default true). */
  swipe?: boolean;
}

/**
 * Spec §2, "full screen" as a page can prove it: `html`, `body`, the canvas and `#ui` each equal
 * the viewport; the page cannot scroll, and a forced scroll and a swipe leave it at 0,0; and (with
 * `strips`) no band of page background shows along any edge.
 */
export async function expectFullBleed(page: Page, { strips = false, swipe: swiping = true }: BleedOptions = {}): Promise<void> {
  const problems: string[] = [];
  if (swiping) await swipe(page, await neutralPoint(page));
  const reading = await readBleed(page);
  problems.push(...bleedProblems(reading));
  if (strips) problems.push(...await edgeStrips(page));
  expect(problems, `full bleed at ${reading.width}x${reading.height}`).toEqual([]);
}

/** A number on the open number pad, by taps. */
export async function tapPin(page: Page, pin: string): Promise<void> {
  for (const d of pin) await press(page.locator(`[data-key="${d}"]`));
}

/**
 * Title → PLAY → Lukas's picture → his number (chosen twice on a fresh browser, typed once after
 * that) → Home, by taps only, on the fake cloud (the phone twin of `logIn` in e2e/helpers.ts).
 */
export async function logInByTaps(page: Page, pin = '123', slot = 'p01'): Promise<void> {
  await press(page.locator('[data-action="play"]'));
  await press(page.locator(`[data-player="${slot}"]`));
  await expect(page.locator('[data-pin-step="1"]').or(page.locator('[data-screen="pinpad"]'))).toBeVisible();
  await tapPin(page, pin);
  if (await page.locator('[data-pin-step]').count() > 0) {
    await expect(page.locator('[data-pin-step="2"]')).toBeVisible();
    await tapPin(page, pin);
  }
  await expect(page.locator('[data-screen="home"]')).toBeVisible();
}

/** Home → Play → Adventure → a side → the map, by taps; waits until the map is open. */
export async function mapByTaps(page: Page, side: 'plants' | 'zombies' = 'plants'): Promise<void> {
  await press(page.locator('[data-home="play"]'));
  await press(page.locator('[data-play="adventure"]'));
  await press(page.locator(`[data-side="${side}"]`));
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window.__lvt as { map?: { isOpen?: boolean } }).map?.isOpen)).toBe(true);
}
