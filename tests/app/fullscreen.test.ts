// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { browserDisplayMode, phoneFullscreen } from '../../src/app/fullscreen';
import type { FullscreenEnv } from '../../src/app/fullscreen';

/** A fake document: `<html>` with a spy `requestFullscreen` the test settles by hand. */
interface FakeDoc {
  fullscreenEnabled: boolean;
  fullscreenElement: unknown;
  documentElement: { requestFullscreen?: Mock<(o?: FullscreenOptions) => Promise<void>> };
}

interface Deferred { resolve(): void; reject(e: unknown): void }

let doc: FakeDoc;
let pending: Deferred[];
let lock: Mock<(o: string) => Promise<void>>;
let mode: 'browser' | 'standalone' | 'fullscreen';
let unhandled: unknown[];
const onUnhandled = (reason: unknown): void => { unhandled.push(reason); };

function request(): Promise<void> {
  return new Promise<void>((resolve, reject) => { pending.push({ resolve, reject }); });
}

function env(over: Partial<FullscreenEnv> = {}): FullscreenEnv {
  return {
    doc: doc as unknown as Document,
    orientation: { lock },
    displayMode: () => mode,
    ...over,
  };
}

/** Lets every queued promise callback run. */
async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

beforeEach(() => {
  pending = [];
  mode = 'browser';
  unhandled = [];
  process.on('unhandledRejection', onUnhandled);
  doc = {
    fullscreenEnabled: true,
    fullscreenElement: null,
    documentElement: { requestFullscreen: vi.fn(request) },
  };
  lock = vi.fn(() => Promise.resolve());
});

afterEach(async () => {
  await new Promise((r) => setTimeout(r, 0));
  process.off('unhandledRejection', onUnhandled);
  expect(unhandled).toEqual([]);
});

const requests = (): number => doc.documentElement.requestFullscreen?.mock.calls.length ?? 0;

