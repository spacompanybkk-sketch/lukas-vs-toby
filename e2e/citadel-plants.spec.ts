import { expect, test } from './fixtures';
import type { Locator } from '@playwright/test';
import type { Page } from './fixtures';
import { forceResult, frames, glContexts, logIn, openTitle, tilePoint, waitLive } from './helpers';

// Step 5, Task 9 (the Dark Citadel, the plants' side): world 5 end to end for Lukas, one save carried
// through the file's tests (in order, on both projects), as `tundra-plants.spec` does for world 4.
//   - the gate: the Citadel island opens after p4-8 and not before; p4-8's next-level button goes to p5-1;
//   - p5-1's lava pan (a ghost Peashooter drops onto a lava tile, a ghost Brain Eater walks over it) ends on a
//     tap and the level plays to a result by taps; a held plant card shows the hot-tile mark on every lava tile,
//     and a plant on lava is still allowed; p5-2, p5-3 (a conveyor), HELP on p5-1's card plays the pan again;
//   - p5-4..p5-7; a reload mid-world keeps it all;
//   - p5-8 brings the Zombie King (entrance, bar, summons, scepter slam, the crystal dome at two thirds and at a
//     third, the crown that blazes and the cape that burns, the lava pour on three tiles then on a lane, the King
//     burning on its own lava, defeat); its first win plays the plants' ending, HOME goes on to the result, which
//     has no next-level button; the map stays on world 5 with the trophy;
//   - ten level <-> map round trips on one WebGL context with a flat geometry count.
// Fast-forward and the debug hooks behind `?debug` move matches on; every address carries `cloud=fake`
// (helpers). No console or page error anywhere (the fixture).
//
// Screenshots, only when asked (iPad project): LVT_W5_SHOTS=<folder> npx playwright test
// e2e/citadel-plants.spec.ts --project ipad -g shots (the map and levels at three sizes); the other tests
// write their moments there too when it is set.

test.describe.configure({ mode: 'serial' });

const carried = new Map<string, Record<string, string>>();
const dir = process.env.LVT_W5_SHOTS;
const SIDE = 'plants' as const;
const UNLOCKED = ['potatoMine', 'kernelPult', 'mangoPult', 'avocadoBunker', 'torchwood', 'cherryBomber', 'pumpkinSquash'];

async function press(target: Locator): Promise<void> {
  if (test.info().project.name === 'ipad') await target.tap();
  else await target.click();
}

async function tapAt(page: Page, at: { x: number; y: number }): Promise<void> {
  if (test.info().project.name === 'ipad') await page.touchscreen.tap(at.x, at.y);
  else await page.mouse.click(at.x, at.y);
}

/** A picture of the page for review, when asked (the iPad project only; no-op otherwise). */
async function snap(page: Page, name: string): Promise<void> {
  if (dir === undefined || test.info().project.name !== 'ipad') return;
  await page.screenshot({ path: `${dir}/${name}.png` });
}

const key = (): string => test.info().project.name;

async function open(page: Page): Promise<void> {
  await openTitle(page);
  const has = await page.evaluate(() => ((window.__lvt as any).levels as { id: string }[]).some((l) => l.id === 'p5-1'));
  expect(has, 'p5-1 is missing from ALL: the Dark Citadel levels for the plants are gone from this build').toBe(true);
}

/** The title, with the storage the previous test left (if any), and Lukas logged in on Home. */
async function resume(page: Page): Promise<void> {
  const saved = carried.get(key());
  await open(page);
  if (saved !== undefined) {
    await page.evaluate((s) => { localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, saved);
    await openTitle(page);
  }
  await logIn(page);
}

/** Flushes the save to the (fake) cloud and keeps the page's storage for the next test. */
async function keep(page: Page): Promise<void> {
  await page.evaluate(() => (window.__lvt as any).players.flush());
  carried.set(key(), await page.evaluate(() => {
    const out: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      out[k] = localStorage.getItem(k)!;
    }
    return out;
  }));
}

interface Progress { coins: number; teached: string[]; plants: { stars: Record<string, number>; unlocked: string[] } }
const progress = (page: Page): Promise<Progress> => page.evaluate(() => {
  const s = (window.__lvt as any).players.player.value;
  return JSON.parse(JSON.stringify({ coins: s.coins, teached: s.teached, plants: s.plants }));
});

/** A player who has won worlds 1..3 and `wonFour` levels of world 4 as the plants: their lessons and unlocks, nothing of world 5. */
async function graduate(page: Page, wonFour = 8): Promise<void> {
  await page.evaluate(([won, unlocked]) => {
    const lvt = window.__lvt as any;
    const ids = (lvt.levels as { world: number; teaches: { id: string }[] | null }[])
      .filter((d) => d.world <= 4).flatMap((d) => (d.teaches ?? []).map((t) => t.id));
    const stars: Record<string, number> = {};
    for (let w = 1; w <= 4; w++) for (let n = 1; n <= (w === 4 ? (won as number) : 8); n++) stars[`p${w}-${n}`] = 2;
    lvt.players.update((p: any) => ({ ...p, teached: ids, plants: { ...p.plants, stars, unlocked } }));
  }, [wonFour, UNLOCKED] as const);
}

