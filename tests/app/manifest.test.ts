// The phone install surface: web app manifest, pixel icons, the page tags and the hosting headers.
import { existsSync, readFileSync } from 'node:fs';
import { join, matchesGlob } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ICON_FILES, SKY, renderIcon } from '../../tools/app-icons.mjs';
import { decodePng, encodePng } from '../../tools/png.mjs';

const ROOT = process.cwd();
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8');

interface Icon { src: string; sizes: string; type: string; purpose?: string }
interface Manifest {
  name: string; short_name: string; start_url: string; scope: string; display: string;
  display_override: string[]; orientation: string; background_color: string; theme_color: string; icons: Icon[];
}

const manifest = JSON.parse(read('public/manifest.webmanifest')) as Manifest;

/** Every icon file, with the size it says it is and whether iOS or a launcher mask may show its background. */
const FILES = [
  { file: 'public/icons/icon-192.png', size: 192, opaque: false },
  { file: 'public/icons/icon-512.png', size: 512, opaque: false },
  { file: 'public/icons/icon-maskable-512.png', size: 512, opaque: true },
  { file: 'public/icons/apple-touch-icon.png', size: 180, opaque: true },
];

const SKY_RGB = [0x5e, 0xc8, 0xff];

describe('web app manifest (spec Ruling 5)', () => {
  it('names the game, starts at the root and asks for full screen in landscape', () => {
    expect(manifest.name).toBe('Lukas Plants vs Toby Zombies');
    expect(manifest.short_name).toBe('Lukas vs Toby');
    expect(manifest.start_url).toBe('/');
    expect(manifest.scope).toBe('/');
    expect(manifest.display).toBe('fullscreen');
    expect(manifest.display_override).toEqual(['fullscreen', 'standalone']);
    expect(manifest.orientation).toBe('landscape');
    expect(manifest.background_color).toBe('#5ec8ff');
    expect(manifest.theme_color).toBe('#5ec8ff');
  });

  it('lists the 192, the 512 and the maskable 512 with matching sizes and purpose', () => {
    expect(manifest.icons).toEqual([
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ]);
    for (const icon of manifest.icons) {
      const png = decodePng(readFileSync(join(ROOT, 'public', icon.src)));
      expect(`${png.width}x${png.height}`).toBe(icon.sizes);
    }
  });
});

describe('pixel icons', () => {
  it.each(FILES)('$file decodes at $size x $size', ({ file, size }) => {
    const png = decodePng(readFileSync(join(ROOT, file)));
    expect(png.width).toBe(size);
    expect(png.height).toBe(size);
  });

  it.each(FILES.filter((f) => f.opaque))('$file has no transparent pixel (iOS draws it black)', ({ file }) => {
    const { rgba } = decodePng(readFileSync(join(ROOT, file)));
    for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 255) expect.fail(`pixel ${(i - 3) / 4} has alpha ${rgba[i]}`);
  });

  it('the committed PNGs are exactly what tools/app-icons.mjs draws (no stale icon)', () => {
    expect(ICON_FILES.map((f) => f.file).sort()).toEqual(FILES.map((f) => f.file.replace('public/icons/', '')).sort());
    for (const f of ICON_FILES) {
      const { width, height, rgba } = renderIcon(f.size, f.maskable);
      const committed = readFileSync(join(ROOT, 'public/icons', f.file));
      expect(Buffer.compare(encodePng(width, height, rgba), committed), f.file).toBe(0);
    }
  });

  it('scales the 16 x 16 grid by whole pixels: each 12 x 12 block of the 192 is one colour', () => {
    const { rgba } = renderIcon(192, false);
    for (let gy = 0; gy < 16; gy++) {
      for (let gx = 0; gx < 16; gx++) {
        const at = (x: number, y: number) => (y * 192 + x) * 4;
        const first = rgba.slice(at(gx * 12, gy * 12), at(gx * 12, gy * 12) + 4).join();
        for (let y = 0; y < 12; y++) {
          for (let x = 0; x < 12; x++) {
            const p = at(gx * 12 + x, gy * 12 + y);
            if (rgba.slice(p, p + 4).join() !== first) expect.fail(`cell ${gx},${gy} is not one colour`);
          }
        }
      }
    }
  });

  it('draws both heads in ink outline on sky (a plant green, a zombie grey-green, ink, sky)', () => {
    const { rgba } = renderIcon(192, false);
    const colours = new Set<string>();
    for (let i = 0; i < rgba.length; i += 4) colours.add(`${rgba[i]},${rgba[i + 1]},${rgba[i + 2]}`);
    expect(colours.has(SKY_RGB.join())).toBe(true);
    expect(colours.has('42,27,14')).toBe(true); // the ink #2A1B0E of tools/icons.mjs
    expect(colours.size).toBeGreaterThanOrEqual(6);
    expect(SKY).toBe('#5ec8ff');
  });

  it('the maskable icon keeps the art inside the central 80 % circle, on a sky field', () => {
    const size = 512;
    const { rgba } = renderIcon(size, true);
    const r = 0.4 * size;
    let art = 0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const p = (y * size + x) * 4;
        const sky = rgba[p] === SKY_RGB[0] && rgba[p + 1] === SKY_RGB[1] && rgba[p + 2] === SKY_RGB[2];
        if (Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) > r) {
          if (!sky) expect.fail(`pixel ${x},${y} outside the safe zone is not sky`);
        } else if (!sky) art++;
      }
    }
    // The art is not shrunk to a speck: it covers a good part of the safe zone.
    expect(art).toBeGreaterThan(0.25 * Math.PI * r * r);
  });

  it('the apple-touch icon centres the grid with an even sky margin', () => {
    const { width, rgba } = renderIcon(180, false);
    expect(width).toBe(180);
    // 180 = 16 x 11 + 4: a 2-pixel sky margin all round.
    for (const [x, y] of [[0, 0], [1, 1], [179, 179], [178, 90], [90, 1]] as const) {
      const p = (y * 180 + x) * 4;
      expect([rgba[p], rgba[p + 1], rgba[p + 2]]).toEqual(SKY_RGB);
    }
  });
});

