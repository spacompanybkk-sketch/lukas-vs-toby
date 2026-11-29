import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { decodePng, encodePng } from '../../tools/png.mjs';
import { compareDirs, diffImages } from '../../tools/shotdiff.mjs';

/** Deterministic pseudo-random bytes, so a failure reproduces. */
function noise(length: number, seed: number): Uint8Array {
  const out = new Uint8Array(length);
  let s = seed >>> 0;
  for (let i = 0; i < length; i += 1) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    out[i] = s >>> 24;
  }
  return out;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), Buffer.from(data)]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([len, body, crc]);
}

/** Builds a PNG by hand from already-filtered scanlines (each starting with its filter byte). */
function handPng(width: number, height: number, colorType: 2 | 6, filtered: number[]): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.from(filtered))),
    chunk('IEND', new Uint8Array(0)),
  ]);
}

/** Reference PNG filter (spec section 9), used only to build test inputs. */
function filterRows(raw: Uint8Array, width: number, height: number, bpp: number, types: number[]): number[] {
  const stride = width * bpp;
  const out: number[] = [];
  const paeth = (a: number, b: number, c: number) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (let y = 0; y < height; y += 1) {
    const t = types[y] ?? 0;
    out.push(t);
    for (let i = 0; i < stride; i += 1) {
      const x = raw[y * stride + i] ?? 0;
      const a = i >= bpp ? (raw[y * stride + i - bpp] ?? 0) : 0;
      const b = y > 0 ? (raw[(y - 1) * stride + i] ?? 0) : 0;
      const c = y > 0 && i >= bpp ? (raw[(y - 1) * stride + i - bpp] ?? 0) : 0;
      const pred = t === 0 ? 0 : t === 1 ? a : t === 2 ? b : t === 3 ? (a + b) >> 1 : paeth(a, b, c);
      out.push((x - pred) & 0xff);
    }
  }
  return out;
}

const rgbToRgba = (rgb: Uint8Array) => {
  const out = new Uint8Array((rgb.length / 3) * 4);
  for (let p = 0; p < rgb.length / 3; p += 1) {
    out.set(rgb.subarray(p * 3, p * 3 + 3), p * 4);
    out[p * 4 + 3] = 255;
  }
  return out;
};

