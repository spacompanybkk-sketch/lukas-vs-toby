// What makes an emulated page answer as a phone does (plan Task 10). Only the phone projects
// (playwright.config.ts) and the phone contexts their specs open get it; ipad and desktop pages
// never do. Kept free of Playwright imports, so the unit tests can run it on a fake window.

/** The phone projects' names start with this (`phone-chromium`, `phone-webkit`). */
export const PHONE_PROJECT_PREFIX = 'phone-';

export function isPhoneProject(name: string): boolean {
  return name.startsWith(PHONE_PROJECT_PREFIX);
}

export interface PhoneInitOptions {
  /** WebKit stands in for iPhone Safari: element full screen goes, `navigator.standalone` is set. */
  webkit: boolean;
}

/**
 * The init script (runs in the page before any of its own scripts; self-contained, as Playwright
 * serialises it):
 * - `(any-pointer: fine)` reports false, as on a phone. Playwright has no switch for it, and the
 *   host's mouse can show through the touch emulation (the same answer as e2e/phone.spec.ts);
 * - on WebKit only, as iPhone Safari: `requestFullscreen` and `webkitRequestFullscreen` are removed
 *   from elements (iPhone has no element full screen), and `navigator.standalone` is false in a
 *   tab, or true when the page URL carries `standalone=1` (a Home Screen launch).
 */
export function phoneInit({ webkit }: PhoneInitOptions): void {
  const original = window.matchMedia.bind(window);
  window.matchMedia = ((query: string) => {
    const result = original(query);
    if (query.replace(/\s+/g, '') !== '(any-pointer:fine)') return result;
    return {
      matches: false, media: result.media, onchange: null,
      addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    } as unknown as MediaQueryList;
  }) as typeof window.matchMedia;
  if (!webkit) return;
  for (const proto of [Element.prototype, HTMLElement.prototype] as unknown as Record<string, unknown>[]) {
    delete proto.requestFullscreen;
    delete proto.webkitRequestFullscreen;
    delete proto.webkitRequestFullScreen;
  }
  const standalone = new URLSearchParams(location.search).get('standalone') === '1';
  Object.defineProperty(Navigator.prototype, 'standalone', { configurable: true, get: () => standalone });
}
