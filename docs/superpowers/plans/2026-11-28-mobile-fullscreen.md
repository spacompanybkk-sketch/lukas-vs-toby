# Phone version (full screen) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The whole game on phones, in landscape, filling the screen edge to edge.
- An iPhone gets there as a Home Screen web app, with a picture-only install guide shown in the browser tab.
- An Android phone gets there through `requestFullscreen` and an orientation lock on the first tap.
- Phones get their own HUD, tray and camera framing.
- iPad and desktop stay pixel-identical, and the sim stays untouched.

**Architecture:**
- `<html data-device="phone">` is set once at boot by the existing `isPhone()`. Every phone difference hangs off it:
  - CSS blocks under `:root[data-device='phone']`, at the end of each stylesheet;
  - JS branches through `isPhoneDevice()`.
- Shared functions keep their current behaviour when called as today. Phone variants are new functions or optional parameters with today's defaults:
  - `phoneTrayLayout`;
  - `CameraRig.framePhoneLawn`;
  - `RenderScale` `minTenths`;
  - `loadSettings` defaults.
- The repo adds a manifest, PNG icons written by a script, a full-screen controller and an install-guide layer. There is no service worker.

**Tech Stack:** Vite 8, TypeScript strict, Three.js 0.187, Preact + signals, Vitest 5, Playwright 1.64 (Chromium, plus WebKit `mac14` build), tsx.

**Spec:** `docs/superpowers/specs/2026-11-28-mobile-fullscreen-design.md`. Every implementer reads the sections named in their task, plus §3 (rulings) and §11 (identity), before starting. Authority: `docs/superpowers/specs/2026-11-11-3d-rebuild-design.md` §14, §15, §18.1, §19. Precedent for format and gates: `docs/superpowers/plans/2026-11-26-worlds5.md`.

## Global Constraints

- **Players:** 8 and almost 5; the younger cannot read. Every new screen works from pictures and sound. A word is never the only cue. Minecraft look: hard edges, pixel bevels, ink outlines, no radius, no blur, no gradient.
- **Tap targets on a phone:**
  - kid rule 64 px for cards in hands ≤ 8 at 667 wide, the hero, primary buttons and tiles in menus;
  - floor 44 px for every interactive element;
  - what gives way is spec §6.4 exactly.
- **iPad and desktop pixel-identical.**
  - No CSS change outside `:root[data-device='phone']` blocks.
  - No JS behaviour change when `data-device` is absent.
  - The full `ipad` and `desktop` e2e projects stay green with no spec edited, except `e2e/phone.spec.ts` per Ruling 15.
- **The sim does not change.**
  - `git diff 1c83ae4 -- src/sim src/ai src/data src/net src/adventure` stays empty.
  - Golden hash `3452586360`, `tests/sim/determinism.test.ts`, `tests/sim/noTwistReplay.test.ts` and `npm run test:balance` stay green and untouched.
- **Never loosen a test.** An existing assertion that fails is a bug to fix, not a number to move. The only deleted tests are the phone notice's (Ruling 15), and each is replaced by an assertion of the new behaviour.
- **Every phone CSS block** starts with the selector prefix `:root[data-device='phone']` and sits at the end of the stylesheet it overrides (Ruling 8). Tokens go at the end of `src/ui/theme.css`.
- **No service worker.** No `100vh` in new phone rules. No new npm dependency.
- **Network and deploys:**
  - no request to Firebase from tests or tools; every e2e and tool URL carries `cloud=fake`;
  - no deploys and no preview channels by agents. Gate G1 needs Michal's word;
  - no database rules change.
- **Browser work** (e2e, shots, perf, `playwright install`):
  - only in a task marked **[BROWSER]**, one at a time on the machine (another agent may be running browser proof: take `/tmp/lvt-browser.lock`, wait while it is held);
  - lid open (`ioreg -r -k AppleClamshellState -d 4` says `No`) and charger in (`pmset -g batt`), under `caffeinate -di`;
  - batches under 5 minutes, each resumable from the ledger;
  - never while a balance run is going;
  - look at every screenshot taken.
- **Non-browser tasks** may run `npx tsc --noEmit` and targeted `npx vitest run <file>`, and must not start a browser.
- **Subagents:** implementers on Opus, reviewers on Opus or Sonnet, the whole-branch review on Opus.
- **Commits** end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. No formatters, no `git stash`, no `pkill`. Work only in `/Users/michaglio/Projects/worktrees/lukas-vs-toby-mobile` on branch `mobile`.
- **Ledger:** `.superpowers/sdd/2026-11-28-mobile/progress.md` (git-ignored). The controller updates it after every task and every browser batch, and resumes from it after any context loss.

## Rulings made while planning

The 20 rulings in spec §3 apply. These are the extra ones for execution:

1. **Order.** Tasks run one at a time in one worktree in this order: 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, then gate G1, then the whole-branch review, then the PR. Browser tasks (0, 2, 10–17) never overlap each other or another agent's browser job. Non-browser tasks 1, 3–9 may be reordered among themselves only where Files do not overlap.
2. **Identity baseline before any code.** Task 0 takes the baseline at `1c83ae4` on this worktree. If code lands before Task 0 is done, the baseline is invalid: check out `1c83ae4` into a throwaway `git worktree add` under the scratchpad (never another existing worktree), take it there, then remove it. Cost if wrong: the identity proof is lost.
3. **Phone e2e specs live in `e2e/phone/`.** The phone projects' `testMatch` is `/(phone\/.*|touch)\.spec\.ts$/`. The `ipad` and `desktop` projects get `testIgnore: /phone\//`, so their file set is unchanged. Cost if wrong: none to existing projects.
4. **Existing `e2e/touch.spec.ts` on phone projects:** if an assertion fails because of a phone-layout bug, fix the layout. If it fails only because the spec reads an iPad-only position (a hard-coded coordinate), add a phone-aware helper that finds the same element by selector. The assertion itself never changes. Each case is recorded in the ledger.
5. **A fit-audit failure in a screen not yet in the current task's group** is recorded in the ledger for its group task, not fixed out of order.