async function toMap(page: Page, world = 5): Promise<void> {
  await press(page.locator('[data-home="play"]'));
  await press(page.locator('[data-play="adventure"]'));
  await press(page.locator(`[data-side="${SIDE}"]`));
  await expect(page.locator('[data-screen="map"]')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window.__lvt as any).map?.isOpen)).toBe(true);
  await expect(page.locator('[data-screen="map"]')).toHaveAttribute('data-world', String(world));
  await expect.poll(() => page.locator('[data-stone][data-placed]').count()).toBe(8);
}

async function startFromMap(page: Page, id: string): Promise<void> {
  await press(page.locator(`[data-stone="${id}"]`));
  await expect(page.locator(`[data-screen="level-card"][data-level="${id}"]`)).toBeVisible();
  await press(page.locator('[data-action="start-level"]'));
  await waitLive(page);
  expect(await page.evaluate(() => (window.__lvt as any).screen.options.level)).toBe(id);
}

const level = (page: Page): Promise<string> => page.evaluate(() => (window.__lvt as any).screen.options.level as string);
const tick = (page: Page): Promise<number> => page.evaluate(() => (window.__lvt as any).session.controller.match.state.tick as number);
const inScene = (page: Page, name: string): Promise<boolean> =>
  page.evaluate((n) => (window.__lvt as any).stage.scene.getObjectByName(n) !== undefined, name);
const denied = (page: Page): Promise<number> => page.evaluate(() => (window.__lvt as any).session.controller.hud.denied.value as number);

/** The lava tiles level `id` names, from the level itself (`lane * 10 + col`). */
const lavaOf = (page: Page, id: string): Promise<number[]> => page.evaluate(
  (lv) => [...(((window.__lvt as any).levels as { id: string; twist?: { lavaTiles?: number[] } }[]).find((l) => l.id === lv)!.twist?.lavaTiles ?? [])].sort((a, b) => a - b), id);

interface Seen { key: string; faction: string; lane: number; x: number; id: number; hp: number; burn: number }
const units = (page: Page): Promise<Seen[]> => page.evaluate(() => (window.__lvt as any).session.controller.match.state.units
  .map((u: any) => ({ key: u.key, faction: u.faction, lane: u.lane, x: u.x, id: u.id, hp: u.hp, burn: u.burn })));
const plantOn = async (page: Page, lane: number, col: number): Promise<Seen | undefined> =>
  (await units(page)).find((u) => u.faction === 'plants' && u.lane === lane && Math.floor(u.x) === col);

/** The Citadel's dressing on the stage: its look, the level's own lava, the pools, embers and its music. */
async function citadelLook(page: Page, id: string): Promise<void> {
  const tiles = await lavaOf(page, id);
  expect(tiles.length, `${id} has lava`).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => (window.__lvt as any).stage.lawn.world)).toBe('citadel');
  expect(await page.evaluate(() => [...(window.__lvt as any).stage.lawn.lawnConfig.lava.tiles].sort((a: number, b: number) => a - b))).toEqual(tiles);
  expect(await page.evaluate(() => [...(window.__lvt as any).session.controller.match.state.config.lawn.lava.tiles].sort((a: number, b: number) => a - b))).toEqual(tiles);
  expect(await inScene(page, 'lava')).toBe(true);
  expect(await inScene(page, 'weather-embers')).toBe(true);
  await expect.poll(() => page.evaluate(() => (window.__lvt as any).audio.musicTheme)).toBe('citadel');
}

/** Tops up the player's energy and `card`'s recharge, then picks it from the tray by a tap. */
async function pick(page: Page, card: string): Promise<void> {
  await page.evaluate((c) => {
    const ctl = (window.__lvt as any).session.controller;
    const me = ctl.match.state.players[ctl.playerFaction];
    me.energy = Math.max(me.energy, 500);
    me.recharge[c] = 0;
  }, card);
  await frames(page, 2);
  const picked = await page.evaluate(() => (window.__lvt as any).session.controller.hud.selected.value as string | null);
  if (picked !== card) await press(page.locator(`[data-hud="tray"] [data-card="${card}"]`));
  await expect.poll(() => page.evaluate(() => (window.__lvt as any).session.controller.hud.selected.value)).toBe(card);
}

/** Picks `card` and taps the middle of tile (lane, col). */
async function place(page: Page, card: string, lane: number, col: number): Promise<void> {
  await pick(page, card);
  await tapAt(page, await tilePoint(page, lane, col));
  await frames(page, 2);
}

