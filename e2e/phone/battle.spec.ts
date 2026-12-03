import { expect, test } from '../fixtures';
import type { Page } from '../fixtures';
import { forceResult, frames, plantAt, snapshot, tilePoint, waitLive } from '../helpers';
import { auditFit } from './fit';
import { PRO_MAX, SE, closePhone, expectFullBleed, newPhonePage, openGame, press } from './helpers';
import type { PhoneSize } from './helpers';

// Mobile Task 11 (spec §6.2): the phone battle HUD. One top strip (energy, both base bars, the
// clock, 2X and Pause), one bar row under it (a level's goal bar and the boss bar side by side, or
// Free Play's flag counter), and the overlays (Pause, Result, the banners, the boss's entrance
// card, a twist pan, the tutorial's glove) fitting a phone, at 667x375 and at 932x430 with the
// notch insets (and 844x390 for the picked hero). Cards and the hero work by finger.
// Runs on the phone projects only (playwright.config.ts).

/** An iPhone 12–15 in landscape: its notch insets (t0/r47/b21/l47). */
const MID: PhoneSize = { name: '844x390 notch', width: 844, height: 390, insets: { t: 0, r: 47, b: 21, l: 47 } };
const SIZES = [SE, PRO_MAX];

/** The strip's pieces, left to right (2X is not in every battle; the clock not in every level). */
const STRIP = ['[data-hud="energy"]', '[data-hud="base-plants"]', '[data-hud="topbar"]', '[data-hud="base-zombies"]', '[data-hud="speed"]', '[data-hud="pause"]'];
/** The strip is `--hud-h` (44) tall, with its 5 px lip: spec §6.2. */
const HUD_H = 44;
const LIP = 5;
/** The bar row: at most 20 px, ink line included (PHONE_HUD_BAR). */
const ROW = 20;
const EPS = 0.5;

interface Box { left: number; top: number; right: number; bottom: number; width: number; height: number }

/** The phone's `--gutter-top`, read as useViewport reads it. */
const gutterTop = (page: Page): Promise<number> => page.evaluate(() => {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;padding-top:var(--gutter-top)';
  document.body.appendChild(probe);
  const v = parseFloat(getComputedStyle(probe).paddingTop);
  probe.remove();
  return v;
});

/** The visible box of each selector that matches (null where none is visible). */
function boxes(page: Page, selectors: string[]): Promise<Record<string, Box | null>> {
  return page.evaluate(async (sels) => {
    const out: Record<string, Box | null> = {};
    for (const s of sels) {
      const el = [...document.querySelectorAll<HTMLElement>(s)].find((e) => e.getBoundingClientRect().width > 0);
      if (!el) { out[s] = null; continue; }
      // The resting box: a moment's bump (the energy's scale pop, 240 ms) is not where the piece
      // sits, so its own finite animations are left to end first. Nothing is paused or played
      // again: pausing, then `animation: none` (which cancels a CSS animation) and `play()` used to
      // revive the cancelled bump as a script animation that `animation: none` no longer removes,
      // and the next read caught it mid-step (Task 15 review, item 7).
      const finite = el.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity);
      await Promise.race([
        Promise.all(finite.map((a) => a.finished.catch(() => undefined))),
        new Promise((resolve) => setTimeout(resolve, 5_000)),
      ]);
      // Whatever still runs (an endless one) is taken off for the read only.
      const still = el.getAnimations().length > 0;
      const was = el.style.animation;
      if (still) el.style.animation = 'none';
      const r = el.getBoundingClientRect();
      if (still) el.style.animation = was;
      out[s] = { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    }
    return out;
  }, selectors);
}

const overlap = (a: Box, b: Box): boolean => a.left < b.right - EPS && b.left < a.right - EPS && a.top < b.bottom - EPS && b.top < a.bottom - EPS;

