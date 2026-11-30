import { expect, test } from '../fixtures';
import type { Page } from '../fixtures';
import { frames, glContexts, forceResult, plantAt, snapshot, tilePoint, waitLive } from '../helpers';
import {
  PRO_MAX, SE, closePhone, logInByTaps, neutralPoint, newPhonePage, openPhoneTitle, press, settle,
} from './helpers';
import type { PhoneSize } from './helpers';

// Mobile Task 15 (spec §12.1): the whole game by fingers on a phone. Every way through is a tap
// (Playwright's touchscreen: real touch events through the browser's input pipeline) or a finger
// drag (CDP touch), never a mouse click, `element.click()` or a dispatched event: the page records
// every pointer and every click it gets, and the test fails on a mouse pointer or an untrusted
// click. The debug hooks only set things up (coins, a dealt spell, a charged hero) and let time
// pass (fastForward: the sim's own steps, quicker than the clock); they never press anything.
// Also: one WebGL context throughout, the GPU's geometry count flat across five level ↔ map
// round trips, no console error; and the phone's own guards: no pinch or double-tap zoom, no
// selection or callout on a long press, no pull-to-refresh, and no history to swipe back through.
// phone-chromium only: a finger drag and the synthetic gestures need CDP (phone-webkit has a tap
// at most, and is blocked on this machine, spec Risk 1).

const chromiumOnly = (): void => {
  test.skip(test.info().project.use.browserName !== 'chromium', 'finger drags and gestures need CDP touch (Chromium)');
};

/** Records every pointer and click the page gets, from the first paint (see `fingersOnly`). */
function recordInput(): void {
  const log: string[] = [];
  (window as unknown as { __input: string[] }).__input = log;
  for (const type of ['pointerdown', 'pointerup'] as const) {
    document.addEventListener(type, (e) => log.push(`${type}:${(e as PointerEvent).pointerType}`), true);
  }
  document.addEventListener('click', (e) => log.push(`click:${e.isTrusted ? 'trusted' : 'untrusted'}`), true);
}

/** A phone page of `size` that records its input, on the fake cloud, at the Title (by ▶ if the guide shows). */
async function phoneAt(browser: Parameters<typeof newPhonePage>[0], size: PhoneSize): Promise<Awaited<ReturnType<typeof newPhonePage>>> {
  const phone = await newPhonePage(browser, test.info(), size);
  await phone.context.addInitScript(recordInput);
  await openPhoneTitle(phone.page);
  return phone;
}

/**
 * Every pointer the page got was a finger, and every click came from the browser's own input (a
 * tap), none from script. At least `min` fingers went down, so the check is not empty.
 */
async function fingersOnly(page: Page, min: number): Promise<void> {
  const log = await page.evaluate(() => (window as unknown as { __input: string[] }).__input);
  const downs = log.filter((e) => e.startsWith('pointerdown:'));
  expect(downs.length, 'fingers went down').toBeGreaterThanOrEqual(min);
  expect(log.filter((e) => /^pointer(down|up):/.test(e) && !e.endsWith(':touch')), 'pointers that were not a finger').toEqual([]);
  expect(log.filter((e) => e === 'click:untrusted'), 'clicks made by script').toEqual([]);
}

/** A finger tap on the middle of a tile. */
async function tapTile(page: Page, lane: number, col: number): Promise<void> {
  const at = await tilePoint(page, lane, col);
  await page.touchscreen.tap(at.x, at.y);
}

/** One finger from the middle of `selector` to the middle of a tile, then up (CDP touch, as Android sends it). */
async function dragToTile(page: Page, selector: string, lane: number, col: number): Promise<void> {
  const box = (await page.locator(selector).first().boundingBox())!;
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const to = await tilePoint(page, lane, col);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number, y?: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y: y as number, id: 1 }] });
  await touch('touchStart', from.x, from.y);
  for (let i = 1; i <= 12; i++) {
    await touch('touchMove', from.x + ((to.x - from.x) * i) / 12, from.y + ((to.y - from.y) * i) / 12);
    await frames(page, 1);
  }
  await touch('touchEnd');
  await cdp.detach();
}