/** Wins the running level (a little play, then the enemy base falls); stars, 30 coins a star. */
async function win(page: Page, id: string): Promise<number> {
  const before = (await progress(page)).coins;
  await page.evaluate(() => (window.__lvt as any).fastForward(150));
  await forceResult(page, 'zombies');
  const result = page.locator(`[data-level-result="${id}"]`);
  await expect(result).toBeVisible({ timeout: 30_000 });
  const stars = Number(await result.getAttribute('data-stars'));
  expect(stars, `${id} stars`).toBeGreaterThanOrEqual(1);
  await expect(page.locator(`.lresult__stars[data-lit="${stars}"]`)).toBeVisible();
  await expect(page.locator(`[data-coins-earned="${30 * stars}"]`)).toBeVisible();
  expect((await progress(page)).coins).toBe(before + 30 * stars);
  expect((await progress(page)).plants.stars[id]).toBe(stars);
  return stars;
}

/** From the result, the next level by its picture button. */
async function next(page: Page, id: string): Promise<void> {
  await press(page.locator(`[data-action="next-level"][data-next="${id}"]`));
  await waitLive(page);
  expect(await level(page)).toBe(id);
}

// ---- the gate ---------------------------------------------------------------------------------

test('the gate: the Citadel is shut behind p4-7 (no stones, a tap refused) and opens with p4-8, whose next-level button goes to p5-1', async ({ page }) => {
  test.setTimeout(240_000);
  await open(page);
  await logIn(page);
  // One level short: the map opens on world 4; the arrow leads to a grey island with no stones.
  await graduate(page, 7);
  await toMap(page, 4);
  await expect(page.locator('[data-stone="p4-8"]')).toHaveAttribute('data-state', 'next');
  await expect(page.locator('[data-action="world-next"]')).toHaveAttribute('data-locked', '');
  await press(page.locator('[data-action="world-next"]'));
  const map = page.locator('[data-screen="map"]');
  await expect(map).toHaveAttribute('data-world', '5');
  await expect(map).toHaveAttribute('data-locked', '');
  await expect(page.locator('[data-stone]')).toHaveCount(0);
  await press(page.locator('[data-action="island-locked"]'));
  await expect(page.locator('[data-action="island-locked"]')).toHaveClass(/is-deny-a/);
  await expect(page.locator('[data-screen="level-card"]')).toHaveCount(0);
  // Home, and the last level won: the map opens on the Citadel, p5-1 waiting, the King on the last stone.
  await press(page.locator('[data-screen="map"] [data-action="back"]'));
  await press(page.locator('[data-screen="play"] [data-action="back"]'));
  await expect(page.locator('[data-screen="home"]')).toBeVisible();
  await graduate(page, 8);
  await toMap(page, 5);
  await expect(map).toHaveAttribute('data-arena', 'citadel');
  await expect(map).not.toHaveAttribute('data-locked', '');
  await expect(page.locator('[data-stone="p5-1"]')).toHaveAttribute('data-state', 'next');
  await expect(page.locator('[data-stone="p5-8"]')).toHaveAttribute('data-kind', 'boss');
  // The last island: no arrow past it, and nothing brought with it to unlock.
  await expect(page.locator('[data-action="world-next"]')).toHaveCount(0);
  await expect(page.locator('[data-stone] [data-unlock]')).toHaveCount(0);
  await expect(page.locator('[data-action="trophy"]')).toHaveCount(0);
  expect(await glContexts(page)).toBe(1);
  // p4-8's next-level button goes to p5-1: the player who has won p4-1..7 wins p4-8 by taps.
  await graduate(page, 7);
  await press(page.locator('[data-screen="map"] [data-action="back"]'));
  await press(page.locator('[data-screen="play"] [data-action="back"]'));
  await toMap(page, 4);
  await startFromMap(page, 'p4-8');
  await page.evaluate(() => (window.__lvt as any).fastForward(30));
  await forceResult(page, 'zombies');
  await expect(page.locator('[data-level-result="p4-8"]')).toBeVisible({ timeout: 30_000 });
  await next(page, 'p5-1');
  expect(await glContexts(page)).toBe(1);
});

// ---- Lukas ------------------------------------------------------------------------------------

