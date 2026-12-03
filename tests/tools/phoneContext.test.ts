// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { PHONE_MIN_TENTHS } from '../../src/render/Renderer';
import {
  PHONE_FLOOR_TENTHS, PHONE_SIZES, IPHONE_UA, PHONE_UA, insetsInit, phoneContextOptions, phonePageProblem, preparePhonePage, shotPageOptions,
} from '../../tools/phone-context.mjs';

// The phone a tool's page plays on (tools/phone-context.mjs, plan Task 16): shots.mjs scenarios with
// `device: 'phone'` and perf.mjs --phone. Every other scenario keeps exactly the page it had.

const DEFAULT = { width: 1440, height: 900 };

describe('shotPageOptions', () => {
  it('gives a scenario without device exactly the page it always had', () => {
    expect(shotPageOptions({}, DEFAULT)).toStrictEqual({ viewport: DEFAULT, deviceScaleFactor: 1 });
    const ipad = { width: 1024, height: 704 };
    expect(shotPageOptions({ viewport: ipad }, DEFAULT)).toStrictEqual({ viewport: ipad, deviceScaleFactor: 1 });
    // `iphone` alone does not make a phone.
    expect(shotPageOptions({ viewport: ipad, iphone: true }, DEFAULT)).toStrictEqual({ viewport: ipad, deviceScaleFactor: 1 });
  });

  it("gives a phone scenario a phone: touch, mobile, its screen the window's size, pixel ratio 2", () => {
    const o = shotPageOptions({ device: 'phone', viewport: { width: 667, height: 375 } }, DEFAULT);
    expect(o).toStrictEqual({
      viewport: { width: 667, height: 375 }, screen: { width: 667, height: 375 },
      deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: PHONE_UA,
    });
    expect(PHONE_UA).toMatch(/Android/);
  });

  it('gives an iphone scenario the iPhone Safari user agent', () => {
    const o = phoneContextOptions({ width: 667, height: 375 }, { iphone: true });
    expect(o.userAgent).toBe(IPHONE_UA);
    expect(IPHONE_UA).toMatch(/iPhone/);
  });

  it('keeps a phone screen under 600 on its short side, so the page sets data-device="phone"', () => {
    for (const size of [...PHONE_SIZES, { width: 375, height: 667 }, { width: 800, height: 360 }]) {
      const o = phoneContextOptions(size);
      expect(Math.min(o.screen.width, o.screen.height)).toBeLessThan(600);
    }
  });
});

describe('PHONE_SIZES', () => {
  it('holds the plan sizes and notch insets', () => {
    expect(PHONE_SIZES).toStrictEqual([
      { name: '667', width: 667, height: 375, insets: null },
      { name: '844', width: 844, height: 390, insets: { t: 0, r: 47, b: 21, l: 47 } },
      { name: '932', width: 932, height: 430, insets: { t: 0, r: 59, b: 21, l: 59 } },
    ]);
  });
});

describe('insetsInit and preparePhonePage', () => {
  it('sets the four --safe-* tokens on :root', () => {
    const s = document.documentElement.style;
    insetsInit({ t: 0, r: 59, b: 21, l: 59 });
    expect([s.getPropertyValue('--safe-t'), s.getPropertyValue('--safe-r'), s.getPropertyValue('--safe-b'), s.getPropertyValue('--safe-l')])
      .toStrictEqual(['0px', '59px', '21px', '59px']);
    for (const k of ['t', 'r', 'b', 'l']) s.removeProperty(`--safe-${k}`);
  });

  it('adds the phone init script, and the insets only when there are any', async () => {
    const calls: [string, unknown][] = [];
    const page = { addInitScript: async (fn: (arg: never) => void, arg: unknown) => { calls.push([fn.name, arg]); } };
    await preparePhonePage(page, { iphone: true, insets: { t: 0, r: 47, b: 21, l: 47 } });
    expect(calls).toStrictEqual([['phoneInit', { webkit: true }], ['insetsInit', { t: 0, r: 47, b: 21, l: 47 }]]);
    calls.length = 0;
    await preparePhonePage(page);
    expect(calls).toStrictEqual([['phoneInit', { webkit: false }]]);
  });
});

describe('phonePageProblem (the perf.mjs --phone guard, Task 16 review m2)', () => {
  const ok = { device: 'phone', quality: 'low', minTenths: 5 };

  it('is the Renderer\'s own phone floor, 0.5', () => {
    expect(PHONE_FLOOR_TENTHS).toBe(PHONE_MIN_TENTHS);
    expect(PHONE_FLOOR_TENTHS).toBe(5);
  });

  it('passes a phone page on Low with the 0.5 floor', () => {
    expect(phonePageProblem(ok)).toBeNull();
  });

  it('refuses the 0.6 floor (a renderer built without { phone: true }), a missing floor, not Low, or no phone class', () => {
    expect(phonePageProblem({ ...ok, minTenths: 6 })).toMatch(/0\.5 floor.*"minTenths":6/);
    expect(phonePageProblem({ ...ok, minTenths: null })).not.toBeNull();
    expect(phonePageProblem({ ...ok, quality: 'high' })).not.toBeNull();
    expect(phonePageProblem({ ...ok, device: null })).not.toBeNull();
  });
});