/** Time passes (the sim's own steps, no input) until the card can be played again. */
async function cardReady(page: Page, key: string): Promise<void> {
  await expect.poll(async () => {
    await page.evaluate(() => (window.__lvt as any).fastForward(15));
    return page.locator(`[data-hud="tray"] [data-card="${key}"]`).evaluate((el) => !el.classList.contains('is-recharging') && !el.classList.contains('is-disabled'));
  }, { timeout: 30_000, intervals: [50] }).toBe(true);
}

const unitsOf = (page: Page, faction: string): Promise<number> =>
  page.evaluate((f) => (window.__lvt as any).session.controller.match.state.units.filter((u: any) => u.faction === f).length, faction);

/** Time passes until the battle is decided; returns the winner. */
async function playOut(page: Page, step = 300, rounds = 60): Promise<string> {
  for (let i = 0; i < rounds; i++) {
    const winner = await page.evaluate((n) => {
      const lvt = window.__lvt as any;
      lvt.fastForward(n);
      return lvt.session.controller.match.state.winner as string | null;
    }, step);
    if (winner !== null) return winner;
  }
  throw new Error('the battle was not decided');
}

/** The map is open on the stage and every stone of the island is placed over its 3D twin. */
async function mapReady(page: Page): Promise<void> {
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window.__lvt as any).map?.isOpen)).toBe(true);
  await expect.poll(() => page.locator('[data-stone][data-placed]').count()).toBe(8);
}

/** Home → Play → Adventure → a side → the map, by taps. */
async function toMap(page: Page, side: 'plants' | 'zombies'): Promise<void> {
  await press(page.locator('[data-home="play"]'));
  await press(page.locator('[data-play="adventure"]'));
  await press(page.locator(`[data-screen="side"] [data-side="${side}"]`));
  await mapReady(page);
}

/** The map → Play → Home, by the back buttons. */
async function mapToHome(page: Page): Promise<void> {
  await press(page.locator('[data-screen="map"] [data-action="back"]'));
  await press(page.locator('[data-screen="play"] [data-action="back"]'));
  await expect(page.locator('[data-screen="home"]')).toBeVisible();
}

/** A stone, its level card and the card's PLAY, by taps; waits for the fight. */
async function startFromMap(page: Page, id: string): Promise<void> {
  await press(page.locator(`[data-stone="${id}"]`));
  await expect(page.locator(`[data-screen="level-card"][data-level="${id}"]`)).toBeVisible();
  await press(page.locator('[data-action="start-level"]'));
  await waitLive(page);
}

/** Pause, then Quit (armed by the first tap, done by the second), by taps. */
async function pauseAndQuit(page: Page): Promise<void> {
  await press(page.locator('[data-hud="pause"]'));
  await expect(page.locator('[data-screen="pause"]')).toBeVisible();
  expect((await snapshot(page)).paused).toBe(true);
  await press(page.locator('[data-screen="pause"] [data-action="quit"]'));
  await press(page.locator('[data-screen="pause"] [data-action="quit"]'));
}