describe('png', () => {
  it('round-trips a 7x5 image of random bytes', () => {
    const rgba = noise(7 * 5 * 4, 42);
    const png = encodePng(7, 5, rgba);
    expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const back = decodePng(png);
    expect(back.width).toBe(7);
    expect(back.height).toBe(5);
    expect(Array.from(back.rgba)).toEqual(Array.from(rgba));
  });

  it('decodes literal hand-filtered rows (Sub and Up) to the expected pixels', () => {
    // 2x2 RGB. Row 0 Sub: 10,20,30 then +5 each. Row 1 Up: +1,+2,+3 / +4,+5,+6 on row 0.
    const png = handPng(2, 2, 2, [1, 10, 20, 30, 5, 5, 5, 2, 1, 2, 3, 4, 5, 6]);
    const { width, height, rgba } = decodePng(png);
    expect([width, height]).toEqual([2, 2]);
    expect(Array.from(rgba)).toEqual([10, 20, 30, 255, 15, 25, 35, 255, 11, 22, 33, 255, 19, 30, 41, 255]);
  });

  it('decodes an RGB PNG using filters 0-4 to the expected pixels', () => {
    const w = 6;
    const h = 5;
    const rgb = noise(w * h * 3, 7);
    const png = handPng(w, h, 2, filterRows(rgb, w, h, 3, [0, 1, 2, 3, 4]));
    expect(Array.from(decodePng(png).rgba)).toEqual(Array.from(rgbToRgba(rgb)));
  });

  it('decodes an RGBA PNG using filters 1-4 (with Paeth and Average on the first row)', () => {
    const w = 5;
    const h = 6;
    const rgba = noise(w * h * 4, 99);
    const png = handPng(w, h, 6, filterRows(rgba, w, h, 4, [4, 3, 1, 2, 3, 4]));
    expect(Array.from(decodePng(png).rgba)).toEqual(Array.from(rgba));
  });

  it('decodes image data split across several IDAT chunks', () => {
    const rgba = noise(3 * 3 * 4, 5);
    const z = deflateSync(Buffer.from(filterRows(rgba, 3, 3, 4, [0, 2, 4])));
    const one = handPng(3, 3, 6, filterRows(rgba, 3, 3, 4, [0, 2, 4]));
    const ihdrEnd = 8 + 25;
    const split = Buffer.concat([
      one.subarray(0, ihdrEnd),
      chunk('IDAT', z.subarray(0, 4)),
      chunk('IDAT', z.subarray(4)),
      chunk('IEND', new Uint8Array(0)),
    ]);
    expect(Array.from(decodePng(split).rgba)).toEqual(Array.from(rgba));
  });

  it('throws on a corrupt CRC', () => {
    const png = encodePng(2, 2, noise(16, 1));
    const at = png.length - 20; // a byte inside the IDAT data, so its CRC no longer matches
    png[at] = (png[at] ?? 0) ^ 0xff;
    expect(() => decodePng(png)).toThrow(/crc/i);
  });

  it('throws on a missing signature and on interlaced or 16-bit images', () => {
    expect(() => decodePng(Buffer.from('not a png at all'))).toThrow();
    const interlaced = handPng(1, 1, 6, [0, 1, 2, 3, 4]);
    interlaced[8 + 8 + 12] = 1; // IHDR interlace byte
    // Re-sign the IHDR so only the interlace flag is wrong.
    interlaced.writeUInt32BE(crc32(interlaced.subarray(12, 29)) >>> 0, 29);
    expect(() => decodePng(interlaced)).toThrow(/interlace/i);
    const deep = handPng(1, 1, 6, [0, 1, 2, 3, 4]);
    deep[8 + 8 + 8] = 16;
    deep.writeUInt32BE(crc32(deep.subarray(12, 29)) >>> 0, 29);
    expect(() => decodePng(deep)).toThrow(/bit depth/i);
  });

  it('throws when the IEND chunk is missing (a file cut after its last IDAT)', () => {
    const png = encodePng(2, 2, noise(16, 3));
    const cut = png.subarray(0, png.length - 12); // drop the 12-byte IEND chunk
    expect(() => decodePng(cut)).toThrow(/IEND/);
  });

  it('throws on a zero width or height in the IHDR', () => {
    for (const [w, h] of [[0, 1], [1, 0]] as const) {
      const png = handPng(1, 1, 6, [0, 1, 2, 3, 4]);
      png.writeUInt32BE(w, 16);
      png.writeUInt32BE(h, 20);
      png.writeUInt32BE(crc32(png.subarray(12, 29)) >>> 0, 29);
      expect(() => decodePng(png)).toThrow(/size/i);
    }
  });
});