test('Lukas: p5-1 holds on the lava pan, a tap ends it, the level plays to a result by taps; a held card marks the lava; p5-2; p5-3', async ({ page }) => {
  test.setTimeout(300_000);
  await open(page);
  await logIn(page);
  await graduate(page);
  await toMap(page);
  const map = page.locator('[data-screen="map"]');
  await expect(map).toHaveAttribute('data-arena', 'citadel');
  await expect(page.locator('[data-stone="p5-1"]')).toHaveAttribute('data-state', 'next');
  // p5-1's card: the lava picture beside the number.
  await press(page.locator('[data-stone="p5-1"]'));
  await expect(page.locator('[data-screen="level-card"][data-level="p5-1"] [data-twist="lava"]')).toBeVisible();
  await press(page.locator('[data-action="start-level"]'));
  await waitLive(page);
  expect(await level(page)).toBe('p5-1');
  // The pan holds the match until a tap: the cards dimmed, Pause above the catcher, nothing planted.
  const catcher = page.locator('[data-twist="lava"]');
  await expect(catcher).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window.__lvt as any).session?.twistShow?.kind ?? null)).toBe('lava');
  await expect(page.locator('[data-screen="battle"]')).toHaveClass(/is-twist/);
  await expect.poll(() => page.locator('.battle__bottom').evaluate((el) => getComputedStyle(el).filter)).toContain('brightness');
  const held = await tick(page);
  expect(held).toBeLessThanOrEqual(2);
  await citadelLook(page, 'p5-1');
  // The pan's pictures: the ghost Peashooter and the ghost Brain Eater, on the level's own lava.
  const names = await page.evaluate(() => {
    const out: string[] = [];
    (window.__lvt as any).session.twistShow.group.traverse((o: any) => { if (o.name !== '') out.push(o.name as string); });
    return out;
  });
  expect(names).toEqual(expect.arrayContaining(['ghost-peashooter', 'ghost-brainEater']));
  await frames(page, 80);
  await snap(page, 'p5-1-pan');
  // Pause works over the pan, and the pan is still there after Resume.
  await press(page.locator('[data-hud="pause"]'));
  await expect(page.locator('[data-screen="pause"]')).toBeVisible();
  await expect(catcher).toHaveCount(0);
  await press(page.locator('[data-screen="pause"] [data-action="resume"]'));
  await expect(catcher).toBeVisible();
  // Nobody taps: after 3 s the glove taps the lawn; the match is still held.
  await expect(page.locator('[data-tutorial] [data-glove="tap"][data-glove-x]')).toHaveCount(1, { timeout: 10_000 });
  expect(await tick(page)).toBe(held);
  // A tap anywhere (the sky) ends it and plants nothing.
  const size = page.viewportSize()!;
  await tapAt(page, { x: Math.round(size.width / 2), y: Math.round(size.height * 0.2) });
  await expect(catcher).toHaveCount(0);
  await expect(page.locator('[data-screen="battle"]')).not.toHaveClass(/is-twist/);
  await expect.poll(() => page.evaluate(() => (window.__lvt as any).session?.twistShow ?? null)).toBeNull();
  await expect.poll(() => tick(page)).toBeGreaterThan(held + 10);
  expect((await progress(page)).teached).toContain('p5-1.lava');
  expect(await denied(page)).toBe(0);
  expect((await units(page)).filter((u) => u.faction === 'plants')).toHaveLength(0);
  // The hot-tile mark: only while a plant card is held, on every lava tile of the level; gone on release.
  const hot = (): Promise<boolean> => page.evaluate(() => (window.__lvt as any).stage.lawn.group.getObjectByName('place-marks-lava')?.visible === true);
  await page.evaluate(() => { (window.__lvt as any).session.controller.select(null); });
  await expect.poll(hot).toBe(false);
  await pick(page, 'peashooter');
  await expect.poll(hot).toBe(true);
  const lit = await page.evaluate(() => {
    const out: number[] = [];
    const lawn = (window.__lvt as any).stage.lawn;
    const m = lawn.group.getObjectByName('place-marks-lava');
    m.traverse((o: any) => { if (o.isMesh === true && o.visible) out.push(1); });
    return out.length;
  });
  expect(lit, 'the hot-tile mark draws something').toBeGreaterThan(0);
  await frames(page, 5);
  await snap(page, 'p5-1-hot-tile-mark');
  await page.evaluate(() => { (window.__lvt as any).session.controller.select(null); });
  await expect.poll(hot).toBe(false);
  // By taps: a Peashooter planted ON a lava tile is allowed (and burns); then one on a plain tile.
  const lava = (await lavaOf(page, 'p5-1'))[0]!;
  await place(page, 'peashooter', Math.floor(lava / 10), lava % 10);
  await expect.poll(async () => (await plantOn(page, Math.floor(lava / 10), lava % 10))?.key).toBe('peashooter');
  await place(page, 'peashooter', 2, 2);
  await expect.poll(async () => (await plantOn(page, 2, 2))?.key).toBe('peashooter');
  await win(page, 'p5-1');
  await next(page, 'p5-2');
  await citadelLook(page, 'p5-2');
  await expect(page.locator('[data-twist]')).toHaveCount(0); // the pan is taught once
  await win(page, 'p5-2');
  await next(page, 'p5-3');
  await citadelLook(page, 'p5-3');
  await win(page, 'p5-3');
  await press(page.locator('[data-screen="result"] [data-action="map"]'));
  await expect(map).toHaveAttribute('data-world', '5');
  await expect(page.locator('[data-stone="p5-4"]')).toHaveAttribute('data-state', 'next');
  expect(await glContexts(page)).toBe(1);
  await keep(page);
});

test('HELP on p5-1\'s card plays the lava pan again', async ({ page }) => {
  test.setTimeout(120_000);
  await resume(page);
  await toMap(page);
  await press(page.locator('[data-stone="p5-1"]'));
  await press(page.locator('[data-screen="level-card"] [data-action="replay-tutorial"]'));
  await waitLive(page);
  await expect(page.locator('[data-twist="lava"]')).toBeVisible();
  await press(page.locator('[data-twist="lava"]'));
  await expect(page.locator('[data-twist]')).toHaveCount(0);
  expect((await progress(page)).teached.filter((t) => t === 'p5-1.lava')).toHaveLength(1);
  expect(await glContexts(page)).toBe(1);
});

