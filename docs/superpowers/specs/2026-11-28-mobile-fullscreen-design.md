# Lukas vs Toby on phones: full-screen design

Date: 2026-11-28. Branch `mobile` (from worlds-5 tip `1c83ae4`). Authority: `docs/superpowers/specs/2026-11-11-3d-rebuild-design.md`, mainly §11, §14, §15, §18.1 and §19 (iPad). Kickoff brief: `~/Downloads/lukas-vs-toby-mobile-prompt.md`. Plan: `docs/superpowers/plans/2026-11-28-mobile-fullscreen.md`.

## 1. Intent and the one requirement

Today a phone gets only the notice "THIS GAME IS FOR iPAD AND COMPUTERS" (`src/main.tsx` → `isPhone(readDeviceFacts())` → `src/ui/PhoneNotice.tsx`). This spec puts the whole game on phones.

Michal asked for one thing (2026-11-28): **a clear FULL SCREEN.** On a phone the game fills the whole screen edge to edge. There are no browser bars, no address bar, no scrolling and no white strips. Every other choice below is a default, recorded as a ruling (§3) with what it costs if it is wrong. Nobody was asked anything.

Fixed rules carried over without reopening them:
- the Minecraft look, including the HUD and menus;
- pictures and sound for Toby (almost 5, can't read);
- the kid tap rule of 64 px, with 44 pt as the floor;
- a deterministic sim (golden hash `3452586360`, replay and balance unchanged);
- iPad and desktop pixel-identical, with their full e2e green;
- no test loosened;
- no deploy without Michal's word;
- the release goes through a PR.

## 2. What "full screen" can and cannot mean, per platform

| Where | What the page can get | How |
|---|---|---|
| iPhone, Safari tab | **Not full screen.** iPhone Safari has no Fullscreen API for elements, and its bars cannot be hidden by a page. The page can only fill what Safari leaves, with no scroll and no strips. | The page already fills the window (fixed `html`/`body`, `viewport-fit=cover`). An install guide (§5.3) leads to the real route. |
| iPhone, launched from the Home Screen | **Full screen.** No address bar, no tabs. In landscape iOS hides the status bar, so the game draws edge to edge under the notch or Dynamic Island. Only the home-indicator line stays: iOS draws it over every app and no app can remove it. | Home Screen web app: manifest plus `apple-mobile-web-app-capable`, `black-translucent`, `viewport-fit=cover`, and safe-area padding for the HUD only. |
| Android Chrome, tab | **Full screen after the first tap.** | `document.documentElement.requestFullscreen({ navigationUI: 'hide' })` on the first user gesture, then `screen.orientation.lock('landscape')`. The page asks again on the next tap after any exit. |
| Android Chrome, installed | **Full screen from launch.** | Manifest `display: "fullscreen"`. |

What the automated checks prove, and what only a person holding a phone can prove:

| Proved automatically (Playwright, WebKit + Chromium phone profiles) | Proved only by hand (real iPhone + real Android, preview channel, Michal's go-ahead) |
|---|---|
| `html`, `body`, the canvas and `#ui` each equal the viewport box at every phone size, at every screen visited. | That iOS really hides its bars when the game is launched from the Home Screen. |
| No scroll: `scrollWidth`/`scrollHeight` ≤ the viewport. A forced `scrollTo` and a touch swipe leave `scrollX`/`scrollY` at 0. | That nothing white or black shows round the notch, the rounded corners or the home indicator. |
| No strips: the edge rows and columns of a screenshot hold no band of page background. | That Android Chrome's real `requestFullscreen` and orientation lock behave as the spy says. |
| Address-bar resize (viewport height shrinks and grows) and rotation keep the canvas, HUD and camera in step. | The installed app on Android launches in `fullscreen` display mode. |
| On Chromium, the first tap calls `requestFullscreen` with `navigationUI: 'hide'` and then `orientation.lock('landscape')`; the next tap after an exit asks again. Headless Chromium really enters element full screen. | Frame rate, heat and battery on a real mid phone (`?fps` readout, a 10-minute battle). |
| The manifest is served with the right type and fields; the icons decode at their stated sizes; `index.html` carries the tags. | Sound after the first tap with the real silent switch; real finger sizes against the HUD. |
| The install guide shows only in an iPhone browser tab (`navigator.standalone === false`), never in standalone, on Android, on an iPad or on desktop. | Toby getting from the Home Screen icon into a battle on his own. |
| HUD placement inside simulated notch insets (the `--safe-*` tokens overridden, because Playwright cannot emulate `env(safe-area-inset-*)`). | Safe areas from a real notch. |

Headless Chromium cannot prove installed-app full screen, and Playwright's WebKit is a macOS build (the frozen `mac14` WebKit, older than iOS Safari), not iOS. The hands-on gate (§12.3) covers what neither can.

## 3. Rulings

Each ruling is "Ruling: X. Cost if wrong: Y".

1. **Landscape only.** Portrait shows the existing turn-your-device picture (`RotateDevice` in `src/ui/App.tsx`), drawn as a phone on phones (phone-only CSS), and a running battle pauses as it already does. On Android the orientation lock makes portrait disappear after the first tap. Cost if wrong: a child holding the phone upright sees a picture until it is turned, which is the intended cue.
2. **The whole game on phones:** Adventure, Quick Battle, Free Play, Versus, Marketplace, Almanac, players/PIN login, Leaderboard and Grown-ups. Phones use the same login and the same saves. Versus works against any device, because both run the same build id (spec §8.1). Cost if wrong: a cramped screen ships. Each screen group has a fit task and an automated fit audit.
3. **iPhone route = Home Screen web app.** In an iPhone browser tab, a picture-only install guide (§5.3) shows on every page load, before the Title. A big ▶ always lets the child play in the tab instead, and the ▶ is not remembered across loads. Cost if wrong: the guide comes back on each load and annoys. The fix is one line: remember the ▶ in `sessionStorage`.
4. **Android route = full screen on the first tap.** The page calls `requestFullscreen` on `<html>` with `navigationUI: 'hide'`, then `orientation.lock('landscape')`. After any exit it asks again on the next tap. Errors are swallowed. There is no in-game install prompt. Cost if wrong: a parent who leaves full screen gets pulled back in by the next tap. Parents leave through the system home gesture anyway.
5. **Manifest:** `public/manifest.webmanifest` with:
   - `name` "Lukas Plants vs Toby Zombies", `short_name` "Lukas vs Toby";
   - `start_url` "/", `scope` "/";
   - `display` "fullscreen", `display_override` ["fullscreen", "standalone"];
   - `orientation` "landscape";
   - `background_color` and `theme_color` `#5ec8ff`;
   - icons 192, 512 and a 512 maskable, plus `apple-touch-icon` 180.

   The icons are pixel art (a Peashooter head and a zombie head split corner to corner on sky). They are written as PNG by a script, `tools/app-icons.mjs`, with no image library. Cost if wrong: an ugly icon; redraw the grid and rerun.
6. **No service worker.** Neither iOS Home Screen apps nor Chrome on Android need one to install. A service worker that serves a stale game is the worst failure for a two-device Versus that refuses mismatched builds. `index.html` stays `no-cache`, and the manifest and icons get short cache headers. Cost if wrong: Chrome offers no install menu item. Full screen still comes from the tap. A network-first, build-versioned worker can be added later.
7. **Device class.** `<html data-device="phone">` is set once at load, before any chunk, by the existing `isPhone(readDeviceFacts())`, whose rule stays as it is. Every phone difference is keyed on it:
   - CSS under `:root[data-device='phone']`;
   - JS through one `isPhoneDevice()` read.

   No media query or window size switches the phone layout, so a small desktop window and an iPad in split view keep today's look. Cost if wrong: a phone the rule misses (a foldable opened past 600 px) gets the iPad layout, which works on a screen that size.
8. **Where phone CSS lives:**
   - tokens at the end of `src/ui/theme.css`;
   - each screen's overrides at the end of that screen's own stylesheet, so a phone rule never loses an order tie to the chunk's sheet.

   Every phone block uses the selector prefix `:root[data-device='phone']`. A unit test removes those blocks from every stylesheet and checks the rest against a hash recorded at `1c83ae4`. Cost if wrong: none to the iPad; the guard only refuses an accidental non-phone edit.
9. **Phone battle layout** (§6.2):
   - a single top strip;
   - one bottom row of square cards (portrait and price; the card name is hidden on phones);
   - the hero and spell buttons in a column at the player's own screen edge (Lukas left, Toby right);
   - a phone camera framing.

   Cost if wrong: Lukas misses the card names. The Almanac still shows them.
10. **What gives way at 667×375** (§6.4):
    - cards drop below 64 only for hands of 9–10, and never below 52;
    - lawn tiles are about 40–46 px across and 32–40 px deep. That is under the kid rule and, on the back lanes, under 44: they are a surface, not buttons, and the existing place mark shows the landing tile before release;
    - the bases are cropped at the screen edges.

    Cost if wrong: Toby misplaces on the smallest phone. Bigger phones get 44–52 px tiles, and the hands-on gate watches for it.
11. **Quality on phones:**
    - Low by default when nothing is saved; a saved setting is respected;
    - the render-scale floor is 0.5 on phones (0.6 elsewhere, unchanged);
    - the pixel-ratio cap stays 2.

    Cost if wrong: a blurry lawn. Raise the floor back to 0.6.
12. **No frame cap.** The 30 fps floor means p95 ≤ 33.3 ms in the phone perf proxy and on the real phone's `?fps`. Heat and battery are measured by hand. A 30 fps menu throttle is documented as the lever but not built. Cost if wrong: a warm phone after 20 minutes. Build the lever in a follow-up.
13. **Sound:** the existing first-gesture unlock (`useTouchHousekeeping` → `onGesture`). The phone's silent switch is respected; no `navigator.audioSession.type = 'playback'`. Cost if wrong: no sound for Toby on a silenced phone. One line fixes it.
14. **Drag has no finger offset.** The place mark and ghost show the tile. Cost if wrong: a finger hides the target. Add a lift constant after the hands-on.
15. **The phone notice goes.** `PhoneNotice.tsx`, its CSS and `tests/ui/PhoneNotice.test.tsx` are deleted, and `e2e/phone.spec.ts` is rewritten to assert the new behaviour. This changes the spec, not a loosened test. The "small window on a big screen" and "base stylesheet first" tests stay word for word. Cost if wrong: none.
16. **Storage on iPhone.** A Home Screen app has its own storage, separate from Safari's. After installing, a boy logs in once with his picture and PIN, and the cloud brings his progress back. A guest (Quick Battle only) carries nothing over. Cost if wrong: one confused first launch. The last picture of the guide shows the players' screen to say "log in again".
17. **Phone e2e projects:**
    - `phone-webkit`: iPhone SE profile, 667×375 landscape, DPR 2, WebKit; the 932×430 Pro Max size is a second context inside the specs;
    - `phone-chromium`: Pixel 7 profile, 915×412 landscape, DPR 2.625;
    - both run `e2e/phone/**` and `e2e/touch.spec.ts` only. Existing specs are not forced onto phone projects; they stay unchanged on `ipad` and `desktop`.

    Cost if wrong: a phone-only bug in a screen no phone spec visits. The fit audit visits every screen.
18. **Identity proof.** Before any code (plan Task 0), the iPad and desktop shot set is taken twice at `1c83ae4` on this worktree. Shots identical between those two runs are deterministic, and they must differ by 0 pixels at the end. The rest are compared side by side and looked at. Cost if wrong: a pixel change slips in. The frozen-CSS hash and the "no `data-device`, no new branch" review focus back it up.
19. **Phone perf proxy:**
    - `node tools/perf.mjs --phone` at 667×375 and 932×430, DPR 2, Low, phone class, mode `novsync-cpu4x`;
    - budget p95 ≤ 33.3 ms, worst frame after the first 3 s ≤ 100 ms.

    The M3 is not a phone; the report says so, as `IPAD_NOTE` does today. Cost if wrong: the real phone is slower. The hands-on `?fps` is the real gate.
20. **Preview for the hands-on.**
    - The channel is private (`mobile-proof`, expiring after 7 days) and is deployed only after Michal says so;
    - it is built with `npm run build:live` (the real cloud, as the release will be, because login and Versus are part of the check), checked with `npm run check:live`;
    - test play uses Michal's player or a guest.

    Cost if wrong: test rounds show in the boys' history. Fall back to `?cloud=fake` for layout-only rounds.

## 4. Device class and boot

`src/main.tsx` keeps importing `./ui/theme.css` first. It stops branching to a notice:

```text
const phone = isPhone(readDeviceFacts());
if (phone) document.documentElement.dataset.device = 'phone';
loadChunk(() => import('./app/startGame'), ...)   // every device
```

`src/app/device.ts` exports:
- `isPhoneDevice(doc = document): boolean`, which reads the attribute;
- `applyDeviceClass(facts, doc)`, the pure setter, tested with fake documents.

Every phone branch in JS calls `isPhoneDevice()`. Without the attribute every branch is the current code path, with the same arguments and the same numbers. `?debug` no longer touches device handling: there is no notice to skip.

## 5. Full screen

### 5.1 The page base (already in place, kept)

- `index.html` already has:
  - `viewport` with `width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover`;
  - `apple-mobile-web-app-capable`, `mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style: black-translucent`, `apple-mobile-web-app-title`;
  - `theme-color #5ec8ff`.
- `theme.css` already has:
  - `html, body { position: fixed; inset: 0; overflow: hidden; overscroll-behavior: none; touch-action: manipulation; }`;
  - `#game` and `#ui` fixed at `inset: 0`;
  - `touch-action: none` on the canvas;
  - `gesturestart` cancelled (App).
- The Renderer already re-reads `canvas.clientWidth/Height` and `devicePixelRatio` every frame. `useViewport` already listens to `resize`, `orientationchange` and `visualViewport.resize`.

Added to `index.html`:
- `<link rel="manifest" href="/manifest.webmanifest">`;
- `<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">`;
- a real `<link rel="icon">` (the 192 PNG) replacing `data:,`.

None of these draws a pixel on the iPad or desktop.

`firebase.json` gets headers: `/manifest.webmanifest` `no-cache`, `/icons/**` `max-age=86400`. The `!/assets/**` rewrite never applies to an existing file, so neither needs a rewrite.

### 5.2 Sizing

Everything sizes from the layout viewport through `position: fixed; inset: 0`. No `100vh` is added on phones (iOS `100vh` includes the hidden bar area). The existing `max-height: calc(100vh …)` rules on the Level Card and Grown-ups panel are overridden on phones with `100%` of their fixed layer.

`useViewport` (in `trayLayout.ts`) gains a `scroll` listener on `visualViewport` on phones only. This is the same reading Map already uses. It also gains a `fullscreenchange` listener, so the bar and camera re-fit when Android enters or leaves full screen.

### 5.3 iPhone: the install guide

- **Shown when** all of these hold:
  - the device class is phone;
  - the platform is iOS (`/iPhone|iPod/` in the UA, or `navigator.platform === 'iPhone'`);
  - `navigator.standalone !== true`;
  - `matchMedia('(display-mode: standalone)')` and `(display-mode: fullscreen)` both report false.

  It applies to any iOS browser, because Chrome and Firefox on iOS also add to the Home Screen through their share menu.
- **What it is:** `src/ui/InstallGuide.tsx`, a full-screen layer (`data-screen="install"`) over the sky with three numbered pixel pictures in a row, each in a cream pixel panel. The numbers are pictures, not words:
  1. the Safari share square with its up arrow, pointed at by the `PointingHand` glove;
  2. the "Add to Home Screen" square with a plus;
  3. a home-screen grid of app squares with the game's icon among them, glowing, and beside it a small players' card with a key (log in again; Ruling 16).
- **Ways out:**
  - a big ▶ button (≥ 64 px, `pal-leaf`, `data-action="play-here"`) continues to the Title in the tab;
  - in portrait the rotate picture covers it, as it covers everything.
- **No words.** The `aria-label`s are for adults' screen readers only.
- **Sound:** none until the first tap (Safari's rule); the ▶ plays the button sound.

### 5.4 Android: full screen on the first tap

`src/app/fullscreen.ts` exports `phoneFullscreen(env): { onGesture(): void }`. `env` holds `doc`, `screenOrientation` and `platform`, all injected for tests.

`onGesture` runs inside the existing capture-phase activation listener (`pointerup`, `touchend`, `click`, `keydown`), next to the sound unlock, on phones only. If all of these hold:
- `doc.fullscreenEnabled`;
- no `doc.fullscreenElement`;
- the element has `requestFullscreen`;

then it calls `doc.documentElement.requestFullscreen({ navigationUI: 'hide' })` and, once that resolves, `screen.orientation?.lock?.('landscape')`. Both rejections are caught silently.

One tap fires three events, so a request already pending is not repeated. iPhone has no element `requestFullscreen`, so this does nothing there. A standalone or fullscreen display mode skips the request.

### 5.5 Safe areas and notches

On phones the gutter tokens read through four tokens, `--safe-t/-r/-b/-l: env(safe-area-inset-*)`:
- `--gutter-x: max(10px, var(--safe-l), var(--safe-r))`;
- `--gutter-top: max(6px, var(--safe-t))`;
- `--gutter-bottom: max(6px, var(--safe-b))`.

Tests override the four `--safe-*` tokens to simulate a notch (t0/r59/b21/l59 (top/right/bottom/left) for 932×430). The canvas always fills the whole screen, under the notch and the home indicator: the sky and lawn are the "edges", so a notch never shows a strip. Only interactive and reading elements stay inside the gutters.

`useViewport`'s probe already reads `--gutter-x` and `--gutter-bottom`. It also reads `--gutter-top` on phones, for the camera's free top.

### 5.6 Orientation

Landscape only. The portrait picture is `RotateDevice`: on phones, phone CSS draws its tablet as a phone (narrower, taller body, a notch block). The battle pause and `inert` behaviour are unchanged.

## 6. Layout

### 6.1 Phone tokens (`:root[data-device='phone']` in `theme.css`)

At 375 px tall most of today's `vh` clamps already sit at their minimums. The phone block sets the following explicitly; Task 6 records the final values.

| Token | Today at 667×375 | Phone |
|---|---|---|
| `--hud-h` | 48 | 44 |
| `--btn-h` | 56 | 52 |
| `--btn-big-h` | 76 | 64 |
| `--panel-pad` | 16 | 12 |
| `--fs-big` | 28 | 26 |
| `--fs-huge` | 48.75 | 40 |
| gutters | 12 / 10 / 10 | §5.5 |

### 6.2 Battle HUD

667×375 (iPhone SE, no notch) and 932×430 (Pro Max, insets t0/r59/b21/l59 (top/right/bottom/left)):

```text
┌───────────────────────────────────────────────────────────────┐
│ [☀ 150][🌱▮▮▮▮▮▮]      [⏱ 1:42]       [▮▮▮▮▮▮🧟][2X][❚❚]        │  top strip, 44 tall
│                                                                │
│ [HERO]         ╱‾‾‾‾‾‾‾‾‾‾‾‾‾ lawn ‾‾‾‾‾‾‾‾‾‾‾‾‾╲               │
│ [SP1 ]       ╱                                    ╲             │  powers column on the
│ [SP2 ]     ╱______________________________________╲            │  player's own edge
│        [🃏][🃏][🃏][🃏][🃏][🃏][🃏][🃏][⛏]                     │  one row, square cards
└───────────────────────────────────────────────────────────────┘
```

- **Top strip** (one row, `--hud-h` 44): energy at the left, then that side's base bar (chip 32, bar ≥ 96 px), the clock centred, the other base bar, then 2X and pause at the right. The `battle__bases` row is folded into the strip by phone CSS; markup changes only if CSS cannot do it.
- **Boss bar and wave bar** sit directly under the strip, ≤ 20 px tall. The camera's free top includes them when present. *As built (Task 11):* one row, 14 px boxes plus their ink line; one bar is centred, a boss level's two sit side by side; Free Play's flag counter takes the row (its hourglass or clock stays in the strip's middle); the row keeps 104 px in from each gutter, clear of the powers column and of 2X and Pause.
- **Card tray:** one row at the bottom, always. Cards are square: the art plus a price badge; `.card__name` is hidden; the hotkey label is hidden (no keyboard). The shovel is a square at the end. `trayLayout` gains a phone mode, `phoneTrayLayout(count, view)`, with the existing function untouched:
  - card = the largest that fits across `width − 2·gutterX`, up to 64, never under 52;
  - the gap is 4, the tray padding 8 + bevel;
  - two rows are never used on phones.
- **Belt levels** (conveyor) use the same row.
- **Hero and spells:** a column on the player's own screen edge (plants left, zombies right), vertically centred between the strip and the tray. The hero is 64 square; each spell is 48 square, with 8 between. Aiming and dragging work as today.
- **Pause, result, level banners, the boss intro card, lessons and pans** stay centred layers and fit within 375 height (Task 9 and the menu tasks).

### 6.3 Camera framing

`CameraRig` gains a phone lawn shot, `framePhoneLawn(aspect, free)`. `free` is `{ top, bottom, left, right }` in screen shares, measured from the phone HUD: the strip's bottom plus any boss or wave bar, the tray's top, and the powers column. `Stage` or `Renderer` calls it instead of `frameLawn` only when `isPhoneDevice()`. `frameLawn` and `LAWN` are untouched, as is every iPad and desktop shot. The punch-in, shake, intro, victory orbit and focus all layer on top as today.

The phone shot may differ from the iPad's in three ways, all of which keep the toy-diorama look:
- pitch 55–65° (iPad 52°);
- FOV 24–30°;
- frame box cropped to x [−0.6, 10.6], so the bases are partly off screen while the lawn never is.

The implementer chooses the combination that maximises the smallest tile and records it.

*Amended in Task 9 (ruling):* with the phone HUD as built (strip 55, bar 87–102, powers column 82 px on one side) no pitch or FOV in these bounds reaches the minimums below while the frame box keeps the iPad's 2.4 of height and its z lips (best: about 0.77 of them). The phone frame box is therefore the lawn itself in depth and nearly flat: x [−0.6, 10.6], y [0, 0.8], z [0, 5]. A short unit on the back lane stays below the strip; a tall one reaches up behind it. Chosen: pitch 59°, FOV 29° (`PHONE_PITCH_DEG`, `PHONE_FOV_DEG`, `PHONE_LAWN_BOX` in `CameraRig.ts`), which meet every minimum with about 4% to spare for hands of 8–10, both sides, with no bar or one 20 px bar under the strip. Cost if wrong: back-lane heads under the strip on a phone; y up to 1.0 still meets them (by about 1%); 1.2 does not.

*Accepted shortfall (Task 9 fix round 1, controller ruling):* two HUDs the game builds miss the minimums above with this camera, and are accepted for now (about 92–97% of them, pinned in `tests/render/phoneFraming.test.ts` at the measured sizes as named floors):
- plant boss levels (p1-8 … p5-8): the wave bar and the boss bar stacked, 40 px. At 667×375: back 35.0×28.8, front 38.8×35.6. At 932×430: back 42.7×35.0, front 47.8×43.9.
- conveyor levels (p/z 1-5, p2-3 … z5-5): the belt and its wave bar. At 667×375: back 36.4×29.5, front 40.6×36.8. At 932×430: back 44.2×35.6, front 49.6×45.1.

Task 11 revisits this: merge the wave and boss bars into one bar on phones, re-measure, and re-tune the box height (and the pitch, 57° measured best for the worst cases) so these levels meet the minimums.

*Amended in Task 11 (as built):* on phones a boss level's wave bar and boss bar sit side by side in one 20 px row under the strip (wave bar the left half, boss bar the right), so the camera counts 20 px, not 40, and plant boss levels now meet the full minimums above (unit-tested for hands 5–10, both sides, both phones; the 40 px stack is kept in `phoneFraming.test.ts` as a floor only). The camera (59°, 29°, box y [0, 0.8]) was not re-tuned: it was tuned for exactly this one-bar HUD. Conveyor levels: the belt is the reason, not the bars. Task 11 fix round 1 made the phone belt 4 px shorter (14 px rubber, `BELT_EXTRA` 10), which lifts them to back 37.1×30.1 / front 41.4×37.7 at 667×375 and back 44.8×36.2 / front 50.4×46.0 at 932×430: the back lane now meets the minimums, the front lane misses by under 2% (an accepted shortfall, Michal's option (c), floors pinned in `phoneFraming.test.ts`). A lesson's close-up (`CameraRig.focus`, the twist pan) on a phone keeps out from under the phone HUD with the lawn shot's free shares.

Measured while planning (`CameraRig` maths, phone HUD of 56 px top and 94 px bottom):

| Screen | Today's framing | Phone framing (pitch 62, crop) |
|---|---|---|
| 667×375 | back tile 34×26, front 40×33 | back ≈ 38×32, front ≈ 43×39 |
| 932×430, insets | n/a | back ≈ 46×39, front ≈ 53×49 |
| iPad 1024×704 (unchanged) | back 55×41, front 63×51 | unchanged |

Minimum acceptance, unit-tested:
- 667×375: back ≥ 36×30, front ≥ 42×38;
- 932×430: back ≥ 44×36, front ≥ 50×46;
- the whole lawn inside the free rectangle;
- `pickTile` agrees with the drawn tile at all four corners of every tile.

`lawnFrontY` gets a phone twin, so the tray-fit logic and the camera agree.

### 6.4 Tap targets: what is 64, what gives way

| Target | Phone size | Rule |
|---|---|---|
| Cards, hands ≤ 8 at 667; ≤ 9 plant / ≤ 10 zombie cards at 844; ≤ 10 at 932 | 64 | kid rule |
| Cards, hands 9–10 at 667; 10 plant cards at 844 (≈ 62) | 52–64 | gives way, ≥ 44 pt floor |
| Hero | 64 | kid rule |
| Spells | 48 | floor + margin (as on iPad, where spells are `SPELL_MIN` 44) |
| Shovel | = card | |
| Pause, 2X, Back, settings | 48–52 | floor + margin |
| Primary menu buttons (PLAY, ▶ next, home, level PLAY, rematch, install ▶) | ≥ 64 | kid rule |
| PIN keys | ≥ 56 (3×4 grid in 375 height) | gives way, ≥ floor |
| Player picture tiles, map stones, Marketplace and Almanac tiles | ≥ 64 | kid rule |
| Lawn tiles | §6.3 numbers | gives way (Ruling 10): a surface with a preview mark, not a button |

No interactive element anywhere on a phone is under 44 px on its short side. The fit audit (§12.1) enforces it.

### 6.5 Screens

Each group gets phone overrides only (Ruling 8). The common moves:
- big portrait squares (`clamp(180px…)`) scale by `vh` with lower minimums;
- two-column panels go side by side in landscape instead of stacking;
- panels lose padding;
- the `vh`-capped panels use their layer's height.

Every screen has to fit at 667×375, and at 932×430 with notch insets, with no scroll and nothing outside the gutters:
- Title, Home, Play menu, Side pick, Free Play, Settings;
- Players grid, PIN pad, Create player, Grown-ups, Leaderboard;
- Map, Level card, Marketplace, Almanac, Endings;
- Pause, Result, boss intro, lessons and pans;
- the Versus screens (who-is-here, invite card, getting ready, waiting, remote pause, result, notices);
- the rotate picture and the install guide.

## 7. Performance, battery and heat

- **Low by default on phones** (Ruling 11). `loadSettings(storage, defaults)` takes the defaults as a parameter. `App` and `game.tsx` pass `PHONE_DEFAULT_SETTINGS` (quality `low`) on phones and `DEFAULT_SETTINGS` everywhere else, with the existing tests unchanged.
- **Resolution scaling:** `RenderScale` gets an optional constructor floor (`minTenths`, default 6). On phones the Renderer passes 5. Every threshold stays the same.
- **Pixel ratio:** capped at 2, as today (a DPR-3 iPhone draws at 2).
- **30 fps floor:** p95 frame interval ≤ 33.3 ms in the phone proxy (Ruling 19) and on the real phone (`?fps`, hands-on gate).
- **Battery and heat:**
  - hidden pages already pause;
  - Low disables ambient occlusion and halves the shadow map;
  - there is no frame cap (Ruling 12);
  - the hands-on gate runs a 10-minute battle and records whether the phone is warm or hot. The lever if hot: render the menu backgrounds (title demo, map, Almanac turntable) at 30 fps, with the render-scale sampling paused while throttled.

## 8. Sound

The existing unlock on the first `pointerup`/`touchend`/`click` stays as it is. The install guide and the rotate picture are tappable surfaces, so the first tap anywhere unlocks audio. The silent switch is respected (Ruling 13).

## 9. What replaces the phone notice

Nothing: phones get the game. The notice component, its CSS and its unit test are deleted (Ruling 15). The phone CSS file `src/ui/phone.css` is emptied of the notice rules and deleted; phone rules live per stylesheet (Ruling 8). `e2e/phone.spec.ts` keeps its "small window on a big screen gets the game" and "base stylesheet loads first" tests, and its notice tests become:
- a phone gets `data-device="phone"`, a canvas and the Title;
- a desktop window of phone size does not get the class.

## 10. Sim, balance and replay untouched

No file under `src/sim`, `src/ai`, `src/data`, `src/net` or `src/adventure` changes. The proof task checks it with `git diff --stat 1c83ae4 -- src/sim src/ai src/data src/net src/adventure`, which must be empty. The following stay green and untouched:
- `tests/sim/hash.test.ts` (golden `3452586360`);
- `tests/sim/determinism.test.ts`;
- `tests/sim/noTwistReplay.test.ts`;
- `npm run test:balance`.

The camera, HUD and quality never feed the sim.

## 11. iPad and desktop stay pixel-identical

Four guards:
1. **Scoping:** every phone CSS rule is under `:root[data-device='phone']` (unit test). The non-phone CSS hash is frozen at `1c83ae4` (unit test).
2. **JS:** every phone branch is behind `isPhoneDevice()`. Review checks that no shared default, constant or signature changes behaviour without the attribute; optional parameters default to today's values.
3. **Shots:** the deterministic iPad and desktop shot set differs by 0 px from the Task 0 baseline (`tools/shotdiff.mjs`). The rest are looked at side by side.
4. **e2e:** the full `ipad` and `desktop` projects stay green and unchanged.

## 12. Proof plan

### 12.1 Automated

- **Unit (Vitest):**
  - device class;
  - full-screen controller (spies, rejections, no repeats, standalone skip);
  - install-guide visibility matrix;
  - manifest, icons and `index.html` tags;
  - phone tray layout at 667×375, 844×390 and 932×430 for 1–10 cards;
  - phone framing (tile minimums, lawn inside the free rectangle, `pickTile` agreement);
  - render-scale floor; phone default settings;
  - CSS scoping and the frozen hash;
  - PNG encode and decode round trip.
- **e2e phone projects** (`phone-webkit`, `phone-chromium`):
  - `e2e/phone/fullscreen.spec.ts`: the box checks and scroll checks of §2 at each size, on Title, Home, Map, battle, Pause and Result; edge-strip sampling on Title and Home; an address-bar shrink of 56 px and back; rotation; the Chromium first-tap full-screen spy and real `document.fullscreenElement`, then exit and re-request; the WebKit install guide with `navigator.standalone` false or true (init script), with element full screen removed to mimic iPhone;
  - `e2e/phone/fit.spec.ts`: walks every screen of §6.5 with the fit audit at 667×375 and 932×430 (simulated insets);
  - `e2e/phone/play.spec.ts`: the whole game by taps on a phone. Players → PIN → Home → Adventure p1-1 played to a result by taps and drags → Map → Marketplace buy → Almanac → Free Play start → Quick Battle zombies side → Pause → Home. No console errors, one WebGL context;
  - `e2e/phone/versus.spec.ts`: a two-device match, phone page against iPad page on the fake RTDB, to a result;
  - `e2e/touch.spec.ts` on both phone projects.
- **Fit audit** (`e2e/phone/fit.ts`), on every visible `button`, `[role=button]`, `.card`, `[data-hit]`:
  - the box is inside the viewport and inside the gutters;
  - the short side is ≥ 44;
  - listed primary selectors are ≥ 64;
  - `scrollWidth`/`scrollHeight` ≤ the viewport;
  - no text is clipped by `overflow: hidden`, where checkable.
- **Shots:** `tools/shots.mjs` phone scenarios, with a phone context (screen, touch, isMobile, no fine pointer) and simulated insets, at 667×375 and 932×430: every screen of §6.5, a plants battle and a zombies battle with full hands, a boss fight, a belt level, a Free Play wave, a lesson pan. Every shot is looked at.
- **Perf:** `node tools/perf.mjs --phone` (Ruling 19).
- **Identity:** §11.

### 12.2 Gate: the full proof

Run on the final HEAD:
- `npx tsc --noEmit`;
- `npx vitest run` twice;
- `npm run test:balance`;
- full e2e: `ipad`, `desktop`, `phone-webkit`, `phone-chromium`;
- the shots looked at;
- perf on the phone proxy, plus the iPad and desktop budgets unchanged;
- shot identity.

### 12.3 Gate: hands-on on real phones (Michal's go-ahead; not run by an agent alone)

Michal says go. Then: `npm run build:live`, `npm run check:live`, `firebase hosting:channel:deploy mobile-proof --expires 7d`. Michal opens the channel URL on a real iPhone and a real Android phone and goes through the checklist:

1. **iPhone, Safari tab:** the guide shows; follow its pictures to Add to Home Screen; launch from the icon. No bars, no strips round the notch or home indicator, nothing tappable under the notch. Screenshot.
2. **iPhone, installed:**
   - log in with the PIN, progress is there;
   - play p1-1 and a zombie level by finger;
   - sound after the first tap;
   - rotate to portrait and back;
   - `?fps` readout during a busy battle ≥ 30;
   - 10 minutes, warm or hot.
3. **Android Chrome tab:** the first tap goes full screen and locks landscape; leave and come back, and the next tap returns to full screen. Install from the Chrome menu; launch; full screen from the start. Screenshot.
4. **Versus:** a match between the phone and the boys' iPad.
5. **Toby test, optional:** from the icon into a battle on his own.

Findings go to the ledger, and fixes go through the normal task loop. The PR opens after this gate passes, and merging waits for Michal.

## 13. Risks

1. **Playwright's `mac14` WebKit is a frozen older build.** If it fails to launch or gives no WebGL2, `phone-webkit` is marked blocked in the ledger, `phone-chromium` and the hands-on gate carry iOS, and that is reported.
2. **`env(safe-area-inset-*)` cannot be emulated.** The `--safe-*` indirection is what makes notch placement testable. A real notch is checked only by hand.
3. **Lawn tiles under 44 on the smallest phone** (Ruling 10). The hands-on gate watches for misplacements.
4. **Edits to shared files** (`theme.css`, `hud.css`, `App.tsx`, `CameraRig.ts`, `trayLayout.ts`) risk an iPad change. The frozen-CSS hash, the `isPhoneDevice()` review focus and the shot diff guard against it.
5. **The preview channel and the real cloud** (Ruling 20). If the database refuses the preview origin, layout rounds use `?cloud=fake`, and the Versus and login checks wait for the release PR's preview.
6. **8 GB machine:** the e2e runs are long. Phone projects run only `e2e/phone/**` and `touch.spec`, and browser tasks are serialized (plan).
