import { browserDisplayMode } from '../app/fullscreen';
import type { DisplayMode } from '../app/fullscreen';
import { isPhoneDevice } from '../app/device';
import { GLOVE } from './hud/PointingHand';
import { PixelIcon } from './hud/PixelIcon';
import type { PixelArt } from './hud/PixelIcon';
import { ADD_HOME, DIGITS, HOME_GRID, KEY_CARD, NEXT_ARROW, SHARE } from './installPictures';
import { uiSound } from './uiSound';
import './installGuide.css';

/**
 * The iPhone install guide (spec §5.3, Ruling 3). iPhone Safari cannot go full screen in a tab; a
 * game added to the Home Screen and launched from there can. So in an iPhone browser tab, before
 * the Title, three numbered pictures show the way (share, Add to Home Screen, open it and log in
 * again), with a big ▶ that plays here in the tab instead. No words: the labels are for adults'
 * screen readers. The ▶ is not remembered: the guide comes back on the next load.
 */

export interface InstallEnv {
  /** The page was marked a phone (`isPhoneDevice`). */
  phone: boolean;
  ua: string;
  platform: string;
  /** `navigator.standalone`: true when launched from the Home Screen (iOS only; else missing). */
  standalone: boolean | undefined;
  displayMode: DisplayMode;
}

/** iPhone or iPod: the UA says so, or (a UA with the model hidden) the platform does. */
const IOS_UA = /iPhone|iPod/;
const IOS_PLATFORM = /^(iPhone|iPod)/;

/**
 * Whether to show the guide: a phone, on iOS (any browser there adds to the Home Screen through its
 * share menu), in a browser tab (not launched from the Home Screen). An iPad is not a phone, and
 * Android goes full screen on the first tap instead.
 */
export function needsInstallGuide(env: InstallEnv): boolean {
  if (!env.phone) return false;
  if (!IOS_UA.test(env.ua) && !IOS_PLATFORM.test(env.platform)) return false;
  if (env.standalone === true) return false;
  return env.displayMode === 'browser';
}

/** The real browser's facts. Read only on a phone (`installGuideAtLoad`). */
export function browserInstallEnv(): InstallEnv {
  const nav = navigator as Navigator & { standalone?: boolean };
  return {
    phone: isPhoneDevice(),
    ua: nav.userAgent ?? '',
    platform: nav.platform ?? '',
    standalone: nav.standalone,
    displayMode: browserDisplayMode(window as unknown as Parameters<typeof browserDisplayMode>[0]),
  };
}

/** Whether this page load opens on the guide. Without `data-device` nothing else is read. */
export function installGuideAtLoad(): boolean {
  return isPhoneDevice() && needsInstallGuide(browserInstallEnv());
}

function Pic({ art, name, wide = false }: { art: PixelArt; name: string; wide?: boolean }) {
  return (
    <span data-pic={name} class={`install__picbox${wide ? ' install__picbox--wide' : ''}`} aria-hidden="true">
      <PixelIcon art={art} class="install__pic" />
    </span>
  );
}

function Step({ n, label, children }: { n: 1 | 2 | 3; label: string; children: preact.ComponentChildren }) {
  return (
    <div data-install-step={String(n)} class="install__step panel px pal-cream" role="img" aria-label={label}>
      <span data-install-num class="install__num" aria-hidden="true">
        <PixelIcon art={DIGITS[n - 1] as PixelArt} class="install__digit" />
      </span>
      {children}
    </div>
  );
}

function Then() {
  return (
    <span class="install__then" aria-hidden="true">
      <PixelIcon art={NEXT_ARROW} class="install__arrow" />
    </span>
  );
}

export function InstallGuide({ onPlay }: { onPlay(): void }) {
  return (
    <div data-screen="install" class="layer install" role="dialog" aria-label="Add the game to your Home Screen for full screen">
      <div class="install__body">
        <div class="install__steps">
          <Step n={1} label="Tap the Share button">
            <span class="install__pointed">
              <span data-pic="glove" class="install__glove" aria-hidden="true"><PixelIcon art={GLOVE} class="install__pic" /></span>
              <Pic art={SHARE} name="share" />
            </span>
          </Step>
          <Then />
          <Step n={2} label="Tap Add to Home Screen">
            <Pic art={ADD_HOME} name="add-home" />
          </Step>
          <Then />
          <Step n={3} label="Open the game from your Home Screen, then log in again">
            <Pic art={HOME_GRID} name="home-grid" wide />
            <Pic art={KEY_CARD} name="key-card" />
          </Step>
        </div>
        <button
          type="button" data-action="play-here" aria-label="Play here in the browser" class="btn btn--big pal-leaf install__play"
          onClick={() => { uiSound('click'); onPlay(); }}
        >
          <span class="ico ico--play" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
