// Frame-rate measurement: `node tools/perf.mjs` (or `npm run perf`).
//
// Builds the game (skip with --reuse-build), serves the production build (`dist/`) on port 5315
// (or LVT_PERF_PORT) and opens three stress scenes in a headed Chromium at 1440x900 with the real
// GPU, at device scale factor 1 and 2:
//   p1-60, p1-150  the phase-1 crowd (`?scene=stress&units=60`, `150`): the first three cards a side
//   mix-150        the mixed roster (`?scene=stress&mix&units=150`, see src/scenes/stressMix.ts):
//                  all 21 unit kinds at mixed levels, 40+ projectiles of all ten kinds (lobbed and
//                  burning ones among them), 6 puddles, statuses (haste too) on a third, two rocks,
//                  and a spell show and a hero show firing all through the measurement
// in up to three modes:
//   vsync          as a player gets it: the frame interval is pinned to the display's 16.7 ms
//   novsync        --disable-gpu-vsync --disable-frame-rate-limit: the interval is the real cost of a frame
//   novsync-cpu4x  the same with the CPU slowed 4x (CDP Emulation.setCPUThrottlingRate), a rough tablet proxy
// Each run waits 3 s, then records 600 animation-frame intervals, and reports their median,
// 95th percentile and worst; the whole frame callback's time on the CPU (simulation + view +
// render submit, measured by wrapping requestAnimationFrame);
// Phase 3 adds four scenes of the real game page set up through the debug hooks (GAME_SETUPS):
//   titan, oak-30, free-w20, map   the Titan mid-fight, the Oak mid-barrage with 30 zombies, Free
//                                  Play survive at wave 20, and the Adventure map the renderer's draw call alone;
// a draw call bounded by gl.finish() (CPU + GPU for one frame, from 120 extra frames); the final
// render scale; and the draw calls and triangles per frame. It also times the card portraits'
// warm-up (all twenty drawn on the title) at both scale factors. Writes artifacts/perf.json.
//
// The budget (unthrottled frame interval, novsync): DPR 1 <= 10 ms, DPR 2 <= 16.6 ms, on the
// MacBook Air M3. It says nothing about an iPad: that is unmeasured (see the README's `?fps`).
//
//   --modes=novsync[,vsync,novsync-cpu4x]   only these modes (default: all three)
//   --scenes=mix-150[,p1-60,p1-150,titan,oak-30,free-w20,map]   only these scenes (default: all)
//   --scenes=howler                         the Moon Howler's boss demo in the Meadow (fog, fireflies), opt-in
//   --scenes=melon                          the Frost Melon's boss demo in the Tundra (ice, snow), opt-in
//   --scenes=pharaoh                        the Sand Pharaoh's boss demo in the Desert (rocks, dust), opt-in
//   --scenes=cactus                         the Cactus King's boss demo in the Desert (rocks, dust), opt-in
//   --scenes=yeti                           the Yeti's boss demo on the Tundra's ice lanes under the snow, opt-in
//   --scenes=glowcap                        the Glowcap's boss demo in the Meadow's fog with fireflies, opt-in
//   --scenes=zombieKing,zombieKing3         the Zombie King's boss demo over the Citadel's lava (glow, embers, smoke): its first dome,
//                                           crown and lava pour; then its second dome, burning cape and lane pour, opt-in
//   --scenes=kingSunflower,kingSunflower2   King Sunflower's boss demo on the Backyard's lawn: its first petals and sunbeam; then
//                                           its second petals and the two-lane sunbeam, opt-in
//   --scenes=ending-plants,ending-zombies  the two campaign endings (src/scenes/ending.ts), opt-in
//   --scenes=howler-p2-8,meadow-p2-7        the real game: p2-8's Howler fight with a full garden, and
//                                           p2-7 (a busy Meadow survive level: full garden, its waves
//                                           and flags walking, nobody dying), opt-in
//   --scenes=melon-z2-8,tundra-z2-5         the real game: z2-8's Melon fight with thirty zombies on
//                                           the ice mid-barrage, and z2-5 (the busy Tundra belt level
//                                           at 150 s: its grown garden firing, a belt's worth of
//                                           zombies walking, nobody dying), opt-in
//   --scenes=mix-150-meadow[,…]             a world's look (backyard, meadow, desert, tundra,
//                                           citadel) with its weather and sample twist tiles; only
//                                           when named
//   --no-portraits                          skip the portrait warm-up timing
//   --reuse-build                           serve dist/ as it is (default: build first)
//   --dpr=2                                 only these device scales (default: 1,2)
//   --adaptive                              let the render scale adapt as in the game (default:
//                                           held at 1, the resolution the budget is set for)
//   --phone                                 the phone proxy (spec Ruling 19, plan Task 16): a phone page
//                                           (tools/phone-context.mjs: touch, isMobile, data-device="phone")
//                                           at 667x375 and at 932x430 with notch insets, DPR 2, quality Low
//                                           through the settings storage, mode novsync-cpu4x (unless
//                                           --modes), the render scale adapting as on a phone (its 0.5
//                                           floor; the lowest scale seen is reported), no portrait timing.
//                                           Budget: p95 <= 33.3 ms and worst <= 100 ms (after the 3 s
//                                           warm-up). Writes artifacts/perf-phone.json. The M3 is not a phone.
//   --scenes=belt-p1-5                      the real game: the plants' belt level p1-5, every belt card
//                                           planted as it comes, at 60 s, opt-in
// It reports; it never fails the build. It warns loudly if the GPU is software or the window is
// hidden or unfocused, because then the numbers mean nothing.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { availableParallelism, loadavg } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { phoneContextOptions, phonePageProblem, preparePhonePage } from './phone-context.mjs';

