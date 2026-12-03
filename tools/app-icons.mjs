// Draws the Home Screen / launcher icons into public/icons: `node tools/app-icons.mjs`.
//
// One 16 x 16 pixel picture, drawn like tools/icons.mjs: a fill colour per pixel centre, then a
// one-pixel ink outline wherever an empty pixel touches a filled one. A Peashooter head (top left)
// and a zombie head (bottom right) face each other across a pale slash from corner to corner, on
// sky. The grid is scaled by whole pixels to each size and centred on a sky field, so every icon is
// opaque (iOS draws transparency as black). The maskable icon is scaled down so the whole grid sits
// inside the central 80 % circle a launcher may cut it to. No image library: PNGs via tools/png.mjs.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodePng } from './png.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const N = 16;

export const SKY = '#5ec8ff';

/** One character per colour. Ink and greens are the ones in tools/icons.mjs. */
const COLORS = {
  o: '#2A1B0E', s: SKY, '/': '#DFF4FF', w: '#FFFFFF',
  g: '#58C13B', G: '#3E9A2E', l: '#9BE36B',
  z: '#9DB08E', Z: '#6E8466', h: '#4A3A2A', r: '#B8423A',
};

const disc = (x, y, cx, cy, r) => Math.hypot(x - cx, y - cy) <= r;

/** The Peashooter, looking right: round head with a shine and one eye, a snout with a dark hole, a stem and a leaf. */
function peashooter(x, y) {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  if (cx === 9 && cy === 4) return 'o'; // the snout's hole
  if (cx === 9 && (cy === 3 || cy === 5)) return 'G'; // the snout's rim
  if (cx >= 6 && cx <= 8 && cy >= 3 && cy <= 5) return 'g'; // the snout
  if (disc(x, y, 4.5, 4.5, 2.7)) {
    if (cx === 5 && cy === 3) return 'o'; // the eye
    if (cx === 3 && cy === 3) return 'l'; // the shine
    return cy === 6 ? 'G' : 'g';
  }
  if (cx === 4 && cy >= 8 && cy <= 10) return 'G'; // the stem
  if ((cx === 3 && cy === 9) || (cx === 2 && cy === 10) || (cx === 3 && cy === 10)) return 'g'; // the leaf
  return null;
}

/** The zombie head, looking left: wild dark hair, one big white eye, a red mouth with one tooth. */
function zombie(x, y) {
  if (disc(x, y, 11.0, 11.0, 3.1)) {
    if (y < 9.0) return 'h'; // the hair
    if (x >= 9.0 && x <= 10.0 && y >= 10.0 && y <= 11.0) return 'o'; // the pupil
    if (x >= 9.0 && x <= 11.0 && y >= 9.0 && y <= 11.0) return 'w'; // the eye
    if (y >= 12.0 && y <= 13.0 && x >= 9.0 && x <= 12.0) return x >= 10.0 && x <= 11.0 ? 'w' : 'r'; // mouth
    return x > 13.0 ? 'Z' : 'z';
  }
  if (y >= 7.0 && y <= 8.0 && (x === 10.5 || x === 12.5)) return 'h'; // tufts of hair
  return null;
}

/** The 16 x 16 picture as rows of colour characters, outline included (the script prints it). */
export function grid() {
  const fill = Array.from({ length: N }, (_, y) => Array.from({ length: N }, (_, x) => {
    const cx = x + 0.5;
    const cy = y + 0.5;
    return peashooter(cx, cy) ?? zombie(cx, cy) ?? '.';
  }));
  const out = fill.map((row) => row.slice());
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (fill[y][x] !== '.') continue;
      let near = false;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const c = fill[y + j]?.[x + i];
        if (c !== undefined && c !== '.') near = true;
      }
      // Empty sky: an ink outline next to a head, the pale slash on the corner-to-corner line.
      out[y][x] = near ? 'o' : x + y === N - 1 ? '/' : 's';
    }
  }
  return out.map((row) => row.join(''));
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/**
 * The icon at `size` x `size` as opaque RGBA. The grid is scaled by a whole number of pixels: the
 * largest that fits the square, or, for a maskable icon, the largest whose whole square fits inside
 * the central circle of diameter 0.8 x size. The margin round it is sky.
 */
export function renderIcon(size, maskable) {
  const scale = Math.floor((maskable ? (0.8 * size) / Math.SQRT2 : size) / N);
  const offset = Math.floor((size - N * scale) / 2);
  const rows = grid();
  const sky = rgb(SKY);
  const rgba = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const gx = Math.floor((x - offset) / scale);
      const gy = Math.floor((y - offset) / scale);
      const inside = x >= offset && y >= offset && gx < N && gy < N;
      const [r, g, b] = inside ? rgb(COLORS[rows[gy][gx]]) : sky;
      const p = (y * size + x) * 4;
      rgba[p] = r;
      rgba[p + 1] = g;
      rgba[p + 2] = b;
      rgba[p + 3] = 255;
    }
  }
  return { width: size, height: size, rgba };
}

/** The files in public/icons this script writes. */
export const ICON_FILES = [
  { file: 'icon-192.png', size: 192, maskable: false },
  { file: 'icon-512.png', size: 512, maskable: false },
  { file: 'icon-maskable-512.png', size: 512, maskable: true },
  { file: 'apple-touch-icon.png', size: 180, maskable: false },
];

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = path.join(ROOT, 'public/icons');
  mkdirSync(dir, { recursive: true });
  for (const { file, size, maskable } of ICON_FILES) {
    const { width, height, rgba } = renderIcon(size, maskable);
    writeFileSync(path.join(dir, file), encodePng(width, height, rgba));
  }
  console.log(grid().join('\n'));
  console.log(`wrote ${ICON_FILES.map((f) => f.file).join(', ')} to public/icons`);
}