## Review Focus

1. **Identity:**
   - no CSS outside `:root[data-device='phone']` blocks (`tests/ui/phoneScope.test.ts` and the frozen hash);
   - no JS default, constant or signature behaving differently without the attribute;
   - deterministic shots differ by 0 px (Tasks 0 and 17).
2. **Full screen:**
   - `requestFullscreen` only inside a user gesture, never repeated while pending or already in full screen, skipped in standalone or fullscreen display mode, rejections swallowed;
   - the orientation lock only after full screen resolves;
   - the boxes and the no-scroll checks hold at every size, after an address-bar resize, after rotation and after entering or leaving full screen (Tasks 4, 10).
3. **Install guide:**
   - only in an iPhone browser tab, never in standalone, on Android, on an iPad or on desktop;
   - ▶ always continues, and nothing traps the child;
   - pictures only (Tasks 5, 10).
4. **Kid rules on phones:** the tap table of spec §6.4 holds on every screen (fit audit, Tasks 10–14), and the lawn tile minimums hold (Task 9).
5. **Resize robustness:** the tray, the powers column and the camera re-fit together on every viewport change, and listeners are removed on unmount (Tasks 8, 9).
6. **Sim untouched:** the diff check, golden hash, replay and balance (Task 17).

---

### Task 0: Ledger, WebKit and the identity baseline [BROWSER]

**Files:**
- Create: `.superpowers/sdd/2026-11-28-mobile/progress.md` (git-ignored).
- Output: `artifacts/mobile-baseline/run-a/`, `artifacts/mobile-baseline/run-b/` (git-ignored).

- [ ] **Step 1:** Write the ledger with these sections:
  - task table: id, status, commit, reviewer verdict;
  - browser batch log;
  - findings;
  - the spec's rulings by number.
- [ ] **Step 2:** Machine checks (lid, charger, `/tmp/lvt-browser.lock` free). Then `npx playwright install webkit`, which downloads the `mac14` special build. Record its success or failure (spec Risk 1).
- [ ] **Step 3:** Confirm no code has changed since `1c83ae4`: `git diff --stat 1c83ae4 -- . ':!docs'` is empty and the tree is clean (Ruling 2). The spec and plan commits touch only `docs/`. Run the full shot set in batches of under 5 minutes with `node tools/shots.mjs <names…>`, by scenario name, in the order `SCENARIOS` lists. After each batch, copy `artifacts/shots/*.png` into `artifacts/mobile-baseline/run-a/` and log the batch in the ledger. Then run every batch again into `run-b/`. Also run `node tools/shots.mjs versus` once per run.
- [ ] **Step 4:** Byte-compare the two runs with `cmp`. List the shots identical in both as the **deterministic identity set** (`artifacts/mobile-baseline/deterministic.txt`) and the rest as **look-only**. Look at a sample of the look-only shots to confirm each varies only in animation.
- [ ] **Step 5:** Nothing to commit. Ledger updated.

**Acceptance:** both runs complete; the deterministic list exists and is non-empty; the WebKit install outcome is recorded.

### Task 1: PNG helper and the shot diff

**Files:**
- Create: `tools/png.mjs`, `tools/shotdiff.mjs`, `tests/tools/png.test.ts`.

**Interfaces:**
- Produces:
  - `encodePng(width, height, rgba: Uint8Array): Buffer`: RGBA8, non-interlaced, `node:zlib` deflate, CRCs computed;
  - `decodePng(buf): { width, height, rgba }`: 8-bit RGB or RGBA, non-interlaced, all five filter types, which covers Playwright and Chromium screenshots;
  - `node tools/shotdiff.mjs <dirA> <dirB> [--list deterministic.txt]`: prints per file `same`, `N px differ (bbox)` or `missing`, and exits 1 if any listed file differs or is missing.

- [ ] **Step 1: Write the failing tests:**
  - an encode → decode round trip of a 7×5 image with every filter-relevant pattern (random bytes) gives identical RGBA;
  - decoding a hand-built PNG that uses filters 1–4 matches the expected pixels;
  - a corrupt CRC throws;
  - the shotdiff core function (export `diffImages(a, b)`) counts differing pixels and their bounding box.
- [ ] **Step 2:** `npx vitest run tests/tools/png.test.ts` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Tests PASS; `npx tsc --noEmit`.
- [ ] **Step 5:** Commit `feat(mobile): PNG helper and shot diff for the identity proof`.

### Task 2: Device class replaces the phone notice [BROWSER: one spec file, desktop project]

**Files:**
- Create: `src/app/device.ts`, `tests/app/device.test.ts`.
- Modify: `src/main.tsx`, `e2e/phone.spec.ts`.
- Delete: `src/ui/PhoneNotice.tsx`, `src/ui/phone.css`, `tests/ui/PhoneNotice.test.tsx`.