/** Spec §6.2: every piece of the strip present inside the strip's band, in order, none on another; the base bars ≥ 96 wide. */
async function expectStrip(page: Page, must: string[]): Promise<void> {
  const gt = await gutterTop(page);
  const seen = await boxes(page, [...STRIP, '[data-hud="base-plants"] .hud-base__bar', '[data-hud="base-zombies"] .hud-base__bar']);
  const present = STRIP.filter((s) => seen[s] !== null);
  for (const s of must) expect(seen[s], `${s} in the strip`).not.toBeNull();
  for (const s of present) {
    const b = seen[s]!;
    expect(b.top, `${s} top`).toBeGreaterThanOrEqual(gt - EPS);
    expect(b.bottom, `${s} bottom (strip ≤ gutter-top + 44 + 5)`).toBeLessThanOrEqual(gt + HUD_H + LIP + EPS);
    // One row: every piece straddles the strip's middle line.
    expect(b.top, `${s} on the strip's row`).toBeLessThanOrEqual(gt + HUD_H / 2);
    expect(b.bottom, `${s} on the strip's row`).toBeGreaterThanOrEqual(gt + HUD_H / 2);
  }
  for (let i = 0; i < present.length; i++) {
    for (let j = i + 1; j < present.length; j++) {
      const a = seen[present[i]!]!;
      const b = seen[present[j]!]!;
      expect(overlap(a, b), `${present[i]} and ${present[j]} overlap`).toBe(false);
      expect(a.right, `${present[i]} left of ${present[j]}`).toBeLessThanOrEqual(b.left + EPS);
    }
  }
  for (const side of ['plants', 'zombies']) {
    const bar = seen[`[data-hud="base-${side}"] .hud-base__bar`];
    if (bar) expect(bar.width, `${side} base bar width`).toBeGreaterThanOrEqual(96 - EPS);
  }
}

/** Spec §6.2: each of `selectors` sits in the one bar row right under the strip, at most 20 px with its ink line. */
async function expectRow(page: Page, selectors: string[]): Promise<void> {
  const gt = await gutterTop(page);
  const top = gt + HUD_H + LIP;
  const seen = await boxes(page, selectors);
  for (const s of selectors) {
    const b = seen[s];
    expect(b, `${s} shown`).not.toBeNull();
    // The ink line (3 px) is drawn outside the box, above and below.
    expect(b!.top - 3, `${s} top under the strip`).toBeGreaterThanOrEqual(top - EPS);
    expect(b!.bottom + 3, `${s} bottom within the 20 px row`).toBeLessThanOrEqual(top + ROW + EPS);
  }
  for (let i = 0; i < selectors.length; i++) {
    for (let j = i + 1; j < selectors.length; j++) expect(overlap(seen[selectors[i]!]!, seen[selectors[j]!]!), `${selectors[i]} and ${selectors[j]} overlap`).toBe(false);
  }
}

/** Lukas, on the fake cloud, every level of both sides open and every lesson learnt except `teach`, on Home. */
async function player(page: Page, teach: string[] = [], lessons = false): Promise<void> {
  await openGame(page);
  await page.evaluate(async ([keep, withLessons]) => {
    const lvt = window.__lvt as any;
    if (withLessons) lvt.previewWorlds(true, [2, 3, 4, 5], true);
    const r = await lvt.players.create('Lukas', 'peashooter', '123', 'p01');
    if (typeof r !== 'object') throw new Error(`create: ${r}`);
    const all = lvt.levels as { id: string; teaches: { id: string }[] | null }[];
    const stars = (l: string) => Object.fromEntries(all.filter((d) => d.id.startsWith(l)).map((d) => [d.id, 2]));
    lvt.players.update((s: any) => ({
      ...s,
      plants: { stars: stars('p'), unlocked: ['potatoMine', 'kernelPult', 'mangoPult', 'avocadoBunker', 'torchwood', 'cherryBomber'] },
      zombies: { stars: stars('z'), unlocked: ['desertZombie', 'skeletonArcher', 'hotTopic', 'cowboyZombie', 'necromancer', 'tridentZombie'] },
      teached: all.flatMap((d) => (d.teaches ?? []).map((t) => t.id)).filter((id) => !keep.includes(id) && !(withLessons && /^[pz][2345]-/.test(id))),
    }));
    lvt.go({ name: 'home' });
  }, [teach, lessons] as const);
}

/**
 * Setting up only: the menus' own phone fit is Tasks 12–14, so the way to the battle is taken by
 * the buttons' own clicks, wherever they sit today.
 */
const click = (page: Page, selector: string): Promise<void> => page.locator(selector).first().dispatchEvent('click');

