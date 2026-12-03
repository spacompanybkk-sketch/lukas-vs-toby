// A tiny PNG encoder and decoder with no dependency beyond node:zlib.
//
// encodePng writes 8-bit RGBA, non-interlaced, filter 0 on every row.
// decodePng reads 8-bit RGB or RGBA, non-interlaced, with any of the five row filters, which
// covers the screenshots Playwright and Chromium write. Anything else throws rather than guess.
import { deflateSync, inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** CRC-32 as PNG uses it (over chunk type + data). */
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  Buffer.from(data.buffer, data.byteOffset, data.length).copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/**
 * @param {number} width
 * @param {number} height
 * @param {Uint8Array} rgba width * height * 4 bytes, row-major
 * @returns {Buffer}
 */
export function encodePng(width, height, rgba) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new Error(`png: bad size ${width}x${height}`);
  }
  const stride = width * 4;
  if (rgba.length !== stride * height) throw new Error(`png: expected ${stride * height} bytes, got ${rgba.length}`);
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type RGBA
  // compression 0, filter method 0, interlace 0
  return Buffer.concat([SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

/**
 * @param {Uint8Array} buf the PNG file
 * @returns {{ width: number, height: number, rgba: Uint8Array }}
 */
export function decodePng(buf) {
  const bytes = Buffer.from(buf.buffer, buf.byteOffset, buf.length);
  if (bytes.length < 8 || !bytes.subarray(0, 8).equals(SIGNATURE)) throw new Error('png: not a PNG (bad signature)');

  let width = 0;
  let height = 0;
  let colorType = -1;
  const idat = [];
  let sawEnd = false;
  for (let pos = 8; pos < bytes.length && !sawEnd; ) {
    if (pos + 12 > bytes.length) throw new Error('png: truncated chunk header');
    const length = bytes.readUInt32BE(pos);
    const type = bytes.toString('latin1', pos + 4, pos + 8);
    const end = pos + 8 + length;
    if (end + 4 > bytes.length) throw new Error(`png: truncated ${type} chunk`);
    if (crc32(bytes.subarray(pos + 4, end)) !== bytes.readUInt32BE(end)) throw new Error(`png: bad CRC in ${type} chunk`);
    const data = bytes.subarray(pos + 8, end);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (width === 0 || height === 0) throw new Error(`png: bad size ${width}x${height} in IHDR`);
      const depth = data[8];
      colorType = data[9];
      if (depth !== 8) throw new Error(`png: unsupported bit depth ${depth} (only 8)`);
      if (colorType !== 2 && colorType !== 6) throw new Error(`png: unsupported colour type ${colorType} (only RGB or RGBA)`);
      if (data[10] !== 0 || data[11] !== 0) throw new Error('png: unsupported compression or filter method');
      if (data[12] !== 0) throw new Error('png: interlaced images are not supported');
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      sawEnd = true;
    }
    pos = end + 4;
  }
  if (colorType === -1) throw new Error('png: no IHDR chunk');
  if (idat.length === 0) throw new Error('png: no IDAT chunk');
  if (!sawEnd) throw new Error('png: no IEND chunk (file is truncated)');

  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = inflateSync(Buffer.concat(idat));
  if (raw.length < (stride + 1) * height) throw new Error('png: image data is too short');

  const px = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const row = y * stride;
    const prev = row - stride;
    for (let i = 0; i < stride; i += 1) {
      const x = raw[src + i];
      const a = i >= bpp ? px[row + i - bpp] : 0;
      const b = y > 0 ? px[prev + i] : 0;
      const c = y > 0 && i >= bpp ? px[prev + i - bpp] : 0;
      let value;
      switch (filter) {
        case 0: value = x; break;
        case 1: value = x + a; break;
        case 2: value = x + b; break;
        case 3: value = x + ((a + b) >> 1); break;
        case 4: value = x + paeth(a, b, c); break;
        default: throw new Error(`png: bad filter type ${filter} on row ${y}`);
      }
      px[row + i] = value & 0xff;
    }
  }

  if (bpp === 4) return { width, height, rgba: px };
  const rgba = new Uint8Array(width * height * 4);
  for (let p = 0, q = 0; p < px.length; p += 3, q += 4) {
    rgba[q] = px[p];
    rgba[q + 1] = px[p + 1];
    rgba[q + 2] = px[p + 2];
    rgba[q + 3] = 255;
  }
  return { width, height, rgba };
}