**Interfaces:**
- Produces:
  - `applyDeviceClass(facts: DeviceFacts, doc: Document): boolean`, which sets `doc.documentElement.dataset.device = 'phone'` when `isPhone(facts)` and returns whether it did;
  - `isPhoneDevice(doc = document): boolean`.
- `src/app/phone.ts` is unchanged (`isPhone`, `readDeviceFacts`, `PHONE_SCREEN_MAX`).

- [ ] **Step 1: Write the failing tests** in `tests/app/device.test.ts`:
  - phone facts set the attribute;
  - iPad facts (1024×768 touch, no fine pointer), desktop facts and a touch laptop with a fine pointer do not;
  - `isPhoneDevice` reads it.
- [ ] **Step 2:** `npx vitest run tests/app/device.test.ts tests/app/phone.test.ts` → FAIL (the module is missing).
- [ ] **Step 3:** Implement. `main.tsx` calls `applyDeviceClass(readDeviceFacts(), document)` before `loadChunk`, and always loads `./app/startGame`. Keep the `theme.css` import and its comment. Delete the notice files. Rewrite the three notice tests in `e2e/phone.spec.ts` as one parameterised test at 390×844, 320×568 and 667×375 (Ruling 15):
  - `<html data-device="phone">`;
  - a canvas exists;
  - `__lvt.ready` resolves with `?debug&cloud=fake`;
  - no page errors.

  Replace the `?debug` test with "a desktop window of phone size (screen 1440×900) has no `data-device`". Keep "a small window on a big screen still gets the game" and "the base stylesheet loads with the page" word for word.
- [ ] **Step 4:** Tests PASS; `npx tsc --noEmit`; `npx vitest run` (full). [BROWSER, lock held] `npx playwright test e2e/phone.spec.ts --project=desktop` → PASS.
- [ ] **Step 5:** Commit `feat(mobile): phones get the game with data-device=phone; the notice goes`.

### Task 3: Manifest, icons and page tags

**Files:**
- Create: `tools/app-icons.mjs`, `public/manifest.webmanifest`, `public/icons/icon-192.png`, `public/icons/icon-512.png`, `public/icons/icon-maskable-512.png`, `public/icons/apple-touch-icon.png` (180), `tests/app/manifest.test.ts`.
- Modify: `index.html`, `firebase.json`.

**Interfaces:**
- Produces:
  - the manifest exactly as spec Ruling 5;
  - `index.html` adds `<link rel="manifest">`, `<link rel="apple-touch-icon">` and replaces `<link rel="icon" href="data:,">` with the 192 PNG, keeping every existing meta;
  - `firebase.json` headers: `/manifest.webmanifest` `Cache-Control: no-cache`, `/icons/**` `public, max-age=86400`;
  - `tools/app-icons.mjs` draws a 16×16 pixel grid (a Peashooter head and a zombie head split corner to corner on sky, ink outline, as `tools/icons.mjs` adds outlines). It scales the grid by whole pixels to each size. The maskable icon keeps the art inside the central 80 % safe zone on a sky field. It writes with `encodePng`.

- [ ] **Step 1: Write the failing tests:**
  - the manifest parses with `name`, `short_name`, `start_url` "/", `scope` "/", `display` "fullscreen", `display_override` ["fullscreen", "standalone"], `orientation` "landscape", colours `#5ec8ff`, and icons 192/512/maskable with matching `sizes` and `purpose`;
  - every icon file decodes (`decodePng`) at its stated size, with no transparent pixel in the maskable or apple-touch icon (iOS draws transparency as black);
  - `index.html` has the manifest and apple-touch-icon links plus `viewport-fit=cover`, `apple-mobile-web-app-capable`, `black-translucent` and `user-scalable=no`;
  - `firebase.json` has the two headers and the `/assets/**` immutable header unchanged.
- [ ] **Step 2:** `npx vitest run tests/app/manifest.test.ts` → FAIL.
- [ ] **Step 3:** Implement. Run `node tools/app-icons.mjs` and commit the PNGs.
- [ ] **Step 4:** Tests PASS; `npx tsc --noEmit`; `VITE_CLOUD=fake npm run build` puts the manifest and icons in `dist/` (check with `ls dist/icons dist/manifest.webmanifest`).
- [ ] **Step 5:** Commit `feat(mobile): web app manifest, pixel icons and page tags`.

### Task 4: The full-screen controller

**Files:**
- Create: `src/app/fullscreen.ts`, `tests/app/fullscreen.test.ts`.
- Modify: `src/ui/App.tsx` (the activation listener calls the controller on phones only), `src/ui/hud/trayLayout.ts` (`useViewport` adds `fullscreenchange`, plus `visualViewport` `scroll` on phones only).

**Interfaces:**
- Produces:
  - `phoneFullscreen(env: FullscreenEnv): { onGesture(): void }`, where `FullscreenEnv = { doc: Document; orientation?: { lock?(o: string): Promise<void> }; displayMode(): 'browser' | 'standalone' | 'fullscreen' }`;
  - `displayMode()` reads `matchMedia('(display-mode: …)')` and `navigator.standalone`.

