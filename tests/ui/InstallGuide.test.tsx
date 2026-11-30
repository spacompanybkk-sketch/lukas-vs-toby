// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InstallGuide, needsInstallGuide } from '../../src/ui/InstallGuide';
import type { InstallEnv } from '../../src/ui/InstallGuide';
import { ADD_HOME, DIGITS, FULL_SCREEN, HOME_GRID, KEY_CARD, SHARE } from '../../src/ui/installPictures';
import { setUiSound } from '../../src/ui/uiSound';
import type { PixelArt } from '../../src/ui/hud/PixelIcon';

const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1';
const ANDROID_CHROME = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
/** iPadOS asks for desktop sites by default: its UA reads like a Mac. */
const IPAD_DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const DESKTOP_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const iphoneTab: InstallEnv = { phone: true, ua: IPHONE_SAFARI, platform: 'iPhone', standalone: false, displayMode: 'browser' };

describe('needsInstallGuide (who sees the guide)', () => {
  it('shows in an iPhone Safari tab', () => {
    expect(needsInstallGuide(iphoneTab)).toBe(true);
  });

  it('shows in an iPhone Chrome tab (CriOS adds to the Home Screen from its share menu too)', () => {
    expect(needsInstallGuide({ ...iphoneTab, ua: IPHONE_CHROME })).toBe(true);
  });

  it('shows on an iPhone whose UA hides the model but whose platform says iPhone', () => {
    expect(needsInstallGuide({ ...iphoneTab, ua: 'Mozilla/5.0 (Mobile)' })).toBe(true);
  });

  it('shows on an iPod touch, told by its UA or by its platform', () => {
    const ipodUa = IPHONE_SAFARI.replace(/iPhone/g, 'iPod touch');
    expect(needsInstallGuide({ ...iphoneTab, ua: ipodUa, platform: '' })).toBe(true);
    expect(needsInstallGuide({ ...iphoneTab, ua: 'Mozilla/5.0 (Mobile)', platform: 'iPod touch' })).toBe(true);
  });

  it('does not show when launched from the Home Screen (navigator.standalone true)', () => {
    expect(needsInstallGuide({ ...iphoneTab, standalone: true })).toBe(false);
  });

  it('does not show in the standalone or fullscreen display mode', () => {
    expect(needsInstallGuide({ ...iphoneTab, displayMode: 'standalone' })).toBe(false);
    expect(needsInstallGuide({ ...iphoneTab, displayMode: 'fullscreen' })).toBe(false);
  });

  it('shows when navigator.standalone is not there at all (a browser that does not report it)', () => {
    expect(needsInstallGuide({ ...iphoneTab, standalone: undefined })).toBe(true);
  });

  it('does not show on Android Chrome (full screen comes from the first tap there)', () => {
    expect(needsInstallGuide({ phone: true, ua: ANDROID_CHROME, platform: 'Linux armv81', standalone: undefined, displayMode: 'browser' })).toBe(false);
  });

  it('does not show on an iPad (desktop UA, touch, not a phone)', () => {
    expect(needsInstallGuide({ phone: false, ua: IPAD_DESKTOP, platform: 'MacIntel', standalone: false, displayMode: 'browser' })).toBe(false);
  });

  it('does not show on a desktop', () => {
    expect(needsInstallGuide({ phone: false, ua: DESKTOP_CHROME, platform: 'MacIntel', standalone: undefined, displayMode: 'browser' })).toBe(false);
  });

  it('does not show without the phone device class, even with an iPhone UA', () => {
    expect(needsInstallGuide({ ...iphoneTab, phone: false })).toBe(false);
  });
});

describe('the pictures', () => {
  const all = { SHARE, ADD_HOME, HOME_GRID, KEY_CARD, FULL_SCREEN, ONE: DIGITS[0], TWO: DIGITS[1], THREE: DIGITS[2] };
  for (const [name, art] of Object.entries(all) as [string, PixelArt][]) {
    it(`${name} is a rectangular grid whose every pixel has a colour`, () => {
      const w = art.rows[0]?.length ?? 0;
      expect(w).toBeGreaterThan(0);
      for (const row of art.rows) {
        expect(row.length).toBe(w);
        for (const ch of row) if (ch !== '.') expect(art.palette[ch], `${name}: ${ch}`).toBeDefined();
      }
    });
  }

  it("draws the game's square on the Home Screen in the real app icon's colours", () => {
    // tools/app-icons.mjs: a green Peashooter and a grey-green zombie on sky, inside the yellow glow.
    const ring = HOME_GRID.rows.map((row) => row.indexOf('y')).find((i) => i >= 0) ?? -1;
    const top = HOME_GRID.rows.findIndex((row) => row.includes('y'));
    const inner = HOME_GRID.rows.slice(top + 1, top + 4).map((row) => row.slice(ring + 1, ring + 4));
    const colours = new Set(inner.join('').split('').map((ch) => HOME_GRID.palette[ch]?.toUpperCase()));
    expect(colours).toEqual(new Set(['#58C13B', '#9DB08E', '#5EC8FF']));
    // Plant top left, zombie bottom right.
    expect(HOME_GRID.palette[inner[0]?.charAt(0) ?? '']?.toUpperCase()).toBe('#58C13B');
    expect(HOME_GRID.palette[inner[2]?.charAt(2) ?? '']?.toUpperCase()).toBe('#9DB08E');
  });

  it('has three number pictures, 1 2 3, all different', () => {
    expect(DIGITS).toHaveLength(3);
    expect(new Set(DIGITS.map((d) => d.rows.join('|'))).size).toBe(3);
  });
});

