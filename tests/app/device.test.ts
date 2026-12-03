// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { applyDeviceClass, isPhoneDevice } from '../../src/app/device';
import type { DeviceFacts } from '../../src/app/phone';

const phone: DeviceFacts = { maxTouchPoints: 5, coarsePointer: true, finePointer: false, screenWidth: 390, screenHeight: 844 };
const ipad: DeviceFacts = { maxTouchPoints: 5, coarsePointer: true, finePointer: false, screenWidth: 1024, screenHeight: 768 };
const desktop: DeviceFacts = { maxTouchPoints: 0, coarsePointer: false, finePointer: true, screenWidth: 1440, screenHeight: 900 };
/** A touch laptop whose heavy display scaling reports a short screen, but it has a trackpad. */
const touchLaptop: DeviceFacts = { maxTouchPoints: 10, coarsePointer: false, finePointer: true, screenWidth: 960, screenHeight: 540 };

/** A fresh document each time, so one test's attribute never leaks into the next. */
const freshDoc = (): Document => document.implementation.createHTMLDocument('t');

afterEach(() => { delete document.documentElement.dataset.device; });

describe('applyDeviceClass', () => {
  it('sets data-device="phone" on <html> for a phone and says it did', () => {
    const doc = freshDoc();
    expect(applyDeviceClass(phone, doc)).toBe(true);
    expect(doc.documentElement.getAttribute('data-device')).toBe('phone');
  });

  it('sets it for a phone held in landscape too', () => {
    const doc = freshDoc();
    expect(applyDeviceClass({ ...phone, screenWidth: 844, screenHeight: 390 }, doc)).toBe(true);
    expect(doc.documentElement.getAttribute('data-device')).toBe('phone');
  });

  for (const [name, facts] of [['an iPad (1024x768 touch, no fine pointer)', ipad], ['a desktop', desktop], ['a touch laptop with a fine pointer', touchLaptop]] as const) {
    it(`leaves <html> untouched on ${name}`, () => {
      const doc = freshDoc();
      const before = doc.documentElement.outerHTML;
      expect(applyDeviceClass(facts, doc)).toBe(false);
      expect(doc.documentElement.hasAttribute('data-device')).toBe(false);
      expect(doc.documentElement.outerHTML).toBe(before);
    });
  }
});

describe('isPhoneDevice', () => {
  it('reads the attribute from the given document', () => {
    const doc = freshDoc();
    expect(isPhoneDevice(doc)).toBe(false);
    applyDeviceClass(phone, doc);
    expect(isPhoneDevice(doc)).toBe(true);
  });

  it('is false on a non-phone after applyDeviceClass', () => {
    const doc = freshDoc();
    applyDeviceClass(ipad, doc);
    expect(isPhoneDevice(doc)).toBe(false);
  });

  it('reads the page document by default', () => {
    expect(isPhoneDevice()).toBe(false);
    document.documentElement.dataset.device = 'phone';
    expect(isPhoneDevice()).toBe(true);
  });

  it('is false for any other value', () => {
    const doc = freshDoc();
    doc.documentElement.dataset.device = 'tablet';
    expect(isPhoneDevice(doc)).toBe(false);
  });
});

describe('the entry (src/main.tsx)', () => {
  // The browser proof (e2e/phone.spec.ts) checks this end to end; this keeps the wiring honest
  // without a browser: the class is applied before the one chunk load, and the notice is gone.
  const main = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../src/main.tsx'), 'utf8');

  it('applies the device class with the read facts before loading the game chunk', () => {
    const apply = main.indexOf('applyDeviceClass(readDeviceFacts(), document)');
    const load = main.indexOf('loadChunk(');
    expect(apply).toBeGreaterThan(-1);
    expect(load).toBeGreaterThan(apply);
  });

  it('always loads the game and never the phone notice', () => {
    expect(main.match(/loadChunk\(/g)).toHaveLength(1);
    expect(main).toContain("import('./app/startGame')");
    expect(main).not.toMatch(/PhoneNotice|isPhone\(/);
  });

  it('keeps the base stylesheet import', () => {
    expect(main).toContain("import './ui/theme.css';");
  });
});

describe('the game start (src/app/game.tsx), mobile Task 7', () => {
  // startGame needs WebGL and the whole page, so this keeps its one Stage line honest without a
  // browser: the Stage starts at the same device defaults as the App, and learns it is on a phone.
  const game = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../src/app/game.tsx'), 'utf8');

  it('builds the one Stage with the device defaults and the phone flag', () => {
    expect(game.match(/new Stage\(/g)).toHaveLength(1);
    expect(game).toContain('const phone = isPhoneDevice();');
    expect(game).toContain('new Stage(canvas, loadSettings(undefined, deviceDefaults(phone)).quality, { phone })');
  });
});

