import { expect, test } from './fixtures';
import type { Locator } from '@playwright/test';
import type { Page } from './fixtures';
import { forceResult, frames, glContexts, logIn, openTitle, tilePoint, waitLive } from './helpers';

// Step 5, Task 9 (the Backyard finale, the zombies' side): world 5 end to end for Toby, one save carried
// through the file's tests (in order, on both projects), as `meadow-zombies.spec` does for world 4. (`backyard.spec`
// is Phase 3's Backyard, world 1 of the plants: this file is the zombies' fifth world, the road home to the treehouse.)
//   - the gate: the Backyard island opens after z4-8 and not before; z4-8's next-level button goes to z5-1;
//   - z5-1 (no twist, no lesson) plays to a result by taps; z5-2, z5-3 (a breakthrough);
//   - z5-4..z5-7 (a conveyor and a breakthrough among them); a reload mid-world keeps it all;
//   - z5-8 brings King Sunflower (entrance, bar, seed barrage, Peashooter summons, the petals at two thirds and
//     at a third, the sunbeam on one lane then on two, Walnut Bombs and Pumpkin Squashes, defeat); its first win
//     plays the zombies' ending, HOME goes on to the result, which has no next-level button; the map stays on
//     world 5 with the trophy;
//   - ten level <-> map round trips on one WebGL context with a flat geometry count;
//   - a five-year-old's walk through z5-1..z5-3 and King Sunflower by taps only (`walk`), a signal and not a gate.
// Fast-forward and the debug hooks behind `?debug` move matches on; every address carries `cloud=fake`
// (helpers). No console or page error anywhere (the fixture).
//
// Screenshots, only when asked (iPad project): LVT_W5_SHOTS=<folder> npx playwright test
// e2e/backyard-zombies.spec.ts --project ipad -g shots (the map and levels at three sizes); the boss test also
// writes its moments there when it is set. The walk: LVT_W5_WALK=1|late (late: z5-3 and King Sunflower only).

test.describe.configure({ mode: 'serial' });

const carried = new Map<string, Record<string, string>>();
const dir = process.env.LVT_W5_SHOTS;
const SIDE = 'zombies' as const;
const UNLOCKED = ['desertZombie', 'skeletonArcher', 'hotTopic', 'cowboyZombie', 'necromancer', 'tridentZombie', 'brainRot'];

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
  const has = await page.evaluate(() => ((window.__lvt as any).levels as { id: string }[]).some((l) => l.id === 'z5-1'));
  expect(has, 'z5-1 is missing from ALL: the Backyard finale levels for the zombies are gone from this build').toBe(true);
}

/** The title, with the storage the previous test left (if any), and Toby's slot logged in on Home. */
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

interface Progress { coins: number; teached: string[]; zombies: { stars: Record<string, number>; unlocked: string[] } }
const progress = (page: Page): Promise<Progress> => page.evaluate(() => {
  const s = (window.__lvt as any).players.player.value;
  return JSON.parse(JSON.stringify({ coins: s.coins, teached: s.teached, zombies: s.zombies }));
});

