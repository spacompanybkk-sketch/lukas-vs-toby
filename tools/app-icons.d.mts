// Types for tools/app-icons.mjs, so TypeScript tests can import it.
import type { DecodedPng } from './png.mjs';

export const SKY: string;
export function grid(): string[];
export function renderIcon(size: number, maskable: boolean): DecodedPng;
export const ICON_FILES: { file: string; size: number; maskable: boolean }[];