- [ ] **Step 1: Write the failing tests** (fake doc and element):
  - the first gesture calls `requestFullscreen({ navigationUI: 'hide' })` on `documentElement` once, then `lock('landscape')` after it resolves;
  - three gestures from one tap while pending give one call;
  - in full screen, no call;
  - after `fullscreenElement` goes null, the next gesture calls again;
  - a rejected request and a rejected or missing lock are swallowed, with no unhandled rejection;
  - no `requestFullscreen` (iPhone) or `fullscreenEnabled` false gives no call;
  - standalone or fullscreen display mode gives no call;
  - without `data-device` the App never builds the controller.

  In `tests/ui/viewport.test.tsx`, add: on a phone document `fullscreenchange` and `visualViewport` `scroll` re-measure; on a non-phone document the listener set is exactly today's (counted with the existing `FakeVisualViewport`).
- [ ] **Step 2:** `npx vitest run tests/app/fullscreen.test.ts tests/ui/viewport.test.tsx tests/ui/App.test.tsx` → FAIL.
- [ ] **Step 3:** Implement. The controller sits in `useTouchHousekeeping`'s gesture handler, beside `onGesture`, built only when `isPhoneDevice()`.
- [ ] **Step 4:** Tests PASS; `npx tsc --noEmit`; full `npx vitest run`.
- [ ] **Step 5:** Commit `feat(mobile): Android full screen and landscape lock on the first tap`.

### Task 5: The install guide (iPhone browser tab)

**Files:**
- Create: `src/ui/InstallGuide.tsx`, `src/ui/installGuide.css`, `src/ui/installPictures.ts` (pixel grids), `tests/ui/InstallGuide.test.tsx`.
- Modify: `src/ui/App.tsx` (shown before the Title while unanswered).

**Interfaces:**
- Produces:
  - `needsInstallGuide(env: { phone: boolean; ua: string; platform: string; standalone: boolean | undefined; displayMode: 'browser' | 'standalone' | 'fullscreen' }): boolean`;
  - `<InstallGuide onPlay={() => void} />`, rendered as `data-screen="install"`, layer over sky, three pictures per spec §5.3, ▶ `data-action="play-here"` ≥ 64 px `pal-leaf`.

- [ ] **Step 1: Write the failing tests:**
  - the visibility matrix: an iPhone Safari tab and an iPhone Chrome tab (`CriOS`) show it; iPhone standalone (`navigator.standalone` true), iPhone `display-mode: fullscreen`, Android Chrome, an iPad (iPadOS desktop UA, touch, `isPhone` false), desktop and a non-phone device class do not;
  - the guide has three pictures and the ▶, and no text node a child must read (every visible text node is inside an `aria-hidden` number badge, or there are none);
  - ▶ calls `onPlay` and plays the button sound;
  - App shows the Title after ▶;
  - App on a non-phone never renders the guide.
- [ ] **Step 2:** `npx vitest run tests/ui/InstallGuide.test.tsx tests/ui/App.test.tsx` → FAIL.
- [ ] **Step 3:** Implement. Pixel grids as `PixelIcon` or the notice's `Pixels` pattern, crisp edges, Minecraft look. All CSS under `:root[data-device='phone']`.
- [ ] **Step 4:** Tests PASS; `npx tsc --noEmit`.
- [ ] **Step 5:** Commit `feat(mobile): picture-only add-to-Home-Screen guide for iPhone tabs`.

### Task 6: Phone tokens, safe areas, the rotate picture and the CSS guard

**Files:**
- Create: `tests/ui/phoneScope.test.ts`.
- Modify: `src/ui/theme.css` (a phone token block at the end), `src/ui/App.tsx` (no markup change unless the phone shape needs one extra span; CSS preferred), the stylesheet holding `.rotate` rules.

**Interfaces:**
- Produces:
  - phone tokens per spec §6.1;
  - `--safe-t/-r/-b/-l` and the phone gutters per spec §5.5;
  - the rotate picture drawn as a phone;
  - the guard test.

- [ ] **Step 1: Write the failing guard test** `tests/ui/phoneScope.test.ts`:
  - for every `.css` under `src/`, every rule whose selector mentions `data-device` starts with `:root[data-device='phone']`, and no `@media` block contains one;
  - with every `:root[data-device='phone']` rule removed (a small brace-matching parser in the test), the concatenation of all stylesheets, in sorted path order, hashes (`node:crypto` sha256) to the constant recorded from `1c83ae4`. To record it, first run the same function on the base tree, before any CSS edit. Task 5's `installGuide.css` is phone-only and contributes nothing after stripping;
  - a phone token rule exists for `--hud-h`, `--btn-h`, `--btn-big-h`, `--gutter-x`, `--gutter-top` and `--gutter-bottom`.
- [ ] **Step 2:** Record the hash at the current tree (no non-phone CSS has changed: Tasks 2 and 5 only deleted the notice CSS and added phone-only CSS). If `src/ui/phone.css`'s deletion changes the hash, record the hash after that deletion and say so in the ledger: it is the notice's own CSS, never loaded on iPad or desktop. Then add the token assertions → FAIL.
- [ ] **Step 3:** Implement the tokens, safe areas and rotate-phone CSS.
- [ ] **Step 4:** `npx vitest run tests/ui/phoneScope.test.ts` PASS; `npx tsc --noEmit`.
- [ ] **Step 5:** Commit `feat(mobile): phone tokens, safe-area gutters and the turn-your-phone picture`.

### Task 7: Phone quality defaults and the render-scale floor

**Files:**
- Modify: `src/app/settings.ts`, `src/ui/App.tsx`, `src/app/game.tsx`, `src/render/RenderScale.ts`, `src/render/Renderer.ts`, `src/app/Stage.ts` (only to pass the phone flag).
- Tests: `tests/app/settings.test.ts`, `tests/render/RenderScale.test.ts`, `tests/render/Renderer.test.ts`.