for (const size of [SE, PRO_MAX]) {
  test(`${size.name}: by fingers only: players, the number pad, Home, p1-1 played to a win by taps and drags, ▶ next, Pause, the map, a Marketplace buy, the Almanac`, async ({ browser }) => {
    chromiumOnly();
    test.setTimeout(150_000);
    const phone = await phoneAt(browser, size);
    const { page } = phone;
    await logInByTaps(page);
    expect(await glContexts(page)).toBe(1);

    // The Adventure: p1-1 from its stone, the tutorial's glove followed by taps.
    await toMap(page, 'plants');
    await startFromMap(page, 'p1-1');
    const card = page.locator('[data-hud="tray"] [data-card="peashooter"]');
    await press(card);
    await expect(card).toHaveAttribute('aria-pressed', 'true');
    await tapTile(page, 2, 1);
    await expect.poll(async () => plantAt(await snapshot(page), 2, 1)?.key ?? null).toBe('peashooter');
    // Two more by dragging the card down to the lawn.
    for (const lane of [1, 3]) {
      await cardReady(page, 'peashooter');
      if (await card.getAttribute('aria-pressed') === 'true') await press(card); // the drag starts from a card not picked
      await dragToTile(page, '[data-hud="tray"] [data-card="peashooter"]', lane, 1);
      await expect.poll(async () => plantAt(await snapshot(page), lane, 1)?.key ?? null).toBe('peashooter');
    }
    expect(await playOut(page)).toBe('plants');
    await expect(page.locator('[data-level-result="p1-1"]')).toBeVisible({ timeout: 30_000 });

    // ▶ next: p1-2 starts; Pause and Quit lead to its map.
    await press(page.locator('[data-action="next-level"][data-next="p1-2"]'));
    await waitLive(page);
    expect(await page.evaluate(() => (window.__lvt as any).session.controller.levelId ?? null)).not.toBe('p1-1');
    await pauseAndQuit(page);
    await mapReady(page);
    await expect(page.locator('[data-stone="p1-1"]')).toHaveAttribute('data-stars', /[1-3]/);
    await mapToHome(page);

    // The Marketplace: a buy by a tap on "+".
    await page.evaluate(() => (window.__lvt as any).players.update((s: any) => ({ ...s, coins: 1000 })));
    await press(page.locator('[data-home="marketplace"]'));
    await expect(page.locator('[data-screen="marketplace"]')).toBeVisible();
    await press(page.locator('[data-buy="peashooter"]'));
    await expect(page.locator('[data-card="peashooter"] [data-pip].is-on')).toHaveCount(1);
    expect(Number(await page.locator('[data-coins]').getAttribute('data-coins'))).toBeLessThan(1000);
    await press(page.locator('[data-screen="marketplace"] [data-action="back"]'));
    await expect(page.locator('[data-screen="home"]')).toBeVisible();

    // The Almanac: another unit by a tap on its tile.
    await press(page.locator('[data-home="almanac"]'));
    await expect.poll(() => page.evaluate(() => (window.__lvt as any).almanac?.isOpen)).toBe(true);
    const shown = await page.locator('[data-screen="almanac"]').getAttribute('data-shown');
    const other = page.locator(`[data-unit]:not([data-unit="${shown}"])`).first();
    const key = await other.getAttribute('data-unit');
    await press(other);
    await expect(page.locator('[data-screen="almanac"]')).toHaveAttribute('data-shown', key!);
    await press(page.locator('[data-screen="almanac"] [data-action="back"]'));
    await expect(page.locator('[data-screen="home"]')).toBeVisible();

    expect(await glContexts(page)).toBe(1);
    await fingersOnly(page, 20);
    await closePhone(phone);
  });

  test(`${size.name}: by fingers only: Free Play (a plant, the shovel, Pause and Quit, Home), then a Quick Battle as the zombies (a drag, the hero, a spell, Pause, Home)`, async ({ browser }) => {
    chromiumOnly();
    test.setTimeout(150_000);
    const phone = await phoneAt(browser, size);
    const { page } = phone;
    await logInByTaps(page);

    // Free Play, the plants: a card and a tile, then the shovel digs it up again.
    await press(page.locator('[data-home="play"]'));
    await press(page.locator('[data-play="free"]'));
    await press(page.locator('[data-side="plants"]'));
    await waitLive(page);
    const first = page.locator('[data-hud="tray"] [data-card]').first();
    const plant = (await first.getAttribute('data-card'))!;
    await cardReady(page, plant);
    if (await first.getAttribute('aria-pressed') !== 'true') await press(first);
    await tapTile(page, 2, 2);
    await expect.poll(async () => plantAt(await snapshot(page), 2, 2)?.key ?? null).toBe(plant);
    await press(page.locator('[data-hud="tray"] [data-shovel]'));
    await expect(page.locator('[data-hud="tray"] [data-shovel]')).toHaveAttribute('aria-pressed', 'true');
    await tapTile(page, 2, 2);
    await expect.poll(async () => plantAt(await snapshot(page), 2, 2)?.key ?? null).toBeNull();
    await pauseAndQuit(page);
    await expect(page.locator('[data-free-result]')).toBeVisible({ timeout: 30_000 });
    await press(page.locator('[data-screen="result"] [data-action="menu"]'));
    await expect(page.locator('[data-screen="home"]')).toBeVisible();

    // A Quick Battle as the zombies.
    await press(page.locator('[data-home="play"]'));
    await press(page.locator('[data-play="quick"]'));
    await expect(page.locator('[data-screen="sidepick"]')).toBeVisible();
    await press(page.locator('[data-screen="sidepick"] [data-side="zombies"]'));
    await press(page.locator('[data-screen="sidepick"] [data-skill="easy"]'));
    await press(page.locator('[data-screen="sidepick"] [data-action="start"]'));
    await waitLive(page);
    expect(await page.evaluate(() => (window.__lvt as any).session.controller.playerFaction)).toBe('zombies');
    // A card dragged onto a lane.
    await cardReady(page, 'brainEater');
    const before = await unitsOf(page, 'zombies');
    const brain = page.locator('[data-hud="tray"] [data-card="brainEater"]');
    if (await brain.getAttribute('aria-pressed') === 'true') await press(brain);
    await dragToTile(page, '[data-hud="tray"] [data-card="brainEater"]', 2, 9);
    await expect.poll(() => unitsOf(page, 'zombies')).toBeGreaterThan(before);
    // The hero, charged by time passing (both bases kept whole), then a tap on it and a tap on a lane.
    await page.evaluate(() => {
      const lvt = window.__lvt as any;
      const ctl = lvt.session.controller;
      const s = ctl.match.state;
      for (let i = 0; i < 120 && !ctl.hud.hero.value.ready; i++) {
        lvt.fastForward(30);
        s.baseHp.plants = s.baseMaxHp.plants;
        s.baseHp.zombies = s.baseMaxHp.zombies;
      }
    });
    const hero = page.locator('[data-hero]');
    await expect(hero).toHaveClass(/is-ready/);
    await press(hero);
    await expect(hero).toHaveAttribute('aria-pressed', 'true');
    await tapTile(page, 3, 5);
    await expect.poll(() => page.evaluate(() => (window.__lvt as any).session.controller.match.state.players.zombies.heroTimer > 0)).toBe(true);
    // A spell dealt ready (set up by the hooks), aimed by a tap on it and a tap on a lane.
    await page.evaluate(() => {
      const lvt = window.__lvt as any;
      lvt.session.controller.match.state.players.zombies.spells = [{ key: 'meteor', timer: 1 }, { key: 'brainFeast', timer: 1 }];
      lvt.fastForward(2);
    });
    const meteor = page.locator('[data-spell="meteor"]');
    await expect(meteor).toHaveClass(/is-ready/);
    await press(meteor);
    await expect(meteor).toHaveAttribute('aria-pressed', 'true');
    await tapTile(page, 1, 6);
    await expect(meteor).toHaveClass(/is-charging/);
    // Pause, Quit: Home.
    await pauseAndQuit(page);
    await expect(page.locator('[data-screen="home"]')).toBeVisible({ timeout: 30_000 });

    expect(await glContexts(page)).toBe(1);
    await fingersOnly(page, 20);
    await closePhone(phone);
  });
}

