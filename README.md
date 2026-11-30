# Lukas Plants vs Toby Zombies

A children's lane-defence game in 3D, for an iPad (Safari, touch) and a computer (Safari or
Chromium): Lukas's plants face Toby's zombies on a toy-diorama lawn. Three.js + Preact +
TypeScript on Vite.

## Scripts

| Command | What it does |
|---------|--------------|
| `npm run dev` | Dev server on port 5273 |
| `npm run build` | Typecheck, then production build into `dist/` |
| `npm run preview` | Serve the build on port 5274 |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Unit tests (Vitest) |
| `npm run test:balance` | The long level checks (`tests/ai/long/levels-w1` … `levels-w5` and `freePlay`, three workers, a few minutes): every Adventure level of every world, and Free Play, played by the level stand-ins on one seed block (seeds 1–200), against its win and star bands |
| `LVT_BLOCKS=3 npm run test:balance` | The same on three seed blocks (1–200, 1001–1200, 2001–2200; about three times as long). Required before a world ships |
| `npm run test:balance:core` | The long checks of the core game, apart from the levels (`tests/ai/long/core`, `humans`, `picks`, `spam*`, `spell*`): Quick Battle difficulty, spam, picks and spells. Run it when a unit, hero, spell or Quick Battle number changes |
| `npx tsx tools/levels.ts` | The level tool: every level with every stand-in, as a table of win and star rates. `--world 2` only world 2's levels (both sides), `--only p1-3,z1-8`, `--who average`, `--free` for Free Play, `--first 1001` for the second seed block, `--set path=value` to try a Balance number. See the note at the top of the file |
| `npm run build:live` / `npm run check:live` | A build for the real cloud, and the check that `dist/` is one (a plain build is the fake cloud and shows a test-tube badge on the title) |
| `npm run shots -- <scenario...>` | Screenshots into `artifacts/shots/` (add `--headed` to watch) |
| `npm run e2e` | Browser tests (Playwright, Chromium: `desktop` and `ipad` projects). Builds and serves its own copy on port 5314, so a dev server can keep running |
| `npm run perf` | Frame-rate measurement (headed Chromium, port 5315 or `LVT_PERF_PORT`): the phase-1 stress crowd (60 and 150 units) and the mixed roster (`mix-150`), device scale 1 and 2, plus the time to draw the twenty card portraits; prints the budget verdict (unthrottled frame ≤ 10 ms at scale 1, ≤ 16.6 ms at scale 2, on the MacBook Air M3) and writes `artifacts/perf.json`. `--modes=novsync --scenes=mix-150` for a short run; `--scenes=mix-150-citadel` (or `-backyard`, `-meadow`, `-desert`, `-tundra`) measures the crowd in a world's look with its weather and twist tiles. Every line prints the machine's load average: a number taken at a load over 4 does not count. It measures a Mac, never an iPad (see `?fps` below) |
| `npm run sim:smoke` | Balance report without drawing anything (about a minute): computer against computer, one-card spam and merge-spam, the difficulty stand-ins, merge value. See below |
| `npx tsx tools/tune.ts` | The balance tuner: a scorecard of every balance target, or a search over chosen knobs (`--search spec.json`). See the note at the top of the file |

`?scene=stress&units=<n>` fills the real battle view with `n` fighting units for the performance tool;
add `&mix` for the mixed roster (all 21 kinds, all ten shot kinds, puddles, statuses, rocks, a spell
and a hero power always firing).
`npm run shots -- title battle-busy hud-plants result-win` takes the named screenshots;
`world-<key>`, `world-<key>-lawn`, `-crowd`, `-game` and `-marks` show each world's look.
`?world=<key>` dresses the lawn, stress and battle-demo scenes as a world (with its sample twist;
`&twist=0` for none).
`?scene=boot` shows the spinning-cube renderer check.

`window.__lvt` holds test hooks (`await __lvt.ready` resolves after the scene's first frame). It is
there in the dev server, and in a production build only when the address has `?debug`
(`/?debug`, `/?scene=stress&debug&units=60`); every e2e test and tool adds it, and `cloud=fake`
as well. Among them: `__lvt.setWorld('desert')` dresses the stage as a world (with its sample
twist, or the lawn config given) until the next screen change, and
`__lvt.previewWorlds(true, [2, 3, 4, 5])` puts stand-in worlds on the Adventure map (copies of
world 1 carrying each arena's twist) on every world that has no real levels; a world with
real levels (all five worlds now have them) is never copied over. The twist and map e2e
play the stand-ins.

### Checking speed on the iPad (`?fps`)

Nobody has measured the kids' iPad yet: the numbers from `npm run perf` are a MacBook, and the
iPad's speed is unproven. To check it, open the game in Safari on the iPad with `?fps` on the
address (for example `/?fps`, or `/?scene=battle&fps` to go straight into a battle), play a busy
match, and watch the small panel in the bottom-left corner. It refreshes twice a second:

- **fps**: frames per second, smoothed. 60 is the target; it can never go above the screen's 60.
  A steady 55-60 in a crowded late match is fine. Under 45 the game will feel sticky.
- **scale**: the render scale, 0.60 to 1.00. The game lowers it by itself, in steps of 0.1, when
  frames average over 18 ms, and raises it again when there is time to spare. **1.00 with 60 fps
  means the iPad keeps up with room to spare.** 60 fps at a lower scale means it keeps up only by
  drawing fewer pixels (softer picture); fps under 60 at 0.60 means it does not keep up at all.
- **calls**: draw calls per frame. It shows how busy the lawn is (a few hundred early in a
  match, about 900 with 60 units on the lawn, 2,000-3,000 in the stress scenes); it is not a speed by itself. Compare a slow moment
  with this number to see whether it is the crowd.

Write down fps and scale at the start, in a crowded middle, and during a hero power or a Meteor.
`/?scene=stress&mix&units=150&fps` is the worst case on purpose.

## Phones

The whole game plays on phones, in landscape, filling the screen. A phone is a touch device with no
mouse or trackpad whose screen is under 600 CSS px on its short side; it gets `<html data-device="phone">`
at boot, and every phone difference hangs off that attribute (iPad and desktop are unchanged).

- **Landscape only.** Held upright, the phone shows a picture of a phone turning (no words).
- **iPhone:** Safari cannot hide its bars for a web page, so the full screen is the Home Screen app.
  In a Safari tab the game first shows a picture-only guide (Share, "Add to Home Screen", the icon);
  ▶ plays straight away in the tab, and the full-screen button on the Title opens the guide again.
  Opened from the Home Screen icon, the game fills the screen.
- **Android:** the first tap asks Chrome for full screen and locks landscape. Leaving full screen
  (the back gesture) leaves the game playable; the next tap asks again.
- **Low quality by default** on a phone (Settings can change it); the render scale may drop to 0.5
  (0.6 elsewhere) when frames are slow.
- **Phone HUD:** one top strip (energy, both bases, clock, 2X, Pause), cards in one row (64 px, 52 at
  the smallest size with nine or ten cards), the hero and spells in a column on the player's side,
  and a camera fitted between them. Tall units on the back lane (the bosses) reach up behind the strip.

How it is checked:

| Command | What it does |
|---------|--------------|
| `npx playwright test --project=phone-chromium` | The phone e2e (`e2e/phone/**` and `e2e/touch.spec.ts`): a Pixel 7 in landscape, plus 667x375 and 932x430 pages with notch insets. Every screen is fit-audited (64 px kid targets, 44 px floor, nothing outside the gutters, no scroll) |
| `PHONE_WEBKIT=1 npx playwright test --project=phone-webkit` | The same on Playwright's WebKit as an iPhone SE. Opt-in: it cannot launch on every Mac |
| `node tools/shots.mjs --phone` | Every phone screenshot (`phone-<screen>-<size>`: 667, 844 and 932 wide, the last two with notch insets; the install guide, the rotate picture, the bosses on the back lane, a 360-tall Android). Name one to take only it, e.g. `node tools/shots.mjs phone-battle-plants-667` |
| `node tools/perf.mjs --phone` | The phone speed proxy: 667x375 and 932x430, pixel ratio 2, a phone page on Low, the CPU slowed 4x (`novsync-cpu4x`), the render scale adapting. Budget p95 ≤ 33.3 ms (30 fps) and no frame over 100 ms after 3 s. Writes `artifacts/perf-phone.json`. `--scenes=mix-150,titan,belt-p1-5,free-w20,map` |

What only a real phone proves (the hands-on check): Add to Home Screen and the full screen on an
iPhone, Chrome's full screen and the orientation lock on Android, the notch, the speed (`?fps`, as on
the iPad above), heat after a 10-minute battle, sound with the silent switch, and long press, pinch and
the back gesture doing nothing harmful. The Mac numbers are not a phone.

## What is in the game

Lukas plays the plants, Toby the zombies. Each side has ten cards (price in energy), a hero power
and spells; any two of the same unit merge into a stronger one, up to level 5.

| Plants | Price | Role | Zombies | Price | Role |
|--|--|--|--|--|--|
| Peashooter | 100 | Basic shooter | Brain Eater | 100 | Basic |
| Sunflower | 50 | Income | Very Fast Walker | 50 | Rush |
| Walnut Bomb | 75 | Wall | Skeleton Warrior | 125 | Tank |
| Potato Mine | 25 | Trap | Desert Zombie | 100 | Control |
| Kernel-pult | 75 | Control | Skeleton Archer | 100 | Sniper |
| Mango-pult | 100 | Area damage | Hot Topic | 75 | Snowball |
| Avocado Bunker | 125 | Fortress | Cowboy Zombie | 125 | Disabler |
| Torchwood | 100 | Support | Necromancer | 150 | Support |
| Cherry Bomber | 150 | Removal | Trident Zombie | 150 | Siege |
| Pumpkin Squash | 175 | Bruiser | Brain Rot | 175 | Area denial |

The Necromancer raises **Bone Minions** (not a card; one look at every level). The names, prices
and roles come from `src/data/units.ts`; all other numbers from `src/data/balance.ts`.

**Statuses** (`src/sim/status.ts`), each with its own mark on the unit:

| Status | From | What it does | Mark |
|--|--|--|--|
| Stun | Kernel-pult butter | Cannot act | Yellow stars round the head |
| Blind | Desert Zombie sand, Fog | Every attack misses | Sand blocks round the eyes |
| Tied | Cowboy Zombie lasso, Vines | Cannot act | Rope rings and a knot |
| Poison | Brain Rot puddles | Loses health every second | Green bubbles, a green pulse |
| Burn | Peas lit by a Torchwood | Loses health every second | Orange flames |
| Haste | Frenzy | Walks and attacks faster | Red streaks behind |

**Hero powers** (one each, recharging): Lukas's **Mega Mower** runs down a lane and hits every
zombie in it; Toby's **Bone Storm** does the same to the plants in a lane.

**Spells** (two of five are dealt each battle): plants **Thunderbolt**, **Vines**, **Sun Shower**,
**Healing Rain**, **Rock Wall**; zombies **Meteor**, **Fog**, **Brain Feast**, **Frenzy**,
**Grave Rise**.

## Adventure

Home → **Play** → **Adventure** → a side opens that side's map: one island per world, with a
path of eight stones across it (Lukas's plant levels `p1-1` … `p1-8`, Toby's zombie levels
`z1-1` … `z1-8`; see **Worlds** below for the other islands). A stone shows the level's kind, its number, the stars won and, when winning
it brings a new unit, that unit's silhouette with a "?". The player's picture hops on the next
stone. A tap on a stone opens the level card: the cards dealt, the enemies, what each star asks,
the reward, a big play button, three skull pictures for the difficulty, and a glove button that plays the
level's tutorial again. Guests get Quick Battle only. Levels are data:
`src/adventure/levels/backyard.ts` (the lessons in `teaches.ts`), the rules in `src/adventure/`.

**Five kinds of level**

| Kind | What the player does |
|--|--|
| Battle | Knock down the other base, against scripted arrivals or a computer player |
| Survive | Plants hold out until the clock runs down; the zombie base cannot fall |
| Breakthrough | Zombies break a prepared garden's base before the clock runs out |
| Conveyor | No energy: cards come along a belt, and whatever it brings is played for free |
| Boss | A boss with its own bar (see below) |

A level's goal shows at the top: a clock bar that drains (with the waves' flags riding on it), or
a wave bar when there is no clock; the boss bar under it in a boss level.