const ROOT = realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
const PORT = Number(process.env.LVT_PERF_PORT) || 5315;
const ORIGIN = `http://localhost:${PORT}`;
const SCENES = [
  { name: 'p1-60', query: 'scene=stress&units=60' },
  { name: 'p1-150', query: 'scene=stress&units=150' },
  { name: 'mix-150', query: 'scene=stress&mix&units=150' },
  // Phase 3 (Adventure): the real game page, set up through the debug hooks (see GAME_SETUPS).
  { name: 'titan', query: '', setup: 'titan' },
  { name: 'oak-30', query: '', setup: 'oak' },
  { name: 'free-w20', query: '', setup: 'free20' },
  { name: 'map', query: '', setup: 'map' },
  { name: 'map-zombies', query: '', setup: 'mapZombies', optIn: true },
  // Plan Task 16 (opt-in): the plants' belt level, its belt cards planted as they come.
  { name: 'belt-p1-5', query: '', setup: 'beltLevel', optIn: true },
  // Step 2 (opt-in): the Moon Howler's fight (its boss demo) in the Meadow's fog with fireflies.
  { name: 'howler', query: 'scene=boss-demo&boss=moonHowler&seed=1', setup: 'howler', optIn: true },
  // Step 2, Tundra (opt-in): the Frost Melon's fight (its boss demo) on the Tundra's ice under the snow.
  { name: 'melon', query: 'scene=boss-demo&boss=frostMelon&seed=1', setup: 'melon', optIn: true },
  // Step 3 Task 2 (opt-in): the Desert Canyon's two boss fights (their boss demos) with the rocks and the dust.
  { name: 'pharaoh', query: 'scene=boss-demo&boss=sandPharaoh&seed=1', setup: 'pharaoh', optIn: true },
  { name: 'cactus', query: 'scene=boss-demo&boss=cactusKing&seed=1', setup: 'cactus', optIn: true },
  // Step 4 Task 2 (opt-in): the Tundra's and the Meadow's last two boss fights (their boss demos), the Yeti on the ice
  // lanes under the snow, the Glowcap in the fog with fireflies.
  { name: 'yeti', query: 'scene=boss-demo&boss=yeti&seed=1', setup: 'yeti', optIn: true },
  { name: 'glowcap', query: 'scene=boss-demo&boss=glowcap&seed=1', setup: 'glowcap', optIn: true },
  // Step 5 Task 2 (opt-in): the finale bosses' fights (their boss demos): the King over the Citadel's lava, King Sunflower on the Backyard's lawn.
  { name: 'zombieKing', query: 'scene=boss-demo&boss=zombieKing&seed=1', setup: 'zombieKing', optIn: true },
  { name: 'zombieKing3', query: 'scene=boss-demo&boss=zombieKing&seed=1', setup: 'zombieKing3', optIn: true },
  { name: 'kingSunflower', query: 'scene=boss-demo&boss=kingSunflower&seed=1', setup: 'kingSunflower', optIn: true },
  { name: 'kingSunflower2', query: 'scene=boss-demo&boss=kingSunflower&seed=1', setup: 'kingSunflower2', optIn: true },
  // Step 5 Task 9 (opt-in): the two campaign endings, played on the app's one stage over the map's page.
  { name: 'ending-plants', query: '', setup: 'endingPlants', optIn: true },
  { name: 'ending-zombies', query: '', setup: 'endingZombies', optIn: true },
  // Step 2 Task 9 (opt-in): the real Meadow levels, the Howler's fight and a busy survive level.
  { name: 'howler-p2-8', query: '', setup: 'howlerLevel', optIn: true },
  { name: 'meadow-p2-7', query: '', setup: 'meadowBusy', optIn: true },
  // Step 2 Task 9, Tundra (opt-in): the real Tundra levels, the Melon's fight and the busy belt level.
  { name: 'melon-z2-8', query: '', setup: 'melonLevel', optIn: true },
  { name: 'tundra-z2-5', query: '', setup: 'tundraBusy', optIn: true },
  // Worlds (opt-in, by name): mix-150 in each look with its weather and sample twist tiles.
  ...['backyard', 'meadow', 'desert', 'tundra', 'citadel'].map((world) => ({
    name: `mix-150-${world}`, query: `scene=stress&mix&units=150&world=${world}`, optIn: true,
  })),
];

/**
 * The Adventure scenes, run in the page after it loads (as a test would, through `window.__lvt`):
 * - titan     p1-8 mid-fight: a full garden (lanes 0–4, columns 0–5), the Brain Titan on the lawn
 *             with a scripted wave walking, both bases and the boss kept whole while it is measured;
 * - oak       z1-8 mid-barrage: 30 zombies on the lawn, the Elder Oak lobbing acorns;
 * - free20    Free Play survive at wave 20: a full garden against the twentieth wave;
 * - map       the Adventure map of the plants, half-way done (the Backyard island);
 * - mapZombies the zombies' map (opt-in, `--scenes=map-zombies`): the Citadel island in its real
 *             look, embers and all.
 * Every tutorial is marked done first, so no glove holds the match.
 */