**Interfaces:**
- Produces:
  - `PHONE_DEFAULT_SETTINGS` (quality `'low'`, the rest as `DEFAULT_SETTINGS`);
  - `loadSettings(storage?, defaults = DEFAULT_SETTINGS)`;
  - `new RenderScale({ minTenths?: number })` (default 6);
  - Renderer option `phone?: boolean`, which passes `minTenths: 5`.

- [ ] **Step 1: Write the failing tests:**
  - nothing saved plus phone defaults gives `low`; a saved `high` on a phone stays `high`; malformed input falls back to the given defaults field by field;
  - `RenderScale` with `minTenths: 5` goes down to 0.5 under sustained 25 ms frames, and with no options still stops at 0.6;
  - every existing `RenderScale` case is unchanged;
  - a Renderer without `phone` builds its scaler exactly as today.
- [ ] **Step 2:** `npx vitest run tests/app/settings.test.ts tests/render/RenderScale.test.ts tests/render/Renderer.test.ts` → FAIL.
- [ ] **Step 3:** Implement. `App` and `game.tsx` choose the defaults with `isPhoneDevice()`.
- [ ] **Step 4:** Tests PASS; full `npx vitest run`; `npx tsc --noEmit`.
- [ ] **Step 5:** Commit `feat(mobile): Low by default and a 0.5 render-scale floor on phones`.

### Task 8: Phone tray and powers column

**Files:**
- Modify: `src/ui/hud/trayLayout.ts` (add `phoneTrayLayout`, `phoneLawnFrontY` and a phone branch in `useTrayLayout`), `src/ui/hud/CardTray.tsx`, `src/ui/hud/HeroButton.tsx`, `src/ui/hud/SpellButtons.tsx`, `src/ui/hud/Belt.tsx` (only if needed for the row), `src/ui/screens/BattleScreen.tsx` (a wrapper class for the powers column, if CSS cannot place it), `src/ui/hud/hud.css` and `src/ui/hud/level.css` (phone blocks at the end).
- Tests: `tests/ui/trayLayout.test.ts`, `tests/ui/CardTray.test.tsx`, `tests/ui/HeroButton.test.tsx`, `tests/ui/SpellButtons.test.tsx`.

**Interfaces:**
- Produces: `phoneTrayLayout(count: number, view: Viewport): PhoneTrayLayout`, returning `{ card, gap, hero: 64, spell: 48, column: { side, width, top, bottom } }`, per spec §6.2:
  - always one row;
  - card ≤ 64 and ≥ 52;
  - the powers column on the player's side.

  `useTrayLayout` returns it on phones. `trayLayout` is unchanged.

- [ ] **Step 1: Write the failing tests:**
  - at 667×375 with no insets: hands 1–8 give card 64 and hands 9–10 give 52 ≤ card < 64; the row plus shovel fits across `width − 2·gutterX`;
  - at 844×390 (insets 47/21) and 932×430 (insets 59/21): hands ≤ 10 give 64;
  - the column fits between the strip (gutter-top + 44 + 5) and the tray top at every size;
  - the column never overlaps the tray;
  - every existing `trayLayout` expectation is unchanged;
  - on phones the card renders without `.card__name` and `.card__hotkey` visible (class or attribute check), and the price and art stay.
- [ ] **Step 2:** `npx vitest run tests/ui/trayLayout.test.ts tests/ui/CardTray.test.tsx tests/ui/HeroButton.test.tsx tests/ui/SpellButtons.test.tsx` → FAIL.
- [ ] **Step 3:** Implement. Card sizes go in as custom properties, as today, so the fit computed is the fit drawn.
- [ ] **Step 4:** Tests PASS; `npx tsc --noEmit`; `tests/ui/phoneScope.test.ts` still PASS.
- [ ] **Step 5:** Commit `feat(mobile): one-row square cards and a powers column on phones`.

### Task 9: Phone camera framing

**Files:**
- Modify: `src/render/CameraRig.ts` (add `framePhoneLawn`), `src/render/Renderer.ts` and/or `src/app/Stage.ts` (call it on phones with the free shares from the HUD), `src/ui/hud/trayLayout.ts` (`phoneLawnFrontY` uses the same shot).
- Create: `tests/render/phoneFraming.test.ts`.

**Interfaces:**
- Produces:
  - `CameraRig.framePhoneLawn(aspect: number, free: { top: number; bottom: number; left: number; right: number })`. It supports asymmetric sides: `Subject` gains optional `freeLeft`/`freeRight`, and when they are absent the maths is today's symmetric path, untouched;
  - a phone shot within spec §6.3's bounds (pitch 55–65°, FOV 24–30°, box crop to x [−0.6, 10.6]). The chosen values are named constants and recorded in the ledger.
  - The free shares come from one function, `phoneHudFree(view, layout, bars)`, shared by the Stage and the tray.
  - `useViewport`'s probe (`src/ui/hud/trayLayout.ts` ~156) must also read `--gutter-top` on phones (spec §5.5), for the camera's free top; Task 6 set the token but left the probe to this task.