test('by fingers only: the zombies\' first level (z1-1) played to a win by taps, then ▶ next', async ({ browser }) => {
  chromiumOnly();
  test.setTimeout(150_000);
  const phone = await phoneAt(browser, PRO_MAX);
  const { page } = phone;
  await logInByTaps(page);
  await toMap(page, 'zombies');
  await startFromMap(page, 'z1-1');
  const card = page.locator('[data-hud="tray"] [data-card="brainEater"]');
  // The tutorial's glove: the card, then lane 2's far end; then the open lanes, card by card.
  for (const [i, lane] of [2, 0, 4, 2, 0, 4, 2, 0, 4, 2, 0, 4].entries()) {
    if (await page.evaluate(() => (window.__lvt as any).session.controller.match.state.winner !== null)) break;
    await cardReady(page, 'brainEater');
    if (await card.getAttribute('aria-pressed') !== 'true') await press(card);
    await expect(card).toHaveAttribute('aria-pressed', 'true');
    const before = await unitsOf(page, 'zombies');
    await tapTile(page, lane, 9);
    if (i === 0) await expect.poll(() => unitsOf(page, 'zombies')).toBeGreaterThan(before);
    await page.evaluate(() => (window.__lvt as any).fastForward(90));
  }
  expect(await playOut(page)).toBe('zombies');
  await expect(page.locator('[data-level-result="z1-1"]')).toBeVisible({ timeout: 30_000 });
  await press(page.locator('[data-action="next-level"][data-next="z1-2"]'));
  await waitLive(page);
  await pauseAndQuit(page);
  await mapReady(page);
  await expect(page.locator('[data-screen="map"]')).toHaveAttribute('data-side', 'zombies');
  await expect(page.locator('[data-stone="z1-1"]')).toHaveAttribute('data-stars', /[1-3]/);
  expect(await glContexts(page)).toBe(1);
  await fingersOnly(page, 10);
  await closePhone(phone);
});

