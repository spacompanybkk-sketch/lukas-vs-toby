// Types for tools/png.mjs, so TypeScript tests can import it.
export interface DecodedPng {
  width: number;
  height: number;
  rgba: Uint8Array;
}
export function encodePng(width: number, height: number, rgba: Uint8Array): Buffer;
export function decodePng(buf: Uint8Array): DecodedPng;