/** From Home, level `id` started from its card (the battle not yet live). */
async function startLevel(page: Page, id: string): Promise<void> {
  await click(page, '[data-home="play"]');
  await click(page, '[data-play="adventure"]');
  await click(page, `[data-side="${id.startsWith('p') ? 'plants' : 'zombies'}"]`);
  const map = page.locator('[data-screen="map"]');
  await expect(map).toBeVisible();
  for (let i = 0; i < 4 && await map.getAttribute('data-world') !== id[1]; i++) await click(page, '[data-action="world-prev"]');
  await expect(page.locator(`[data-stone="${id}"]`)).toHaveCount(1);
  await click(page, `[data-stone="${id}"]`);
  await expect(page.locator(`[data-screen="level-card"][data-level="${id}"]`)).toBeVisible();
  await click(page, '[data-action="start-level"]');
}

async function freePlay(page: Page, side: 'plants' | 'zombies'): Promise<void> {
  await click(page, '[data-home="play"]');
  await click(page, '[data-play="free"]');
  await click(page, `[data-side="${side}"]`);
  await waitLive(page);
}

/** A Quick Battle on `side`, live. */
async function quick(page: Page, side: 'plants' | 'zombies'): Promise<void> {
  await openGame(page, `&scene=battle&side=${side}`);
  await waitLive(page);
}

/** Plays on with both bases kept whole until the player's hero is ready. */
async function heroReady(page: Page): Promise<void> {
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
  await expect(page.locator('[data-hero]')).toHaveClass(/is-ready/);
}

