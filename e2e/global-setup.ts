import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, webkit } from '@playwright/test';
import { PHONE_WEBKIT_ENV } from './phone/projects';

/** Where the launch arguments that gave WebGL2 are kept for the workers (see fixtures.ts). */
export const GL_ARGS_FILE = 'artifacts/e2e-gl-args.json';
/** What the WebKit probe found, when the phone-webkit project is in the run (beside GL_ARGS_FILE). */
export const WEBKIT_GL_FILE = 'artifacts/e2e-webkit-gl.json';

const GPU_ARGS = ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'];
const SOFTWARE_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

/** The same choice tools/shots.mjs makes: the real GPU, else software GL, whichever gives WebGL2. */
export default async function globalSetup(): Promise<void> {
  await probeChromium();
  if (process.env[PHONE_WEBKIT_ENV] === '1') await probeWebkit();
}

/** Reads the WebGL2 renderer of a fresh page, or null without WebGL2. */
async function renderer(page: import('@playwright/test').Page): Promise<string | null> {
  return page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'webgl2';
  });
}

/**
 * The phone-webkit project (opt-in) needs WebKit to start and to give WebGL2. If it does not, the
 * run stops here with the reason written to WEBKIT_GL_FILE, instead of every test failing on its
 * own (spec Risk 1: then phone-webkit is blocked on this machine, and phone-chromium plus the
 * hands-on gate carry the iPhone).
 */
async function probeWebkit(): Promise<void> {
  mkdirSync('artifacts', { recursive: true });
  let found: string | null = null;
  let error = '';
  try {
    const browser = await webkit.launch();
    try {
      found = await renderer(await browser.newPage());
    } finally {
      await browser.close();
    }
  } catch (e) {
    error = String(e instanceof Error ? e.message : e);
  }
  writeFileSync(WEBKIT_GL_FILE, JSON.stringify({ webgl2: found, error: error || null }));
  if (found === null) {
    throw new Error(`phone-webkit is blocked on this machine (spec Risk 1): ${error || 'WebKit gives no WebGL2'}`);
  }
  console.log(`e2e WebGL2 [webkit]: ${found}`);
}

async function probeChromium(): Promise<void> {
  for (const [label, args] of [['metal', GPU_ARGS], ['swiftshader (fallback)', SOFTWARE_ARGS]] as const) {
    const browser = await chromium.launch({ args: [...args] });
    try {
      const found = await renderer(await browser.newPage());
      if (found) {
        console.log(`e2e WebGL2 [${label}]: ${found}`);
        mkdirSync('artifacts', { recursive: true });
        writeFileSync(GL_ARGS_FILE, JSON.stringify([...args]));
        return;
      }
    } finally {
      await browser.close();
    }
  }
  throw new Error('No WebGL2 available with GPU or software flags');
}