test('Lukas: p5-4..p5-7', async ({ page }) => {
  test.setTimeout(300_000);
  await resume(page);
  await toMap(page);
  await startFromMap(page, 'p5-4');
  await citadelLook(page, 'p5-4');
  await win(page, 'p5-4');
  await next(page, 'p5-5');
  await citadelLook(page, 'p5-5');
  await win(page, 'p5-5');
  await next(page, 'p5-6');
  await citadelLook(page, 'p5-6');
  await win(page, 'p5-6');
  await next(page, 'p5-7');
  await citadelLook(page, 'p5-7');
  await win(page, 'p5-7');
  await press(page.locator('[data-screen="result"] [data-action="map"]'));
  await expect(page.locator('[data-stone="p5-8"]')).toHaveAttribute('data-state', 'next');
  expect(await glContexts(page)).toBe(1);
  await keep(page);
});

test('a reload mid-world keeps the Citadel for Lukas: the map opens on it, the same stars and lessons, p5-8 next', async ({ page }) => {
  test.setTimeout(120_000);
  await resume(page);
  const before = await progress(page);
  await page.reload();
  await page.evaluate(() => window.__lvt.ready);
  await logIn(page);
  const after = await progress(page);
  expect(after).toEqual(before);
  for (let n = 1; n <= 7; n++) expect(after.plants.stars[`p5-${n}`]).toBeGreaterThanOrEqual(1);
  expect(after.plants.unlocked).toEqual(UNLOCKED);
  expect(after.teached).toEqual(expect.arrayContaining(['p5-1.lava']));
  await toMap(page);
  for (let n = 1; n <= 7; n++) await expect(page.locator(`[data-stone="p5-${n}"]`)).toHaveAttribute('data-stars', String(after.plants.stars[`p5-${n}`]));
  await expect(page.locator('[data-stone="p5-8"]')).toHaveAttribute('data-state', 'next');
  await expect(page.locator('[data-stone="p5-8"]')).toHaveAttribute('data-kind', 'boss');
  await keep(page);
});

/** The last look at the boss fight's flags, printed when a test fails (a poll that times out says nothing else). */
let lastFight: Fight | null = null;
test.afterEach(({}, info) => {
  if (info.status !== info.expectedStatus && lastFight !== null) console.log(`[fight] ${JSON.stringify(lastFight)}`);
  lastFight = null;
});

interface Fight {
  slam: boolean; slamShown: boolean; summon: boolean; shields: number; domes: number; strike: boolean; strikeShown: boolean; strikeTiles: number[];
  phase2: boolean; phase3: boolean; crown: boolean; cape: boolean; crownEarly: boolean; burned: boolean; necro: boolean; trident: boolean;
  needles: boolean; boulders: boolean; defeated: boolean;
}