describe('shotdiff', () => {
  const img = (width: number, height: number, fill = 0) => ({ width, height, rgba: new Uint8Array(width * height * 4).fill(fill) });

  it('reports no difference for identical images', () => {
    const a = img(4, 3, 9);
    expect(diffImages(a, img(4, 3, 9))).toEqual({ count: 0, bbox: null });
  });

  it('counts differing pixels and their bounding box', () => {
    const a = img(10, 8);
    const b = img(10, 8);
    const set = (x: number, y: number, channel: number) => {
      b.rgba[(y * 10 + x) * 4 + channel] = 1;
    };
    set(2, 1, 0);
    set(7, 5, 3); // alpha alone counts
    set(4, 3, 1);
    set(4, 3, 2); // two channels of one pixel count once
    expect(diffImages(a, b)).toEqual({ count: 3, bbox: { x0: 2, y0: 1, x1: 7, y1: 5 } });
  });

  it('counts every pixel outside the overlap when sizes differ', () => {
    expect(diffImages(img(3, 2), img(4, 2))).toEqual({ count: 2, bbox: { x0: 3, y0: 0, x1: 3, y1: 1 } });
  });

  describe('compareDirs', () => {
    let root = '';
    afterEach(() => {
      if (root) rmSync(root, { recursive: true, force: true });
    });

    it('reports same / differ / missing and fails only for listed files', () => {
      root = mkdtempSync(path.join(tmpdir(), 'shotdiff-'));
      const A = path.join(root, 'a');
      const B = path.join(root, 'b');
      mkdirSync(path.join(A, 'ipad'), { recursive: true });
      mkdirSync(path.join(B, 'ipad'), { recursive: true });
      const plain = encodePng(2, 2, new Uint8Array(16));
      const changed = new Uint8Array(16);
      changed[4] = 200;
      writeFileSync(path.join(A, 'ipad', 'menu.png'), plain);
      writeFileSync(path.join(B, 'ipad', 'menu.png'), plain);
      writeFileSync(path.join(A, 'battle.png'), plain);
      writeFileSync(path.join(B, 'battle.png'), encodePng(2, 2, changed));
      writeFileSync(path.join(A, 'only-a.png'), plain);

      const all = compareDirs(A, B);
      expect(all.lines).toEqual([
        'battle.png: 1 px differ (1,0)-(1,0)',
        'ipad/menu.png: same',
        'only-a.png: missing',
      ]);
      expect(all.failed).toBe(true);

      const listed = compareDirs(A, B, ['# deterministic', '', 'ipad/menu.png']);
      expect(listed.failed).toBe(false);
      expect(compareDirs(A, B, ['ipad/menu.png', 'gone.png']).failed).toBe(true);
      expect(compareDirs(A, B, ['ipad/menu.png', 'gone.png']).lines).toContain('gone.png: missing');
    });

    it('the CLI prints one line per file and exits 1 only when a listed file differs or is missing', () => {
      root = mkdtempSync(path.join(tmpdir(), 'shotdiff-cli-'));
      const A = path.join(root, 'a');
      const B = path.join(root, 'b');
      mkdirSync(A);
      mkdirSync(B);
      const changed = new Uint8Array(16);
      changed[0] = 1;
      writeFileSync(path.join(A, 'same.png'), encodePng(2, 2, new Uint8Array(16)));
      writeFileSync(path.join(B, 'same.png'), encodePng(2, 2, new Uint8Array(16)));
      writeFileSync(path.join(A, 'live.png'), encodePng(2, 2, new Uint8Array(16)));
      writeFileSync(path.join(B, 'live.png'), encodePng(2, 2, changed));
      const list = path.join(root, 'deterministic.txt');
      writeFileSync(list, 'same.png\n');
      const cli = path.resolve(import.meta.dirname, '../../tools/shotdiff.mjs');
      const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

      const listedOnly = run(A, B, '--list', list);
      expect(listedOnly.stdout.trim().split('\n')).toEqual(['live.png: 1 px differ (0,0)-(0,0)', 'same.png: same']);
      expect(listedOnly.status).toBe(0);
      expect(run(A, B).status).toBe(1);
      writeFileSync(list, 'same.png\nlive.png\n');
      expect(run(A, B, '--list', list).status).toBe(1);
      expect(run(A).status).toBe(2);
    });

    /** Two folders: good.png identical, bad.png good in A and truncated in B. */
    const corruptPair = () => {
      root = mkdtempSync(path.join(tmpdir(), 'shotdiff-bad-'));
      const A = path.join(root, 'a');
      const B = path.join(root, 'b');
      mkdirSync(A);
      mkdirSync(B);
      const good = encodePng(2, 2, new Uint8Array(16));
      writeFileSync(path.join(A, 'good.png'), good);
      writeFileSync(path.join(B, 'good.png'), good);
      writeFileSync(path.join(A, 'bad.png'), good);
      writeFileSync(path.join(B, 'bad.png'), good.subarray(0, 20));
      return { A, B };
    };

    it('reports an unreadable PNG per file and fails only when it is listed', () => {
      const { A, B } = corruptPair();
      const unlisted = compareDirs(A, B, ['good.png']);
      expect(unlisted.lines[0]).toMatch(/^bad\.png: unreadable \(.*png: .*\)$/);
      expect(unlisted.lines[1]).toBe('good.png: same');
      expect(unlisted.failed).toBe(false);
      expect(compareDirs(A, B, ['good.png', 'bad.png']).failed).toBe(true);
    });

    it('the CLI keeps going past an unreadable PNG: exit 0 when unlisted, exit 1 with a clear line when listed', () => {
      const { A, B } = corruptPair();
      const cli = path.resolve(import.meta.dirname, '../../tools/shotdiff.mjs');
      const list = path.join(root, 'list.txt');
      writeFileSync(list, 'good.png\n');
      const ok = spawnSync(process.execPath, [cli, A, B, '--list', list], { encoding: 'utf8' });
      expect(ok.status).toBe(0);
      expect(ok.stdout).toMatch(/^bad\.png: unreadable \(/m);
      expect(ok.stdout).toMatch(/^good\.png: same$/m);
      writeFileSync(list, 'good.png\nbad.png\n');
      const bad = spawnSync(process.execPath, [cli, A, B, '--list', list], { encoding: 'utf8' });
      expect(bad.status).toBe(1);
      expect(bad.stdout).toMatch(/^bad\.png: unreadable \(png: truncated/m);
      expect(bad.stdout).toMatch(/^good\.png: same$/m);
      expect(bad.stderr).not.toMatch(/\n\s+at /); // no stack trace
    });

    it('the CLI exits 2 with a message, not a stack trace, for a missing list file or folder', () => {
      const { A, B } = corruptPair();
      const cli = path.resolve(import.meta.dirname, '../../tools/shotdiff.mjs');
      const noList = spawnSync(process.execPath, [cli, A, B, '--list', path.join(root, 'nope.txt')], { encoding: 'utf8' });
      expect(noList.status).toBe(2);
      expect(noList.stderr).toMatch(/nope\.txt/);
      expect(noList.stderr).not.toMatch(/\n\s+at /);
      const noDir = spawnSync(process.execPath, [cli, A, path.join(root, 'nodir')], { encoding: 'utf8' });
      expect(noDir.status).toBe(2);
      expect(noDir.stderr).toMatch(/nodir/);
      expect(noDir.stderr).not.toMatch(/\n\s+at /);
    });

    it('normalises list entries with a leading ./ or backslashes', () => {
      root = mkdtempSync(path.join(tmpdir(), 'shotdiff-norm-'));
      const A = path.join(root, 'a');
      const B = path.join(root, 'b');
      mkdirSync(path.join(A, 'ipad'), { recursive: true });
      mkdirSync(path.join(B, 'ipad'), { recursive: true });
      const plain = encodePng(2, 2, new Uint8Array(16));
      writeFileSync(path.join(A, 'ipad', 'menu.png'), plain);
      writeFileSync(path.join(B, 'ipad', 'menu.png'), plain);
      for (const entry of ['./ipad/menu.png', 'ipad\\menu.png', '.\\ipad\\menu.png']) {
        const out = compareDirs(A, B, [entry]);
        expect(out.lines).toEqual(['ipad/menu.png: same']);
        expect(out.failed).toBe(false);
      }
    });

    it('states a size change explicitly', () => {
      root = mkdtempSync(path.join(tmpdir(), 'shotdiff-size-'));
      const A = path.join(root, 'a');
      const B = path.join(root, 'b');
      mkdirSync(A);
      mkdirSync(B);
      writeFileSync(path.join(A, 'tall.png'), encodePng(2, 2, new Uint8Array(16)));
      writeFileSync(path.join(B, 'tall.png'), encodePng(2, 3, new Uint8Array(24)));
      expect(compareDirs(A, B).lines).toEqual(['tall.png: 2 px differ (0,2)-(1,2) [size 2x2 vs 2x3]']);
    });
  });
});