**Stars.** One for winning, a second and a third for keeping the player's base healthy (for
Breakthrough, which has no player base: for time left on the clock). The level card draws what
each star asks. Stars never go down.

**Coins.** Every star pays the first time it is earned on a level; winning a level again pays a
little; a loss pays a consolation. Coins buy upgrades in the Marketplace, which no level needs.
The amounts are in `src/adventure/rewards.ts`. A result is saved exactly once, also across a
reload on the result screen.

**Unlocks.** Each side starts Adventure with its first three cards; level 3 and level 6 of the
Backyard each bring the next card (plants: Potato Mine, Kernel-pult; zombies: Desert Zombie,
Skeleton Archer), level 3 and level 6 of the Moonlit Meadow the next two plants (Mango-pult,
Avocado Bunker), and level 3 and level 6 of the Frozen Tundra the next two zombies (Hot Topic,
Cowboy Zombie). The Desert Canyon brings one more of each at level 3 and level 6: the plants the
Torchwood and the Cherry Bomber, the zombies the Necromancer and the Trident Zombie. The Frozen
Tundra (plants) and the Moonlit Meadow (zombies) bring the last card of each side, at level 3: the
**Pumpkin Squash** (p4-3) and **Brain Rot** (z4-3); levels 4 on deal it. Each is shown
turning on a turntable on the result screen. A level deals only the
cards it lists that the player has. Quick Battle always has all ten.

**Difficulty.** One, two or three skulls on the level card (EASY, NORMAL, HARD; kept per player
and side; Toby starts on Easy) change only the player's income. It is Adventure's own
(`adventureDifficulty` in the save, also used by Free Play): changing it never changes Quick
Battle's, and a save from before it existed starts with a copy of Quick Battle's. A Conveyor level
has no energy, so it shows none.

**The tutorial.** No words: a white glove points at one thing at a time (a card, then the tile
or lane to put it on; the hero's button when it is first ready; a spell at level 4; the front belt
card, then a tile, at level 5, the conveyor), the rest of
the screen dims a little and the match waits until the child does it. Taps elsewhere do nothing.
The glove only waits for something that can be done now (a card still recharging is not pointed
at). Levels 1–3 of each side teach this way; each step is remembered for the player. The hero's
button appears only from the level that teaches it (level 2).

**Where a card may go.** While a card is picked (tapped or dragged), every tile it may go on shows
thin pixel corner brackets (zombies: the spawn end of each lane), worked out by the match's own
check; under the glove only the lesson's tile lights. A rock tile never lights. A lava tile may
be planted on, so it lights, but with thick orange brackets inked black: you can, but it burns.

A second tap on the card already in hand puts a plant card down, but on the zombie side it does nothing: Toby's card stays in hand for the next send.

**The bosses.** Level 8 of each side. Lukas meets the **Brain Titan**, who walks the middle lane,
slams the plants in front of him and puts up a shield that peas bounce off (lobbed shots still
hurt). Toby meets the **Elder Oak**, who guards the plant base across the middle lanes, lobs
acorns, grows Peashooters and armours up. The boss bar shows the boss's face and its health in
blocks, with a notch where its shield comes up; a short face card announces the boss beside the
bar (a tap skips it).

## Worlds

The Adventure travels five worlds a side, and the campaign is complete. Lukas's plants go **Backyard →
Meadow → Desert → Tundra → Citadel**; Toby's zombies come the other way, so his world 1 is the Citadel
(`arenaOf` in `src/data/worlds.ts`) and his world 5 is the Backyard, the road home to Lukas's treehouse.
Every world has eight levels on both sides: the plants the Backyard, the Moonlit Meadow, the Desert
Canyon, the Frozen Tundra and the Dark Citadel, the zombies the Citadel, the Frozen Tundra, the Desert
Canyon, the Moonlit Meadow and the Backyard finale (all below). The level ids keep each side's own order
(`p2-…` is the Meadow, `z2-…` the Tundra, `p3-…` and `z3-…` the Desert on either side, `p4-…` the Tundra,
`z4-…` the Meadow, `p5-…` the Citadel and `z5-…` the Backyard). World 5 opens when the side has won p4-8 /
z4-8, and not before. The last stone of world 5 is each side's finale: a first win of it plays the
side's campaign ending, and after it there is no next level (the map stays on world 5 with a trophy).

| World | Look | Weather | Twist | Music |
|--|--|--|--|--|
| Backyard | The green toy garden | none | none | The Backyard tune |
| Meadow | Night blues, a moon, mushrooms | Fireflies | Fog | A soft minor lullaby |
| Desert | Orange mesas and cacti | Dust | Rocks | Phrygian |
| Tundra | White and blue, ice crystals | Snow | Ice | Bright, sparse bells |
| Citadel | Dark stone, lava glow, obsidian | Embers | Lava | Low and driving |

