/**
 * Android full screen on the first tap (spec §5.4). On a phone, every user activation offers
 * `onGesture`; if the page may go full screen and is not already, `<html>` asks for it with the
 * browser bars hidden, and once that is granted the screen is locked to landscape. After any exit
 * the next tap asks again. Every refusal is swallowed: a page that stays in the tab still plays.
 *
 * iPhone Safari has no element `requestFullscreen`, so this does nothing there (the install guide
 * is the iPhone route). Launched from the Home Screen (standalone or fullscreen display mode) the
 * page is already as full as it gets, so it does not ask.
 */

export type DisplayMode = 'browser' | 'standalone' | 'fullscreen';

export interface FullscreenEnv {
  doc: Document;
  /** `screen.orientation`; `lock` is missing on some browsers and refused outside full screen. */
  orientation?: { lock?(o: string): Promise<void> };
  displayMode(): DisplayMode;
}

export interface PhoneFullscreen {
  onGesture(): void;
}

type Requestable = { requestFullscreen?: (o?: FullscreenOptions) => Promise<void> | void };

/** Runs `f`, turning a throw or a rejection into nothing at all. */
function quietly(f: () => Promise<void> | void): Promise<void> {
  try {
    return Promise.resolve(f()).catch(() => {});
  } catch {
    return Promise.resolve();
  }
}

export function phoneFullscreen(env: FullscreenEnv): PhoneFullscreen {
  // One tap fires pointerup, touchend and click: a request still on its way is not repeated.
  let pending = false;
  return {
    onGesture(): void {
      const { doc } = env;
      if (pending || !doc.fullscreenEnabled || doc.fullscreenElement) return;
      const html = doc.documentElement as Requestable;
      if (typeof html.requestFullscreen !== 'function') return;
      const mode = env.displayMode();
      if (mode === 'standalone' || mode === 'fullscreen') return;
      pending = true;
      let granted = false;
      void quietly(async () => {
        await html.requestFullscreen?.({ navigationUI: 'hide' });
        granted = true;
      }).then(() => {
        pending = false;
        if (!granted) return;
        const orientation = env.orientation;
        if (orientation === undefined || typeof orientation.lock !== 'function') return;
        return quietly(() => orientation.lock?.('landscape'));
      });
    },
  };
}

/** The window's display mode: a Home Screen launch reads standalone or fullscreen, a tab browser. */
export function browserDisplayMode(win: {
  matchMedia?: (q: string) => MediaQueryList;
  navigator: { standalone?: boolean };
}): DisplayMode {
  const matches = (q: string): boolean => {
    try {
      return win.matchMedia?.(q).matches === true;
    } catch {
      return false;
    }
  };
  if (matches('(display-mode: fullscreen)')) return 'fullscreen';
  if (matches('(display-mode: standalone)') || win.navigator.standalone === true) return 'standalone';
  return 'browser';
}

/** The real browser: this document, `screen.orientation` and the window's display mode. */
export function browserFullscreenEnv(): FullscreenEnv {
  const orientation = typeof screen === 'undefined'
    ? undefined
    : (screen.orientation as unknown as FullscreenEnv['orientation']) ?? undefined;
  return {
    doc: document,
    orientation,
    displayMode: () => browserDisplayMode(window as unknown as Parameters<typeof browserDisplayMode>[0]),
  };
}