describe('index.html tags', () => {
  const html = read('index.html');
  const tag = (re: RegExp): string => html.match(re)?.[0] ?? '';

  it('links the manifest, the apple-touch icon and the 192 PNG as the page icon', () => {
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
    expect(html).toContain('<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />');
    expect(html).toContain('<link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192.png" />');
    expect(html).not.toContain('href="data:,"');
    for (const href of ['/manifest.webmanifest', '/icons/apple-touch-icon.png', '/icons/icon-192.png']) {
      expect(existsSync(join(ROOT, 'public', href)), href).toBe(true);
    }
  });

  it('keeps every full-screen meta (spec §5.1)', () => {
    const viewport = tag(/<meta name="viewport"[^>]*>/);
    expect(viewport).toContain('viewport-fit=cover');
    expect(viewport).toContain('user-scalable=no');
    expect(html).toContain('<meta name="apple-mobile-web-app-capable" content="yes" />');
    expect(html).toContain('<meta name="mobile-web-app-capable" content="yes" />');
    expect(html).toContain('<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />');
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="Lukas vs Toby" />');
    expect(html).toContain('<meta name="theme-color" content="#5ec8ff" />');
  });
});

describe('firebase.json headers for the manifest and icons', () => {
  interface Header { source: string; headers: { key: string; value: string }[] }
  const headers = (JSON.parse(read('firebase.json')) as { hosting: { headers: Header[] } }).hosting.headers;
  /** Every Cache-Control a path gets, from every header entry whose glob matches it. */
  const cacheFor = (path: string): string[] => headers
    .filter((h) => matchesGlob(path, h.source))
    .flatMap((h) => h.headers.filter((x) => x.key === 'Cache-Control').map((x) => x.value));

  it('the manifest is never cached stale; the icons for a day; the hashed assets unchanged', () => {
    expect(cacheFor('/manifest.webmanifest')).toEqual(['no-cache']);
    expect(cacheFor('/icons/icon-192.png')).toEqual(['public, max-age=86400']);
    expect(cacheFor('/icons/apple-touch-icon.png')).toEqual(['public, max-age=86400']);
    expect(cacheFor('/assets/index-0ld4a5h.js')).toEqual(['public, max-age=31536000, immutable']);
    expect(headers.find((h) => h.source === '/assets/**')).toEqual({
      source: '/assets/**', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
    });
  });
});