A world is data (`WORLDS`); the looks are `src/render/world/looks.ts` (art in
`docs/art-bible.md`), the tunes `src/audio/music.ts`. Zombie world 1 (z1-…) is played on the
Citadel look to the Citadel tune, with its lava off. Quick Battle, Versus and Free Play are always
the Backyard with no twist. All the worlds share the page's one WebGL context; changing world
frees what the old look built.

### Moonlit Meadow (plants, world 2)

Lukas's second world, `p2-1` … `p2-8` (`src/adventure/levels/p2.ts`), opens when he has won p1-8
(the result's next-level button leads straight on to p2-1). It is night: night-blue grass, a moon,
mushrooms, mist over the lawn, fireflies, and the Meadow's own soft minor tune.

**Fog.** In the Meadow every shot reaches only so many tiles, and the mist closes in level by
level: 7, 7, 6, 6, 5, 5, 5, 5 (`twist: { fog: 7 }` on each level; `fog: true` would use
`Balance.twists.fog.reach`). A shot that gives out fades in a puff of mist, so shooters must stand
further forward to reach the zombie base. The level card shows a small fog cloud.

**The fog lesson.** p2-1 opens without a word: the match holds and the camera eases in on one
lane, where a see-through Peashooter shoots a pea that flies into a bank of mist and vanishes in
a white pixel puff at that level's reach; the lane past it is darker. Any tap ends it (it is
remembered; the glove on the level card shows it again). If nobody taps, a glove taps the lawn
after 3 seconds; Pause still works. p2-4 and p2-7 teach their new card as the Backyard does: the
glove points at the card, then at a tile.

| Level | Kind | Fog | What it is about |
|--|--|--|--|
| p2-1 | Survive | 7 | The fog lesson; Brain Eaters trickle in |
| p2-2 | Battle | 7 | A shooter must stand at column 3 or further to hit the base |
| p2-3 | Conveyor | 6 | Walls in front of forward shooters; **unlocks the Mango-pult** |
| p2-4 | Battle | 6 | The Mango-pult's splash (card lesson) |
| p2-5 | Survive | 5 | Shields stop peas, lob over them |
| p2-6 | Battle | 5 | Guard forward shooters with a wall; **unlocks the Avocado Bunker** |
| p2-7 | Survive | 5 | The Avocado Bunker holds the line (card lesson) |
| p2-8 | Boss | 5 | The Moon Howler |

**The Moon Howler** (p2-8) walks the middle lane, a wolf-eared Brain Eater with a moon pendant.
In his first phase he slams the plants in front of him (red warning tiles first) and calls pups,
Very Fast Walkers with little wolf ears. At half health a glowing **moon dome** goes up for a
while: straight shots (peas) bounce off it, lobbed shots from the pults still hurt him. Then his
second phase: a crescent glows over his head and his eyes light up, and he **howls**: one lane
blinks with dark smoke for two seconds, then every plant in it is blinded for four (their shots
miss). He keeps slamming and calls Brain Eaters too. His bar shows his face; a face card announces
him. Numbers: `Balance.bosses.moonHowler`; looks: `src/render/models/bosses/moonHowler.ts` and
`BOSS_LOOK.moonHowler`.

### Frozen Tundra (zombies, world 2)

Toby's second world, `z2-1` … `z2-8` (`src/adventure/levels/z2.ts`), opens when he has won z1-8
(the result's next-level button leads straight on to z2-1). It is white and blue: snow on the
ground and in the air, ice crystals, and the Tundra's bright bells. Short and forgiving: these are
the younger player's levels.

**Ice.** Some lanes of each level are sheets of ice (`twist: { iceLanes: [...] }`): everything
that walks moves ×1.6 as fast there (`Balance.twists.ice.speed`), so a zombie sent down a shiny
lane arrives first and is shot at for less time. The level card shows a small ice crystal.

**The ice lesson.** z2-1 opens without a word: the match holds and the camera eases in on two
lanes, where a see-through Brain Eater slides down the pulsing icy lane with its arms up and
skids to a stop in a puff of snow while another is still walking the plain lane beside it. Any
tap ends it (it is remembered; the glove on the level card shows it again). If nobody taps, a
glove taps the lawn after 3 seconds; Pause still works. z2-4 and z2-7 teach their new card as the
Citadel does: the glove points at the card, then at a lane.

| Level | Kind | Icy lanes | What it is about |
|--|--|--|--|
| z2-1 | Battle | 2 | The ice lesson; no computer, three Peashooters and two more every 40 s |
| z2-2 | Battle | 1, 3 | Pick the icy lanes (Easy computer) |
| z2-3 | Breakthrough 240 s | 2 | The iced middle lane gets there before the peas do their work; **unlocks Hot Topic** |
| z2-4 | Battle | 1, 3 | Hot Topic grows by eating plants (card lesson) |
| z2-5 | Conveyor 270 s | 0, 2, 4 | The belt, and a garden that grows a Peashooter every 12 s |
| z2-6 | Breakthrough 240 s | 0, 2, 4 | Mines under the ice; the lane with the fewest plants is a trap; **unlocks the Cowboy Zombie** |
| z2-7 | Battle | 0, 1, 3, 4 | The Cowboy lassos the big plant (card lesson; Medium computer on low income) |
| z2-8 | Boss | 0, 1, 3, 4 | The Frost Melon |

**The Frost Melon** (z2-8) is a great green watermelon lying across lanes 1 to 3 in front of the
plant base, on the plain middle lane, under a cap of snow and a crown of icicles, a catapult on
its back. In its first phase the catapult lobs **frozen melons** (blue, striped; each has a red
landing mark first) and it grows Peashooters. At half health two **ice plates** clap shut over
it for a while and every hit counts half. Then its second phase: glowing cracks, icicles and
eyes alight, and it **freezes**: its crown lights up and two whole lanes blink deep navy inside
white frames for 2.5 seconds, then every zombie in them is hurt a little and stands frozen for
two. It keeps lobbing and grows Walnut Bombs. Its bar is ice blue with its face; a face card
announces it. Numbers: `Balance.bosses.frostMelon`; looks:
`src/render/models/bosses/frostMelon.ts` and `BOSS_LOOK.frostMelon`.

**Where the levels depart from the content design's starting numbers** (all measured with
`tools/levels.ts --world 2`; the reasons are in the step-2 Task 7 and Task 9b reports):

- Clocks: the breakthroughs 240 s (design 120 / 150), the conveyor 270 s (design 150). The short
  clocks made levels of under a minute.
