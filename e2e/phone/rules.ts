// The phone fit rules, as pure functions over what e2e/phone/fit.ts and helpers.ts read from a
// page (spec §2 and §12.1, the tap table of §6.4). No Playwright here: tests/tools/phoneRules.test.ts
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

/**
 * A box and the part of it a child can see: `visible` is the box cut by every ancestor that clips
 * its overflow (up to `#ui`), null when nothing of it shows; `clippedBy` names the ancestor that
 * cut the most.
 */
export interface Seen { name: string; box: Box; visible: Box | null; clippedBy: string | null }

/** One visible interactive element, with the audit selectors (`min`) it matched. */
export interface FitTarget extends Seen { matched: string[] }

/**
 * Something a child reads or looks at: an element with text of its own, or a picture. A text
 * holder is measured by its text (`text`: the boxes of its own text nodes' lines), not by its
 * element box, so words that run past a holder that does not clip, into an ancestor that does,
 * still count as cut (I3b). `clip` is the rectangle its clipping ancestors leave (reaching far off
 * screen on an axis nothing clips); `clippedBy` the innermost ancestor that cuts it.
 */
export interface FitReader {
  name: string;
  kind: 'text' | 'picture';
  box: Box;
  text: Box[];
  clip: Box;
  clippedBy: string | null;
  /**
   * The holder's computed line-height in px, or null when it is `normal`. A Range box is the font's
   * ascent + descent (1.143 em for Lilita One), taller than a `line-height: 1` line box (I5).
   */
  lineHeight?: number | null;
}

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

/** One visible element that scrolls its own content (`overflow: auto` or `scroll`). */
export interface Scroller { name: string; scrollWidth: number; clientWidth: number; scrollHeight: number; clientHeight: number }

export interface FitReading {
  view: FitView;
  targets: FitTarget[];
  readers: FitReader[];
  clips: ClipCandidate[];
  scrollers: Scroller[];
  /** How many visible elements each selector of the rules matched (`min` keys and `apart` sides). */
  counts: Record<string, number>;
  /** The visible boxes of each `apart` selector. */
  groups: Record<string, { name: string; box: Box }[]>;
}

/** A minimum size: a number is the short side; `{ w, h }` is the width and the height. */
export type MinSize = number | { w?: number; h?: number };

export interface FitRules {
  /** Per-selector minimums on top of the 44 px floor (`primary` in auditFit adds 64 each). */
  min?: Record<string, MinSize>;
  /** Pairs [a, b]: no visible a may overlap any visible b (the selected hero vs the top strip). */
  apart?: [string, string][];
}

export interface AuditOptions {
  /** Selectors held to the kid rule (64 px on the short side): PLAY, START, ▶ next, tiles, stones… */
  primary?: string[];
  /**
   * Per-selector minimums on top of the 44 px floor: a number is the short side (cards in hands of
   * 9–10 ≥ 52, PIN keys ≥ 56), `{ w, h }` the width and the height. Elements a key matches are
   * audited as tap targets even if AUDIT_SELECTOR misses them.
   */
  min?: Record<string, MinSize>;
  /** Pairs [a, b] that must not overlap, e.g. the selected hero and the top strip. */
  apart?: [string, string][];
  /** Selectors left out of the audit, with everything inside them; each with the reason in the calling spec (keep this rare). */
  skip?: string[];
}

/** The rules an options object asks for: `primary` is `min` 64 (the larger wins if both name a selector). */
export function rulesFor({ primary = [], min = {}, apart = [] }: AuditOptions): FitRules {
  const all: Record<string, MinSize> = { ...min };
  for (const sel of primary) {
    const m = all[sel];
    all[sel] = m === undefined ? KID_TAP : typeof m === 'number' ? Math.max(m, KID_TAP) : { w: Math.max(m.w ?? 0, KID_TAP), h: Math.max(m.h ?? 0, KID_TAP) };
  }
  return { min: all, apart };
}

const px = (n: number): string => String(Math.round(n * 10) / 10);
const size = (b: Box): string => `${px(b.right - b.left)}x${px(b.bottom - b.top)} at ${px(b.left)},${px(b.top)}`;
const wide = (b: Box): number => b.right - b.left;
const tall = (b: Box): number => b.bottom - b.top;
/** The part of `a` inside `b`, or null when they do not meet (by more than EPS each way). */
export function intersect(a: Box, b: Box): Box | null {
  const r = { left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) };
  return wide(r) > EPS && tall(r) > EPS ? r : null;
}
/** The smallest box holding all of `boxes`. */
export function union(boxes: Box[]): Box | null {
  if (boxes.length === 0) return null;
  return {
    left: Math.min(...boxes.map((b) => b.left)), top: Math.min(...boxes.map((b) => b.top)),
    right: Math.max(...boxes.map((b) => b.right)), bottom: Math.max(...boxes.map((b) => b.bottom)),
  };
}

/**
 * Each line's text box cut down, about its middle, to the line-height when that is a number
 * smaller than the box (I5): the line box is what the layout places, and the font's ascent and
 * descent overshoot it at `line-height` ≤ ~1.1 without any glyph being cut.
 */
export function lineBoxes(rects: Box[], lineHeight: number | null | undefined): Box[] {
  if (lineHeight === null || lineHeight === undefined || !Number.isFinite(lineHeight) || lineHeight <= 0) return rects;
  return rects.map((r) => {
    const over = tall(r) - lineHeight;
    return over > 0 ? { ...r, top: r.top + over / 2, bottom: r.bottom - over / 2 } : r;
  });
}