const GAME_SETUPS = {
  async login(page) {
    await page.click('[data-action="play"]');
    await page.click('[data-player="p01"]');
    for (let i = 0; i < 2; i++) {
      for (const d of '123') await page.click(`[data-key="${d}"]`);
      if ((await page.locator('[data-pin-step]').count()) === 0) break;
    }
    await page.waitForSelector('[data-screen="home"]');
    await page.evaluate(() => {
      const lvt = window.__lvt;
      const all = lvt.levels;
      const stars = (l) => Object.fromEntries(all.filter((d) => d.id.startsWith(l)).map((d) => [d.id, 2]));
      lvt.players.update((s) => ({
        ...s,
        plants: { stars: stars('p'), unlocked: ['potatoMine', 'kernelPult'] },
        zombies: { stars: stars('z'), unlocked: ['desertZombie', 'skeletonArcher'] },
        teached: all.flatMap((d) => (d.teaches ?? []).map((t) => t.id)),
      }));
    });
  },
  async level(page, side, id) {
    await page.click('[data-home="play"]');
    await page.click('[data-play="adventure"]');
    await page.click(`[data-side="${side}"]`);
    await page.waitForSelector('[data-screen="map"]');
    // The map opens on the next level's world (the Meadow once world 1 is done): on to the level's own.
    for (let i = 0; i < 4; i++) {
      const at = await page.getAttribute('[data-screen="map"]', 'data-world');
      if (at === id[1]) break;
      await page.click(Number(at) > Number(id[1]) ? '[data-action="world-prev"]' : '[data-action="world-next"]');
    }
    await page.click(`[data-stone="${id}"]`);
    await page.click('[data-action="start-level"]');
    await page.waitForFunction(() => window.__lvt.session?.live === true, null, { timeout: 60_000 });
    await page.waitForSelector('[data-banner]', { state: 'detached', timeout: 30_000 });
  },
  /** Plants on lanes 0–4, columns 0–5 (Sunflowers at the back, then the level's shooters and walls). */
  async garden(page) {
    await page.evaluate(() => {
      const lvt = window.__lvt;
      const c = lvt.session.controller;
      const s = c.match.state;
      const kinds = ['sunflower', 'peashooter', 'peashooter', 'kernelPult', 'peashooter', 'walnutBomb'];
      for (let col = 0; col < 6; col++) {
        for (let lane = 0; lane < 5; lane++) {
          s.players.plants.energy = 1000;
          const card = s.config.cards.plants.includes(kinds[col]) ? kinds[col] : 'peashooter';
          for (let t = 0; t < 400 && (s.players.plants.recharge[card] ?? 0) > 0; t++) { lvt.fastForward(1); lvt.keepAlive(); }
          c.select(card);
          c.click({ lane, col }, null);
          lvt.fastForward(1);
          lvt.keepAlive();
        }
      }
      c.select(null);
    });
  },
  /** Keeps both bases (and a boss) whole while the scene is measured, so it never ends. */
  async hold(page) {
    await page.evaluate(() => {
      setInterval(() => {
        const s = window.__lvt.session?.controller.match.state;
        if (!s) return;
        s.baseHp.plants = s.baseMaxHp.plants;
        s.baseHp.zombies = s.baseMaxHp.zombies;
        // Nobody dies while it is measured: the crowd stays the crowd (the boss at 60%, under its shield marks).
        for (const u of s.units) u.hp = Math.max(u.hp, u.maxHp * (s.config.boss && u.key === s.config.boss.key ? 0.6 : 1));
      }, 200);
      window.__lvt.keepAlive = () => {
        const s = window.__lvt.session.controller.match.state;
        s.baseHp.plants = s.baseMaxHp.plants;
        s.baseHp.zombies = s.baseMaxHp.zombies;
        for (const u of s.units) u.hp = Math.max(u.hp, u.maxHp * 0.6);
      };
    });
  },
  async titan(page) {
    await this.login(page);
    await this.level(page, 'plants', 'p1-8');
    await this.hold(page);
    await this.garden(page);
    await page.evaluate(() => {
      const lvt = window.__lvt;
      const s = lvt.session.controller.match.state;
      // On until the Titan stands on the lawn with a wave walking beside him.
      for (let t = 0; t < 30 * 90; t += 5) {
        lvt.fastForward(5);
        lvt.keepAlive();
        const titan = s.units.some((u) => u.key === 'brainTitan');
        const walkers = s.units.filter((u) => u.faction === 'zombies' && u.key !== 'brainTitan').length;
        if (titan && walkers >= 3) break;
      }
    });
    return page.evaluate(() => {
      const s = window.__lvt.session.controller.match.state;
      return { units: s.units.length, titan: s.units.some((u) => u.key === 'brainTitan'), plants: s.units.filter((u) => u.faction === 'plants').length, zombies: s.units.filter((u) => u.faction === 'zombies').length };
    });
  },
  async oak(page) {
    await this.login(page);
    await this.level(page, 'zombies', 'z1-8');
    await this.hold(page);
    await page.evaluate(() => {
      const lvt = window.__lvt;
      const c = lvt.session.controller;
      const s = c.match.state;
      const cards = s.config.cards.zombies;
      for (let i = 0; s.units.filter((u) => u.faction === 'zombies').length < 30 && i < 400; i++) {
        s.players.zombies.energy = 1000;
        const card = cards[i % cards.length];
        for (let t = 0; t < 400 && (s.players.zombies.recharge[card] ?? 0) > 0; t++) { lvt.fastForward(1); lvt.keepAlive(); }
        c.select(card);
        c.click({ lane: i % 5, col: 9 }, null);
        lvt.fastForward(2);
        lvt.keepAlive();
      }
      c.select(null);
      // On to the Oak's barrage: acorns in the air.
      for (let t = 0; t < 30 * 40; t++) {
        lvt.fastForward(1);
        lvt.keepAlive();
        if (s.projectiles.some((p) => p.kind === 'acorn')) break;
      }
    });
    return page.evaluate(() => {
      const s = window.__lvt.session.controller.match.state;
      return { units: s.units.length, zombies: s.units.filter((u) => u.faction === 'zombies').length, acorns: s.projectiles.filter((p) => p.kind === 'acorn').length, projectiles: s.projectiles.length };
    });
  },
  async free20(page) {
    await this.login(page);
    await page.click('[data-home="play"]');
    await page.click('[data-play="free"]');
    await page.click('[data-side="plants"]');
    await page.waitForFunction(() => window.__lvt.session?.live === true, null, { timeout: 60_000 });
    await page.waitForSelector('[data-banner="ready"], [data-banner="fight"]', { state: 'detached', timeout: 30_000 });
    await this.hold(page);
    await this.garden(page);
    await page.evaluate(() => {
      const lvt = window.__lvt;
      const s = lvt.session.controller.match.state;
      // Straight to the twentieth wave (the debug hook way the shots use), then let it walk on.
      s.wave = 19;
      s.waveTimer = 1;
      for (let t = 0; t < 30 * 12; t++) { lvt.keepAlive(); lvt.fastForward(1); }
    });
    return page.evaluate(() => {
      const s = window.__lvt.session.controller.match.state;
      return { wave: s.wave, units: s.units.length, plants: s.units.filter((u) => u.faction === 'plants').length, zombies: s.units.filter((u) => u.faction === 'zombies').length, incoming: s.incoming.length };
    });
  },
  async map(page, side = 'plants') {
    await this.login(page);
    await page.click('[data-home="play"]');
    await page.click('[data-play="adventure"]');
    await page.click(`[data-side="${side}"]`);
    await page.waitForFunction(() => window.__lvt.map?.isOpen === true);
    const world = await page.evaluate(() => window.__lvt.stage.lawn.world);
    return { map: side, world };
  },
  async mapZombies(page) {
    return this.map(page, 'zombies');
  },
  /** As `login`, with the Meadow's two cards unlocked too. */
  async meadowLogin(page) {
    await this.login(page);
    await page.evaluate(() => window.__lvt.players.update((s) => ({
      ...s, plants: { ...s.plants, unlocked: ['potatoMine', 'kernelPult', 'mangoPult', 'avocadoBunker'] },
    })));
  },
  /** p2-8: a full garden, the Moon Howler on the lawn with his pups walking (kept at 60%: phase 1). */
  async howlerLevel(page) {
    await this.meadowLogin(page);
    await this.level(page, 'plants', 'p2-8');
    await this.hold(page);
    await this.garden(page);
    await page.evaluate(() => {
      const lvt = window.__lvt;
      const s = lvt.session.controller.match.state;
      for (let t = 0; t < 30 * 90; t += 5) {
        lvt.fastForward(5);
        lvt.keepAlive();
        const howler = s.units.some((u) => u.key === 'moonHowler');
        const walkers = s.units.filter((u) => u.faction === 'zombies' && u.key !== 'moonHowler').length;
        if (howler && walkers >= 4) break;
      }
    });
    return page.evaluate(() => {
      const s = window.__lvt.session.controller.match.state;
      return { units: s.units.length, howler: s.units.some((u) => u.key === 'moonHowler'), zombies: s.units.filter((u) => u.faction === 'zombies').length, projectiles: s.projectiles.length, fog: s.config.lawn.fog };
    });
  },
  /** p2-7 at 150 s (its clock is 170): a full garden, its trickles and the flags arriving, nobody dying. */
  async meadowBusy(page) {
    await this.meadowLogin(page);
    await this.level(page, 'plants', 'p2-7');
    await this.hold(page);
    await this.garden(page);
    await page.evaluate(() => {
      const lvt = window.__lvt;
      for (let t = 0; t < 30 * 150; t += 5) { lvt.fastForward(5); lvt.keepAlive(); }
    });
    return page.evaluate(() => {
      const s = window.__lvt.session.controller.match.state;
      return { units: s.units.length, zombies: s.units.filter((u) => u.faction === 'zombies').length, projectiles: s.projectiles.length, fog: s.config.lawn.fog };
    });
  },
  /** As `login`, with the Tundra's two cards unlocked too. */
  async tundraLogin(page) {
    await this.login(page);
    await page.evaluate(() => window.__lvt.players.update((s) => ({
      ...s, zombies: { ...s.zombies, unlocked: ['desertZombie', 'skeletonArcher', 'hotTopic', 'cowboyZombie'] },
    })));
  },
  /** z2-8: thirty zombies of all seven cards on the ice, the Frost Melon (kept at 60%: phase 1) mid-barrage, its garden and its summons firing. */
  async melonLevel(page) {
    await this.tundraLogin(page);
    await this.level(page, 'zombies', 'z2-8');
    await this.hold(page);
    await page.evaluate(() => {
      const lvt = window.__lvt;
      const c = lvt.session.controller;
      const s = c.match.state;
      const cards = s.config.cards.zombies;
      for (let i = 0; s.units.filter((u) => u.faction === 'zombies').length < 30 && i < 400; i++) {
        s.players.zombies.energy = 1000;
        const card = cards[i % cards.length];
        for (let t = 0; t < 400 && (s.players.zombies.recharge[card] ?? 0) > 0; t++) { lvt.fastForward(1); lvt.keepAlive(); }
        c.select(card);
        c.click({ lane: i % 5, col: 9 }, null);
        lvt.fastForward(2);
        lvt.keepAlive();
      }
      c.select(null);
      // On to the Melon's barrage: frozen melons (the sim's acorns) in the air.
      for (let t = 0; t < 30 * 40; t++) {
        lvt.fastForward(1);
        lvt.keepAlive();
        if (s.projectiles.some((p) => p.kind === 'acorn')) break;
      }
    });
    return page.evaluate(() => {
      const s = window.__lvt.session.controller.match.state;
      return { units: s.units.length, melon: s.units.some((u) => u.key === 'frostMelon'), zombies: s.units.filter((u) => u.faction === 'zombies').length, plants: s.units.filter((u) => u.faction === 'plants').length, melons: s.projectiles.filter((p) => p.kind === 'acorn').length, projectiles: s.projectiles.length, ice: s.config.lawn.ice?.lanes ?? null };
    });
  },
  /** z2-5 at 150 s (its clock is 270): every belt card sent as it comes, the garden grown to fourteen Peashooters, nobody dying. */
  async tundraBusy(page) {
    await this.tundraLogin(page);
    await this.level(page, 'zombies', 'z2-5');
    await this.hold(page);
    await page.evaluate(() => {
      const lvt = window.__lvt;
      const c = lvt.session.controller;
      const s = c.match.state;
      let sent = 0;
      for (let t = 0; t < 30 * 150; t += 5) {
        lvt.fastForward(5);
        lvt.keepAlive();
        if (s.belt.length > 0) {
          c.match.step([{ type: 'belt', faction: 'zombies', slot: 0, lane: sent % 5, col: 9 }]);
          sent += 1;
        }
      }
    });
    return page.evaluate(() => {
      const s = window.__lvt.session.controller.match.state;
      return { units: s.units.length, zombies: s.units.filter((u) => u.faction === 'zombies').length, plants: s.units.filter((u) => u.faction === 'plants').length, projectiles: s.projectiles.length, ice: s.config.lawn.ice?.lanes ?? null };
    });
  },
  /** p1-5 at 60 s: every belt card planted as it comes (columns 0–4 down the lanes), nobody dying. */
  async beltLevel(page) {
    await this.login(page);
    await this.level(page, 'plants', 'p1-5');
    await this.hold(page);
    await page.evaluate(() => {
      const lvt = window.__lvt;
      const c = lvt.session.controller;
      const s = c.match.state;
      let sent = 0;
      for (let t = 0; t < 30 * 60; t += 5) {
        lvt.fastForward(5);
        lvt.keepAlive();
        if (s.belt.length > 0 && sent < 25) {
          c.match.step([{ type: 'belt', faction: 'plants', slot: 0, lane: sent % 5, col: Math.floor(sent / 5) % 5 }]);
          sent += 1;
        }
      }
    });
    return page.evaluate(() => {
      const s = window.__lvt.session.controller.match.state;
      return { units: s.units.length, plants: s.units.filter((u) => u.faction === 'plants').length, zombies: s.units.filter((u) => u.faction === 'zombies').length, belt: s.belt.length, projectiles: s.projectiles.length };
    });
  },
  /** The Howler demo moved on to 20 s (its pups, Brain Eaters, the garden firing), then left to play live. */
  async howler(page) {
    return page.evaluate(() => {
      const b = window.__lvt.battle;
      b.advance(20);
      const s = b.match.state;
      return { units: s.units.length, projectiles: s.projectiles.length, howler: s.units.some((u) => u.key === 'moonHowler'), fog: s.config.lawn.fog };
    });
  },
  /** The Pharaoh demo moved on to 33 s (its sand swirl up, its sandstorm about to wind up, Desert Zombies and mummies walking, the garden firing), then left to play live. */
  async pharaoh(page) {
    return page.evaluate(() => {
      const b = window.__lvt.battle;
      b.advance(33);
      const s = b.match.state;
      return { units: s.units.length, projectiles: s.projectiles.length, pharaoh: s.units.some((u) => u.key === 'sandPharaoh'), rocks: s.config.lawn.rocks.length };
    });
  },
  /** The Cactus King demo moved on to 38 s (its spine plates shut, its rockfall about to wind up, ten zombies walking, boulders about to hang), then left to play live. */
  async cactus(page) {
    return page.evaluate(() => {
      const b = window.__lvt.battle;
      b.advance(38);
      const s = b.match.state;
      return { units: s.units.length, projectiles: s.projectiles.length, cactus: s.units.some((u) => u.key === 'cactusKing'), rocks: s.config.lawn.rocks.length };
    });
  },
  /**
   * The Yeti demo moved on to 14 s, so what is measured (from about 17 s) holds its first uses of everything: the slam at 17.5 s,
   * the snow fort and its breath at 18.8 s, the first avalanche on one ice lane at 22.7 s, the summoned pups, the garden firing.
   */
  async yeti(page) {
    return page.evaluate(() => {
      const b = window.__lvt.battle;
      b.advance(14);
      const s = b.match.state;
      return { units: s.units.length, projectiles: s.projectiles.length, yeti: s.units.some((u) => u.key === 'yeti'), ice: s.config.lawn.ice?.lanes ?? null };
    });
  },
  /**
   * The Glowcap demo moved on to 33 s, so what is measured (from about 36 s) holds its first uses: the cap shells at 36.9 s,
   * the first spore cloud winding up at 40.4 s and landing at 42.9 s, its spore bombs, and the fall at 47.3 s.
   */
  async glowcap(page) {
    return page.evaluate(() => {
      const b = window.__lvt.battle;
      b.advance(33);
      const s = b.match.state;
      return { units: s.units.length, projectiles: s.projectiles.length, glowcap: s.units.some((u) => u.key === 'glowcap'), fog: s.config.lawn.fog };
    });
  },
  /**
   * The King demo moved on to 10 s, so what is measured (from about 13 s) holds its first uses: the crystal dome and the crown's blaze
   * at 16.1 s, the first lava pour winding up at 20.1 s (three streams over three tiles) and landing at 22.1 s (the splashes).
   */
  async zombieKing(page) {
    return page.evaluate(() => {
      const b = window.__lvt.battle;
      b.advance(10);
      const s = b.match.state;
      return { units: s.units.length, projectiles: s.projectiles.length, king: s.units.some((u) => u.key === 'zombieKing'), lava: s.config.lawn.lava?.tiles.length ?? 0 };
    });
  },
  /**
   * The King demo moved on to 33 s (from about 36 s: its second dome at 35.6 s, the burning cape, the whole-lane lava pour winding up at
   * 39.6 s with ten streams and landing at 41.6 s with ten splashes, the Trident Zombies, the garden firing), the heaviest of its fight.
   */
  async zombieKing3(page) {
    return page.evaluate(() => {
      const b = window.__lvt.battle;
      b.advance(33);
      const s = b.match.state;
      return { units: s.units.length, projectiles: s.projectiles.length, king: s.units.some((u) => u.key === 'zombieKing'), lava: s.config.lawn.lava?.tiles.length ?? 0 };
    });
  },
  /**
   * The King Sunflower demo moved on to 31 s (from about 34 s: the petals shut at 33.9 s, the first sunbeam winding up at 37.4 s and landing at
   * 39.9 s, its seeds, the second petals at 42.9 s).
   */
  async kingSunflower(page) {
    return page.evaluate(() => {
      const b = window.__lvt.battle;
      b.advance(31);
      const s = b.match.state;
      return { units: s.units.length, projectiles: s.projectiles.length, sunflower: s.units.some((u) => u.key === 'kingSunflower') };
    });
  },
  /** The King Sunflower demo moved on to 43 s (from about 46 s: the second petals, the two-lane sunbeam winding up at 46.4 s and landing at 48.9 s, the fall at 50.4 s). */
  async kingSunflower2(page) {
    return page.evaluate(() => {
      const b = window.__lvt.battle;
      b.advance(43);
      const s = b.match.state;
      return { units: s.units.length, projectiles: s.projectiles.length, sunflower: s.units.some((u) => u.key === 'kingSunflower') };
    });
  },
  /** Lukas's ending (Toby's crypt cracks into crystal, the plants cheer, his portrait drops in its frame), played on the stage after login. */
  async endingPlants(page) {
    await this.login(page);
    return page.evaluate(() => { window.__lvt.playEnding('plants', { onDone() {} }); return { ending: document.querySelector('.ending') !== null }; });
  },
  /** Toby's ending (King Sunflower bows and shrinks to a seed, the zombies climb the ladder, the brain flag goes up), played on the stage after login. */
  async endingZombies(page) {
    await this.login(page);
    return page.evaluate(() => { window.__lvt.playEnding('zombies', { onDone() {} }); return { ending: document.querySelector('.ending') !== null }; });
  },
  /** The Melon demo moved on to 20 s (its second barrage in the air, ten zombies on the ice, its Peashooters firing), then left to play live. */
  async melon(page) {
    return page.evaluate(() => {
      const b = window.__lvt.battle;
      b.advance(20);
      const s = b.match.state;
      return { units: s.units.length, projectiles: s.projectiles.length, melon: s.units.some((u) => u.key === 'frostMelon'), ice: s.config.lawn.ice?.lanes ?? null };
    });
  },
};
const BUDGET_MS = { 1: 10, 2: 16.6 };
const PORTRAIT_RUNS = 2;
const args = process.argv.slice(2);
const listArg = (name) => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1].split(',');
const IPAD_NOTE = 'iPad speed is UNPROVEN: nothing here ran on an iPad. These numbers are a MacBook Air M3 in Chromium. '
  + 'Measure on the kids\' iPad in Safari with ?fps (see the README).';
