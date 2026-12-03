// Compares two folders of PNG screenshots pixel by pixel:
//
//   node tools/shotdiff.mjs <dirA> <dirB> [--list deterministic.txt]
//
// Prints one line per file (path relative to the folders): `same`, `N px differ (x0,y0)-(x1,y1)`
// (with ` [size WxH vs WxH]` appended when the sizes differ), `missing` (absent from either
// folder) or `unreadable (reason)` (not a PNG this tool can decode). Exits 1 if any listed file
// differs, is missing or is unreadable; exits 2 on bad usage or a missing folder or list file.
// Without --list every file counts as listed. The list holds one relative path per line;
// blank lines and lines starting with # are ignored; `./` and backslashes are normalised.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng } from './png.mjs';

/**
 * Counts pixels whose RGBA differs, over the union of both sizes (a pixel only one image has
 * counts as differing), and the inclusive bounding box of those pixels.
 * @param {{ width: number, height: number, rgba: Uint8Array }} a
 * @param {{ width: number, height: number, rgba: Uint8Array }} b
 * @returns {{ count: number, bbox: { x0: number, y0: number, x1: number, y1: number } | null }}
 */
export function diffImages(a, b) {
  const width = Math.max(a.width, b.width);
  const height = Math.max(a.height, b.height);
  let count = 0;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let differs;
      if (x >= a.width || y >= a.height || x >= b.width || y >= b.height) {
        differs = true;
      } else {
        const i = (y * a.width + x) * 4;
        const j = (y * b.width + x) * 4;
        differs = a.rgba[i] !== b.rgba[j] || a.rgba[i + 1] !== b.rgba[j + 1]
          || a.rgba[i + 2] !== b.rgba[j + 2] || a.rgba[i + 3] !== b.rgba[j + 3];
      }
      if (!differs) continue;
      count += 1;
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
    }
  }
  return { count, bbox: count === 0 ? null : { x0, y0, x1, y1 } };
}

/** Every .png under dir, as /-separated paths relative to it. */
function listPngs(dir, prefix = '') {
  const out = [];
  for (const entry of readdirSync(path.join(dir, prefix), { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...listPngs(dir, rel));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.png')) out.push(rel);
  }
  return out;
}

/**
 * @param {string} dirA
 * @param {string} dirB
 * @param {string[]} [listLines] lines of the --list file; omitted means every file is listed
 * @returns {{ lines: string[], failed: boolean }}
 */
export function compareDirs(dirA, dirB, listLines) {
  const listed = listLines
    ? new Set(
        listLines
          .map((line) => line.trim())
          .filter((line) => line && !line.startsWith('#'))
          .map((line) => path.posix.normalize(line.replace(/\\/g, '/'))),
      )
    : null;
  const names = new Set([...listPngs(dirA), ...listPngs(dirB), ...(listed ?? [])]);
  const lines = [];
  let failed = false;
  for (const name of [...names].sort()) {
    const fileA = path.join(dirA, name);
    const fileB = path.join(dirB, name);
    let result;
    let ok;
    if (!existsSync(fileA) || !existsSync(fileB)) {
      result = 'missing';
      ok = false;
    } else {
      let a;
      let b;
      try {
        a = decodePng(readFileSync(fileA));
        b = decodePng(readFileSync(fileB));
      } catch (err) {
        result = `unreadable (${err instanceof Error ? err.message : String(err)})`;
        ok = false;
      }
      if (a && b) {
        const { count, bbox } = diffImages(a, b);
        ok = count === 0;
        result = bbox ? `${count} px differ (${bbox.x0},${bbox.y0})-(${bbox.x1},${bbox.y1})` : 'same';
        if (a.width !== b.width || a.height !== b.height) {
          result += ` [size ${a.width}x${a.height} vs ${b.width}x${b.height}]`;
        }
      }
    }
    lines.push(`${name}: ${result}`);
    if (!ok && (!listed || listed.has(name))) failed = true;
  }
  return { lines, failed };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const at = args.indexOf('--list');
  const listFile = at >= 0 ? args[at + 1] : undefined;
  const dirs = at >= 0 ? args.filter((_, i) => i !== at && i !== at + 1) : args;
  if (dirs.length !== 2 || (at >= 0 && !listFile)) {
    console.error('usage: node tools/shotdiff.mjs <dirA> <dirB> [--list deterministic.txt]');
    process.exitCode = 2;
  } else {
    const [dirA, dirB] = /** @type {[string, string]} */ (dirs);
    let report;
    try {
      for (const dir of [dirA, dirB]) {
        if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new Error(`not a folder: ${dir}`);
      }
      const listLines = listFile ? readFileSync(listFile, 'utf8').split(/\r?\n/) : undefined;
      report = compareDirs(dirA, dirB, listLines);
    } catch (err) {
      console.error(`shotdiff: ${err instanceof Error ? err.message : String(err)}`);
      console.error('usage: node tools/shotdiff.mjs <dirA> <dirB> [--list deterministic.txt]');
      process.exitCode = 2;
    }
    if (report) {
      for (const line of report.lines) console.log(line);
      // exitCode rather than process.exit(): on Node 25, process.exit() after decoding large images
      // sometimes hangs for good in platform shutdown; letting the process end on its own does not.
      process.exitCode = report.failed ? 1 : 0;
    }
  }
}
