// Types for tools/shotdiff.mjs, so TypeScript tests can import it.
import type { DecodedPng } from './png.mjs';

export interface ImageDiff {
  count: number;
  bbox: { x0: number; y0: number; x1: number; y1: number } | null;
}
export function diffImages(a: DecodedPng, b: DecodedPng): ImageDiff;
export function compareDirs(dirA: string, dirB: string, listLines?: string[]): { lines: string[]; failed: boolean };