const PHONE = args.includes('--phone');
const PHONE_NOTE = 'A phone is UNPROVEN here: these are a MacBook Air M3 in Chromium, its CPU slowed 4x, posing as a phone. '
  + 'The M3 is not a phone. Measure on the real phones with ?fps (spec §12.3, the hands-on gate).';
/** The phone proxy's sizes (spec Ruling 19): the smallest, and the biggest with its notch. */
const PHONE_VIEWPORTS = [
  { name: '667x375', width: 667, height: 375, insets: null },
  { name: '932x430', width: 932, height: 430, insets: { t: 0, r: 59, b: 21, l: 59 } },
];
/** The phone budget (spec Ruling 19): 30 fps at p95, and no frame over 100 ms after the warm-up. */
const PHONE_BUDGET = { p95Ms: 33.3, worstMs: 100 };
const SCALE_FACTORS = (listArg('dpr') ?? (PHONE ? ['2'] : ['1', '2'])).map(Number);
const MODES = [
  { name: 'vsync', args: [], throttle: 1 },
  { name: 'novsync', args: ['--disable-gpu-vsync', '--disable-frame-rate-limit'], throttle: 1 },
  { name: 'novsync-cpu4x', args: ['--disable-gpu-vsync', '--disable-frame-rate-limit'], throttle: 4 },
];
const FINISH_FRAMES = 120;
const WARM_UP_MS = 3000;
const INTERVALS = 600;
const GPU_ARGS = ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'];