- [ ] **Step 1: Write the failing tests:**
  - at 667×375 (no insets) and 932×430 (insets t0/r59/b21/l59 (top/right/bottom/left)), with full hands, the boss bar on and off, and the powers column on the left and on the right: every tile's projected box meets the minimums of spec §6.3;
  - the whole lawn (x 0–10, z 0–5, y 0) projects inside the free rectangle;
  - `pickTile` at each projected tile centre returns that tile, and at points 1 px inside each tile corner returns it too;
  - punch, shake, intro and focus still return to the phone shot after `reset()`;
  - `frameLawn` gives byte-identical camera matrices to today's at 1024×768, 1024×704, 1440×900 and 2560×1080 (record them first, before editing).
- [ ] **Step 2:** `npx vitest run tests/render/phoneFraming.test.ts tests/render/CameraRig.test.ts` → FAIL.
- [ ] **Step 3:** Implement. Re-fit on every viewport change and on HUD changes (a bar appearing or the hand size changing).
- [ ] **Step 4:** Tests PASS; full `npx vitest run`; `npx tsc --noEmit`.
- [ ] **Step 5:** Commit `feat(mobile): phone lawn shot fitted between the strip, the tray and the powers`.

### Task 10: Phone Playwright projects, the full-screen spec and the fit audit [BROWSER]

**Files:**
- Modify: `playwright.config.ts`, `e2e/fixtures.ts` (a phone init script for the phone projects only), `e2e/global-setup.ts` (probe WebGL2 in WebKit too, when the WebKit project is selected; write the result beside `GL_ARGS_FILE`).
- Create: `e2e/phone/fit.ts`, `e2e/phone/fullscreen.spec.ts`, `e2e/phone/helpers.ts`.

**Interfaces:**
- Projects (Ruling 3, spec Ruling 17):
  - `phone-webkit`: `browserName: 'webkit'`, viewport 667×375, screen 667×375, `hasTouch`, `isMobile`, DPR 2, iPhone Safari UA;
  - `phone-chromium`: `browserName: 'chromium'`, viewport 915×412, screen 915×412, `hasTouch`, `isMobile`, DPR 2.625, Pixel 7 Chrome UA;
  - both use `testMatch: /(phone\/.*|touch)\.spec\.ts$/`;
  - `desktop` and `ipad` gain `testIgnore` for `phone/` (desktop keeps its `touch` ignore).
- The phone init script does three things:
  - makes `(any-pointer: fine)` false (as `e2e/phone.spec.ts` does);
  - on WebKit only, deletes `Element.prototype.requestFullscreen`/`webkitRequestFullscreen` and sets `navigator.standalone = false`, to mimic iPhone Safari;
  - the `?standalone=1` test variant sets it true.
- Helpers:
  - `simulateInsets(page, { t, r, b, l })` sets the `--safe-*` tokens on `:root`;
  - `expectFullBleed(page)` checks the spec §2 boxes, scroll and strips;
  - `auditFit(page, { primary: string[] })` checks spec §12.1.

- [ ] **Step 1:** Machine checks and the lock. Write `e2e/phone/fullscreen.spec.ts`:
  - at 667×375, at 932×430 with insets t0/r59/b21/l59 (top/right/bottom/left) and at the project's own size, on the Title, Home (after a fake-cloud login by taps), Map, a battle (`?scene=battle`), Pause and Result: `expectFullBleed`;
  - a viewport height change of −56 px and back gives `expectFullBleed`, with the tray and canvas sizes following within two animation frames;
  - rotation 375×667 shows `[data-screen="rotate"]` covering the viewport while the app is `inert`, and back to landscape gives `expectFullBleed`;
  - Chromium: the first tap gives `document.fullscreenElement === document.documentElement`, and `requestFullscreen` was called with `navigationUI: 'hide'` (spy) followed by `screen.orientation.lock('landscape')` (spy, its rejection tolerated); `document.exitFullscreen()` then the next tap enters again; the install guide is never shown;
  - WebKit: the install guide shows on load; ▶ goes to the Title; `?standalone=1` gives no guide; no `requestFullscreen` call.
- [ ] **Step 2:** Run `npx playwright test e2e/phone --project=phone-chromium`, then `--project=phone-webkit`. Expected: green, or failures that are real phone bugs. Record each in the ledger against Tasks 11–14 (Ruling 5). Fix here only failures in Tasks 2–9's own work. If WebKit cannot launch or has no WebGL2, mark `phone-webkit` blocked in the ledger (spec Risk 1) and continue.
- [ ] **Step 3:** Confirm the existing projects' file lists are unchanged: `npx playwright test --list --project=ipad` and `--project=desktop` give the same counts as at `1c83ae4` (record them in the ledger first).
- [ ] **Step 4:** `npx tsc --noEmit`. Look at the failure screenshots, if any.
- [ ] **Step 5:** Commit `test(mobile): phone projects, the full-screen spec and the fit audit`.

### Task 11: Phone battle HUD (top strip, bars, overlays) [BROWSER: shots and fit audit]

**Files:**
- Modify: phone blocks at the end of `src/ui/hud/hud.css`, `src/ui/hud/level.css`, `src/ui/hud/bossBar.css` and `src/ui/hud/tutorial.css`; `src/ui/screens/BattleScreen.tsx` only if CSS cannot fold the base row into the strip.
- Create: `e2e/phone/battle.spec.ts`.

- [ ] **Step 1: Write `e2e/phone/battle.spec.ts`** at 667×375 and 932×430 (insets):
  - the strip holds energy, both base bars, the clock, 2X and pause on one row, ≤ `gutter-top + 44 + 5` tall;
  - the boss bar (`?scene=battle` with a boss level) and the wave bar (Free Play) sit under the strip, ≤ 20 px tall;
  - Pause, Result (win and lose), the level banners, the boss intro card, a twist pan and the tutorial glove all pass `auditFit` and `expectFullBleed`;
  - a card tap then a tile tap places a unit, and a card drag to a tile places one (both sides);
  - the hero drag fires.