for (const size of SIZES) {
  for (const side of ['plants', 'zombies'] as const) {
    test(`${size.name} ${side}: a Quick Battle's strip holds energy, both bases, the clock, 2X and Pause on one row; the HUD fits`, async ({ browser }) => {
      const phone = await newPhonePage(browser, test.info(), size);
      const { page } = phone;
      await quick(page, side);
      await expectStrip(page, STRIP);
      // A four-digit number still fits beside the base bar.
      await page.evaluate(() => {
        const ctl = (window.__lvt as any).session.controller;
        ctl.match.state.players[ctl.playerFaction].energy = 1880;
        (window.__lvt as any).fastForward(1);
      });
      await expect(page.locator('[data-hud="energy"]')).toHaveText(/^1[89]\d\d$/);
      await expectStrip(page, STRIP);
      await auditFit(page, { primary: ['[data-hero]'] });
      await expectFullBleed(page, { swipe: false });
      await closePhone(phone);
    });
  }

  test(`${size.name}: a boss level's wave bar and boss bar share the row under the strip; the entrance card fits`, async ({ browser }) => {
    test.setTimeout(90_000);
    const phone = await newPhonePage(browser, test.info(), size);
    const { page } = phone;
    await player(page);
    await startLevel(page, 'p1-8');
    const intro = page.locator('[data-hud="boss-intro"]');
    await expect(intro).toBeVisible({ timeout: 30_000 });
    // Audited once it has popped in and settled at its own size (it scales 0.3 → 1.06 → 1 in its first quarter).
    await expect.poll(async () => Math.abs(((await intro.boundingBox())?.width ?? 0) - 44), { intervals: [50] }).toBeLessThan(0.5);
    await auditFit(page, { primary: ['[data-hero]'] });
    await waitLive(page);
    await page.evaluate(() => (window.__lvt as any).fastForward(30 * 6));
    await expect(intro).toHaveCount(0);
    await expectStrip(page, ['[data-hud="energy"]', '[data-hud="base-plants"]', '[data-hud="base-zombies"]', '[data-hud="pause"]']);
    await expectRow(page, ['[data-hud="wave-bar"]', '[data-hud="boss"]']);
    await auditFit(page, { primary: ['[data-hero]'], apart: [['[data-hero]', '[data-hud="boss"]'], ['[data-hero]', '[data-hud="wave-bar"]']] });
    await expectFullBleed(page, { swipe: false });
    await closePhone(phone);
  });

  test(`${size.name}: a clock level's bar sits in the row under the strip`, async ({ browser }) => {
    test.setTimeout(90_000);
    const phone = await newPhonePage(browser, test.info(), size);
    const { page } = phone;
    await player(page);
    await startLevel(page, 'z1-3');
    await waitLive(page);
    await expectStrip(page, ['[data-hud="energy"]', '[data-hud="base-plants"]', '[data-hud="base-zombies"]', '[data-hud="pause"]']);
    await expectRow(page, ['[data-hud="clock-goal"]']);
    await auditFit(page, { primary: ['[data-hero]'] });
    await closePhone(phone);
  });

  test(`${size.name}: a conveyor level's belt and wave bar fit`, async ({ browser }) => {
    test.setTimeout(90_000);
    const phone = await newPhonePage(browser, test.info(), size);
    const { page } = phone;
    await player(page);
    await startLevel(page, 'p1-5');
    await waitLive(page);
    await page.evaluate(() => (window.__lvt as any).fastForward(30 * 22));
    await expect(page.locator('[data-belt]').first()).toBeVisible();
    await expectRow(page, ['[data-hud="clock-goal"], [data-hud="wave-bar"]']);
    await auditFit(page, { primary: ['[data-hero]'], min: { '[data-belt]': 52 } });
    await expectFullBleed(page, { swipe: false });
    await closePhone(phone);
  });

  for (const side of ['plants', 'zombies'] as const) {
    test(`${size.name} Free Play ${side}: the timer in the strip, the flag counter in the row under it`, async ({ browser }) => {
      test.setTimeout(90_000);
      const phone = await newPhonePage(browser, test.info(), size);
      const { page } = phone;
      await player(page);
      await freePlay(page, side);
      await expectStrip(page, ['[data-hud="energy"]', '[data-hud="base-plants"]', '[data-hud="pause"]']);
      const timer = side === 'plants' ? '.fp-glass-box' : '[data-hud="free-clock"]';
      const seen = await boxes(page, [timer, '[data-hud="base-plants"]', '[data-hud="base-zombies"]']);
      const gt = await gutterTop(page);
      expect(seen[timer]!.top).toBeGreaterThanOrEqual(gt - EPS);
      expect(seen[timer]!.bottom).toBeLessThanOrEqual(gt + HUD_H + EPS);
      for (const base of ['[data-hud="base-plants"]', '[data-hud="base-zombies"]']) if (seen[base]) expect(overlap(seen[timer]!, seen[base]!), `${timer} on ${base}`).toBe(false);
      await expectRow(page, ['[data-hud="free-wave"]']);
      // The wave's banner, audited where it rests (it drops in from above the screen and lifts away).
      const banner = page.locator('.fp-banner');
      if (await banner.count() > 0) {
        await expect.poll(async () => (await banner.boundingBox())?.y ?? Infinity, { intervals: [50] }).toBeGreaterThan(gt + HUD_H);
        await auditFit(page, { primary: ['[data-hero]'] });
        await expect(banner).toHaveCount(0, { timeout: 5_000 });
      }
      await auditFit(page, { primary: ['[data-hero]'] });
      await expectFullBleed(page, { swipe: false });
      await closePhone(phone);
    });
  }

  test(`${size.name}: READY and FIGHT!, Pause, and the result (a level won, a Quick Battle won and lost) fit`, async ({ browser }) => {
    test.setTimeout(120_000);
    for (const kind of ['level', 'win', 'lose'] as const) {
      const phone = await newPhonePage(browser, test.info(), size);
      const { page } = phone;
      if (kind === 'level') {
        // A real start (the debug scene jumps in past them): READY and FIGHT! over the lawn.
        await player(page);
        await startLevel(page, 'p1-4');
        await expect(page.locator('[data-banner]')).toBeVisible({ timeout: 30_000 });
        await auditFit(page);
        await expectFullBleed(page, { swipe: false });
        await waitLive(page);
        await press(page.locator('[data-hud="pause"]'));
        await expect(page.locator('[data-screen="pause"]')).toBeVisible();
        await frames(page, 10);
        await auditFit(page, { primary: ['[data-screen="pause"] [data-action="resume"]'] });
        await expectFullBleed(page, { swipe: false });
        await press(page.locator('[data-screen="pause"] [data-action="resume"]'));
        await expect(page.locator('[data-screen="pause"]')).toHaveCount(0);
        await page.evaluate(() => (window.__lvt as any).fastForward(300));
        await forceResult(page, 'zombies');
        await expect(page.locator('[data-level-result] [data-action="map"]')).toBeVisible({ timeout: 30_000 });
        // The stars, the coins and the next card have all come in.
        await page.waitForTimeout(5_500);
        await auditFit(page, { primary: ['[data-level-result] [data-action="replay"]', '[data-level-result] [data-action="map"]'] });
      } else {
        await quick(page, 'plants');
        await forceResult(page, kind === 'win' ? 'zombies' : 'plants');
        await expect(page.locator('[data-screen="result"] [data-action="play-again"]')).toBeVisible({ timeout: 30_000 });
        await page.waitForTimeout(1_500);
        await auditFit(page, { primary: ['[data-action="play-again"]', '[data-action="menu"]'] });
      }
      await expectFullBleed(page, { swipe: false });
      await closePhone(phone);
    }
  });

  test(`${size.name}: the tutorial's glove and a twist pan fit`, async ({ browser }) => {
    test.setTimeout(120_000);
    let phone = await newPhonePage(browser, test.info(), size);
    await player(phone.page, ['p1-1.card', 'p1-1.tile']);
    await startLevel(phone.page, 'p1-1');
    await waitLive(phone.page);
    const glove = phone.page.locator('[data-tutorial] [data-glove-x]');
    await expect(glove).toHaveCount(1, { timeout: 15_000 });
    const at = await glove.evaluate((el) => ({ x: Number(el.getAttribute('data-glove-x')), y: Number(el.getAttribute('data-glove-y')) }));
    expect(at.x).toBeGreaterThan(0);
    expect(at.x).toBeLessThan(size.width);
    expect(at.y).toBeGreaterThan(0);
    expect(at.y).toBeLessThan(size.height);
    // p1-1 has no hero yet.
    await auditFit(phone.page);
    await expectFullBleed(phone.page, { swipe: false });
    await closePhone(phone);

    phone = await newPhonePage(browser, test.info(), size);
    await player(phone.page, [], true);
    await startLevel(phone.page, 'p2-1');
    await waitLive(phone.page);
    await expect(phone.page.locator('[data-twist]')).toBeVisible();
    await auditFit(phone.page, { primary: ['[data-hero]'] });
    await expectFullBleed(phone.page, { swipe: false });
    await closePhone(phone);
  });
}