test('five level ↔ map round trips by taps: one WebGL context, the GPU\'s geometry count flat', async ({ browser }) => {
  chromiumOnly();
  test.setTimeout(180_000);
  const phone = await phoneAt(browser, SE);
  const { page } = phone;
  await logInByTaps(page);
  // Every lesson learnt (set up, as e2e/round-trips.spec.ts does): a lesson keeps its level's base standing.
  await page.evaluate(() => {
    const lvt = window.__lvt as any;
    const ids = (lvt.levels as { teaches: { id: string }[] | null }[]).flatMap((l) => (l.teaches ?? []).map((t) => t.id));
    lvt.players.update((s: any) => ({ ...s, teached: ids }));
  });
  const geometries = (): Promise<number> => page.evaluate(() => (window.__lvt as any).renderer.webgl.info.memory.geometries as number);
  const counts: number[] = [];
  await toMap(page, 'plants');
  for (let round = 0; round < 5; round++) {
    await frames(page, 3);
    counts.push(await geometries());
    // p1-1: scripted waves and no computer, so every visit builds the same models.
    await startFromMap(page, 'p1-1');
    await forceResult(page, 'zombies');
    await expect(page.locator('[data-level-result="p1-1"]')).toBeVisible({ timeout: 30_000 });
    await press(page.locator('[data-screen="result"] [data-action="map"]'));
    await mapReady(page);
    expect(await glContexts(page), `round ${round + 1}`).toBe(1);
  }
  // From the third look on (caches warm), the same number of geometries on the GPU every time.
  for (const n of counts.slice(2)) expect(n, `geometries on the map: ${counts.join(', ')}`).toBe(counts[2]);
  test.info().annotations.push({ type: 'geometries', description: counts.join(', ') });
  await fingersOnly(page, 15);
  await closePhone(phone);
});

/** Records each contextmenu the page gets and whether something stopped its menu (listened last, on window). */
function recordMenus(): void {
  const menus: { on: string; stopped: boolean }[] = [];
  (window as unknown as { __menus: typeof menus }).__menus = menus;
  window.addEventListener('contextmenu', (e) => {
    const t = e.target as Element;
    menus.push({ on: `${t.tagName.toLowerCase()}${t.className ? `.${String(t.className).split(' ')[0]}` : ''}`, stopped: e.defaultPrevented });
  });
}

/** The pinch and double-tap zoom, read where the browser keeps it. */
const zoom = (page: Page): Promise<number> => page.evaluate(() => window.visualViewport?.scale ?? 1);

