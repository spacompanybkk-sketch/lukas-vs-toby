// The phone fit rules, as pure functions over what e2e/phone/fit.ts and helpers.ts read from a
// page (spec §2 and §12.1, the tap table of §6.4). No Playwright here: tests/e2e/phoneRules.test.ts
// runs them on made-up boxes and pictures.

/** No interactive element on a phone is under this on its short side (spec §6.4). */
export const TAP_FLOOR = 44;
/** The kid rule: primary buttons, the hero, tiles and cards in small hands (spec §6.4). */
export const KID_TAP = 64;
/** Layout boxes land on fractions of a pixel; this much is not a miss. */
export const EPS = 0.5;

export interface Box { left: number; top: number; right: number; bottom: number }

/** The page as the audit reads it: the layout viewport, the gutters (px) and the page's scroll size. */
export interface FitView {
  width: number;
  height: number;
  gutterX: number;
  gutterTop: number;
  gutterBottom: number;
  scrollWidth: number;
  scrollHeight: number;
}

/** One visible interactive element. */
export interface FitTarget { name: string; box: Box; primary: boolean }

/** One visible element that clips its own text (`overflow: hidden` or `clip` on an axis). */
export interface ClipCandidate {
  name: string;
  clipX: boolean;
  clipY: boolean;
  scrollWidth: number;
  clientWidth: number;
  scrollHeight: number;
  clientHeight: number;
}

export interface FitReading {
  view: FitView;
  targets: FitTarget[];
  clips: ClipCandidate[];
  /** How many visible elements each primary selector matched. */
  primaryCounts: Record<string, number>;
}

const px = (n: number): string => String(Math.round(n * 10) / 10);
const size = (b: Box): string => `${px(b.right - b.left)}x${px(b.bottom - b.top)} at ${px(b.left)},${px(b.top)}`;

/**
 * Everything wrong with a screen's fit, one line each (empty when it fits):
 * - a target outside the viewport, or inside it but in a gutter;
 * - a target under 44 on its short side, or a primary target under 64;
 * - a primary selector that matched nothing visible (a typo must not pass);
 * - the page scrolling either way;
 * - text clipped by its own overflow.
 */
export function fitProblems({ view, targets, clips, primaryCounts }: FitReading): string[] {
  const out: string[] = [];
  const { width: w, height: h } = view;
  for (const { name, box, primary } of targets) {
    const outside = box.left < -EPS || box.top < -EPS || box.right > w + EPS || box.bottom > h + EPS;
    if (outside) out.push(`${name}: outside the ${w}x${h} viewport (${size(box)})`);
    else if (
      box.left < view.gutterX - EPS || box.right > w - view.gutterX + EPS
      || box.top < view.gutterTop - EPS || box.bottom > h - view.gutterBottom + EPS
    ) {
      out.push(`${name}: in the gutters x ${px(view.gutterX)} top ${px(view.gutterTop)} bottom ${px(view.gutterBottom)} (${size(box)})`);
    }
    const short = Math.min(box.right - box.left, box.bottom - box.top);
    const floor = primary ? KID_TAP : TAP_FLOOR;
    if (short < floor - EPS) out.push(`${name}: short side ${px(short)} < ${floor}${primary ? ' (primary)' : ''} (${size(box)})`);
  }
  for (const [selector, n] of Object.entries(primaryCounts)) {
    if (n === 0) out.push(`primary ${selector}: nothing visible matches`);
  }
  if (view.scrollWidth > w + EPS || view.scrollHeight > h + EPS) {
    out.push(`the page scrolls: ${px(view.scrollWidth)}x${px(view.scrollHeight)} in a ${w}x${h} viewport`);
  }
  for (const c of clips) {
    if (c.clipX && c.scrollWidth > c.clientWidth + 1) out.push(`${c.name}: text clipped across (${c.scrollWidth} > ${c.clientWidth})`);
    if (c.clipY && c.scrollHeight > c.clientHeight + 1) out.push(`${c.name}: text clipped down (${c.scrollHeight} > ${c.clientHeight})`);
  }
  return out;
}

/** What `expectFullBleed` reads: the layout viewport and the four boxes that must each equal it. */
export interface BleedReading {
  width: number;
  height: number;
  boxes: Record<'html' | 'body' | 'canvas' | 'ui', Box | null>;
  scrollWidth: number;
  scrollHeight: number;
  /** scrollX, scrollY and the scrolling elements' offsets after a forced scroll and a swipe. */
  scrolled: Record<string, number>;
}

/** Everything that keeps the page from filling the screen edge to edge (spec §2), one line each. */
export function bleedProblems(r: BleedReading): string[] {
  const out: string[] = [];
  for (const [name, b] of Object.entries(r.boxes)) {
    if (b === null) {
      out.push(`${name}: missing`);
      continue;
    }
    if (Math.abs(b.left) > EPS || Math.abs(b.top) > EPS || Math.abs(b.right - r.width) > EPS || Math.abs(b.bottom - r.height) > EPS) {
      out.push(`${name}: ${size(b)}, not the ${r.width}x${r.height} viewport`);
    }
  }
  if (r.scrollWidth > r.width + EPS || r.scrollHeight > r.height + EPS) {
    out.push(`the page scrolls: ${px(r.scrollWidth)}x${px(r.scrollHeight)} in a ${r.width}x${r.height} viewport`);
  }
  for (const [name, v] of Object.entries(r.scrolled)) {
    if (Math.abs(v) > EPS) out.push(`${name} moved to ${px(v)}`);
  }
  return out;
}

export interface Rgba { width: number; height: number; rgba: Uint8Array }

/**
 * Bands of the page background along the picture's edges (spec §2 "no strips"). The page is shot
 * with its background painted `sentinel`, so any of it that shows is a place nothing covers. A band
 * is `minRun` or more sentinel pixels in a row along one of the `depth` outermost lines of an edge
 * (a lone resampled pixel is not a strip). Returns one line per edge line holding a band.
 */
export function edgeBands(
  pic: Rgba, sentinel: readonly [number, number, number], { depth = 2, minRun = 8, tolerance = 24 } = {},
): string[] {
  const { width: w, height: h, rgba } = pic;
  const isBg = (x: number, y: number): boolean => {
    const i = (y * w + x) * 4;
    return Math.abs((rgba[i] ?? 0) - sentinel[0]) <= tolerance
      && Math.abs((rgba[i + 1] ?? 0) - sentinel[1]) <= tolerance
      && Math.abs((rgba[i + 2] ?? 0) - sentinel[2]) <= tolerance;
  };
  const out: string[] = [];
  const scan = (label: string, n: number, at: (k: number) => [number, number]): void => {
    let run = 0;
    let longest = 0;
    let count = 0;
    for (let k = 0; k < n; k++) {
      const [x, y] = at(k);
      if (isBg(x, y)) {
        run += 1;
        count += 1;
        longest = Math.max(longest, run);
      } else run = 0;
    }
    if (longest >= minRun) out.push(`${label}: ${count} px of page background (longest run ${longest})`);
  };
  for (let d = 0; d < Math.min(depth, h, w); d++) {
    scan(`top row ${d}`, w, (k) => [k, d]);
    scan(`bottom row ${h - 1 - d}`, w, (k) => [k, h - 1 - d]);
    scan(`left column ${d}`, h, (k) => [d, k]);
    scan(`right column ${w - 1 - d}`, h, (k) => [w - 1 - d, k]);
  }
  return out;
}