let root: HTMLElement;

beforeEach(() => {
  root = document.createElement('div');
  document.body.appendChild(root);
});

afterEach(() => {
  act(() => render(null, root));
  root.remove();
  setUiSound(null);
});

/** Every non-blank text node in the layer, aria-hidden boxes included: the guide has none at all. */
function textNodes(el: Element): string[] {
  const out: string[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
    const text = (n.textContent ?? '').trim();
    if (text !== '') out.push(text);
  }
  return out;
}

describe('<InstallGuide>', () => {
  it('is a full-screen layer with three numbered pictures in order and a big leaf ▶', () => {
    act(() => render(<InstallGuide onPlay={() => {}} />, root));
    const layer = root.querySelector<HTMLElement>('[data-screen="install"]');
    expect(layer).not.toBeNull();
    expect(layer?.classList.contains('layer')).toBe(true);
    const steps = [...root.querySelectorAll<HTMLElement>('[data-install-step]')];
    expect(steps.map((s) => s.dataset.installStep)).toEqual(['1', '2', '3']);
    for (const step of steps) {
      expect(step.querySelector('[data-install-num] svg')).not.toBeNull();
      expect(step.querySelectorAll('svg.install__pic').length).toBeGreaterThan(0);
    }
    // 1: the share square with the glove pointing at it; 2: Add to Home Screen; 3: the Home Screen and the players' card.
    expect(steps[0]?.querySelector('[data-pic="share"]')).not.toBeNull();
    expect(steps[0]?.querySelector('[data-pic="glove"]')).not.toBeNull();
    expect(steps[1]?.querySelector('[data-pic="add-home"]')).not.toBeNull();
    expect(steps[2]?.querySelector('[data-pic="home-grid"]')).not.toBeNull();
    expect(steps[2]?.querySelector('[data-pic="key-card"]')).not.toBeNull();
    const play = root.querySelector<HTMLButtonElement>('[data-action="play-here"]');
    expect(play).not.toBeNull();
    expect(play?.tagName).toBe('BUTTON');
    expect(play?.classList.contains('btn--big')).toBe(true);
    expect(play?.classList.contains('pal-leaf')).toBe(true);
    expect(play?.querySelector('.ico--play')).not.toBeNull();
  });

  it('has no text nodes at all, not even inside aria-hidden pictures (labels are for screen readers)', () => {
    act(() => render(<InstallGuide onPlay={() => {}} />, root));
    const layer = root.querySelector('[data-screen="install"]') as HTMLElement;
    expect(textNodes(layer)).toEqual([]);
    for (const svg of layer.querySelectorAll('svg')) expect(svg.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(layer.querySelector('[data-action="play-here"]')?.getAttribute('aria-label')).toBeTruthy();
  });

  it('▶ plays the button sound and calls onPlay, once per tap', () => {
    const onPlay = vi.fn();
    const sound = vi.fn();
    setUiSound(sound);
    act(() => render(<InstallGuide onPlay={onPlay} />, root));
    act(() => root.querySelector<HTMLElement>('[data-action="play-here"]')?.click());
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(sound).toHaveBeenCalledWith('click');
    expect(sound).toHaveBeenCalledTimes(1);
  });

  it('taps on the pictures do nothing (only ▶ goes on)', () => {
    const onPlay = vi.fn();
    act(() => render(<InstallGuide onPlay={onPlay} />, root));
    for (const step of root.querySelectorAll<HTMLElement>('[data-install-step]')) act(() => step.click());
    act(() => root.querySelector<HTMLElement>('[data-screen="install"]')?.click());
    expect(onPlay).not.toHaveBeenCalled();
  });
});

describe('installGuide.css', () => {
  /**
   * Top-level rules of a stylesheet with no nesting: [selector, body]. Comments inside a body are
   * kept; anything outside a rule (a comment, an at-rule) is returned as an empty-bodied "rule".
   */
  function topLevel(css: string): { selector: string; outside: string }[] {
    const out: { selector: string; outside: string }[] = [];
    let i = 0;
    while (i < css.length) {
      const open = css.indexOf('{', i);
      if (open < 0) { out.push({ selector: '', outside: css.slice(i) }); break; }
      const close = css.indexOf('}', open);
      expect(css.slice(open + 1, close)).not.toContain('{');
      out.push({ selector: css.slice(i, open).trim(), outside: '' });
      i = close + 1;
    }
    return out;
  }

  it('is phone-only: every rule (every selector in a list) starts with :root[data-device=\'phone\'], with nothing outside a rule', () => {
    const css = readFileSync(`${process.cwd()}/src/ui/installGuide.css`, 'utf8');
    const rules = topLevel(css);
    expect(rules.length).toBeGreaterThan(5);
    for (const { selector, outside } of rules) {
      expect(outside.trim()).toBe('');
      if (selector === '') continue;
      for (const part of selector.split(',')) expect(part.trim().startsWith(":root[data-device='phone'] ")).toBe(true);
    }
  });
});