/** A player who has won worlds 1..3 and `wonFour` levels of world 4 as the zombies: their lessons and unlocks, nothing of world 5. */
async function graduate(page: Page, wonFour = 8): Promise<void> {
  await page.evaluate(([won, unlocked]) => {
    const lvt = window.__lvt as any;
    const ids = (lvt.levels as { world: number; teaches: { id: string }[] | null }[])
      .filter((d) => d.world <= 4).flatMap((d) => (d.teaches ?? []).map((t) => t.id));
    const stars: Record<string, number> = {};
    for (let w = 1; w <= 4; w++) for (let n = 1; n <= (w === 4 ? (won as number) : 8); n++) stars[`z${w}-${n}`] = 2;
    lvt.players.update((p: any) => ({ ...p, teached: ids, zombies: { ...p.zombies, stars, unlocked } }));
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
const denied = (page: Page): Promise<number> => page.evaluate(() => (window.__lvt as any).session.controller.hud.denied.value as number);

interface Seen { key: string; faction: string; lane: number; x: number; id: number }
const units = (page: Page): Promise<Seen[]> => page.evaluate(() => (window.__lvt as any).session.controller.match.state.units
  .map((u: any) => ({ key: u.key, faction: u.faction, lane: u.lane, x: u.x, id: u.id })));

/** The Backyard on the stage: the green toy garden, no twist, no weather, its tune. */
async function backyardLook(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => (window.__lvt as any).stage.lawn.world)).toBe('backyard');
  const twist = await page.evaluate(() => {
    const l = (window.__lvt as any).session.controller.match.state.config.lawn;
    return { lava: l.lava?.tiles.length ?? 0, ice: l.ice?.lanes.length ?? 0, rocks: l.rocks?.length ?? 0, fog: l.fog ?? null };
  });
  expect(twist, 'the Backyard has no twist').toEqual({ lava: 0, ice: 0, rocks: 0, fog: null });
  await expect.poll(() => page.evaluate(() => (window.__lvt as any).audio.musicTheme)).toBe('backyard');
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

/** Wins the running level (a little play, then the plant base falls); stars, 30 coins a star. */
async function win(page: Page, id: string): Promise<number> {
  const before = (await progress(page)).coins;
  await page.evaluate(() => (window.__lvt as any).fastForward(150));
  await forceResult(page, 'plants');
  const result = page.locator(`[data-level-result="${id}"]`);
  await expect(result).toBeVisible({ timeout: 30_000 });
  const stars = Number(await result.getAttribute('data-stars'));
  expect(stars, `${id} stars`).toBeGreaterThanOrEqual(1);
  await expect(page.locator(`.lresult__stars[data-lit="${stars}"]`)).toBeVisible();
  await expect(page.locator(`[data-coins-earned="${30 * stars}"]`)).toBeVisible();
  expect((await progress(page)).coins).toBe(before + 30 * stars);
  expect((await progress(page)).zombies.stars[id]).toBe(stars);
  return stars;
}

/** From the result, the next level by its picture button. */
async function next(page: Page, id: string): Promise<void> {
  await press(page.locator(`[data-action="next-level"][data-next="${id}"]`));
  await waitLive(page);
  expect(await level(page)).toBe(id);
}

// ---- the gate ---------------------------------------------------------------------------------

test('the gate: the Backyard finale is shut behind z4-7 (no stones, a tap refused) and opens with z4-8, whose next-level button goes to z5-1', async ({ page }) => {
  test.setTimeout(240_000);
  await open(page);
  await logIn(page);
  // One level short: the map opens on world 4; the arrow leads to a grey island with no stones.
  await graduate(page, 7);
  await toMap(page, 4);
  await expect(page.locator('[data-stone="z4-8"]')).toHaveAttribute('data-state', 'next');
  await expect(page.locator('[data-action="world-next"]')).toHaveAttribute('data-locked', '');
  await press(page.locator('[data-action="world-next"]'));
  const map = page.locator('[data-screen="map"]');
  await expect(map).toHaveAttribute('data-world', '5');
  await expect(map).toHaveAttribute('data-locked', '');
  await expect(page.locator('[data-stone]')).toHaveCount(0);
  await press(page.locator('[data-action="island-locked"]'));
  await expect(page.locator('[data-action="island-locked"]')).toHaveClass(/is-deny-a/);
  await expect(page.locator('[data-screen="level-card"]')).toHaveCount(0);
  // Home, and the last level won: the map opens on the Backyard, z5-1 waiting, King Sunflower on the last stone.
  await press(page.locator('[data-screen="map"] [data-action="back"]'));
  await press(page.locator('[data-screen="play"] [data-action="back"]'));
  await expect(page.locator('[data-screen="home"]')).toBeVisible();
  await graduate(page, 8);
  await toMap(page, 5);
  await expect(map).toHaveAttribute('data-arena', 'backyard');
  await expect(map).not.toHaveAttribute('data-locked', '');
  await expect(page.locator('[data-stone="z5-1"]')).toHaveAttribute('data-state', 'next');
  await expect(page.locator('[data-stone="z5-8"]')).toHaveAttribute('data-kind', 'boss');
  await expect(page.locator('[data-action="world-next"]')).toHaveCount(0);
  await expect(page.locator('[data-stone] [data-unlock]')).toHaveCount(0);
  await expect(page.locator('[data-action="trophy"]')).toHaveCount(0);
  expect(await glContexts(page)).toBe(1);
  // z4-8's next-level button goes to z5-1.
  await graduate(page, 7);
  await press(page.locator('[data-screen="map"] [data-action="back"]'));
  await press(page.locator('[data-screen="play"] [data-action="back"]'));
  await toMap(page, 4);
  await startFromMap(page, 'z4-8');
  await page.evaluate(() => (window.__lvt as any).fastForward(30));
  await forceResult(page, 'plants');
  await expect(page.locator('[data-level-result="z4-8"]')).toBeVisible({ timeout: 30_000 });
  await next(page, 'z5-1');
  expect(await glContexts(page)).toBe(1);
});

// ---- Toby -------------------------------------------------------------------------------------

test('Toby: z5-1 plays to a result by taps (no pan, no twist); z5-2; z5-3', async ({ page }) => {
  test.setTimeout(300_000);
  await open(page);
  await logIn(page);
  await graduate(page);
  await toMap(page);
  const map = page.locator('[data-screen="map"]');
  await expect(map).toHaveAttribute('data-arena', 'backyard');
  await expect(page.locator('[data-stone="z5-1"]')).toHaveAttribute('data-state', 'next');
  await press(page.locator('[data-stone="z5-1"]'));
  await expect(page.locator('[data-screen="level-card"][data-level="z5-1"] [data-twist]')).toHaveCount(0);
  await press(page.locator('[data-action="start-level"]'));
  await waitLive(page);
  expect(await level(page)).toBe('z5-1');
  await backyardLook(page);
  await expect(page.locator('[data-twist]')).toHaveCount(0); // no pan on this world
  const before = await tick(page);
  await expect.poll(() => tick(page)).toBeGreaterThan(before + 10); // nothing holds the match
  // By taps: a Brain Eater down a lane, and the level plays to its result.
  await place(page, 'brainEater', 1, 9);
  await expect.poll(async () => (await units(page)).filter((u) => u.faction === 'zombies').length).toBe(1);
  expect(await denied(page)).toBe(0);
  await win(page, 'z5-1');
  await next(page, 'z5-2');
  await backyardLook(page);
  await win(page, 'z5-2');
  await next(page, 'z5-3');
  await backyardLook(page);
  await win(page, 'z5-3');
  await press(page.locator('[data-screen="result"] [data-action="map"]'));
  await expect(map).toHaveAttribute('data-world', '5');
  await expect(page.locator('[data-stone="z5-4"]')).toHaveAttribute('data-state', 'next');
  expect(await glContexts(page)).toBe(1);
  await keep(page);
});

test('Toby: z5-4..z5-7', async ({ page }) => {
  test.setTimeout(300_000);
  await resume(page);
  await toMap(page);
  await startFromMap(page, 'z5-4');
  await backyardLook(page);
  await win(page, 'z5-4');
  await next(page, 'z5-5');
  await backyardLook(page);
  await win(page, 'z5-5');
  await next(page, 'z5-6');
  await backyardLook(page);
  await win(page, 'z5-6');
  await next(page, 'z5-7');
  await backyardLook(page);
  await win(page, 'z5-7');
  await press(page.locator('[data-screen="result"] [data-action="map"]'));
  await expect(page.locator('[data-stone="z5-8"]')).toHaveAttribute('data-state', 'next');
  expect(await glContexts(page)).toBe(1);
  await keep(page);
});

test('a reload mid-world keeps the Backyard finale for Toby: the map opens on it, the same stars, z5-8 next', async ({ page }) => {
  test.setTimeout(120_000);
  await resume(page);
  const before = await progress(page);
  await page.reload();
  await page.evaluate(() => window.__lvt.ready);
  await logIn(page);
  const after = await progress(page);
  expect(after).toEqual(before);
  for (let n = 1; n <= 7; n++) expect(after.zombies.stars[`z5-${n}`]).toBeGreaterThanOrEqual(1);
  expect(after.zombies.unlocked).toEqual(UNLOCKED);
  await toMap(page);
  for (let n = 1; n <= 7; n++) await expect(page.locator(`[data-stone="z5-${n}"]`)).toHaveAttribute('data-stars', String(after.zombies.stars[`z5-${n}`]));
  await expect(page.locator('[data-stone="z5-8"]')).toHaveAttribute('data-state', 'next');
  await expect(page.locator('[data-stone="z5-8"]')).toHaveAttribute('data-kind', 'boss');
  await keep(page);
});

/** The last look at the boss fight's flags, printed when a test fails (a poll that times out says nothing else). */
let lastFight: Fight | null = null;
test.afterEach(({}, info) => {
  if (info.status !== info.expectedStatus && lastFight !== null) console.log(`[fight] ${JSON.stringify(lastFight)}`);
  lastFight = null;
});

interface Fight {
  barrage: boolean; seeds: boolean; summon: boolean; shields: number; petals: boolean; phase2: boolean; phase3: boolean; strike: boolean;
  strikeShown: boolean; strikeLanes: number[]; peashooters: boolean; walnuts: boolean; squash: boolean; burned: number; needles: boolean;
  boulders: boolean; acorns: boolean; defeated: boolean;
}

/** Zombies down every lane, never more than a child's crowd at once. */
const sendWave = (page: Page): Promise<void> => page.evaluate(() => {
  const c = (window.__lvt as any).session.controller;
  if (c.match.state.winner !== null) return;
  if (c.match.state.units.filter((u: any) => u.faction === 'zombies').length >= 30) return;
  for (const lane of [0, 1, 2, 3, 4]) {
    for (const unit of ['skeletonWarrior', 'brainEater']) {
      c.match.state.players.zombies.energy = 5000;
      c.match.state.players.zombies.recharge = {};
      c.match.step([{ type: 'place', faction: 'zombies', unit, lane, col: 9 }]);
    }
  }
});

test('z5-8: King Sunflower - entrance card, boss bar with its face, seed barrage, Peashooter summons, the petals at two thirds and a third, the sunbeam on one lane and then two, Walnut Bombs and Pumpkin Squashes, defeat, the ending; stars and coins', async ({ page }) => {
  test.setTimeout(420_000);
  await resume(page);
  await page.evaluate(() => { (window.__lvt as any).holdBossIntro = true; });
  await toMap(page);
  await startFromMap(page, 'z5-8');
  await backyardLook(page);
  const intro = page.locator('[data-hud="boss-intro"].hud-boss-intro--kingSunflower');
  await expect.poll(async () => {
    await page.evaluate(() => (window.__lvt as any).fastForward(5));
    return intro.count();
  }, { timeout: 30_000 }).toBe(1);
  await expect(intro).toBeVisible();
  await snap(page, 'sunflower-entrance-card');
  await press(intro);
  await expect(intro).toHaveCount(0);
  await page.evaluate(() => { (window.__lvt as any).holdBossIntro = false; });
  const bar = page.locator('[data-hud="boss"].hud-boss--kingSunflower');
  await expect(bar).toBeVisible();
  await expect(bar.locator('.hud-boss__face')).toBeVisible();
  // It stands before the treehouse (the plant base) on the middle lane.
  const stand = await page.evaluate(() => {
    const s = (window.__lvt as any).session.controller.match.state;
    return { lane: s.config.boss.lane as number, key: s.config.boss.key as string };
  });
  expect(stand.key).toBe('kingSunflower');
  expect(stand.lane).toBe(2);
  await page.evaluate(() => {
    const lvt = window.__lvt as any;
    const c = lvt.session.controller;
    const f = {
      barrage: false, seeds: false, summon: false, shields: 0, petals: false, phase2: false, phase3: false, strike: false,
      strikeShown: false, strikeLanes: [] as number[], peashooters: false, walnuts: false, squash: false, burned: 0, needles: false,
      boulders: false, acorns: false, defeated: false,
    };
    lvt.__fight = f;
    const drawn = (o: any): boolean => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
    const step = c.match.step.bind(c.match);
    c.match.step = (commands: unknown) => {
      const events = step(commands);
      const s = c.match.state;
      const boss = s.units.find((u: any) => u.key === 'kingSunflower');
      const fx = lvt.session.view.bossFx;
      for (const e of events) {
        if (e.type === 'bossPattern' && e.kind === 'barrage') f.barrage = true;
        if (e.type === 'bossPattern' && e.kind === 'summon') f.summon = true;
        if (e.type === 'bossPattern' && e.kind === 'shield') f.shields += 1;
        if (e.type === 'bossStrike' && e.windup) { f.strike = true; f.strikeLanes.push(new Set(e.tiles.map((t: any) => t.lane)).size); }
        if (e.type === 'bossDefeated') f.defeated = true;
        // The summons come as `unitSpawned` events: a Walnut Bomb may be gone again before the next look at the lawn.
        if (e.type === 'unitSpawned' && e.faction === 'plants' && boss && e.unitId > boss.id) {
          if (e.key === 'peashooter') f.peashooters = true;
          if (e.key === 'walnutBomb') f.walnuts = true;
          if (e.key === 'pumpkinSquash') f.squash = true;
        }
      }
      if (fx.barkShut) f.petals = true;
      if (fx.striking) f.strikeShown = true;
      if (boss && boss.phase >= 1) f.phase2 = true;
      if (boss && boss.phase >= 2) f.phase3 = true;
      lvt.stage.scene.traverse((o: any) => {
        if (!o.parent) return;
        if (o.name === 'projectile-seed') f.seeds = true;
        if (o.name === 'projectile-needle') f.needles = true;
        if (o.name === 'projectile-acorn') f.acorns = true;
        if (o.name === 'boss-boulder' && drawn(o)) f.boulders = true;
      });
      f.burned = Math.max(f.burned, s.units.filter((u: any) => u.faction === 'zombies' && u.burn > 0).length);
      return events;
    };
  });
  const fight = async (): Promise<Fight> => {
    lastFight = await page.evaluate(() => ({ ...(window.__lvt as any).__fight }));
    return lastFight!;
  };
  const hold = (frac: number): Promise<void> => page.evaluate((fr) => {
    const boss = (window.__lvt as any).session.controller.match.state.units.find((u: any) => u.key === 'kingSunflower');
    if (boss) boss.hp = Math.max(boss.hp, Math.ceil(boss.maxHp * fr));
  }, frac);
  // Phase 1: a barrage of seeds and Peashooter summons.
  await expect.poll(async () => {
    await sendWave(page);
    await hold(0.68);
    await page.evaluate(() => (window.__lvt as any).fastForward(30));
    await frames(page, 1);
    const f = await fight();
    if (f.seeds) await snap(page, 'sunflower-seed-barrage');
    return f.barrage && f.seeds && f.summon && f.peashooters;
  }, { timeout: 90_000 }).toBe(true);
  const early = await fight();
  expect(early.shields).toBe(0);
  expect(early.needles).toBe(false);
  expect(early.acorns).toBe(false);
  // Two thirds: the petals close over its face (plates, never a dome).
  await page.evaluate(() => {
    const boss = (window.__lvt as any).session.controller.match.state.units.find((u: any) => u.key === 'kingSunflower');
    boss.hp = Math.ceil(boss.maxHp * 0.655);
  });
  await expect.poll(async () => {
    await sendWave(page);
    await hold(0.34);
    await page.evaluate(() => (window.__lvt as any).fastForward(15));
    await frames(page, 1);
    const f = await fight();
    return f.shields >= 1 && f.petals;
  }, { timeout: 90_000 }).toBe(true);
  await expect(bar).toHaveClass(/is-shielded/);
  expect(await page.evaluate(() => (window.__lvt as any).stage.scene.getObjectByName('boss-shield-dome')?.visible ?? false)).toBe(false);
  await snap(page, 'sunflower-petals-shut');
  // Phase 2: the sunbeam warns one lane, lands and burns; Walnut Bombs grow.
  await expect.poll(async () => {
    await sendWave(page);
    await hold(0.5); // well above the second mark: the whole phase is looked at (the Walnut Bombs come 12 s in)
    await page.evaluate(() => (window.__lvt as any).fastForward(10));
    await frames(page, 1);
    const f = await fight();
    if (f.strikeShown) await snap(page, 'sunflower-sunbeam-warning');
    return f.phase2 && f.strike && f.strikeShown && f.walnuts;
  }, { timeout: 150_000 }).toBe(true);
  expect((await fight()).strikeLanes[0]).toBe(1);
  await snap(page, 'sunflower-phase2');
  // A third: the second petals, then phase 3's sunbeam on two lanes and the Pumpkin Squashes.
  await page.evaluate(() => {
    const boss = (window.__lvt as any).session.controller.match.state.units.find((u: any) => u.key === 'kingSunflower');
    boss.hp = Math.ceil(boss.maxHp * 0.325);
  });
  await expect.poll(async () => {
    await sendWave(page);
    await hold(0.25); // a quarter of its health as a buffer: the crowd never ends the fight while a phase is looked at
    await page.evaluate(() => (window.__lvt as any).fastForward(15));
    await frames(page, 1);
    return (await fight()).shields >= 2;
  }, { timeout: 90_000 }).toBe(true);
  await snap(page, 'sunflower-petals-shut-2');
  await expect.poll(async () => {
    await sendWave(page);
    await hold(0.25); // a quarter of its health as a buffer: the crowd never ends the fight while a phase is looked at
    await page.evaluate(() => (window.__lvt as any).fastForward(10));
    await frames(page, 1);
    const f = await fight();
    if (f.phase3 && f.strikeLanes.includes(2) && f.strikeShown) await snap(page, 'sunflower-sunbeam-two-lanes');
    return f.phase3 && f.strikeLanes.includes(2) && f.squash;
  }, { timeout: 150_000 }).toBe(true);
  const last = await fight();
  expect(last.needles, 'King Sunflower throws no needles').toBe(false);
  expect(last.acorns, 'King Sunflower throws no acorns').toBe(false);
  expect(last.boulders, 'King Sunflower drops no boulders').toBe(false);
  await snap(page, 'sunflower-phase3');
  // Down to its last bit of health; the zombies finish it.
  await page.evaluate(() => {
    const boss = (window.__lvt as any).session.controller.match.state.units.find((u: any) => u.key === 'kingSunflower');
    if (boss) { boss.hp = Math.min(boss.hp, 30); boss.shieldLeft = 0; }
  });
  const coins = (await progress(page)).coins;
  await expect.poll(async () => {
    await sendWave(page);
    await page.evaluate(() => (window.__lvt as any).fastForward(15));
    return (await fight()).defeated;
  }, { timeout: 120_000 }).toBe(true);
  await snap(page, 'sunflower-defeat');
  expect(await page.evaluate(() => (window.__lvt as any).session.controller.match.state.winner)).toBe('zombies');
  // The first win of the finale: the zombies' ending plays before the result.
  const ending = page.locator('[data-ending="zombies"].ending');
  await expect(ending).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-action="ending-home"]')).toBeVisible();
  await snap(page, 'ending-after-sunflower');
  await press(page.locator('[data-action="ending-home"]'));
  await expect(ending).toHaveCount(0);
  const result = page.locator('[data-level-result="z5-8"]');
  await expect(result).toBeVisible({ timeout: 30_000 });
  const stars = Number(await result.getAttribute('data-stars'));
  expect(stars).toBeGreaterThanOrEqual(1);
  await expect(page.locator(`.lresult__stars[data-lit="${stars}"]`)).toBeVisible();
  await expect(page.locator(`[data-coins-earned="${30 * stars}"]`)).toBeVisible();
  expect((await progress(page)).coins).toBe(coins + 30 * stars);
  await expect(page.locator('[data-action="next-level"]')).toHaveCount(0);
  await press(page.locator('[data-screen="result"] [data-action="map"]'));
  await expect(page.locator('[data-screen="map"]')).toHaveAttribute('data-world', '5');
  await expect(page.locator('[data-stone="z5-8"]')).toHaveAttribute('data-stars', String(stars));
  await expect(page.locator('[data-stone][data-state="done"]')).toHaveCount(8);
  await expect(page.locator('[data-action="trophy"][data-trophy="zombies"]')).toBeVisible();
  await expect(page.locator('[data-action="world-next"]')).toHaveCount(0);
  expect(await glContexts(page)).toBe(1);
  await keep(page);
});

// ---- ten round trips --------------------------------------------------------------------------

test('ten Backyard level <-> map round trips (zombies): one WebGL context, the GPU\'s geometry count flat', async ({ page }) => {
  test.setTimeout(300_000);
  await resume(page);
  const geometries = (): Promise<number> => page.evaluate(() => (window.__lvt as any).renderer.webgl.info.memory.geometries as number);
  const counts: number[] = [];
  await toMap(page);
  for (let round = 0; round < 10; round++) {
    await expect.poll(() => page.evaluate(() => (window.__lvt as any).stage.lawn.world)).toBe('backyard');
    await frames(page, 3);
    counts.push(await geometries());
    // Two levels with scripted gardens and no computer: what stands on the lawn after a minute is the same every visit.
    const id = round % 2 === 0 ? 'z5-3' : 'z5-6';
    await startFromMap(page, id);
    await page.evaluate(() => (window.__lvt as any).fastForward(60));
    await forceResult(page, 'plants');
    await expect(page.locator(`[data-level-result="${id}"]`)).toBeVisible({ timeout: 30_000 });
    await press(page.locator('[data-screen="result"] [data-action="map"]'));
    await expect.poll(() => page.evaluate(() => (window.__lvt as any).map?.isOpen)).toBe(true);
    expect(await glContexts(page), `round ${round + 1}`).toBe(1);
  }
  for (const n of counts.slice(2)) expect(n, `geometries on the map: ${counts.join(', ')}`).toBe(counts[2]);
  test.info().annotations.push({ type: 'geometries', description: counts.join(', ') });
});

// ---- a five-year-old's walk, by taps only -----------------------------------------------------
// Toby cannot read: every move is a tap on a card picture and a tap on a lane. This plays z5-1..z5-3
// and King Sunflower in real time (no fast-forward, no cheating energy): each second it taps the next
// card it can afford and then a lane the way a small child does (jumpy, favouring none), and records what
// it saw, up to three tries each. The findings go to the console and, with LVT_W5_SHOTS, the pictures to
// that folder. A signal, not a balance gate. Run on request: LVT_W5_WALK=1 npx playwright test
// e2e/backyard-zombies.spec.ts --project ipad -g walk (LVT_W5_WALK=late: only z5-3 and King Sunflower).
test('walk: a five-year-old by taps only through z5-1, z5-2, z5-3 and King Sunflower', async ({ page }) => {
  test.skip(process.env.LVT_W5_WALK === undefined || test.info().project.name !== 'ipad', 'on request, on the iPad project');
  test.setTimeout(2_700_000);
  await open(page);
  await logIn(page);
  await graduate(page);
  await toMap(page);
  page.setDefaultTimeout(4000); // a tap that cannot land is a finding, not a hang
  const log: string[] = [];
  const say = (m: string): void => { log.push(m); console.log(`[walk] ${m}`); };
  const vp = page.viewportSize()!;
  let taps = 0;
  /** Plays the running level by taps until its result (or `limit` s), real time. Returns what it saw. */
  const play = async (id: string, limit: number): Promise<{ won: boolean; denied: number; placed: number; secs: number }> => {
    const t0 = Date.now();
    let placed = 0;
    let lane = 0;
    const d0 = await denied(page);
    const order = ['brainEater', 'skeletonWarrior', 'desertZombie', 'veryFastWalker', 'cowboyZombie', 'hotTopic', 'skeletonArcher', 'necromancer', 'tridentZombie', 'brainRot'];
    let stuck = 0;
    const refusals: string[] = [];
    while ((Date.now() - t0) / 1000 < limit) {
      if (await page.locator(`[data-level-result="${id}"]`).count() > 0) break;
      if (await page.locator('[data-ending]').count() > 0) break; // the finale's ending (it is shown before the result)
      try {
        const hand = page.locator('[data-tutorial] [data-glove][data-glove-x]');
        if (await hand.count() > 0) {
          const g = await hand.evaluate((e: HTMLElement) => ({ x: Number(e.dataset.gloveX), y: Number(e.dataset.gloveY) })).catch(() => null);
          if (g !== null) { await tapAt(page, g); taps += 1; await frames(page, 4); continue; }
        }
        if (await page.locator('[data-twist]').count() > 0) { await press(page.locator('[data-twist]')); taps += 1; continue; }
        const options = await page.evaluate((o) => {
          const c = (window.__lvt as any).session.controller;
          const me = c.match.state.players.zombies;
          const have = new Set<string>(c.match.state.config.cards.zombies);
          return o.filter((k) => have.has(k) && (me.recharge[k] ?? 0) <= 0).map((k) => k);
        }, order).catch(() => [] as string[]);
        let sent = false;
        for (const card of options) {
          const el = page.locator(`[data-hud="tray"] [data-card="${card}"]`);
          const label = (await el.getAttribute('aria-label').catch(() => '')) ?? '';
          const price = Number(label.split(',').pop());
          const energy = await page.evaluate(() => (window.__lvt as any).session.controller.match.state.players.zombies.energy as number);
          if (!(price <= energy)) continue;
          const dBefore = await denied(page);
          await press(el); taps += 1;
          await tapAt(page, await tilePoint(page, lane % 5, 9)); taps += 1;
          await frames(page, 2);
          if (await denied(page) > dBefore && refusals.length < 6) {
            refusals.push(await page.evaluate(([c, l]) => {
              const me = (window.__lvt as any).session.controller.match.state.players.zombies;
              return `${c} lane ${l}: energy ${Math.round(me.energy)}, recharge ${JSON.stringify(me.recharge)}, selected ${(window.__lvt as any).session.controller.hud.selected.value}`;
            }, [card, lane % 5] as const));
          }
          lane += 2 + (taps % 3); // a child's lane: jumpy, not systematic
          placed += 1; sent = true;
          break;
        }
        if (!sent) await page.waitForTimeout(500);
        else await page.waitForTimeout(250);
      } catch (e) {
        stuck += 1;
        if (stuck <= 3) say(`${id}: a tap could not land (${String(e).split('\n')[0]!.slice(0, 160)})`);
        await page.waitForTimeout(500);
      }
    }
    for (const r of refusals) say(`${id}: refused tap after ${r}`);
    if (stuck > 0) say(`${id}: ${stuck} taps could not land in all`);
    const won = await page.locator(`[data-level-result="${id}"], [data-ending]`).count() > 0;
    return { won, denied: (await denied(page).catch(() => d0)) - d0, placed, secs: Math.round((Date.now() - t0) / 1000) };
  };
  /** The result (or, on the finale, the ending's HOME first), as a child taps it. */
  const settle = async (id: string): Promise<void> => {
    if (await page.locator('[data-ending] [data-action="ending-home"]').count() > 0) {
      say(`${id}: the ending played; HOME tapped`);
      await snap(page, 'walk-ending');
      await press(page.locator('[data-action="ending-home"]'));
      await expect(page.locator(`[data-level-result="${id}"]`)).toBeVisible({ timeout: 15_000 });
    }
  };
  /** Plays `id` by taps; on a defeat taps the replay picture and tries again, up to three times (as a child would). */
  const tryUntilWon = async (id: string, limit: number): Promise<void> => {
    for (let attempt = 1; attempt <= 3; attempt++) {
      const r = await play(id, limit);
      say(`${id} try ${attempt}: ${r.won ? 'reached a result' : 'NO RESULT'} in ${r.secs} s of play, ${r.placed} zombies sent by taps, ${r.denied} refused taps`);
      await snap(page, `walk-${id}-end-${attempt}`);
      if (!r.won) return;
      await settle(id);
      const stars = await page.locator(`[data-level-result="${id}"]`).getAttribute('data-stars');
      const winner = await page.evaluate(() => (window.__lvt as any).session.controller.match.state.winner as string | null);
      say(`${id} try ${attempt}: winner ${winner}, ${stars} stars; picture buttons on the result: next ${await page.locator('[data-action="next-level"]').count()}, replay ${await page.locator('[data-screen="result"] [data-action="replay"]').count()}, map ${await page.locator('[data-screen="result"] [data-action="map"]').count()}`);
      if (Number(stars) >= 1) return;
      if (attempt === 3) return; // the third defeat stays on screen: the walk goes on from the result
      await press(page.locator('[data-screen="result"] [data-action="replay"]'));
      await waitLive(page);
    }
  };
  const late = process.env.LVT_W5_WALK === 'late';
  if (late) {
    await page.evaluate(() => (window.__lvt as any).players.update((p: any) => ({ ...p, zombies: { ...p.zombies, stars: { ...p.zombies.stars, 'z5-1': 2, 'z5-2': 2 } } })));
    await page.evaluate(() => (window.__lvt as any).go({ name: 'map', side: 'zombies', world: 5 }));
    await expect.poll(() => page.locator('[data-stone][data-placed]').count()).toBe(8);
  }
  const walked = late ? ['z5-3'] : ['z5-1', 'z5-2', 'z5-3'];
  for (const id of walked) {
    const first = id === walked[0];
    if (first) await startFromMap(page, id);
    say(`${id}: ${first ? 'started from the map by two taps (stone, START)' : 'started by the result\'s next-level picture button'}`);
    await snap(page, `walk-${id}-start`);
    await tryUntilWon(id, 420);
    if (await page.locator(`[data-level-result="${id}"]`).count() === 0) break;
    if (id === 'z5-3') {
      await press(page.locator('[data-screen="result"] [data-action="map"]'));
      break;
    }
    const nextId = id === 'z5-1' ? 'z5-2' : 'z5-3';
    if (await page.locator('[data-action="next-level"]').count() > 0) await next(page, nextId);
    else { // lost three times: the map picture, then the next stone (the walk goes on; this is a finding)
      say(`${id}: not won in three tries; on to ${nextId} by the map`);
      await press(page.locator('[data-screen="result"] [data-action="map"]'));
      await expect.poll(() => page.evaluate(() => (window.__lvt as any).map?.isOpen)).toBe(true);
      await page.evaluate(([i]) => (window.__lvt as any).players.update((p: any) => ({ ...p, zombies: { ...p.zombies, stars: { ...p.zombies.stars, [i as string]: 1 } } })), [id] as const);
      await page.evaluate(() => (window.__lvt as any).go({ name: 'map', side: 'zombies', world: 5 }));
      await expect.poll(() => page.locator('[data-stone][data-placed]').count()).toBe(8);
      await startFromMap(page, nextId);
    }
  }
  // King Sunflower: the rest of the walk goes straight to its level (z5-4..z5-7 are covered above).
  await page.evaluate(() => {
    const lvt = window.__lvt as any;
    const stars = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`z5-${i + 1}`, 2]));
    lvt.players.update((p: any) => ({ ...p, zombies: { ...p.zombies, stars: { ...p.zombies.stars, ...stars } } }));
  });
  await page.evaluate(() => (window.__lvt as any).go({ name: 'map', side: 'zombies', world: 5 }));
  await expect.poll(() => page.locator('[data-stone][data-placed]').count()).toBe(8);
  await startFromMap(page, 'z5-8');
  say('z5-8: King Sunflower; entrance card shows on its own (no tap needed to read it)');
  await snap(page, 'walk-z5-8-start');
  await tryUntilWon('z5-8', 600);
  say(`viewport ${vp.width}x${vp.height}; total taps ${taps}`);
  test.info().annotations.push({ type: 'walk', description: log.join(' | ') });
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
    const stars = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`z5-${i + 1}`, 2]));
    lvt.players.update((p: any) => ({ ...p, zombies: { ...p.zombies, stars: { ...p.zombies.stars, ...stars } }, teached: (lvt.levels as { teaches: { id: string }[] | null }[]).flatMap((d) => (d.teaches ?? []).map((t) => t.id)) }));
  });
  await go({ name: 'play' });
  await go({ name: 'map', side: SIDE, world: 5 });
  await expect.poll(() => page.evaluate(() => (window.__lvt as any).map?.isOpen)).toBe(true);
  await frames(page, 20);
  await shoot('map-zombies-world5-trophy');
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const id = `z5-${n}`;
    await go({ name: 'map', side: SIDE, world: 5, card: id });
    await page.locator('[data-action="start-level"]').click();
    await waitLive(page);
    await page.evaluate(() => {
      const lvt = window.__lvt as any;
      const c = lvt.session.controller;
      const dealt: string[] = c.match.state.config.cards.zombies;
      for (const lane of [0, 1, 2, 3, 4]) {
        c.match.state.players.zombies.energy = 5000;
        c.match.state.players.zombies.recharge = {};
        c.match.step([{ type: 'place', faction: 'zombies', unit: dealt[lane % dealt.length]!, lane, col: 9 }]);
      }
      lvt.fastForward(30 * 6);
    });
    await shoot(`level-${id}`);
    await quit();
  }
});