describe('phoneFullscreen', () => {
  it('asks <html> for full screen with the browser bars hidden on the first gesture, then locks landscape once it is granted', async () => {
    const fs = phoneFullscreen(env());
    fs.onGesture();
    expect(doc.documentElement.requestFullscreen).toHaveBeenCalledTimes(1);
    expect(doc.documentElement.requestFullscreen).toHaveBeenCalledWith({ navigationUI: 'hide' });
    // Not before the request is granted: Chrome refuses a lock outside full screen.
    await flush();
    expect(lock).not.toHaveBeenCalled();
    doc.fullscreenElement = doc.documentElement;
    pending[0]?.resolve();
    await flush();
    expect(lock).toHaveBeenCalledTimes(1);
    expect(lock).toHaveBeenCalledWith('landscape');
  });

  it('asks once for the three events of one tap while the request is pending', () => {
    const fs = phoneFullscreen(env());
    fs.onGesture(); // pointerup
    fs.onGesture(); // touchend
    fs.onGesture(); // click
    expect(requests()).toBe(1);
  });

  it('does not ask again while the page is in full screen', async () => {
    const fs = phoneFullscreen(env());
    fs.onGesture();
    doc.fullscreenElement = doc.documentElement;
    pending[0]?.resolve();
    await flush();
    fs.onGesture();
    fs.onGesture();
    expect(requests()).toBe(1);
  });

  it('does not ask when the page is already in full screen at the first gesture', () => {
    doc.fullscreenElement = doc.documentElement;
    phoneFullscreen(env()).onGesture();
    expect(requests()).toBe(0);
  });

  it('asks again on the next gesture after full screen is left', async () => {
    const fs = phoneFullscreen(env());
    fs.onGesture();
    doc.fullscreenElement = doc.documentElement;
    pending[0]?.resolve();
    await flush();
    doc.fullscreenElement = null; // the parent swiped out
    fs.onGesture();
    expect(requests()).toBe(2);
    expect(doc.documentElement.requestFullscreen).toHaveBeenLastCalledWith({ navigationUI: 'hide' });
  });

  it('swallows a refused request, never locks, and asks again on the next gesture', async () => {
    const fs = phoneFullscreen(env());
    fs.onGesture();
    pending[0]?.reject(new TypeError('Permissions check failed'));
    await flush();
    expect(lock).not.toHaveBeenCalled();
    fs.onGesture();
    expect(requests()).toBe(2);
  });

  it('swallows a request that throws at once', async () => {
    doc.documentElement.requestFullscreen = vi.fn(() => { throw new TypeError('not allowed'); });
    const fs = phoneFullscreen(env());
    expect(() => fs.onGesture()).not.toThrow();
    await flush();
    expect(lock).not.toHaveBeenCalled();
    fs.onGesture();
    expect(doc.documentElement.requestFullscreen).toHaveBeenCalledTimes(2);
  });

  it('swallows a refused orientation lock', async () => {
    lock = vi.fn(() => Promise.reject(new DOMException('lock not supported', 'NotSupportedError')));
    const fs = phoneFullscreen(env());
    fs.onGesture();
    doc.fullscreenElement = doc.documentElement;
    pending[0]?.resolve();
    await flush();
    expect(lock).toHaveBeenCalledTimes(1);
  });

  it('swallows an orientation lock that throws at once', async () => {
    lock = vi.fn(() => { throw new TypeError('no lock'); });
    const fs = phoneFullscreen(env());
    fs.onGesture();
    pending[0]?.resolve();
    await flush();
    expect(lock).toHaveBeenCalledTimes(1);
  });

  it('is fine with no orientation, or an orientation without lock', async () => {
    for (const orientation of [undefined, {}]) {
      pending = [];
      const fs = phoneFullscreen(env({ orientation }));
      fs.onGesture();
      pending[0]?.resolve();
      await flush();
    }
    expect(requests()).toBe(2);
  });

  it('does nothing where <html> has no requestFullscreen (iPhone)', async () => {
    const real = doc.documentElement.requestFullscreen;
    delete doc.documentElement.requestFullscreen;
    const fs = phoneFullscreen(env());
    expect(() => fs.onGesture()).not.toThrow();
    // Let any queued callback run: without the guard the lock would be tried a tick later.
    await flush();
    expect(lock).not.toHaveBeenCalled();
    // Nothing was left pending: once the browser can ask, the next tap does.
    doc.documentElement.requestFullscreen = real;
    fs.onGesture();
    expect(requests()).toBe(1);
  });

  it('does nothing when full screen is not enabled', () => {
    doc.fullscreenEnabled = false;
    phoneFullscreen(env()).onGesture();
    expect(requests()).toBe(0);
  });

  for (const m of ['standalone', 'fullscreen'] as const) {
    it(`does nothing in the ${m} display mode (launched from the Home Screen)`, () => {
      mode = m;
      phoneFullscreen(env()).onGesture();
      expect(requests()).toBe(0);
    });
  }
});

describe('browserDisplayMode', () => {
  const media = (matching: string[]) => (q: string): MediaQueryList => ({ matches: matching.includes(q) } as MediaQueryList);

  it('is browser in a plain tab', () => {
    expect(browserDisplayMode({ matchMedia: media([]), navigator: {} })).toBe('browser');
  });

  it('is fullscreen when display-mode fullscreen matches', () => {
    expect(browserDisplayMode({ matchMedia: media(['(display-mode: fullscreen)']), navigator: {} })).toBe('fullscreen');
  });

  it('is standalone when display-mode standalone matches', () => {
    expect(browserDisplayMode({ matchMedia: media(['(display-mode: standalone)']), navigator: {} })).toBe('standalone');
  });

  it("is standalone when iOS says navigator.standalone, even if the media query does not", () => {
    expect(browserDisplayMode({ matchMedia: media([]), navigator: { standalone: true } })).toBe('standalone');
    expect(browserDisplayMode({ matchMedia: media([]), navigator: { standalone: false } })).toBe('browser');
  });

  it('is browser where matchMedia is missing', () => {
    expect(browserDisplayMode({ navigator: {} })).toBe('browser');
  });
});