- z2-5's garden grows instead of regrowing; z2-6's trap is one level-3 Walnut Bomb in each plain lane.
- Base health (plants / zombies; the design's in brackets): z2-1 5500 / 7000 (3500 / 12000),
  z2-2 5000 / 3800 (3500 / default), z2-3 5000 / 14000 (1200 / default), z2-4 5500 / 4000
  (4000 / default), z2-5 7000 / 9300 (4500 / 10000), z2-6 3800 / 14000 (900 / default), z2-7
  3000 / 4000 (3000 / default), z2-8 default / 11000 (default / default); the default is 6000. Why:
  the zombie base is what the stars count on a zombie level, and the plant base is how long the
  level lasts. With the design's bases on the shipped gardens and clocks (seeds 1-60) the average
  player takes three stars on 98-100% of seeds on z2-1 to z2-6 (shipped: 68-95%) and z2-3 lasts
  him under a minute (0.97 min; shipped 1.76); z2-7's default zombie base gives the expert three
  stars on 98% (shipped 92%); and on z2-8 the default zombie base, shot at by the garden all
  through a long fight, leaves the average player three stars on 3% (shipped 50%).
- The Frost Melon: 10500 health (design 5000–7500) and its phase-2 Walnut Bombs every 12 s
  (design 6 s), so walls do not stall a beginner's fight.

### Desert Canyon (both sides, world 3)

The third world, `p3-1` … `p3-8` for Lukas (`src/adventure/levels/p3.ts`) and `z3-1` … `z3-8` for
Toby (`z3.ts`), opens when the side has won p2-8 / z2-8 (the result's next-level button leads
straight on; before that the island is grey with a padlock). Orange mesas, cacti, drifting dust and
a Phrygian tune.

**Rocks.** Some tiles of each level are boulders (`twist: { rocks: [...] }`): a plant cannot stand
on a rock (the tile never lights for a picked card; a tap on it buzzes and plants nothing; the belt,
the Rock Wall and a plant boss's summons keep off it too). Zombies and shots pass over a rock, the
shots of its own lane included, so a Torchwood behind a rock still lights the peas that fly over
it. On a zombie level the rocks stand in the computer's garden, so they help Toby: the rocky lanes
hold fewer plants ("go where the rocks are"). The level card shows a small boulder.

**The rocks lesson.** p3-1 and z3-1 open without a word: the match holds and the camera moves along
the boulders. On the plants' side a see-through Peashooter is refused on one (a buzz) and hops
beside it; on the zombies' side a see-through Brain Eater goes first and walks straight over a
rock. Any tap ends it (it is remembered; the glove on the level card shows it again). If nobody
taps, a glove taps the lawn after 3 seconds; Pause still works. p3-4 / z3-4 and p3-7 / z3-7 teach
their new card by the glove: the card, then the tile (a lane for the zombies). The Cherry Bomber's
tile step waits: its glove, and the pause behind it, come only when the 40 s clump walking lane 2
is in front of the tile, so the blast lands on the clump and not on empty sand.

| Level | Plants (Lukas): kind | What it is about | Zombies (Toby): kind | What it is about |
|--|--|--|--|--|
| 1 | Survive 150 s | The rocks lesson; three middle rocks | Battle | The rocks lesson; the flanks (lanes 0 and 4) are thin, no computer |
| 2 | Battle | The back row is rocky: Sunflowers go where the ground is free | Battle | The plants' back row is rocky, so few Sunflowers (Easy computer) |
| 3 | Conveyor | Belt walls fill the gaps the rocks leave; **unlocks the Torchwood** | Breakthrough 275 s | A rock where a wall should stand leaves a hole; **unlocks the Necromancer** |
| 4 | Battle | A Torchwood in front of a Peashooter makes fire peas (card lesson) | Battle | The Necromancer mends from behind its Bone Minions (card lesson) |
| 5 | Survive 160 s | Fire peas beat shields; a Torchwood behind a rock still lights peas | Conveyor 270 s | The belt, and a garden that cannot grow on rocks |
| 6 | Battle | One fire lane per pair of lanes; **unlocks the Cherry Bomber** | Breakthrough 255 s | A Skeleton in front and a Necromancer behind outlast a Bunker; **unlocks the Trident Zombie** |
| 7 | Survive 170 s | A Cherry Bomber on a clump (card lesson, waits for the foe) | Battle | The Trident's throw pierces three plants in a row (card lesson) |
| 8 | Boss | The Sand Pharaoh | Boss | The Cactus King |

**The Sand Pharaoh** (p3-8) walks the middle lane: a gold-and-blue headdress over a green face in
bandages, a staff in his hand. In his first phase he slams the plants in front of him with the
staff (red warning tiles first) and calls two Desert Zombies. At half health a **swirl of sand**
goes up round his feet for seven seconds and every hit counts half (it is sand, not glass: a
different picture from the Howler's dome). His second phase lights his eyes: he raises a
**sandstorm** over three plants (a whirl of dark brown dust in cream frames for two seconds, then
those plants are blinded for three), and calls Skeleton Warriors wrapped as **mummies**. Numbers:
`Balance.bosses.sandPharaoh`; looks: `src/render/models/bosses/sandPharaoh.ts` and
`BOSS_LOOK.sandPharaoh`.

**The Cactus King** (z3-8) stands across lanes 1 to 3 in front of the plant base under a crown of
pink flowers, no rock under him (the rocks stand in lanes 0 and 4). In his first phase his arms
throw **needles** (long green spikes, each with a red landing mark first) and he grows
Kernel-pults. At half health his **spine plates** clap shut for eight seconds and every hit counts
half. His second phase is the **rockfall**: three zombie tiles blink red in orange rings while red-
orange boulders hang over them, then drop. He keeps throwing needles and grows Walnut Bombs. The
boulders are warm red-orange so that no one takes them for a rock tile. Numbers:
`Balance.bosses.cactusKing`; looks: `src/render/models/bosses/cactusKing.ts` and
`BOSS_LOOK.cactusKing`.

**Where the levels depart from the content design's starting numbers** (measured with
`tools/levels.ts --world 3`): the zombie breakthroughs run 275 s and 255 s (design 240 s: the
average player three-starred 30-48% at 240 s); the bases are tuned per level in `p3.ts` and
`z3.ts`, each with its reason in a comment. What the three-block measurement still misses is
recorded in `KNOWN_MISSES` (`tests/ai/long/levelBands.ts`); `npm run test:balance` expects those
misses.

### Frozen Tundra (plants, world 4)

Lukas's fourth world, `p4-1` … `p4-8` (`src/adventure/levels/p4.ts`), opens when he has won p3-8
(the next-level button leads straight on; before that the island is grey with a padlock). White and
blue, ice crystals, falling snow, bells. It is the Tundra of the zombies' world 2 with the sides
swapped: the ice is still `twist: { iceLanes: [...] }` (whatever walks an icy lane comes ×1.6 as
fast), but here it is the zombies who slide at the plants, so the icy lane is defended first and
further forward.

**The ice lesson.** p4-1 opens on the ice pan, as z2-1 did for Toby: the match holds, the icy lanes
pulse, a see-through zombie slides down one; any tap ends it (a glove taps the lawn after 3 s). p4-4
teaches the new card by the glove: the card, then its tile (the second lane, column 3, iced) only when a foe
walks within two tiles in front of it, so the Squash lands on a zombie; a scripted Brain Eater
trickle down that lane guarantees one comes early.

| Level | Kind | Ice lanes | What it is about |
|--|--|--|--|
| 1 | Survive 150 s | 2 | The ice lesson: guard the shiny lane first |
| 2 | Battle | 1, 3 | A Potato Mine on the ice catches a slider |
| 3 | Conveyor 150 s | 0, 4 | Belt cards go to the fast lanes first; **unlocks the Pumpkin Squash** |
| 4 | Battle | 1, 3 | The Pumpkin Squash leaps on whatever slides in (card lesson, waits for the foe) |
| 5 | Survive 170 s | 0, 2, 4 | Kernel butter stops a slider in its tracks (Hot Topics, Very Fast Walker rushes) |
| 6 | Battle | 0, 2, 4 | A Cherry Bomber on the icy rush |
| 7 | Survive 180 s | 0, 1, 3, 4 | The Trident pierces a row: stagger plants across lanes |
| 8 | Boss | 0, 2, 4 | The Yeti, on the iced middle lane; snow pups down lanes 0 and 4 |

**The Yeti** (p4-8) walks the iced middle lane: a white shaggy giant with cream horns, a blue face
and a club. In its first phase it slams the plants in front of it with the club (warning tiles
first) and calls three snow pups (Very Fast Walkers). At two thirds of its health a **snow fort**
goes up round it for six seconds (a dome in snow white and ice blue; peas ping off it, lobbed shots
get through at half) and icy breath curls in front of its mouth. Phase 2 adds the **avalanche**:
one lane blinks navy in a dark outline for two seconds, then the plants in it are stunned for two.
At a third of its health the second fort goes up, and phase 3 brings the avalanche on two lanes and
Skeleton Warriors in place of the pups. Its summons land in random lanes. Numbers:
`Balance.bosses.yeti`; looks: `src/render/models/bosses/yeti.ts` and `BOSS_LOOK.yeti`.

**Where the Tundra departs from the content design's starting numbers** (measured with
`tools/levels.ts --world 4`; each reason is in a comment in `p4.ts`):

| What | Design | Shipped | Why |
|--|--|--|--|
| Yeti hp | 6500-9000 (guide; 7500 start) | **10000** | The expert's fight ran 1.6-1.8 min at 6500-7500 against the 2.5-5 target (2.62-2.65 at 10000); and the plants' base hits back, so an idle player beat a weaker Yeti |
| p4-8 base | plants 5500 | **14000** | An idle player wins any base much above 1.4 times the Yeti's hp; at 10000 hp none of 60 idle seeds win up to a 14000 base |
| p4-1 base | plants 5000 | 3700 | And the Brain Eaters thin out for the first minute, then come every 3.5 s: the ramp keeps the beginner past 1.5 min and separates the expert from the average player |
| p4-2 | zombies 2500, Medium ×0.65 | 2400, ×0.64 | Tuned into the average player's win band |
| p4-3 | plants 5500 | 6250 | A belt is played alike by the average player and the expert (see below) |
| p4-4 | zombies 3000, ×0.7; plants base unstated | 2000, ×0.75, plants 6300 | A battle's three stars ask the plants' base at 80% |
| p4-5 | plants 5500 | 2100 | |
| p4-6 | zombies 3000 | 2000, plants 6700 | |
| p4-7 | plants 5500 | 6500 | |

From p4-4 on the average player's win share is a recorded miss and the plants' three-star share is
held to the zombies' star band instead (`plantStarBand`): the expert floor (95% wins) leaves no
room for a lower average win. p4-3's average win (88-93%) and the 3-star shares of p4-4 and p4-6
(0-1%) are in `KNOWN_MISSES` (`tests/ai/long/levelBands.ts`); `npm run test:balance` expects them.

### Moonlit Meadow (zombies, world 4)

Toby's fourth world, `z4-1` … `z4-8` (`src/adventure/levels/z4.ts`), opens when he has won z3-8.
Night blues, a moon, mushrooms, fireflies, a soft lullaby. The fog is still `twist: { fog: n }`,
but here the plants are the ones who cannot see: a zombie walks safe in the mist until it is close,
and Archers, Tridents and Brain Rot must walk closer too. The reach ramps 7, 7, 6, 6, 5, 5, 5, 5.
These are the younger player's levels: short and forgiving, with the beginner on Easy winning at
least half of them (`beginnerWinMin`).

**The fog lesson.** z4-1 opens on the fog pan: the match holds, a see-through Peashooter shoots a
pea that puffs out in the mist, and a see-through Brain Eater walks in from the right to the puff
point and on to the Peashooter, untouched; any tap ends it. z4-4 teaches **Brain Rot** by the
glove: the card, then the far end of the third lane.

| Level | Kind | Fog | What it is about |
|--|--|--|--|
| 1 | Battle | 7 | The fog lesson: in the mist the plants cannot shoot far, so sneak close (no computer) |
| 2 | Battle | 7 | Archers and Tridents have to walk closer too (Easy computer) |
| 3 | Breakthrough 300 s | 6 | Shooters at the back cannot all reach the front plants: eat the Walnut wall first; **unlocks Brain Rot** |
| 4 | Battle | 6 | Brain Rot leaves poison puddles under the plants (card lesson) |
| 5 | Conveyor 330 s | 5 | The belt in the mist, against a garden that grows |
| 6 | Breakthrough 300 s | 5 | The Necromancer heals the pack and Brain Rot melts the Kernel-pults |
| 7 | Battle | 5 | Everything at once (Easy computer, every plant card but the Squash) |
| 8 | Boss | 5 | The Glowcap |

**The Glowcap** (z4-8) stands across lanes 1 to 3 in front of the plant base: a violet cap
freckled with glowing spots over a pale stalk with a round face. In its first phase it squirts
**spore bombs** (glowing violet lobs that splash a tile, a red landing ring first) and grows Peashooters. At half
health its **cap shells** (deep blue) slide shut over its face for eight seconds and every hit counts half. Phase 2 is the
**spore cloud**: four zombie tiles blink in dark purple pixel smoke inside a lilac outline while its
spots light up, then the cloud lands and poisons whoever stands in it; it keeps squirting and
grows Avocado Bunkers. The purple is nothing like a boulder, the fog or a Brain Rot puddle. Numbers:
`Balance.bosses.glowcap`; looks: `src/render/models/bosses/glowcap.ts` and `BOSS_LOOK.glowcap`.

**Where the Meadow departs from the content design's starting numbers** (measured with
`tools/levels.ts --world 4`; each reason is in a comment in `z4.ts` and in the design's "Shipped z4"
note):