/** The preview server this tool started: stopped by its own PID, nothing else. */
let server = null;
let browser = null;

async function stopAll() {
  if (browser) await browser.close().catch(() => undefined);
  browser = null;
  if (server && server.exitCode === null) server.kill('SIGTERM');
  server = null;
}
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => void stopAll().then(() => process.exit(1)));
}

async function startServer() {
  if (!args.includes('--reuse-build') || !existsSync(path.join(ROOT, 'dist', 'index.html'))) {
    console.log('Building: vite build');
    const built = spawnSync(process.execPath, [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'build'], { cwd: ROOT, stdio: 'inherit' });
    if (built.status !== 0) throw new Error('build failed');
  }
  server = spawn(process.execPath, [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--port', String(PORT), '--strictPort'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  server.stdout.on('data', (d) => (log += d));
  server.stderr.on('data', (d) => (log += d));
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`preview server exited: ${log}`);
    try {
      if ((await fetch(ORIGIN)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`preview server did not start: ${log}`);
}

/** Times every animation-frame callback of the page itself (the game loop's), from before it runs. */
const WRAP_RAF = () => {
  const raf = window.requestAnimationFrame.bind(window);
  window.__frameCpu = null;
  window.requestAnimationFrame = (cb) => {
    if (cb.__perf) return raf(cb);
    return raf((t) => {
      const t0 = performance.now();
      try {
        cb(t);
      } finally {
        if (window.__frameCpu) window.__frameCpu.push(performance.now() - t0);
      }
    });
  };
};

/** Records frame intervals in the page; resolves with the stats. */
function measure(page, warmUpMs, intervals, finishFrames, pinScale) {
  return page.evaluate(async ([warm, count, finishCount, pin]) => {
    const lvt = window.__lvt;
    await lvt.ready;
    if (pin) {
      // The budget is for full resolution: hold the adaptive render scale at 1 (otherwise a slow
      // start drops it to 0.6 and the frame looks cheaper than it is at full size).
      lvt.renderer.pinRenderScale(1);
    }
    await new Promise((resolve) => setTimeout(resolve, warm));
    const gl = lvt.renderer.webgl;
    const visible = document.visibilityState === 'visible' && document.hasFocus();
    const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
    const high = (list, p) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * p))];

    gl.info.autoReset = false; // the composer renders several passes a frame: count them all
    gl.info.reset();
    // How long the CPU spends in the renderer's draw call each frame (the GPU's own time is not
    // visible from here).
    const cpu = [];
    const draw = lvt.renderer.render.bind(lvt.renderer);
    lvt.renderer.render = (dt) => {
      const t0 = performance.now();
      draw(dt);
      cpu.push(performance.now() - t0);
    };
    window.__frameCpu = [];
    const times = [];
    let last = performance.now();
    const began = last;
    let lowestScale = lvt.renderer.stats.scale;
    await new Promise((resolve) => {
      const tick = (now) => {
        times.push(now - last);
        last = now;
        lowestScale = Math.min(lowestScale, lvt.renderer.stats.scale);
        // At most 10 s, so a slow machine cannot hold the browser lock for long.
        if (times.length < count && now - began < 10_000) requestAnimationFrame(tick);
        else resolve();
      };
      tick.__perf = true;
      requestAnimationFrame(tick);
    });
    const frameCpu = window.__frameCpu;
    window.__frameCpu = null;
    const contents = lvt.stress?.contents ? lvt.stress.contents() : null;
    const info = gl.info.render;
    const calls = Math.round(info.calls / times.length);
    const triangles = Math.round(info.triangles / times.length);
    gl.info.autoReset = true;

    // The same draw call followed by gl.finish(): CPU and GPU time for one frame.
    const context = gl.getContext();
    const bounded = [];
    lvt.renderer.render = (dt) => {
      const t0 = performance.now();
      draw(dt);
      context.finish();
      bounded.push(performance.now() - t0);
    };
    await new Promise((resolve) => {
      const until = performance.now() + 5000;
      const tick = () => (bounded.length < finishCount && performance.now() < until ? requestAnimationFrame(tick) : resolve());
      tick.__perf = true;
      requestAnimationFrame(tick);
    });
    lvt.renderer.render = draw;

    return {
      frames: times.length,
      medianMs: median(times),
      p95Ms: high(times, 0.95),
      worstMs: high(times, 1),
      // Where the long frames fell: how many ran over 50 ms, and when (ms into the measurement) the worst one ended.
      over50: times.filter((t) => t > 50).length,
      worstAtMs: Math.round(times.slice(0, times.indexOf(Math.max(...times)) + 1).reduce((a, b) => a + b, 0)),
      frameCallbackMedianMs: median(frameCpu),
      frameCallbackP95Ms: high(frameCpu, 0.95),
      drawCpuMedianMs: median(cpu),
      drawFinishedMedianMs: median(bounded),
      drawFinishedP95Ms: high(bounded, 0.95),
      renderScale: lvt.renderer.stats.scale,
      renderScaleLowest: lowestScale,
      drawCallsPerFrame: calls,
      trianglesPerFrame: triangles,
      unitsAlive: lvt.stress?.count ?? lvt.session?.controller.match.state.units.length ?? null,
      contents,
      windowVisible: visible,
    };
  }, [warmUpMs, intervals, finishFrames, pinScale]);
}

