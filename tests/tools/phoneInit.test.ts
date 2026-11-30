// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { isPhoneProject, phoneInit } from '../../e2e/phone/init';

// The phone projects' init script (e2e/phone/init.ts), run here on happy-dom's window. Each case
// runs in a fresh copy of the prototypes it touches, put back afterwards.

type Proto = Record<string, unknown>;

function withFreshWindow(search: string, run: () => void): void {
  const protos = [Element.prototype, HTMLElement.prototype] as unknown as Proto[];
  const saved = protos.map((p) => ({ ...Object.getOwnPropertyDescriptors(p) }));
  const matchMedia = window.matchMedia;
  const standalone = Object.getOwnPropertyDescriptor(Navigator.prototype, 'standalone');
  // A browser with element full screen (as Playwright's WebKit has), to see the script take it away.
  (Element.prototype as unknown as Proto).requestFullscreen = () => Promise.resolve();
  (Element.prototype as unknown as Proto).webkitRequestFullscreen = () => undefined;
  window.history.replaceState(null, '', `/${search}`);
  try {
    run();
  } finally {
    protos.forEach((p, i) => {
      for (const key of Object.getOwnPropertyNames(p)) if (!(key in saved[i]!)) delete p[key];
      Object.defineProperties(p, saved[i]!);
    });
    window.matchMedia = matchMedia;
    if (standalone) Object.defineProperty(Navigator.prototype, 'standalone', standalone);
    else delete (Navigator.prototype as unknown as Proto).standalone;
  }
}

describe('phone init script', () => {
  it('the phone projects are the ones named phone-*', () => {
    expect(isPhoneProject('phone-chromium')).toBe(true);
    expect(isPhoneProject('phone-webkit')).toBe(true);
    expect(isPhoneProject('ipad')).toBe(false);
    expect(isPhoneProject('desktop')).toBe(false);
  });

  it('(any-pointer: fine) answers false; every other query is the browser\'s own', () => {
    withFreshWindow('?cloud=fake', () => {
      const asked: string[] = [];
      window.matchMedia = ((q: string) => {
        asked.push(q);
        return { matches: true, media: q } as MediaQueryList;
      }) as typeof window.matchMedia;
      phoneInit({ webkit: false });
      expect(window.matchMedia('(any-pointer: fine)').matches).toBe(false);
      expect(window.matchMedia('(any-pointer:fine)').matches).toBe(false);
      expect(window.matchMedia('(orientation: landscape)').matches).toBe(true);
      expect(asked).toContain('(orientation: landscape)');
    });
  });

  it('Chromium (Android) keeps element full screen and gets no navigator.standalone', () => {
    withFreshWindow('?cloud=fake', () => {
      phoneInit({ webkit: false });
      expect(typeof document.documentElement.requestFullscreen).toBe('function');
      expect((navigator as Navigator & { standalone?: boolean }).standalone).toBeUndefined();
    });
  });

  it('WebKit as an iPhone tab: no element full screen, navigator.standalone false', () => {
    withFreshWindow('?debug&cloud=fake', () => {
      phoneInit({ webkit: true });
      const html = document.documentElement as unknown as Proto;
      expect(html.requestFullscreen).toBeUndefined();
      expect(html.webkitRequestFullscreen).toBeUndefined();
      expect((navigator as Navigator & { standalone?: boolean }).standalone).toBe(false);
    });
  });

  it('WebKit launched from the Home Screen (?standalone=1): navigator.standalone true', () => {
    withFreshWindow('?debug&cloud=fake&standalone=1', () => {
      phoneInit({ webkit: true });
      expect((navigator as Navigator & { standalone?: boolean }).standalone).toBe(true);
    });
  });
});