| What | Design | Shipped | Why |
|--|--|--|--|
| Glowcap hp | 10000-14000 (guide; 12000 start) | **19000** | The expert's fight ran 2.2 min at 14000 against the 2.5-5 target, 2.5-2.6 min at 19000 |
| z4-6 clock | 240 s | **300 s** | The stars count the clock left: at 240 s the base that holds the average player in his band lets the expert break the garden in 1.4 min, under the 1.5 minimum (plan ruling 6) |
| z4-3 clock | 240 s | **300 s** | Eased for a five-year-old (Michal, 2026-11-25): the child stand-in broke the garden inside 240 s on half the seeds; the plants' base is 11000, not 5000 (which broke in about a minute) |
| z4-5 clock, garden | 270 s, a Peashooter every 12 s | **330 s**, every **24 s** (11 tiles) | Eased: the child needed more than the 4.5 minutes; the plants' base is 14000 (designed 7000) |
| Zombie bases (z4-1, 2, 4, 5, 7, 8) | 7000, 3800, 4000, 9300, 4000, 11000 | 2500, 6000, 2000, 4000, 2000, 2000 | Under fog only a plant at column 10 minus the fog minus a half or further forward can hit the zombie base, so at the designed bases nobody lost a star (100% three stars everywhere); a small base lets a few stray shots cost one. Eased for a five-year-old (Michal, 2026-11-25) the bases grew from 500, 600, 550, 2000, 520 (z4-8's stays 2000), because a few stray shots then ended the child's matches (z4-1 2500 and z4-2 6000 so that the tap walk can win) |
| Plant bases (z4-1, 2, 3, 4, 5, 6, 7) | 7000, 5000, 5000, 5000, 7000, 4000, 4000 | 4500, 4200, 11000, 4200, 14000, 10000, 3800 | Tuned per level (z4-5's broke in 1.2 min at 7000; z4-1's came down from 5500 with the five-year-old easing) |
| Easy computer income (z4-2, 4, 7) | x1.8, x1.8, x2.0 | x1.0, x1.8, x2.0 | More plants forward means more stray shots at the small bases; z4-2, z4-4 and z4-7 were x3.6, x2.7 and x3.3 before the five-year-old easing |
| z4-1's garden | regrows in columns 0-2 | columns 3-4 | Plants in columns 0-2 can never reach the zombie base under fog 7 |
| z4-8's Peashooters | [0,3] [4,3] | [0,5] [4,5] | Under fog 5 a column-3 Peashooter never reaches the base |

The easing (`tools/levels.ts --who child --pace 6`) takes the child stand-in to 94-100% on z4-1 and z4-2, 69.5-80% on z4-3 and
43.5-57% on z4-4, 5 and 7. z4-6 (86-89%) and the Glowcap (70-78%) were not touched; before the easing the child won 48 / 45 / 50%
of z4-1..3, 12 / 8 / 7.5% of z4-4, 5 and 7 and, on z4-6 and the Glowcap, the same shares as now. The cost is the stars: the
average player's three-star share on z4-1, 2, 3, 4, 5 and 7, and the expert's lead on z4-1, 2, 4, 5 and 7,
are recorded misses (`KNOWN_MISSES`, "eased for a five-year-old").

The child's order of difficulty is not a ramp. His win share on z4-1..8 is roughly 100, 97, 70-80, 44-56, 46-57, 86-89, 50-54
and 70-78%, so z4-6 and z4-8 are easier for him than z4-4, z4-5 and z4-7 (their targets were already met, so they were not tuned;
`child` is a recorded signal, not a gated stand-in, so there is no `KNOWN_MISSES` entry for it).

The e2e tap walk (`LVT_W4_WALK=1`) plays at Medium income with one random-lane card every 3.4 s. It lost 12 of 12 before the
easing; after it, it won z4-1, won 0 of 9 tries on z4-2 and 0 of 8 on z4-3.

### Dark Citadel (plants, world 5)

Lukas's finale, `p5-1` … `p5-8` (`src/adventure/levels/p5.ts`), opens when he has won p4-8 (the next-level
button leads straight on). Dark stone, obsidian, a lava glow, drifting embers, a low driving tune. The
twist is lava, `twist: { lavaTiles: [...] }` (`lane * 10 + col`): whatever stands on a lava tile burns,
plants and zombies alike, and the King too. Planting on lava is allowed, so the lesson is a picture and not
a refusal: never plant on it, let the zombies stand on it. World 5 teaches no new card and unlocks none.

**The lava lesson.** p5-1 opens on the lava pan: the match holds, a see-through Peashooter drops onto a
lava tile, smokes and flashes red twice, and a see-through Brain Eater walks across the lava, flashes and
slows; any tap ends it (a glove taps the lawn after 3 s). While a plant card is held, every lava tile
shows the red **hot-tile mark** (plants only; it goes on release and on Pause, and a tap on a hot tile
still plants, with the bite of the lava).

