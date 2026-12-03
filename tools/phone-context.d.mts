// Types for tools/phone-context.mjs, so TypeScript tests can import it.
export interface Insets { t: number; r: number; b: number; l: number }
export interface Viewport { width: number; height: number }
export interface PhoneSize extends Viewport { name: string; insets: Insets | null }
export interface PhoneContextOptions {
  viewport: Viewport;
  screen: Viewport;
  deviceScaleFactor: number;
  hasTouch: true;
  isMobile: true;
  userAgent: string;
}
export const PHONE_UA: string;
export const IPHONE_UA: string;
export const PHONE_DPR: number;
export const PHONE_SIZES: PhoneSize[];
export function phoneContextOptions(viewport: Viewport, options?: { iphone?: boolean }): PhoneContextOptions;
export function shotPageOptions(
  scenario: { device?: 'phone'; iphone?: boolean; viewport?: Viewport },
  defaultViewport: Viewport,
): PhoneContextOptions | { viewport: Viewport; deviceScaleFactor: 1 };
export function insetsInit(i: Insets): void;
export function preparePhonePage(
  page: { addInitScript: (fn: (arg: never) => void, arg: unknown) => Promise<void> },
  options?: { iphone?: boolean; insets?: Insets | null },
): Promise<void>;
export const PHONE_FLOOR_TENTHS: number;
export function phonePageProblem(page: { device: string | null; quality: string | null; minTenths: number | null }): string | null;