/** A reader as seen: its extent (its text's line boxes, else its box) cut by its clip rectangle. */
export function readerSeen(rd: FitReader): Seen {
  const extent = (rd.kind === 'text' ? union(lineBoxes(rd.text, rd.lineHeight)) : null) ?? rd.box;
  return { name: rd.name, box: extent, visible: intersect(extent, rd.clip), clippedBy: rd.clippedBy };
}

/** The visible part is smaller than the box by more than `by` on some side. */
const cut = (s: Seen, by: number): boolean => s.visible !== null
  && (s.visible.left - s.box.left > by || s.visible.top - s.box.top > by || s.box.right - s.visible.right > by || s.box.bottom - s.visible.bottom > by);

/**
 * Everything wrong with a screen's fit, one line each (empty when it fits):
 * - a target cut off or hidden by a clipping ancestor;
 * - a target outside the viewport, or inside it but in a gutter;
 * - a target's visible part under 44 on its short side, or under a `min` it matched;
 * - something read or looked at (text, a picture) running off the screen or into the gutters,
 *   and text cut off by a clipping ancestor or by its own overflow;
 * - a panel that scrolls inside, or the page scrolling either way;
 * - an `apart` pair overlapping;
 * - a rules selector that matched nothing visible (a typo must not pass).
 */
export function fitProblems(r: FitReading, rules: FitRules = {}): string[] {
  const { view, targets, readers, clips, scrollers, counts, groups } = r;
  const out: string[] = [];
  const { width: w, height: h } = view;
  const where = (name: string, b: Box, what: string): void => {
    if (b.left < -EPS || b.top < -EPS || b.right > w + EPS || b.bottom > h + EPS) out.push(`${name}: ${what} outside the ${w}x${h} viewport (${size(b)})`);
    else if (
      b.left < view.gutterX - EPS || b.right > w - view.gutterX + EPS
      || b.top < view.gutterTop - EPS || b.bottom > h - view.gutterBottom + EPS
    ) {
      out.push(`${name}: ${what} in the gutters x ${px(view.gutterX)} top ${px(view.gutterTop)} bottom ${px(view.gutterBottom)} (${size(b)})`);
    }
  };
  for (const t of targets) {
    if (t.visible === null) {
      out.push(`${t.name}: hidden by ${t.clippedBy ?? 'a clipping ancestor'} (${size(t.box)})`);
      continue;
    }
    if (cut(t, EPS)) out.push(`${t.name}: cut off by ${t.clippedBy} (visible ${size(t.visible)} of ${size(t.box)})`);
    where(t.name, t.box, 'tap target');
    const v = t.visible;
    const short = Math.min(wide(v), tall(v));
    if (short < TAP_FLOOR - EPS) out.push(`${t.name}: short side ${px(short)} < ${TAP_FLOOR} (${size(v)})`);
    for (const sel of t.matched) {
      const m = rules.min?.[sel];
      if (m === undefined) continue;
      if (typeof m === 'number') {
        if (short < m - EPS) out.push(`${t.name}: short side ${px(short)} < ${m} (${sel}) (${size(v)})`);
      } else {
        if (m.w !== undefined && wide(v) < m.w - EPS) out.push(`${t.name}: width ${px(wide(v))} < ${m.w} (${sel}) (${size(v)})`);
        if (m.h !== undefined && tall(v) < m.h - EPS) out.push(`${t.name}: height ${px(tall(v))} < ${m.h} (${sel}) (${size(v)})`);
      }
    }
  }
  for (const rd of readers) {
    const sr = readerSeen(rd);
    if (rd.kind === 'text' && sr.visible === null) out.push(`${rd.name}: text hidden by ${rd.clippedBy ?? 'a clipping ancestor'} (${size(sr.box)})`);
    else if (rd.kind === 'text' && cut(sr, 1)) out.push(`${rd.name}: text cut off by ${rd.clippedBy} (visible ${size(sr.visible!)} of ${size(sr.box)})`);
    if (sr.visible !== null) where(rd.name, sr.visible, rd.kind);
  }
  for (const c of clips) {
    if (c.clipX && c.scrollWidth > c.clientWidth + 1) out.push(`${c.name}: text clipped across (${c.scrollWidth} > ${c.clientWidth})`);
    if (c.clipY && c.scrollHeight > c.clientHeight + 1) out.push(`${c.name}: text clipped down (${c.scrollHeight} > ${c.clientHeight})`);
  }
  for (const s of scrollers) {
    if (s.scrollWidth > s.clientWidth + 1 || s.scrollHeight > s.clientHeight + 1) {
      out.push(`${s.name}: scrolls inside (${s.scrollWidth}x${s.scrollHeight} of content in ${s.clientWidth}x${s.clientHeight})`);
    }
  }
  if (view.scrollWidth > w + EPS || view.scrollHeight > h + EPS) {
    out.push(`the page scrolls: ${px(view.scrollWidth)}x${px(view.scrollHeight)} in a ${w}x${h} viewport`);
  }
  for (const [a, b] of rules.apart ?? []) {
    for (const x of groups[a] ?? []) {
      for (const y of groups[b] ?? []) {
        const meet = intersect(x.box, y.box);
        if (meet) out.push(`${x.name} overlaps ${y.name} by ${px(wide(meet))}x${px(tall(meet))} (${a} apart from ${b})`);
      }
    }
  }
  const asked = [...Object.keys(rules.min ?? {}), ...(rules.apart ?? []).flat()];
  for (const sel of new Set(asked)) {
    if ((counts[sel] ?? 0) === 0) out.push(`${sel}: nothing visible matches`);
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