test('p5-8: the Zombie King - entrance card, boss bar with its face, scepter slam, summons, the crystal dome at two thirds and at a third, the crown, the cape, the lava pour on three tiles and then on a lane, burning on its lava, defeat, the ending; stars and coins', async ({ page }) => {
  test.setTimeout(420_000);
  await resume(page);
  await page.evaluate(() => { (window.__lvt as any).holdBossIntro = true; });
  await toMap(page);
  await startFromMap(page, 'p5-8');
  await citadelLook(page, 'p5-8');
  // The entrance card (held by the hook) with the King's face, then the bar with its face.
  const intro = page.locator('[data-hud="boss-intro"].hud-boss-intro--zombieKing');
  await expect.poll(async () => {
    await page.evaluate(() => (window.__lvt as any).fastForward(5));
    return intro.count();
  }, { timeout: 30_000 }).toBe(1);
  await expect(intro).toBeVisible();
  await snap(page, 'king-entrance-card');
  await press(intro);
  await expect(intro).toHaveCount(0);
  await page.evaluate(() => { (window.__lvt as any).holdBossIntro = false; });
  const bar = page.locator('[data-hud="boss"].hud-boss--zombieKing');
  await expect(bar).toBeVisible();
  await expect(bar.locator('.hud-boss__face')).toBeVisible();
  // It walks the middle lane over its own lava (columns 4 and 5).
  const stand = await page.evaluate(() => {
    const s = (window.__lvt as any).session.controller.match.state;
    return { lane: s.config.boss.lane as number, key: s.config.boss.key as string, lava: [...s.config.lawn.lava.tiles] as number[] };
  });
  expect(stand.key).toBe('zombieKing');
  expect(stand.lane).toBe(2);
  expect(stand.lava).toEqual(expect.arrayContaining([24, 25]));
  // Watch the match: every step's events, and what the views show.
  await page.evaluate(() => {
    const lvt = window.__lvt as any;
    const c = lvt.session.controller;
    const f = {
      slam: false, slamShown: false, summon: false, shields: 0, domes: 0, strike: false, strikeShown: false, strikeTiles: [] as number[],
      phase2: false, phase3: false, crown: false, cape: false, crownEarly: false, burned: false, necro: false, trident: false,
      needles: false, boulders: false, defeated: false,
    };
    lvt.__fight = f;
    const drawn = (o: any): boolean => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
    let up = false;
    const step = c.match.step.bind(c.match);
    c.match.step = (commands: unknown) => {
      const events = step(commands);
      const s = c.match.state;
      const boss = s.units.find((u: any) => u.key === 'zombieKing');
      const fx = lvt.session.view.bossFx;
      for (const e of events) {
        if (e.type === 'bossPattern' && e.kind === 'slam') f.slam = true;
        if (e.type === 'bossPattern' && e.kind === 'summon') f.summon = true;
        if (e.type === 'bossPattern' && e.kind === 'shield') f.shields += 1;
        if (e.type === 'bossStrike' && e.windup) { f.strike = true; f.strikeTiles.push(e.tiles.length as number); }
        if (e.type === 'bossDefeated') f.defeated = true;
      }
      if (fx.windingUp) f.slamShown = true;
      if (fx.striking) f.strikeShown = true;
      const dome = lvt.stage.scene.getObjectByName('boss-shield-dome');
      const now = fx.shielded && dome !== undefined && drawn(dome);
      if (now && !up) f.domes += 1;
      up = now;
      if (boss && boss.phase >= 1) f.phase2 = true;
      if (boss && boss.phase >= 2) f.phase3 = true;
      if (boss && boss.burn > 0) f.burned = true;
      if (s.units.some((u: any) => u.key === 'necromancer' && u.faction === 'zombies')) f.necro = true;
      if (s.units.some((u: any) => u.key === 'tridentZombie' && u.faction === 'zombies')) f.trident = true;
      lvt.stage.scene.traverse((o: any) => {
        if (!o.parent) return;
        if (o.name === 'projectile-needle') f.needles = true;
        if (o.name === 'boss-boulder' && drawn(o)) f.boulders = true;
      });
      const model = boss ? lvt.session.view.unit(boss.id)?.model.root : null;
      const crown = model?.getObjectByName('crownGlow');
      const cape = model?.getObjectByName('capeFire');
      const crownLit = crown !== undefined && drawn(crown);
      if (crownLit) f.crown = true;
      if (crownLit && boss && boss.phase < 1) f.crownEarly = true;
      if (cape !== undefined && drawn(cape)) f.cape = true;
      return events;
    };
  });
  const fight = async (): Promise<Fight> => {
    lastFight = await page.evaluate(() => ({ ...(window.__lvt as any).__fight }));
    return lastFight!;
  };
  // A garden on every lane (the pour picks tiles with plants): Peashooters, pults behind, a wall at the back, all off the lava.
  const garden = (): Promise<void> => page.evaluate(() => {
    const c = (window.__lvt as any).session.controller;
    if (c.match.state.winner !== null) return;
    const put = (unit: string, lane: number, col: number): void => {
      c.match.state.players.plants.energy = 5000;
      c.match.state.players.plants.recharge = {};
      c.match.step([{ type: 'place', faction: 'plants', unit, lane, col }]);
    };
    for (const lane of [0, 1, 2, 3, 4]) {
      put('peashooter', lane, 2);
      put('kernelPult', lane, 1);
      put('mangoPult', lane, 0);
      put('walnutBomb', lane, 7);
    }
  });
  // The hp is held above the next mark while a phase is looked at, so the garden's fire never rushes the fight past it.
  const hold = (frac: number): Promise<void> => page.evaluate((fr) => {
    const boss = (window.__lvt as any).session.controller.match.state.units.find((u: any) => u.key === 'zombieKing');
    if (boss) boss.hp = Math.max(boss.hp, Math.ceil(boss.maxHp * fr));
  }, frac);
  await garden();
  // The King burns on its lava: stood on column 4 of its lane, a few ticks, and it burns (bosses burn too).
  await page.evaluate(() => {
    const boss = (window.__lvt as any).session.controller.match.state.units.find((u: any) => u.key === 'zombieKing');
    boss.x = 4.5;
  });
  await expect.poll(async () => {
    await hold(0.68);
    await page.evaluate(() => (window.__lvt as any).fastForward(5));
    return (await fight()).burned;
  }, { timeout: 30_000 }).toBe(true);
  await snap(page, 'king-burning-on-lava');
  // Phase 1: the scepter slam (its wind-up shown) and the Brain Eater summons; the crown not lit.
  await expect.poll(async () => {
    await hold(0.68);
    await page.evaluate(() => (window.__lvt as any).fastForward(20));
    await frames(page, 1);
    const f = await fight();
    if (f.slamShown) await snap(page, 'king-slam-windup');
    return f.slam && f.slamShown && f.summon;
  }, { timeout: 90_000 }).toBe(true);
  expect((await fight()).shields).toBe(0);
  expect((await fight()).crownEarly, 'the crown is dark in phase 1').toBe(false);
  // Two thirds: the first crystal dome goes up, the crown blazes.
  await page.evaluate(() => {
    const boss = (window.__lvt as any).session.controller.match.state.units.find((u: any) => u.key === 'zombieKing');
    boss.hp = Math.ceil(boss.maxHp * 0.655);
  });
  await expect.poll(async () => {
    await garden();
    await hold(0.34);
    await page.evaluate(() => (window.__lvt as any).fastForward(10));
    await frames(page, 1);
    const f = await fight();
    return f.shields >= 1 && f.domes >= 1 && f.crown;
  }, { timeout: 60_000 }).toBe(true);
  await expect(bar).toHaveClass(/is-shielded/);
  await snap(page, 'king-crystal-dome');
  // Phase 2: the lava pour warns three tiles, then lands; the Necromancers.
  await expect.poll(async () => {
    await garden();
    await hold(0.34);
    await page.evaluate(() => (window.__lvt as any).fastForward(10));
    await frames(page, 1);
    const f = await fight();
    if (f.strikeShown) await snap(page, 'king-lava-pour-warning');
    return f.phase2 && f.strike && f.strikeShown && f.necro;
  }, { timeout: 150_000 }).toBe(true);
  expect((await fight()).strikeTiles[0]).toBe(3);
  await snap(page, 'king-phase2');
  // A third: the second dome and the burning cape, then phase 3's pour on a whole lane and the Trident Zombies.
  await page.evaluate(() => {
    const boss = (window.__lvt as any).session.controller.match.state.units.find((u: any) => u.key === 'zombieKing');
    boss.hp = Math.ceil(boss.maxHp * 0.325);
  });
  await expect.poll(async () => {
    await garden();
    await hold(0.05);
    await page.evaluate(() => (window.__lvt as any).fastForward(10));
    await frames(page, 1);
    const f = await fight();
    return f.shields >= 2 && f.domes >= 2 && f.cape;
  }, { timeout: 60_000 }).toBe(true);
  await snap(page, 'king-crystal-dome-2-cape');
  await expect.poll(async () => {
    await garden();
    await hold(0.05);
    await page.evaluate(() => (window.__lvt as any).fastForward(10));
    await frames(page, 1);
    const f = await fight();
    if (f.phase3 && f.strikeShown && Math.max(...f.strikeTiles) > 3) await snap(page, 'king-lava-pour-lane');
    return f.phase3 && Math.max(...f.strikeTiles) > 3 && f.trident;
  }, { timeout: 150_000 }).toBe(true);
  const last = await fight();
  expect(last.needles, 'the King throws no needles').toBe(false);
  expect(last.boulders, 'the King drops no boulders').toBe(false);
  await snap(page, 'king-phase3');
  // Down to its last bit of health; the garden finishes it.
  await page.evaluate(() => {
    const s = (window.__lvt as any).session.controller.match.state;
    const boss = s.units.find((u: any) => u.key === 'zombieKing');
    if (boss) { boss.hp = Math.min(boss.hp, 30); boss.shieldLeft = 0; }
  });
  const coins = (await progress(page)).coins;
  // (No garden here: a place command stepped straight into the match could be the step that ends it,
  // and the controller, which publishes the result, would never see the end.)
  await expect.poll(async () => {
    await page.evaluate(() => (window.__lvt as any).fastForward(10));
    return (await fight()).defeated;
  }, { timeout: 90_000 }).toBe(true);
  await snap(page, 'king-defeat');
  expect(await page.evaluate(() => (window.__lvt as any).session.controller.match.state.winner)).toBe('plants');
  // The first win of the finale: the plants' ending plays before the result.
  const ending = page.locator('[data-ending="plants"].ending');
  await expect(ending).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-action="ending-home"]')).toBeVisible();
  await snap(page, 'ending-after-king');
  await press(page.locator('[data-action="ending-home"]'));
  await expect(ending).toHaveCount(0);
  const result = page.locator('[data-level-result="p5-8"]');
  await expect(result).toBeVisible({ timeout: 30_000 });
  const stars = Number(await result.getAttribute('data-stars'));
  expect(stars).toBeGreaterThanOrEqual(1);
  await expect(page.locator(`.lresult__stars[data-lit="${stars}"]`)).toBeVisible();
  await expect(page.locator(`[data-coins-earned="${30 * stars}"]`)).toBeVisible();
  expect((await progress(page)).coins).toBe(coins + 30 * stars);
  // The campaign's last level: no level after it, so no next-level button.
  await expect(page.locator('[data-action="next-level"]')).toHaveCount(0);
  await press(page.locator('[data-screen="result"] [data-action="map"]'));
  await expect(page.locator('[data-screen="map"]')).toHaveAttribute('data-world', '5');
  await expect(page.locator('[data-stone="p5-8"]')).toHaveAttribute('data-stars', String(stars));
  await expect(page.locator('[data-stone][data-state="done"]')).toHaveCount(8);
  await expect(page.locator('[data-action="trophy"][data-trophy="plants"]')).toBeVisible();
  await expect(page.locator('[data-action="world-next"]')).toHaveCount(0);
  expect(await glContexts(page)).toBe(1);
  await keep(page);
});