- [ ] **Step 2:** Run it on `phone-chromium` → FAIL where the layout misfits.
- [ ] **Step 3:** Implement the phone CSS.
- [ ] **Step 4:** Spec PASS on both phone projects; `tests/ui/phoneScope.test.ts` PASS. Shots at both sizes, plants and zombies with full hands, boss on, belt level, looked at one by one.
- [ ] **Step 5:** Commit `feat(mobile): phone battle HUD`.

### Task 12: Phone menus (Title, Home, Play, Side pick, Free Play, Settings, Level card, Result) [BROWSER]

**Files:**
- Modify: phone blocks at the end of `src/ui/screens/screens.css`, `src/ui/screens/freeplay.css`, `src/ui/screens/adventure.css` (the Level card) and `src/ui/hud/hud.css` (the Result panel, if Task 11 left it).
- Create: `e2e/phone/menus.spec.ts`.

- [ ] **Step 1: Write the spec:** each screen at 667×375 and 932×430 (insets) passes `auditFit` with its primary buttons listed (PLAY, the mode tiles, START, level PLAY, ▶ next) and `expectFullBleed`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement (spec §6.5 common moves).
- [ ] **Step 4:** Spec PASS on both phone projects; guard test PASS; shots looked at.
- [ ] **Step 5:** Commit `feat(mobile): phone menus`.

### Task 13: Phone players screens (Players, PIN pad, Create player, Grown-ups, Leaderboard) [BROWSER]

**Files:**
- Modify: phone blocks at the end of `src/ui/screens/players.css` and `src/ui/screens/progress.css` (if the Leaderboard lives there).
- Create: `e2e/phone/players.spec.ts`.

- [ ] **Step 1: Write the spec:**
  - each screen passes `auditFit` at both sizes (PIN keys ≥ 56; player tiles ≥ 64) and `expectFullBleed`;
  - a full first-run create-player flow and a login run by taps on a phone (fake cloud).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. `.grown__panel`'s `100vh` cap is overridden with its layer's height (spec §5.2).
- [ ] **Step 4:** Spec PASS on both phone projects; guard PASS; shots looked at.
- [ ] **Step 5:** Commit `feat(mobile): phone players, PIN pad and leaderboard`.

### Task 14: Phone Adventure and Versus (Map, Marketplace, Almanac, Endings, Versus screens) [BROWSER]

**Files:**
- Modify: phone blocks at the end of `src/ui/screens/adventure.css`, `src/ui/screens/progress.css`, `src/scenes/ending.css` and `src/ui/versus/versus.css`; `src/ui/screens/Map.tsx` only if its stone placement reads sizes in JS (keep the iPad path identical).
- Create: `e2e/phone/adventure.spec.ts`, `e2e/phone/versus.spec.ts`.

- [ ] **Step 1: Write the specs:**
  - Map (both sides, worlds 1 and 5, the trophy), Marketplace (a buy), Almanac (turntable and stats) and both endings pass `auditFit` (stones and tiles ≥ 64) and `expectFullBleed` at both sizes;
  - `versus.spec.ts` (phone-chromium only, as Versus specs run on one project): one phone page and one iPad-sized page on the fake RTDB (`tools/fake-rtdb-server.ts` from the config) go through who-is-here → invite → getting ready → a match by taps → result → rematch offer, with equal sim hashes on both pages at the end; every Versus screen on the phone page passes `auditFit`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Specs PASS; guard PASS; shots looked at.
- [ ] **Step 5:** Commit `feat(mobile): phone map, marketplace, almanac, endings and versus`.

### Task 15: The whole game by taps on a phone [BROWSER]

**Files:**
- Create: `e2e/phone/play.spec.ts`.
- Modify: `e2e/touch.spec.ts` only under Ruling 4 (helpers, never assertions).

- [ ] **Step 1: Write `play.spec.ts`** per spec §12.1:
  - Players → PIN → Home → Adventure p1-1 played to a result by taps and drags → Map → Marketplace buy → Almanac → Free Play start → Quick Battle zombies side → Pause → Home;
  - one WebGL context throughout, flat geometry counts across five level↔map round trips, no console errors.