/** Opens the title and times the twenty card portraits (lvt.portraitMs: total; portraitPaintMs: drawing alone). */
async function portraitWarmUp() {
  const out = [];
  browser = await chromium.launch({ headless: false, args: GPU_ARGS, handleSIGINT: false, handleSIGTERM: false });
  for (const deviceScaleFactor of SCALE_FACTORS) {
    for (let run = 0; run < PORTRAIT_RUNS; run++) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor });
      const page = await context.newPage();
      await page.goto(`${ORIGIN}/?debug&cloud=fake`);
      const t = await page.evaluate(async () => {
        const lvt = window.__lvt;
        await lvt.ready;
        await lvt.portraits;
        return { totalMs: lvt.portraitMs, paintMs: lvt.portraitPaintMs };
      });
      out.push({ deviceScaleFactor, run, ...t });
      console.log(`portraits (20)  dpr ${deviceScaleFactor} run ${run + 1}: ${t.totalMs} ms to all twenty, ${t.paintMs} ms of that drawing`);
      await context.close();
    }
  }
  await browser.close();
  browser = null;
  return out;
}

async function main() {
  const note = PHONE ? PHONE_NOTE : IPAD_NOTE;
  console.log(`\n!!!!!! ${note} !!!!!!\n`);
  await startServer();
  const wantModes = listArg('modes') ?? (PHONE ? ['novsync-cpu4x'] : undefined);
  const wantScenes = listArg('scenes');
  const scenes = SCENES.filter((s) => (wantScenes ? wantScenes.includes(s.name) : !s.optIn));
  const portraits = args.includes('--no-portraits') || PHONE ? [] : await portraitWarmUp();
  // A phone's render scale adapts as in the game (its 0.5 floor is part of what is measured).
  const pinScale = !args.includes('--adaptive') && !PHONE;
  const viewports = PHONE ? PHONE_VIEWPORTS : [{ name: '1440x900', width: 1440, height: 900, insets: null }];
  const modes = [];
  for (const mode of MODES.filter((m) => !wantModes || wantModes.includes(m.name))) {
    browser = await chromium.launch({ headless: false, args: [...GPU_ARGS, ...mode.args], handleSIGINT: false, handleSIGTERM: false });
    const results = [];
    for (const deviceScaleFactor of SCALE_FACTORS) {
      for (const viewport of viewports) for (const scene of scenes) {
        const context = await browser.newContext(PHONE
          ? { ...phoneContextOptions(viewport), deviceScaleFactor }
          : { viewport: { width: 1440, height: 900 }, deviceScaleFactor });
        await context.addInitScript(WRAP_RAF);
        if (PHONE) {
          // Quality Low through the settings storage, as a phone's first start has it.
          await context.addInitScript(() => localStorage.setItem('lvt2_settings', JSON.stringify({ quality: 'low' })));
        }
        const page = await context.newPage();
        if (PHONE) await preparePhonePage(page, { insets: viewport.insets });
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
        if (mode.throttle > 1) {
          const cdp = await context.newCDPSession(page);
          await cdp.send('Emulation.setCPUThrottlingRate', { rate: mode.throttle });
        }
        // The stress scenes read their quality from the address, not the settings: Low on a phone.
        const query = PHONE && scene.query.startsWith('scene=stress') ? `${scene.query}&quality=low` : scene.query;
        await page.goto(`${ORIGIN}/?debug&cloud=fake${query ? `&${query}` : ''}`);
        let setup = null;
        if (scene.setup) {
          await page.evaluate(() => window.__lvt.ready);
          setup = await GAME_SETUPS[scene.setup](page);
          console.log(`${scene.name} set up: ${JSON.stringify(setup)}`);
        }
        const stats = await measure(page, WARM_UP_MS, INTERVALS, FINISH_FRAMES, pinScale);
        // What the page drew with: its device class and the renderer's own quality (not what was asked for).
        const device = await page.evaluate(() => ({ device: document.documentElement.dataset.device ?? null, quality: window.__lvt.renderer.quality ?? null }));
        if (PHONE) {
          // The scaler's own floor (a TS-private field, read at run time): 0.5 on a phone page.
          const minTenths = await page.evaluate(() => window.__lvt.renderer.scaler?.minTenths ?? null);
          const problem = phonePageProblem({ ...device, minTenths });
          if (problem) throw new Error(problem);
        }
        stats.contents = stats.contents ?? setup;
        const renderer = await page.evaluate(() => {
          const gl = document.createElement('canvas').getContext('webgl2');
          const ext = gl?.getExtension('WEBGL_debug_renderer_info');
          return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'unknown';
        });
        const warnings = [];
        if (/swiftshader|llvmpipe|software|basic render/i.test(renderer)) warnings.push(`SOFTWARE RENDERER (${renderer}): these numbers say nothing about a real GPU`);
        const load = loadavg()[0];
        if (load > availableParallelism()) warnings.push(`MACHINE BUSY (load average ${load.toFixed(0)} on ${availableParallelism()} cores): other work is competing for the CPU and GPU, so these times are too high`);
        if (!stats.windowVisible) warnings.push('WINDOW NOT VISIBLE OR NOT FOCUSED: the browser may be throttling frames');
        const row = { mode: mode.name, cpuThrottle: mode.throttle, scene: scene.name, viewport: viewport.name, deviceScaleFactor, ...device, renderer, loadAverage: load, ...stats, warnings, errors };
        results.push(row);
        for (const w of warnings) console.log(`\n!!!!!! WARNING: ${w} !!!!!!\n`);
        const ms = (v) => v.toFixed(1).padStart(5);
        console.log(
          `${mode.name.padEnd(13)} ${scene.name.padEnd(16)} ${PHONE ? `${viewport.name} ` : ''}dpr ${deviceScaleFactor}  interval median ${ms(row.medianMs)} p95 ${ms(row.p95Ms)} worst ${ms(row.worstMs)} ms (at ${row.worstAtMs} ms, ${row.over50} over 50)  `
          + `frame cb ${ms(row.frameCallbackMedianMs)}  draw cpu ${ms(row.drawCpuMedianMs)}  draw+finish ${ms(row.drawFinishedMedianMs)} (p95 ${ms(row.drawFinishedP95Ms)})  `
          + `scale ${row.renderScale.toFixed(2)} (lowest ${row.renderScaleLowest.toFixed(2)})  calls ${row.drawCallsPerFrame}  tris ${row.trianglesPerFrame}  load ${load.toFixed(1)}${errors.length ? `  ERRORS: ${errors.join(' | ')}` : ''}`,
        );
        await context.close();
      }
    }
    modes.push({ mode: mode.name, cpuThrottle: mode.throttle, results });
    await browser.close();
    browser = null;
  }
  await mkdir(path.join(ROOT, 'artifacts'), { recursive: true });
  if (PHONE) return phoneVerdict(modes);
  // The verdict: the unthrottled frame cost against the budget. It is only a verdict when the
  // run can be trusted: the machine was not busy, and the frame was drawn at full resolution
  // (the scale pinned at 1, unless --adaptive); otherwise the line says UNRELIABLE and why.
  const verdict = [];
  const pinned = !args.includes('--adaptive');
  const novsync = modes.find((m) => m.mode === 'novsync');
  if (novsync === undefined) console.log('BUDGET not judged: the budget is measured in the novsync mode, which was not among --modes');
  for (const row of novsync?.results ?? []) {
    const budget = BUDGET_MS[row.deviceScaleFactor];
    const ok = row.medianMs <= budget;
    const doubts = [];
    if (row.warnings.some((w) => w.startsWith('MACHINE BUSY'))) doubts.push('machine busy');
    if (row.warnings.some((w) => w.startsWith('SOFTWARE RENDERER'))) doubts.push('software renderer');
    if (pinned && row.renderScale !== 1) doubts.push(`render scale ${row.renderScale.toFixed(2)}, not 1`);
    const reliable = doubts.length === 0;
    verdict.push({ scene: row.scene, deviceScaleFactor: row.deviceScaleFactor, medianMs: row.medianMs, budget, ok: reliable ? ok : null, doubts });
    const word = !reliable ? 'UNRELIABLE' : ok ? 'OK' : 'MISS';
    console.log(`BUDGET ${word.padEnd(10)} ${row.scene.padEnd(16)} dpr ${row.deviceScaleFactor}: ${row.medianMs.toFixed(1)} ms (budget ${budget} ms)`
      + (reliable ? '' : `  (${doubts.join('; ')})`)
      + `  calls ${row.drawCallsPerFrame}  tris ${row.trianglesPerFrame}  scale ${row.renderScale.toFixed(2)}`
      + (row.contents ? `  [${Object.entries(row.contents).map(([k, v]) => `${k} ${v}`).join(', ')}]` : ''));
  }
  await writeFile(path.join(ROOT, 'artifacts', 'perf.json'), `${JSON.stringify({
    at: new Date().toISOString(), viewport: '1440x900', ipad: IPAD_NOTE, budgetMs: BUDGET_MS, verdict, portraits, modes,
  }, null, 2)}\n`);
  console.log('Wrote artifacts/perf.json');
  console.log(`\n!!!!!! ${IPAD_NOTE} !!!!!!\n`);
}

