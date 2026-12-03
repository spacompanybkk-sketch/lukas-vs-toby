// The phone a tool's page plays on (plan Task 16): `tools/shots.mjs` scenarios with `device: 'phone'`
// and `tools/perf.mjs --phone`. The same phone as the e2e phone pages (plan Task 10,
// e2e/phone/helpers.ts): touch, isMobile, the screen the size of the window (a phone's screen is
// under 600 on its short side, so the page sets data-device="phone"), the phone init script
// (no fine pointer), and notch insets from the first paint. Pixel ratio 2, as the iPhones the
// sizes are taken from (667x375 SE, 844x390, 932x430 Pro Max). A scenario without `device` gets
// exactly the page it always had.
import { devices } from 'playwright';
import { phoneInit } from '../e2e/phone/init.ts';

/** Android Chrome's user agent (the phone-chromium project's). */
export const PHONE_UA = devices['Pixel 7'].userAgent;
/** iPhone Safari's user agent: with `iphone: true` the page is an iPhone browser tab (the install guide). */
export const IPHONE_UA = devices['iPhone SE (3rd gen) landscape'].userAgent;
export const PHONE_DPR = 2;

/**
 * The three phone sizes of the plan (landscape), with the notch insets iOS reports: none on the
 * SE; 47 a side on an iPhone 12–14, 59 a side on a Pro Max, 21 for the home indicator, none on top.
 */
export const PHONE_SIZES = [
  { name: '667', width: 667, height: 375, insets: null },
  { name: '844', width: 844, height: 390, insets: { t: 0, r: 47, b: 21, l: 47 } },
  { name: '932', width: 932, height: 430, insets: { t: 0, r: 59, b: 21, l: 59 } },
];

/** The context options of a phone of `viewport` (its screen the same size). */
export function phoneContextOptions(viewport, { iphone = false } = {}) {
  return {
    viewport: { width: viewport.width, height: viewport.height },
    screen: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: PHONE_DPR,
    hasTouch: true,
    isMobile: true,
    userAgent: iphone ? IPHONE_UA : PHONE_UA,
  };
}

/**
 * The page options of a shots.mjs scenario: a phone's when `device` is 'phone', otherwise exactly
 * what every scenario has always had (its viewport or the default, pixel ratio 1).
 */
export function shotPageOptions(scenario, defaultViewport) {
  if (scenario.device !== 'phone') return { viewport: scenario.viewport ?? defaultViewport, deviceScaleFactor: 1 };
  return phoneContextOptions(scenario.viewport ?? defaultViewport, { iphone: scenario.iphone === true });
}

/** Notch insets as the four `--safe-*` tokens on `:root` from the first paint (as e2e/phone/helpers.ts). */
export function insetsInit(i) {
  const apply = () => {
    const s = document.documentElement.style;
    s.setProperty('--safe-t', `${i.t}px`);
    s.setProperty('--safe-r', `${i.r}px`);
    s.setProperty('--safe-b', `${i.b}px`);
    s.setProperty('--safe-l', `${i.l}px`);
  };
  if (document.documentElement) apply();
  else new MutationObserver((_m, o) => { if (document.documentElement) { o.disconnect(); apply(); } }).observe(document, { childList: true });
}

/** Adds the phone init script (as iPhone Safari with `iphone`) and the insets, if any, before the page loads. */
export async function preparePhonePage(page, { iphone = false, insets = null } = {}) {
  await page.addInitScript(phoneInit, { webkit: iphone });
  if (insets) await page.addInitScript(insetsInit, insets);
}

/** The render-scale floor a phone page draws with, in tenths (src/render/Renderer.ts PHONE_MIN_TENTHS, 0.5). */
export const PHONE_FLOOR_TENTHS = 5;

/**
 * The phone perf guard (spec Ruling 19): what a `perf.mjs --phone` page must have drawn with, read
 * from the page itself: the phone class, Low, and the 0.5 render-scale floor (`minTenths` of the
 * renderer's scaler). A page built without `{ phone: true }` keeps the 0.6 floor and would measure
 * a cheaper picture than a phone draws. Returns what is wrong, or null.
 */
export function phonePageProblem({ device, quality, minTenths }) {
  if (device !== 'phone' || quality !== 'low' || minTenths !== PHONE_FLOOR_TENTHS) {
    return `not a phone on Low with the ${PHONE_FLOOR_TENTHS / 10} floor: ${JSON.stringify({ device, quality, minTenths })}`;
  }
  return null;
}