| Level | Kind | Lava tiles | What it is about |
|--|--|--|--|
| 1 | Survive 150 s | 3 | The lava lesson: lava burns, so do not plant on it |
| 2 | Battle | 5 | A wall just behind the lava holds the zombies on it while it burns them |
| 3 | Conveyor 160 s | 6 | Belt walls go behind the lava, never on it |
| 4 | Battle | 8 | Fewer safe tiles: choose them |
| 5 | Survive 180 s | 8 | Necromancers heal faster than lava burns: Cherry them |
| 6 | Battle | 8 | The crypt's whole army (Medium computer, all ten zombie cards) |
| 7 | Survive 200 s | 10 | The last stand: Tridents and Brain Rot besiege |
| 8 | Boss | 6 | The Zombie King, on its own lava |

**The Zombie King** (p5-8) walks the middle lane over its own lava (columns 4 and 5 of that lane, and four
more tiles round it): a green giant under a gold band and a crown of purple crystals, a purple cape and a
scepter. In its first phase it slams the plants in front of it with the scepter (warning tiles first) and
calls two Brain Eaters. At two thirds of its health a **crystal dome** goes up round it for seven seconds
(crystal purple; peas ping off it, lobbed shots get through at half) and its **crown blazes**. Phase 2 is the
**lava pour**: three tiles with plants blink in deep violet smoke inside a cream outline for two seconds
(never the red of a slam and never lava's own orange), then molten streams land on them and burn; it calls
Necromancers. At a third of its health the second dome goes up and its **cape catches fire**; phase 3 pours
on a whole lane and calls Trident Zombies, and slams every six seconds. The answer is to stand it on the
lava: a wall at column 3 stops it there and it burns. Numbers: `Balance.bosses.zombieKing`; looks:
`src/render/models/bosses/zombieKing.ts` and `BOSS_LOOK.zombieKing`.

**Where the Citadel departs from the content design's starting numbers** (measured with
`tools/levels.ts --world 5`; the content design's "Shipped values" table in
`docs/superpowers/specs/2026-11-22-worlds-3-5-content.md` section 1 holds each reason):

| What | Design | Shipped | Why |
|--|--|--|--|
| Zombie King hp | 8000-11000 (guide; 9000 start) | **11000** | At 9000 the expert fell to 93.5-95%: the base, not the King, ended his lost fights |
| p5-8 base | plants 6000 | **10500** | Goes with the King's hp (base and boss hp go together); 11000 / 10500 leaves the expert 96.5-98.5% |
| p5-1 base | plants 5000 | 4200 | Heavier waves (a Brain Eater every 4.1 s) need the lower base; the beginner still lasts 1.5 min |
| p5-2 base, income | zombies 3000, x0.8 | 2200, x0.72 | The average player's median ran 4.2-4.4 min against the 4 min cap; at x0.8 the expert won 90% |
| p5-3 base | plants 6000 | 8000 | With denser waves the expert sat at 94-95% on 6000-7000 |
| p5-4 base | zombies 3000 | 2400 | The average player's median ran 4.25 min against the 4 min cap |
| p5-5 base | plants 6000 | 7500 | The expert fell to 93-95% on 5500-6500 with the denser Brain Rot trickle |
| p5-6 base, income | zombies 3500, x0.9 | 2600, x0.85 | Median 4.4 min against the cap; at x0.9 the expert won 93-94.5% |
| p5-7 base | plants 6500 | 8000 | The denser Brain Eater trickle took the expert to 92% at 6500 |

The average player's win share is a recorded miss on all eight levels (the expert floor leaves no room for a
lower average win, as from p4-4) and his 3-star share is held to `plantStarBand`; they are in `KNOWN_MISSES`
(`tests/ai/long/levelBands.ts`), which `npm run test:balance` expects.

### Backyard finale (zombies, world 5)

Toby's finale, `z5-1` … `z5-8` (`src/adventure/levels/z5.ts`), opens when he has won z4-8. It is the Backyard
of the plants' world 1 with no twist, every zombie card and every kind of level: the road home to Lukas's
treehouse (the level card's picture is the treehouse growing nearer). World 5 teaches nothing and unlocks
nothing. These are the younger player's levels, so the child stand-in (pace 6) is a tuning target from the
start (plan ruling 1).

| Level | Kind | What it is about |
|--|--|--|
| 1 | Battle | All ten zombies: the road to the treehouse (no computer; the garden regrows every 40 s) |
| 2 | Battle | A Pumpkin Squash leaps on the first zombie: send a cheap Walker ahead |
| 3 | Breakthrough 300 s | Mines and Squashes: Walkers first, then the big ones |
| 4 | Battle | Torchwood fire lanes: lasso the Torchwood |
| 5 | Conveyor 330 s | The belt with all ten, against a garden that grows |
| 6 | Breakthrough 300 s | The treehouse wall: Bunkers and fire peas; the Trident pierces, Brain Rot melts |
| 7 | Battle | The last battle before the treehouse |
| 8 | Boss | King Sunflower |

**King Sunflower** (z5-8) stands before the treehouse on the middle lane (across lanes 1 to 3): a giant
sunflower with a gold crown, a big smiling face and a leaf cape. In its first phase it throws a **seed
barrage** (three seeds, no splash) and grows Peashooters. At two thirds of its health its **petals fold
shut** over its face for eight seconds and every hit counts half (plates, never a dome); phase 2 adds the
**sunbeam**: the sun gathers in its face and one lane glows gold for two and a half seconds, then burns
whoever is in it, and it grows Walnut Bombs. At a third the petals close a second time, and phase 3 beams
two lanes and grows Pumpkin Squashes. Send down another lane. Numbers: `Balance.bosses.kingSunflower`;
looks: `src/render/models/bosses/kingSunflower.ts` and `BOSS_LOOK.kingSunflower`.

**Where the Backyard finale departs from the content design's starting numbers** (measured with
`tools/levels.ts --world 5 --who child --pace 6`; "Shipped values (worlds-5 Task 7)" in the content design
holds each reason). King Sunflower is as designed (13000 hp, z5-8's zombie base 12000): the fight runs 2.5-2.8
min, an idle player loses, the expert wins 100% and the child 96-98%.

| What | Design | Shipped | Why |
|--|--|--|--|
| z5-2 zombie base | 4000 | **6000** | The child won 58.5-67% at 4000; stray shots ended his matches |
| z5-3 clock, plants base | 240 s, 4500 | **300 s, 9000** | Eased for a five-year-old (Michal, 2026-11-25): the child's win share falls with every second of base he must break |
| z5-4 zombie base, income | 4000, x1.6 | **6000, x1.0** | The child won 28-36.5% at 4000; the income also keeps the average player under z5-6 |
| z5-5 clock, bases, garden | 270 s, 7500 / 9300, every 12 s on 20 tiles | **330 s, 11500 / 16000, every 28 s on 9 tiles** | The child's conveyor run is clock-bound; slower regrowth |
| z5-6 clock, plants base | 240 s, 4500 | **300 s, 9500** | The child won 95% at 240 s but the expert broke the garden in 1.0 min |
| z5-7 zombie base, income | 4000, x1.8 | **6000, x1.4** | The child won 22.5-30.5% at 4000 |

The child stand-in wins 100 / 66-72 / 65-70 / 66-69 / 57-69 / 74-77 / 42-56 / 96-98% of z5-1..8 on blocks 1, 1001
and 2001; the beginner on Easy wins 81-100% and the expert 98.5-100%. The cost is the stars: the star bands on
z5-1..8, the expert's lead on z5-1, 2, 4, 5 and 6, and the expert's median length on z5-3 and z5-6 are recorded
misses (`Z5_EASED` in `tests/ai/long/levelBands.ts`, "eased for a five-year-old").

### The campaign endings

The first win of a finale (`p5-8` / `z5-8`, judged from the stars the save held before the match) plays the
side's ending before the result; a later win goes straight to the result. No words: pictures, music and the
boys' portraits.

- **Lukas** (after the Zombie King): Toby's crypt cracks and crumbles into crystal blocks, the ten plants cheer
  one after another, Lukas's portrait drops in a gold frame, confetti.
- **Toby** (after King Sunflower): King Sunflower bows and shrinks to a seed, the ten zombies climb the
  treehouse ladder, a brain flag with Toby's portrait goes up on the roof, confetti.

One big HOME button (a house, 96 px) goes on at any moment; any tap after 4 s goes on too (the house then
pulses), so an ending can never freeze. Then the usual result shows, with no next-level button. From then on a
**trophy** stands on the map's world-5 island (the Citadel for Lukas, the Backyard for Toby), shown from the
save's stars (`stars['p5-8'] > 0`: no save key of its own, no database rules change); a tap on it replays the
ending and HOME returns to the map. The code is `src/scenes/ending.ts` (`playEnding`, `firstFinaleWin`,
`trophyOn`); e2e: `e2e/endings.spec.ts`.

### World 5 proof (MacBook Air M3, Chromium; the iPad is unmeasured)

`npm run perf -- --modes=novsync --scenes=zombieKing,zombieKing3,kingSunflower,kingSunflower2,ending-plants,ending-zombies`
(load under 4 for the quoted runs; no frame over 50 ms after the entrance in any scene):

| Scene | DPR 1 median / p95 | DPR 2 median / p95 | Draw calls / triangles |
|--|--|--|--|
| Zombie King, dome + crown + lava pour (lava glow, embers) | 5.8 / 7.2 ms | 12.5 / 14.8 ms | 270 / 170k |
| Zombie King, second dome, cape, lane pour | 5.6 / 6.8 ms | 13.1 / 14.9 ms | 269 / 169k |
| King Sunflower, petals + sunbeam | 5.6 / 6.9 ms | 13.0 / 15.2 ms | 447 / 237k |
| King Sunflower, second petals, two-lane beam | 5.7 / 7.1 ms | 12.7 / 15.3 ms | 544 / 272k |
| Lukas's ending | 5.8 / 6.9 ms | 12.3 / 13.8 ms | 245 / 120k |
| Toby's ending | 5.5 / 11.0 ms | 12.3 / 13.5-14.4 ms | 235 / 121k |

Toby's ending at DPR 2 first missed the 16.6 ms p95 (28.4 / 29.5 / 28.4 ms on three runs: about a twentieth of its frames
took 28-30 ms while the walkers came in, each one hidden until its turn). Since cdff973 the walkers wait drawn at no size,
never hidden: on the real build (`npm run build`, DPR 2, 600 frames, load under 4) p95 is 14.4 and 13.5 ms over two runs,
median 12.3-12.4 ms, at most 1 frame over 22 ms.

