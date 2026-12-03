import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';
import { PHONE_WEBKIT_ENV, phonePatterns, phoneWebkitWanted } from './e2e/phone/projects';

// Browser proof: builds the game and serves its own copy on 5314 (never the dev server on 5303),
// then plays it in Chromium with the real GPU (software GL if the probe in e2e/global-setup.ts
// finds no WebGL2). Two projects: a desktop with a mouse, and an iPad with touch. Two phone
// projects (spec Ruling 17, plan Ruling 3) run only e2e/phone/** and touch.spec.ts:
// - phone-chromium: a Pixel 7 in landscape (Android Chrome);
// - phone-webkit: an iPhone SE in landscape, on Playwright's WebKit. It is opt-in: it runs only with
//   PHONE_WEBKIT=1 or when named (`--project=phone-webkit`), because the frozen mac14 WebKit build
//   crashes at launch on some Macs (spec Risk 1) and a plain run must not fail or hang on it.
// LVT_E2E_PORT moves it, for a second checkout running its own e2e at the same time.
const PORT = Number(process.env.LVT_E2E_PORT) || 5314;
// The stand-in for the Realtime Database that the two-page Versus spec shares (tools/fake-rtdb-server.ts);
// LVT_FAKEDB_PORT moves it.
const FAKEDB = Number(process.env.LVT_FAKEDB_PORT) || 5316;
// Named on the command line counts as asked for: the flag is put in the environment here, so the
// workers (which load this file again) and the global setup see the same project list.
if (phoneWebkitWanted(process.env, process.argv)) process.env[PHONE_WEBKIT_ENV] = '1';
const PHONE_WEBKIT = process.env[PHONE_WEBKIT_ENV] === '1';
/** The phone projects' files (plan Ruling 3); ipad and desktop ignore e2e/phone/. Anchored to this repo's e2e/. */
const PHONE = phonePatterns(fileURLToPath(new URL('./e2e', import.meta.url)));
const PHONE_SPECS = PHONE.specs;

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  outputDir: 'artifacts/e2e',
  webServer: [
    {
      // Always the fake cloud: a browser test never reaches the children's real data, whatever
      // VITE_CLOUD is set to elsewhere (and every page URL carries ?cloud=fake as well).
      command: `VITE_CLOUD=fake npm run build && npx vite preview --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: false,
      timeout: 240_000,
    },
    {
      command: `npx tsx tools/fake-rtdb-server.ts --port ${FAKEDB}`,
      url: `http://localhost:${FAKEDB}/__peek?path=`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      testIgnore: [/touch\.spec/, PHONE.dir],
      use: { browserName: 'chromium', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
    },
    {
      name: 'ipad',
      testMatch: /\.spec\.ts$/, // everything, the touch specs included, but not the phone specs
      testIgnore: PHONE.dir,
      use: {
        browserName: 'chromium', viewport: { width: 1024, height: 768 },
        hasTouch: true, isMobile: false, deviceScaleFactor: 2,
      },
    },
    {
      name: 'phone-chromium',
      testMatch: PHONE_SPECS,
      use: {
        browserName: 'chromium', userAgent: devices['Pixel 7'].userAgent,
        viewport: { width: 915, height: 412 }, screen: { width: 915, height: 412 },
        hasTouch: true, isMobile: true, deviceScaleFactor: 2.625,
      },
    },
    ...(PHONE_WEBKIT ? [{
      name: 'phone-webkit',
      testMatch: PHONE_SPECS,
      use: {
        browserName: 'webkit' as const, userAgent: devices['iPhone SE (3rd gen) landscape'].userAgent,
        viewport: { width: 667, height: 375 }, screen: { width: 667, height: 375 },
        hasTouch: true, isMobile: true, deviceScaleFactor: 2,
      },
    }] : []),
  ],
});