- [ ] **Step 2:** Run `npx playwright test e2e/phone/play.spec.ts e2e/touch.spec.ts --project=phone-chromium`, then `--project=phone-webkit`.
- [ ] **Step 3:** Fix what fails (in the owning file's phone block or phone branch). Record each Ruling 4 helper in the ledger.
- [ ] **Step 4:** Both projects green.
- [ ] **Step 5:** Commit `test(mobile): the whole game by taps on a phone`.

### Task 16: Phone shots and phone perf [BROWSER]

**Files:**
- Modify: `tools/shots.mjs` (a scenario field `device: 'phone'` that creates a phone context per Task 10's profile, with optional `insets`), `tools/perf.mjs` (`--phone`: viewports 667×375 and 932×430, DPR 2, phone context, quality Low through settings storage, mode `novsync-cpu4x` by default, budget 33.3 ms p95 and worst ≤ 100 ms after 3 s, and a `PHONE_NOTE` that the M3 is not a phone), `README.md` (a Phones section).

- [ ] **Step 1:** Add phone scenarios at both sizes:
  - every screen of spec §6.5;
  - plants and zombies battles with full hands;
  - a boss fight (Titan) and the Zombie King;
  - a belt level, a Free Play wave, a lesson pan;
  - the install guide;
  - the rotate picture at 375×667.
- [ ] **Step 2:** Run the phone scenarios in batches of under 5 minutes. Look at every shot, and record findings (misfit, unreadable, under-sized) in the ledger. A finding is fixed in the owning file's phone block and re-shot.
- [ ] **Step 3:** `node tools/perf.mjs --phone --scenes=mix-150,titan,free-w20,map`. Record p50, p95 and worst per scene and size, plus the final render scale. Each over budget needs a fix (quality levers inside Low only, for example particle caps keyed on phones; never sim) or a ledger finding to raise at G1.
- [ ] **Step 4:** README: how phones play (landscape, the Home Screen route, Android full screen), the phone e2e projects, `--phone` perf, and what is proved by hand.
- [ ] **Step 5:** Commit `test(mobile): phone shots and perf proxy; README`.

### Task 17: Proof [BROWSER]

**Files:** none new. `e2e/*` and `tools/*` only where a check needs it.

- [ ] **Step 1:** `npx tsc --noEmit`; `npx vitest run` twice, both green.
- [ ] **Step 2:** `npm run test:balance` (no browser running at the same time). `git diff --stat 1c83ae4 -- src/sim src/ai src/data src/net src/adventure` is empty. Golden hash and `noTwistReplay` green.
- [ ] **Step 3:** Full e2e in batches: `--project=desktop`, `--project=ipad`, `--project=phone-chromium`, `--project=phone-webkit` (or blocked per Task 10), all green. Test counts on `ipad` and `desktop` equal Task 10's recorded counts.
- [ ] **Step 4:** Identity:
  - re-run the Task 0 shot set into `artifacts/mobile-final/`;
  - `node tools/shotdiff.mjs artifacts/mobile-baseline/run-a artifacts/mobile-final --list artifacts/mobile-baseline/deterministic.txt` reports every listed file `same`;
  - look at the look-only shots side by side with run-a;
  - `node tools/perf.mjs` (desktop) is within its existing budgets, and `--phone` is within Ruling 19's.
- [ ] **Step 5:** Every phone shot from Task 16 re-taken on the final HEAD and looked at. Ledger updated with the full table (tests, e2e counts per project, perf numbers, identity result). Commit any proof-only edits as `test(mobile): proof`.

### Gate G1: hands-on on a real iPhone and a real Android phone (Michal's go-ahead; not an agent task)

- [ ] The controller sends Michal the ask in one message: build live from the `mobile` HEAD, deploy the private preview channel `mobile-proof` (7-day expiry), and the checklist of spec §12.3.
- [ ] Only on his word:
  1. `npm run build:live`;
  2. `npm run check:live`;
  3. `firebase hosting:channel:deploy mobile-proof --expires 7d`.

  The URL goes to Michal.
- [ ] Michal's findings and screenshots go into the ledger. Fixes go through the normal task loop (implementer, then reviewer), then Task 17 again, then G1 again if a fix touched full screen.

## Merge order

Everything lands on branch `mobile`, sequentially, in the order of Ruling 1:
1. Task 0 (baseline, before any code);
2. 1 (tools);
3. 2 (device class: everything else keys on it);
4. 3, 4, 5 (manifest, full screen, guide: disjoint files, except `App.tsx`, which 4 and 5 touch in different functions, so 4 goes before 5);
5. 6 (tokens and guard: must land before any per-screen phone CSS);
6. 7 (quality);
7. 8, then 9 (tray before camera: the camera consumes `phoneTrayLayout`);
8. 10 (projects and helpers: every browser fit task depends on them);
9. 11, 12, 13, 14 (screen groups, disjoint stylesheets apart from `hud.css`, shared by 11 then 12, sequential);
10. 15, 16, 17.

Then gate G1, then the whole-branch review on Opus, then a PR to `main` that waits for Michal. Release after his word: `npm run build:live`, `npm run check:live`, hosting deploy.

## Task list with browser flags

| # | Task | Browser |
|---|---|---|
| 0 | Ledger, WebKit install, identity baseline at `1c83ae4` | **[BROWSER]** |
| 1 | PNG helper and shot diff | no |
| 2 | Device class replaces the phone notice | **[BROWSER]**, one spec file on desktop |
| 3 | Manifest, pixel icons, page tags, hosting headers | no |
| 4 | Full-screen controller (Android) and viewport listeners | no |
| 5 | Install guide (iPhone tab) | no |
| 6 | Phone tokens, safe areas, rotate picture, CSS guard | no |
| 7 | Low default and the 0.5 render-scale floor on phones | no |
| 8 | One-row square tray and the powers column | no |
| 9 | Phone camera framing | no |
| 10 | Phone projects, full-screen spec, fit audit | **[BROWSER]** |
| 11 | Phone battle HUD | **[BROWSER]** |
| 12 | Phone menus | **[BROWSER]** |
| 13 | Phone players screens | **[BROWSER]** |
| 14 | Phone Adventure and Versus | **[BROWSER]** |
| 15 | The whole game by taps on a phone | **[BROWSER]** |
| 16 | Phone shots and perf proxy; README | **[BROWSER]** |
| 17 | Proof | **[BROWSER]** |
| G1 | Hands-on on real phones via preview channel | Michal's go-ahead; not an agent task |