// Spec §6.2 and the Task 9/10 carry: a PICKED hero (asserted picked, not just tapped) steps out
// towards the lawn and its outline stays clear of the strip, at the three phone sizes, both sides.
for (const size of [SE, MID, PRO_MAX]) {
  for (const side of ['plants', 'zombies'] as const) {
    test(`${size.name} ${side}: the picked hero and its outline keep clear of the strip`, async ({ browser }) => {
      const phone = await newPhonePage(browser, test.info(), size);
      const { page } = phone;
      await quick(page, side);
      await heroReady(page);
      const hero = page.locator('[data-hero]');
      await press(hero);
      await expect(hero).toHaveAttribute('aria-pressed', 'true');
      await expect(hero).toHaveClass(/is-selected/);
      expect(await page.evaluate(() => (window.__lvt as any).session.controller.hud.heroSelected.value)).toBe(true);
      // Measured at rest: Chromium holds :active a moment after a tap (the pressed transform), and
      // the step is a stepped transition. Wait until the hero is not :active, nothing on it runs,
      // and its transform has held still over a few frames.
      const settled = (): Promise<string | null> => hero.evaluate((el) => {
        if (el.matches(':active')) return null;
        if (el.getAnimations().some((a) => a.playState === 'running')) return null;
        return getComputedStyle(el).transform;
      });
      let last: string | null = null;
      await expect.poll(async () => {
        const now = await settled();
        await frames(page, 3);
        const again = await settled();
        const steady = now !== null && now === again && now === last;
        last = again;
        return steady;
      }, { intervals: [50], timeout: 5_000 }).toBe(true);
      // The drawn extent: the stepped box (transform included) and its outline, offset and width.
      const drawn = await hero.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        const out = cs.outlineStyle === 'none' ? 0 : parseFloat(cs.outlineWidth) + parseFloat(cs.outlineOffset);
        const m = new DOMMatrixReadOnly(cs.transform === 'none' ? undefined : cs.transform);
        return { left: r.left - out, top: r.top - out, right: r.right + out, bottom: r.bottom + out, out, tx: m.m41, ty: m.m42 };
      });
      expect(drawn.out, 'a picked hero is outlined').toBeGreaterThan(0);
      const gt = await gutterTop(page);
      expect(drawn.top, 'the outline under the strip and its lip').toBeGreaterThanOrEqual(gt + HUD_H + LIP - EPS);
      // At rest the picked hero steps out sideways, towards the lawn: no lift at all.
      expect(drawn.ty, 'the picked hero is not lifted').toBe(0);
      if (side === 'plants') expect(drawn.tx, 'the plants\' hero steps right, onto the lawn side').toBeGreaterThan(0);
      else expect(drawn.tx, 'the zombies\' hero steps left, onto the lawn side').toBeLessThan(0);
      const strip = await boxes(page, STRIP);
      for (const s of STRIP) {
        const b = strip[s];
        if (b) expect(overlap({ ...drawn, width: 0, height: 0 }, b), `the picked hero's outline on ${s}`).toBe(false);
      }
      await auditFit(page, { primary: ['[data-hero]'], apart: STRIP.filter((s) => strip[s] !== null).map((s): [string, string] => ['[data-hero]', s]) });
      await closePhone(phone);
    });
  }
}