// ---- ten round trips --------------------------------------------------------------------------

test('ten Citadel level <-> map round trips (plants): one WebGL context, the GPU\'s geometry count flat', async ({ page }) => {
  test.setTimeout(300_000);
  await resume(page);
  const geometries = (): Promise<number> => page.evaluate(() => (window.__lvt as any).renderer.webgl.info.memory.geometries as number);
  const counts: number[] = [];
  await toMap(page);
  for (let round = 0; round < 10; round++) {
    await expect.poll(() => page.evaluate(() => (window.__lvt as any).stage.lawn.world)).toBe('citadel');
    await frames(page, 3);
    counts.push(await geometries());
    // Two scripted levels with no computer: what stands on the lawn after a minute is the same every visit.
    const id = round % 2 === 0 ? 'p5-5' : 'p5-7';
    await startFromMap(page, id);
    expect(await lavaOf(page, id)).toEqual(await page.evaluate(() => [...(window.__lvt as any).session.controller.match.state.config.lawn.lava.tiles].sort((a: number, b: number) => a - b)));
    await page.evaluate(() => (window.__lvt as any).fastForward(60));
    await forceResult(page, 'zombies');
    await expect(page.locator(`[data-level-result="${id}"]`)).toBeVisible({ timeout: 30_000 });
    await press(page.locator('[data-screen="result"] [data-action="map"]'));
    await expect.poll(() => page.evaluate(() => (window.__lvt as any).map?.isOpen)).toBe(true);
    expect(await glContexts(page), `round ${round + 1}`).toBe(1);
  }
  for (const n of counts.slice(2)) expect(n, `geometries on the map: ${counts.join(', ')}`).toBe(counts[2]);
  test.info().annotations.push({ type: 'geometries', description: counts.join(', ') });
});

