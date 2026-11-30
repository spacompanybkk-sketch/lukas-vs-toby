// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { session } from '../../src/app/session';
import { go } from '../../src/app/store';
import { FakeDatabase } from '../../src/cloud/fakeCloud';
import { createFakeCloud } from '../../src/cloud/restClient';
import { Players, gridLayout, phoneGridArea } from '../../src/ui/screens/Players';
import { MemoryStorage } from '../progress/memoryStorage';

// Mobile Task 13: the players' grid on a phone is laid out inside the gutters (a notch takes 47 or
// 59 px each side in landscape), under the back button and over the lock, with room for the ring
// of the player last used. Anywhere else the grid is laid out exactly as before.

describe('phoneGridArea', () => {
  it('is the screen inside the gutters, under the back button, over the lock, less the ring', () => {
    // 667×375, no notch: gutters 10 / 6 / 6.
    expect(phoneGridArea({ w: 667, h: 375 }, { x: 10, top: 6, bottom: 6 }, false)).toEqual({ w: 627, h: 215 });
    // 932×430 with the notch insets t0/r59/b21/l59.
    expect(phoneGridArea({ w: 932, h: 430 }, { x: 59, top: 6, bottom: 21 }, false)).toEqual({ w: 794, h: 255 });
  });

  it('offline it also keeps clear of the guest Play under the grid', () => {
    expect(phoneGridArea({ w: 667, h: 375 }, { x: 10, top: 6, bottom: 6 }, true)).toEqual({ w: 627, h: 191 });
  });
});

let root: HTMLElement;
const html = document.documentElement;

function size(w: number, h: number): void {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });
}

beforeEach(() => {
  const clock = { t: 1_762_900_000_000 };
  const db = new FakeDatabase({ now: () => clock.t });
  session.configure({ cloud: createFakeCloud(db), storage: new MemoryStorage(), now: () => clock.t, window: null, document: null });
  go({ name: 'players' });
  root = document.createElement('div');
  document.body.appendChild(root);
});

afterEach(() => {
  act(() => render(null, root));
  root.remove();
  session.dispose();
  delete html.dataset.device;
  for (const k of ['--gutter-x', '--gutter-top', '--gutter-bottom']) html.style.removeProperty(k);
});

/** Mia, Ana and Ben made on the cloud, then the grid: Lukas, Toby, the three and "+" (6 tiles). */
async function grid(): Promise<{ cols: number; tile: number }> {
  for (const [name, pic] of [['Mia', 'hotTopic'], ['Ana', 'sunflower'], ['Ben', 'brainEater']] as const) {
    const r = await session.create(name, pic, '111');
    if (typeof r !== 'object') throw new Error(`create ${name}: ${r}`);
    session.logout();
  }
  act(() => render(<Players />, root));
  let el: HTMLElement | null = null;
  await vi.waitFor(async () => {
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    el = root.querySelector<HTMLElement>('.players__grid');
    if (root.querySelectorAll('[data-player]').length !== 5) throw new Error('roster not in yet');
  }, { timeout: 3000, interval: 5 });
  const g = el as unknown as HTMLElement;
  const cols = g.style.gridTemplateColumns.match(/repeat\((\d+),/);
  return { cols: Number(cols?.[1]), tile: parseFloat(g.style.getPropertyValue('--tile')) };
}

describe('the players grid on a phone', () => {
  it('stays inside a notch’s gutters at 844×390 (47 px each side)', async () => {
    html.dataset.device = 'phone';
    html.style.setProperty('--gutter-x', '47px');
    html.style.setProperty('--gutter-top', '6px');
    html.style.setProperty('--gutter-bottom', '21px');
    size(844, 390);
    const { cols, tile } = await grid();
    const area = phoneGridArea({ w: 844, h: 390 }, { x: 47, top: 6, bottom: 21 }, false);
    expect({ cols, tile }).toEqual({ cols: gridLayout(6, area.w, area.h).cols, tile: gridLayout(6, area.w, area.h).size });
    expect(cols * tile + (cols - 1) * 12).toBeLessThanOrEqual(844 - 2 * 47);
    expect(tile).toBeGreaterThanOrEqual(64);
  });

  it('without the phone mark the grid is laid out exactly as before (iPad 1024×704)', async () => {
    html.style.setProperty('--gutter-x', '47px'); // no effect off a phone
    size(1024, 704);
    const { cols, tile } = await grid();
    const top = Math.max(56, Math.min(88, 704 * 0.09)) + 28;
    expect({ cols, tile }).toEqual({ cols: gridLayout(6, 1024 - 40, 704 - top - 80).cols, tile: gridLayout(6, 1024 - 40, 704 - top - 80).size });
  });
});