/** Tops up the player's energy and the card's recharge. */
async function afford(page: Page, card: string): Promise<void> {
  await page.evaluate((c) => {
    const ctl = (window.__lvt as any).session.controller;
    const me = ctl.match.state.players[ctl.playerFaction];
    me.energy = Math.max(me.energy, 500);
    me.recharge[c] = 0;
  }, card);
  await frames(page, 2);
}

/** One finger from `from` to `to` in steps, then up (Chromium touch through CDP). */
async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }): Promise<void> {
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

const unitsOf = (page: Page, faction: string): Promise<number> =>
  page.evaluate((f) => (window.__lvt as any).session.controller.match.state.units.filter((u: any) => u.faction === f).length, faction);

const CARD = { plants: 'sunflower', zombies: 'brainEater' } as const;
/** A tile each side may place on: plants near their base, zombies at the lane's far end. */
const TILE = { plants: [[2, 1], [3, 2]], zombies: [[2, 9], [3, 9]] } as const;

for (const size of SIZES) {
  for (const side of ['plants', 'zombies'] as const) {
    test(`${size.name} ${side}: a card tap then a tile tap places a unit, and a card dragged to a tile places one`, async ({ browser }) => {
      test.skip(test.info().project.use.browserName !== 'chromium', 'a finger drag needs CDP touch (Chromium)');
      const phone = await newPhonePage(browser, test.info(), size);
      const { page } = phone;
      await quick(page, side);
      const card = page.locator(`[data-hud="tray"] [data-card="${CARD[side]}"]`);
      const [tap, dragTo] = TILE[side];
      // Tap, tap.
      await afford(page, CARD[side]);
      const before = await unitsOf(page, side);
      if (await card.getAttribute('aria-pressed') !== 'true') await press(card);
      await expect(card).toHaveAttribute('aria-pressed', 'true');
      const at = await tilePoint(page, tap[0], tap[1]);
      await page.touchscreen.tap(at.x, at.y);
      if (side === 'plants') await expect.poll(async () => plantAt(await snapshot(page), tap[0], tap[1])?.key ?? null).toBe(CARD[side]);
      else await expect.poll(() => unitsOf(page, side)).toBeGreaterThan(before);
      // Drag.
      await afford(page, CARD[side]);
      const mid = await unitsOf(page, side);
      const box = (await card.boundingBox())!;
      await drag(page, { x: box.x + box.width / 2, y: box.y + box.height / 2 }, await tilePoint(page, dragTo[0], dragTo[1]));
      if (side === 'plants') await expect.poll(async () => plantAt(await snapshot(page), dragTo[0], dragTo[1])?.key ?? null).toBe(CARD[side]);
      else await expect.poll(() => unitsOf(page, side)).toBeGreaterThan(mid);
      await closePhone(phone);
    });
  }

  test(`${size.name}: a finger drags the hero onto a lane and it fires`, async ({ browser }) => {
    test.skip(test.info().project.use.browserName !== 'chromium', 'a finger drag needs CDP touch (Chromium)');
    const phone = await newPhonePage(browser, test.info(), size);
    const { page } = phone;
    await quick(page, 'plants');
    await heroReady(page);
    const box = (await page.locator('[data-hero]').boundingBox())!;
    const used = (): Promise<boolean> => page.evaluate(() => (window.__lvt as any).session.controller.match.state.players.plants.heroTimer > 0);
    expect(await used()).toBe(false);
    await drag(page, { x: box.x + box.width / 2, y: box.y + box.height / 2 }, await tilePoint(page, 2, 5));
    await expect.poll(used).toBe(true);
    await closePhone(phone);
  });
}