// ---- screenshots, on request ------------------------------------------------------------------

test('shots', async ({ page }) => {
  test.skip(dir === undefined || test.info().project.name !== 'ipad', 'screenshots only on request, on the iPad project');
  test.setTimeout(600_000);
  const sizes = [{ width: 1024, height: 650 }, { width: 1024, height: 704 }, { width: 1180, height: 746 }];
  const shoot = async (name: string): Promise<void> => {
    await page.evaluate(() => { (window.__lvt as any).stage.paused = true; });
    for (const size of sizes) {
      await page.setViewportSize(size);
      await frames(page, 6);
      await page.screenshot({ path: `${dir}/${size.width}x${size.height}-${name}.png` });
    }
    await page.setViewportSize(sizes[0]!);
    await page.evaluate(() => { (window.__lvt as any).stage.paused = false; });
  };
  await open(page);
  await logIn(page);
  const go = (screen: unknown): Promise<void> => page.evaluate((s) => (window.__lvt as any).go(s), screen);
  const quit = async (): Promise<void> => {
    await press(page.locator('[data-hud="pause"]'));
    await press(page.locator('[data-screen="pause"] [data-action="quit"]'));
    await press(page.locator('[data-screen="pause"] [data-action="quit"]'));
    await expect(page.locator('[data-screen="map"]')).toBeVisible();
  };
  await graduate(page);
  await page.evaluate(() => {
    const lvt = window.__lvt as any;
    const stars = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`p5-${i + 1}`, 2]));
    lvt.players.update((p: any) => ({ ...p, plants: { ...p.plants, stars: { ...p.plants.stars, ...stars } }, teached: (lvt.levels as { teaches: { id: string }[] | null }[]).flatMap((d) => (d.teaches ?? []).map((t) => t.id)) }));
  });
  await go({ name: 'play' });
  await go({ name: 'map', side: SIDE, world: 5 });
  await expect.poll(() => page.evaluate(() => (window.__lvt as any).map?.isOpen)).toBe(true);
  await frames(page, 20);
  await shoot('map-plants-world5-trophy');
  await go({ name: 'map', side: SIDE, world: 5, card: 'p5-1' });
  await frames(page, 10);
  await shoot('card-p5-1-lava');
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const id = `p5-${n}`;
    await go({ name: 'map', side: SIDE, world: 5, card: id });
    await page.locator('[data-action="start-level"]').click();
    await waitLive(page);
    await page.evaluate(() => {
      const lvt = window.__lvt as any;
      const c = lvt.session.controller;
      const dealt: string[] = c.match.state.config.cards.plants;
      for (const lane of [0, 1, 2, 3, 4]) {
        c.match.state.players.plants.energy = 5000;
        c.match.state.players.plants.recharge = {};
        c.match.step([{ type: 'place', faction: 'plants', unit: dealt[lane % dealt.length]!, lane, col: 2 }]);
      }
      lvt.fastForward(30 * 6);
    });
    await shoot(`level-${id}`);
    await quit();
  }
});