/** The phone proxy's verdict (spec Ruling 19): each novsync-cpu4x row against p95 <= 33.3 ms and worst <= 100 ms. */
async function phoneVerdict(modes) {
  const verdict = [];
  const proxy = modes.find((m) => m.mode === 'novsync-cpu4x');
  if (proxy === undefined) console.log('BUDGET not judged: the phone budget is measured in the novsync-cpu4x mode, which was not among --modes');
  for (const row of proxy?.results ?? []) {
    const ok = row.p95Ms <= PHONE_BUDGET.p95Ms && row.worstMs <= PHONE_BUDGET.worstMs;
    const doubts = [];
    if (row.warnings.some((w) => w.startsWith('MACHINE BUSY'))) doubts.push('machine busy');
    if (row.warnings.some((w) => w.startsWith('SOFTWARE RENDERER'))) doubts.push('software renderer');
    if (!row.windowVisible) doubts.push('window not visible');
    const reliable = doubts.length === 0;
    verdict.push({ scene: row.scene, viewport: row.viewport, p95Ms: row.p95Ms, worstMs: row.worstMs, medianMs: row.medianMs, renderScale: row.renderScale, renderScaleLowest: row.renderScaleLowest, ok: reliable ? ok : null, doubts });
    const word = !reliable ? 'UNRELIABLE' : ok ? 'OK' : 'MISS';
    console.log(`PHONE BUDGET ${word.padEnd(10)} ${row.scene.padEnd(12)} ${row.viewport}: p95 ${row.p95Ms.toFixed(1)} ms (budget ${PHONE_BUDGET.p95Ms}), worst ${row.worstMs.toFixed(1)} ms (budget ${PHONE_BUDGET.worstMs}), median ${row.medianMs.toFixed(1)} ms`
      + `  scale ${row.renderScale.toFixed(2)} (lowest ${row.renderScaleLowest.toFixed(2)})` + (reliable ? '' : `  (${doubts.join('; ')})`));
  }
  await writeFile(path.join(ROOT, 'artifacts', 'perf-phone.json'), `${JSON.stringify({
    at: new Date().toISOString(), viewports: PHONE_VIEWPORTS, deviceScaleFactors: SCALE_FACTORS, quality: 'low', phone: PHONE_NOTE, budget: PHONE_BUDGET, verdict, modes,
  }, null, 2)}\n`);
  console.log('Wrote artifacts/perf-phone.json');
  console.log(`\n!!!!!! ${PHONE_NOTE} !!!!!!\n`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => stopAll());