The five-year-old tap walk (`LVT_W5_WALK=1 npx playwright test e2e/backyard-zombies.spec.ts --project ipad -g walk`) is a
signal only. z5-1 was won on the first try (3 stars, 71 zombies sent by taps, no refused tap, next / replay / map pictures on
the result). z5-2, z5-3 and King Sunflower gave no result inside the walk's wall-clock caps (420 s, 420 s, 600 s): the walk's
tap polling runs the game well below real time (z5-2's clock read 2:43 after about 7 minutes), and on z5-3 it sent only six
zombies, so these runs say nothing about win rates (the child stand-in above does). No frozen screen and no refused tap.

### All the worlds

**The four twists.** A level names its twist tiles (`LevelDef.twist`); how strong each one is
lives in `Balance.twists`. Both sides are affected the same way.

| Twist | What it does | How it looks |
|--|--|--|
| Rocks | A rock tile takes no plant: no card, no belt card, no Rock Wall, no plant boss's summon. Zombies and shots pass it | A boulder on the tile; the tile never lights for a picked card |
| Fog | Straight, piercing and untargeted lobbed shots fade out a few tiles from where they were fired, so a shooter at the back cannot reach the far base. Heroes, spells and boss attacks are not affected | Low mist over the lawn; a puff where a shot fades |
| Ice | Zombies, bosses included, walk faster down an icy lane | A blue checker of ice along the lane |
| Lava | Whatever stands on a lava tile burns, plants and zombies, bosses included. Planting there is allowed | A glowing pool in a basalt crust; the red hot-tile mark on every lava tile while a plant card is held |

A level file that puts a plant on a rock, lists a lane twice or gives fog no reach is refused when
the level is built. The computer players never place on a rock and keep plants off lava while a
plain tile is free.

**Bosses** may change their attacks at each shield mark (phases) and can use a generic strike:
it announces tiles or lanes with blinking warning tiles, then hits them (Titan and Oak fight as
before; the Moon Howler, the Frost Melon, the Sand Pharaoh, the Cactus King, the Yeti, the Glowcap, the Zombie King and King Sunflower use both). A boss that falls mid wind-up takes its
warning with it.

**The map.** One island per world, in the side's own order, with wooden arrow pictures to step
between them; it opens on the world of the next level. An open island is the world's real look
(the stage's own lawn, with its weather); the other islands float in the sky, earlier worlds on
the left. A world without levels yet (or whose first level is not open) is grey with a padlock:
no stones, and a tap on the padlock only shakes it. A level card shows a small picture of the
level's twist (fog cloud, boulder, ice crystal, lava drop).

## Free Play

Home → **Play** → **Free Play** → a side, straight into an endless run with the player's
Adventure cards and Marketplace upgrades:

- **Plants: survive.** Waves come one after another, each bigger, and the zombie base cannot
  fall. A flag counter counts the waves; a ring fills to the next wave; a banner announces each
  wave and its biggest unit.
- **Zombies: breakthrough.** Break one garden after another against the clock; each broken
  garden adds time. The counter counts the gardens broken.

The run ends when the player's base falls (or the clock runs out); **Quit** in the pause menu
ends it the same way, showing first what it banks. Coins are paid for each wave (or garden)
cleared; the best wave and the best garden are kept, with a crown when beaten, and the best wave
goes on the leaderboard. There is no Restart in a run's pause menu: Quit is its one way out.

### The demos

With the dev server running (`npm run dev`, port 5273):

| Address | What it shows |
|--|--|
| `/` | The game: title, side pick, battle |
| `/?scene=battle` | Straight into a battle (`&side=zombies`, `&fps`) |
| `/?scene=roster-demo` | A scripted match: every unit, ability, status and shot in the first minute, then both hero powers and all ten spells (`&t=<seconds>` freezes there, `&focus=<lane>,<x>` closes in) |
| `/?scene=gallery` | Every model, level by level (`&model=<key>`, `&clip=walk`) |
| `/?scene=fx-gallery` | The effects, statuses and projectiles |
| `/?scene=hud-gallery` | The HUD in every state |
| `/?scene=stress&units=150` | The phase-1 crowd for the perf tool; `&mix` for the mixed roster |
| `/?scene=boss-demo&boss=brainTitan` | A boss on the real lawn (`elderOak` for the Oak, `moonHowler` for the Howler in the Meadow, `frostMelon` for the Melon on the Tundra's ice, `sandPharaoh` and `cactusKing` in the Desert's rocks and dust, `yeti` on the Tundra's ice lanes under the snow, `glowcap` in the Meadow's fog with fireflies; `&table=shipped` plays the shipped numbers, the Yeti and the Glowcap with the hp their demos pin: 4500 and 12000) |

In a production build (`npm run preview`, port 5274) the same addresses work; add `&debug` for
the test hooks.

## Versus on two devices

Two children, two devices, one battle: Lukas on the iPad, Toby on the MacBook (or the other way
round). It runs on the same Realtime Database REST calls as the saves, no Cloud Functions, no
Firebase SDK, no sign-in. Spec: `docs/superpowers/specs/2026-11-18-versus-two-devices-design.md`.

### How to play

1. **Play menu, fourth tile** (two tablets and crossed swords). Every player who is logged in may
   play; a guest (nobody logged in) sees the padlock and a buzz.
2. **Who is here**: a row of big faces of the players whose device is on a menu right now.
   A face in a battle is greyed with a swords badge. Tap a face to open the invite card.
3. **Invite card**: both faces, each with the sun (plants) or brain (zombies) of the side he plays,
   a swap button, the head start as 0 to 5 pictures with a minus and a plus, a green swords button
   to send and a red cross to close. The invited boy gets the same card on any menu screen as a
   panel from the top, with a green tick and a red cross. No answer for 60 s closes it.
4. **Getting ready**: both faces and a bar of three blocks (connected, both ready, same game
   version). Two different builds start no match and both show the update picture, which reloads
   once.
5. **Battle**: his side's cards on his tray. A tap sprouts a short puff, then the unit is there on
   both screens at the same game tick (lockstep with an input delay chosen from the measured round
   trips, 12 ticks when there are too few samples). A hash is compared every second; a mismatch
   makes the host write a snapshot and the guest takes it (up to three repairs, then the match is
   called unfinished). A device that stops answering gets an hourglass after 1 s, a dimmed lawn
   with a sleeping face after 3 s, and a white flag after 90 s (the white flag deletes the match, nobody is credited, and the other
   device later shows it as unfinished).
6. **Pause** pauses both screens. The pause menu's door is a white flag (giving up).
7. **Result**: the winner's face with a crown, the scoreboard strip, rematch (sides swapped, same
   head start owner) or home. A rematch is a new match number; it needs both players' ticks.

### Rules and head start

All ten cards of the side at standard strength, no Marketplace upgrades, two spells dealt from the
match seed, heroes on, no twist, Backyard look, sudden death on, no 2X speed. First base to fall
loses. No coins. Each device credits only its own logged-in player, once per match
(`lastBattle` is `vs-<match id>`); a forfeit credits the other player; an unfinished match credits
nobody.

Toby (`p02`) gets a head start against anyone, nobody else does; either boy can change it on the
card. One step is +50 starting energy and +0.1 on the trickle multiplier
(`incomeMultiplier = (10 + step) / 10`). `DEFAULT_HEAD_STEP` (`src/ai/versus.ts`) seeds the card:
the smallest step at which a random-tapping child stand-in wins at least 40% against the adult
stand-in, or 5 if none does (`tests/ai/long/versusHeadStart.test.ts`, `LVT_BALANCE=1`, seeds
1 to 200, child win rate, measured 2026-11-21):

| step | 0 | 1 | 2 | 3 | 4 | 5 | default |
|------|------|-------|-------|-------|-------|-------|---------|
| child as plants | 0.5% | 0.0% | 0.5% | 0.0% | 0.0% | 0.0% | 5 (no step reaches 40%) |
| child as zombies | 7.5% | 15.0% | 28.0% | 42.5% | 58.5% | 74.0% | 3 |

### Who may play

Every player that exists (a `v2/players/<slot>` record) may play Versus; there is no grown-up
tick any more. The rules check exactly that (`allowed(S)` in `tools/build-rules.mjs`), and a
stranger without a player record still cannot appear in "who is here", invite, be invited or
create a match. A guest (nobody logged in) has no pin proof, so the Versus tile stays locked.

### What is stored

Under `v2/vs` (and the same under `v2test/vs`, both made by `tools/build-rules.mjs` from one
function):

- `allowed/<slot>`: unused since every player may play (the node is still granted by the rules).
- `here/<slot>`: `{at, busy}`, a heartbeat every 15 s while on a menu; a device that stops for 40 s
  drops off the list.
- `lobby/<owner>/in/<from>` and `lobby/<owner>/back/<from>`: an invite (public key, side, head
  start, build) and the reply. The writer is always `<from>`.
- `matches/<id>`: `meta` (written once at accept: seed, seats, host, head start, turn, delay,
  build, test), `ready`, `pause`, `turns/<seat>/t<n>` (the commands of one turn, at most 400
  characters), `sync/s1..s3` (repair snapshots), `end/<seat>`, `again/<seat>`. A forfeit is an `end/<seat>`
  record whose winner is `quit` (written by the pause menu's white flag); the rules still define a
  `quit` node but nothing writes or reads it. The match id
  is a hash of the two players' ECDH shared secret, so a third device cannot guess it. A match is
  deleted when it is over; nothing about it stays in the cloud.

Under `v2/proof/<slot>/<pin hash>/touch`: the per-write proof of who is writing. The pin is never
stored or logged, only its hash, as for the saves; every Versus write carries a fresh `touch`
equal to the database clock (`now`).

### Debug parameters

`vsquick`, `vstest` and `vsbuild` work only with `?debug`; `fakedb` needs fake mode but not `?debug`.

| Parameter | Effect |
|-----------|--------|
| `cloud=fake` | The fake cloud (the default for a non-live build; a live build defaults to the real cloud). |
| `fakedb=http://localhost:<port>` | Use the local fake database server below instead of the in-page fake; the `v2test` root is used. Only `http://localhost:<port>` and `http://127.0.0.1:<port>` are accepted. |
| `vsquick` | Divides every Versus timeout by 30, so waits take a second instead of a minute. |
| `vstest=<1..500>` | Sets `meta.test`: both bases get that health, so a match ends in seconds. Allowed by the rules only under `v2test`, so it works only together with `fakedb` or `cloud=test` (the in-page fake uses `v2` and refuses it). |
| `vsbuild=<hex>` | Overrides the build id (7 to 12 hex digits) so two pages can be put on different builds. |

### The fake database server

`npx tsx tools/fake-rtdb-server.ts --port 5316` (default `$LVT_FAKEDB_PORT`, else 5316) is a stand-in
for the Realtime Database REST API: one `FakeDatabase` that checks every request against
`database.rules.json`, behind HTTP with server-sent events, so two browser pages share one
database. There is no Firebase emulator here (no Java). It listens on loopback only, refuses other
origins, and never touches the real database. `GET /__peek?path=...` shows a stored value;
`POST /__reset` empties it. `e2e/versus.spec.ts` starts it on its own and plays two pages
against each other; its screenshot tour goes to `artifacts/shots/`.

### Publish checklist (owner only; no agent runs any of it)

1. Confirm `v2/players` lists only the players who should be able to play Versus (every player may now).
2. Back up the currently deployed rules (Firebase console → Realtime Database → Rules → copy, or the Firebase MCP `firebase_get_security_rules`) to `artifacts/rules-backup-<date>.json`.
3. From an up-to-date checkout of the merged branch: `node tools/build-rules.mjs --check`, then `firebase deploy --only database`.
4. `LVT_TEST_GROWNUP_CODE=<code> node tools/rules-check.mjs --yes-live` against `v2test`: every row passes, the new Versus rows included. Any surprise: deploy the backup at once.
5. One scripted two-window run on `?debug&cloud=test`: note the measured round trips and the chosen delay; confirm the stream event shapes, `startAt`/`endAt` on streams and `cancel` match the fake. Also note (Task 10) how deleting a match reaches a ranged root listener: `gone` fires for a `put` of `null` at `/` and for a removal of `meta`, so either shape works; only a shape that does neither would need a code change.
6. Optional, with go-ahead: install Playwright WebKit; run the determinism golden and `e2e/versus.spec.ts` in a WebKit project.
7. `npm run build:live` then `npm run check:live` (must print `dist/ is live`), then the hosting deploy.
8. Hands-on with the two iPads (Safari, last year's model) and the MacBook: invite, play, sleep one iPad, rematch.

Status on 2026-11-22: step 6 (WebKit) was skipped by the owner. Step 1 was checked read-only: `v2/players` lists `p01` Lukas and `p02` Toby.

## Hosting and old builds

`firebase.json` serves `index.html`, the extensionless app addresses and `cloud-mode.txt` with
`Cache-Control: no-cache`, so an iPad asks for the newest page every time, and the content-hashed
files under `/assets/` for a year, immutable. The card portraits under `/portraits/` are not hashed
and keep the host's default caching.

A build that is still cached somewhere may meet a save written by a newer build (a key it does not
know, such as `adventureDifficulty`) and cannot read it. When that happens at the pin pad, on a
device that has no copy of that player, the page reloads itself once to fetch the current build
(once per browser session, and only while online). Everywhere else such a save is refused as
before; it never reloads mid-play. Update the devices together when the save gains a key.

## Balance checks

All tunable numbers live in `src/data/balance.ts` (units, level curves, incomes, the plant
base's defence), the computer's skill tables in `src/ai/basicBot.ts` and the difficulty table
(the computer's skill and each side's income per difficulty) in `src/ai/difficulty.ts`.
`npm run sim:smoke` plays the matchups of `src/ai/balanceChecks.ts`, the same ones the tests in
`tests/ai` assert, and prints:

1. **Computer against computer**: Medium v Medium (200 seeds), with start energy ×0.75 and ×1.25,
   and Hard v Easy on each side: wins, match length, sudden-death share, units sent and merges.
2. **Spam** against the Medium computer, 100 seeds: every card played alone into random lanes
   (`createSpamBot`) and every copy merged into one unit (`createMergeSpamBot`), both sides.
   Target: none wins more than 55%.
3. **Difficulty**, each on its own setup, 100 seeds, two stand-in humans (`src/ai/standIns.ts`):
   the **random child** (`createRandomChild`: a random affordable card into a random lane every
   2 s as zombies, every 3 s as plants) should win 55-85% on Easy, 15-45% on Medium and under 15%
   on Hard; the **attentive player** (the Medium computer's play) about 90%, 50% and 25%.
4. **Merge value**: equal-budget lane duels (`src/ai/duels.ts`), how many enemies one level-N unit
   holds off against N level-1 units. Target 1.00-1.15.

`--seeds N` plays fewer seeds for a quick look. The tuner (`tools/tune.ts`) measures all of these
at once as a scorecard with a penalty for every miss, and can search a few knobs given by path
(for example `balance.trickle.zombies` or `difficulty.easy.zombies.income.human`).

## Design

- Spec: `docs/superpowers/specs/2026-11-11-3d-rebuild-design.md`
- Plan: `docs/superpowers/plans/2026-11-11-phase1-foundation-one-level.md`
- Art bible: `docs/art-bible.md`