test('a phone\'s own gestures do nothing to the page: no pinch or double-tap zoom, no selection or menu on a long press, no pull-to-refresh, no history to swipe back through; a second finger does not disturb a drag', async ({ browser }) => {
  chromiumOnly();
  test.setTimeout(120_000);
  const phone = await phoneAt(browser, SE);
  const { page } = phone;
  await page.evaluate(recordMenus);
  const cdp = await page.context().newCDPSession(page);
  const entries = await page.evaluate(() => window.history.length);
  await page.evaluate(() => { (window as unknown as { __here: boolean }).__here = true; });

  const screens = (): Promise<string[]> => page.evaluate(() => [...document.querySelectorAll('[data-screen]')].map((e) => e.getAttribute('data-screen')!));
  const gestures = async (where: string): Promise<void> => {
    await settle(page); // a screen at rest: a point with nothing under it stays so
    const at = await neutralPoint(page);
    const shown = await screens();
    await cdp.send('Input.synthesizeTapGesture', { x: at.x, y: at.y, tapCount: 2, gestureSourceType: 'touch' });
    await frames(page, 3);
    expect(await zoom(page), `${where}: a double tap does not zoom`).toBe(1);
    expect(await screens(), `${where}: a double tap on nothing changes nothing`).toEqual(shown);
    await cdp.send('Input.synthesizePinchGesture', { x: at.x, y: at.y, scaleFactor: 2.5, gestureSourceType: 'touch' });
    await frames(page, 3);
    expect(await zoom(page), `${where}: a pinch does not zoom`).toBe(1);
    expect(await screens(), `${where}: a pinch changes nothing`).toEqual(shown);
    // A finger pulled down from the top edge: Android's pull-to-refresh.
    await cdp.send('Input.synthesizeScrollGesture', { x: at.x, y: 12, yDistance: 300, gestureSourceType: 'touch', speed: 1200 });
    await frames(page, 3);
    expect(await page.evaluate(() => (window as unknown as { __here?: boolean }).__here), `${where}: the page was not reloaded`).toBe(true);
    expect(await page.evaluate(() => [window.scrollX, window.scrollY]), `${where}: the page did not move`).toEqual([0, 0]);
    expect(await screens(), `${where}: a pull from the top changes nothing`).toEqual(shown);
  };
  const longPress = async (selector: string): Promise<void> => {
    const box = (await page.locator(selector).first().boundingBox())!;
    await cdp.send('Input.synthesizeTapGesture', { x: box.x + box.width / 2, y: box.y + box.height / 2, duration: 1200, gestureSourceType: 'touch' });
    await frames(page, 3);
    expect(await page.evaluate(() => window.getSelection()?.toString() ?? ''), `${selector}: nothing selected by a long press`).toBe('');
  };

  expect(await page.evaluate(() => [getComputedStyle(document.documentElement).overscrollBehaviorY, getComputedStyle(document.body).overscrollBehaviorY])).toEqual(['none', 'none']);
  await gestures('Title');
  await longPress('[data-action="play"]');
  await logInByTaps(page);
  await gestures('Home');
  await longPress('[data-home="play"]');
  // A battle: the lawn takes every touch itself.
  await press(page.locator('[data-home="play"]'));
  await press(page.locator('[data-play="quick"]'));
  await press(page.locator('[data-screen="sidepick"] [data-side="plants"]'));
  await press(page.locator('[data-screen="sidepick"] [data-action="start"]'));
  await waitLive(page);
  await gestures('battle');
  await longPress('[data-hud="tray"] [data-card]');
  await longPress('[data-hud="tray"] [data-card] img');
  await longPress('#game');

  // A second finger lands on the lawn and lifts while the first drags a card: the first finger's drag is the one that counts.
  const card = page.locator('[data-hud="tray"] [data-card]').first();
  const key = (await card.getAttribute('data-card'))!;
  await cardReady(page, key);
  if (await card.getAttribute('aria-pressed') === 'true') await press(card);
  const box = (await card.boundingBox())!;
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const to = await tilePoint(page, 1, 2);
  const other = await tilePoint(page, 3, 4);
  const before = (await snapshot(page)).units.filter((u) => u.faction === 'plants').length;
  const points = (a: { x: number; y: number }, b?: { x: number; y: number }) => [{ x: a.x, y: a.y, id: 1 }, ...(b ? [{ x: b.x, y: b.y, id: 2 }] : [])];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(from) });
  for (let i = 1; i <= 12; i++) {
    const at = { x: from.x + ((to.x - from.x) * i) / 12, y: from.y + ((to.y - from.y) * i) / 12 };
    if (i === 5) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(at, other) });
    // CDP's touchEnd names the points that lift: only the second finger.
    else if (i === 7) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ x: other.x, y: other.y, id: 2 }] });
    else await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(at, i > 5 && i < 7 ? other : undefined) });
    await frames(page, 1);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(async () => plantAt(await snapshot(page), 1, 2)?.key ?? null).toBe(key);
  expect(plantAt(await snapshot(page), 3, 4), 'nothing where the second finger landed').toBeUndefined();
  expect((await snapshot(page)).units.filter((u) => u.faction === 'plants').length).toBe(before + 1);

  // Menus: none opened unstopped (a long press on Android opens one for pictures and links).
  const menus = await page.evaluate(() => (window as unknown as { __menus: { on: string; stopped: boolean }[] }).__menus);
  test.info().annotations.push({ type: 'contextmenus', description: JSON.stringify(menus) });
  expect(menus.length, 'the long presses fired contextmenu (so the check below is not empty)').toBeGreaterThan(0);
  expect(menus.filter((m) => !m.stopped), 'context menus nothing stopped').toEqual([]);
  // The game never adds a history entry: a back swipe in a tab has nowhere inside the game to go.
  expect(await page.evaluate(() => window.history.length)).toBe(entries);
  await cdp.detach();
  await fingersOnly(page, 8);
  await closePhone(phone);
});
