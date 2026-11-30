import { describe, expect, it } from 'vitest';
import { KID_TAP, TAP_FLOOR, bleedProblems, edgeBands, fitProblems } from '../../e2e/phone/rules';
import type { BleedReading, Box, FitReading, FitTarget } from '../../e2e/phone/rules';

// The phone fit audit's rules (e2e/phone/rules.ts), on made-up boxes and pictures: what the
// browser specs (e2e/phone/*.spec.ts) then hold every screen to.

const VIEW = { width: 667, height: 375, gutterX: 10, gutterTop: 6, gutterBottom: 6, scrollWidth: 667, scrollHeight: 375 };
const box = (left: number, top: number, w: number, h: number): Box => ({ left, top, right: left + w, bottom: top + h });
const target = (b: Box, primary = false, name = 'button[data-action="x"]'): FitTarget => ({ name, box: b, primary });
const reading = (over: Partial<FitReading> = {}): FitReading => ({ view: VIEW, targets: [], clips: [], primaryCounts: {}, ...over });

describe('fitProblems', () => {
  it('a 44 px button inside the gutters fits; a 64 px primary fits', () => {
    expect(fitProblems(reading({ targets: [target(box(10, 6, 44, 44)), target(box(100, 100, 120, 64), true)] }))).toEqual([]);
  });

  it('the floor is 44 on the short side, 64 for a primary, with half a pixel of rounding', () => {
    expect(TAP_FLOOR).toBe(44);
    expect(KID_TAP).toBe(64);
    expect(fitProblems(reading({ targets: [target(box(100, 100, 200, 43.4))] }))).toEqual([
      expect.stringContaining('short side 43.4 < 44'),
    ]);
    expect(fitProblems(reading({ targets: [target(box(100, 100, 43.6, 200))] }))).toEqual([]);
    expect(fitProblems(reading({ targets: [target(box(100, 100, 200, 63), true)] }))).toEqual([
      expect.stringContaining('short side 63 < 64 (primary)'),
    ]);
  });

  it('a box past any edge is outside the viewport; one inside it but in a gutter says so', () => {
    expect(fitProblems(reading({ targets: [target(box(640, 100, 44, 44))] }))).toEqual([expect.stringContaining('outside the 667x375 viewport')]);
    expect(fitProblems(reading({ targets: [target(box(100, -2, 44, 44))] }))).toEqual([expect.stringContaining('outside')]);
    expect(fitProblems(reading({ targets: [target(box(100, 340, 44, 44))] }))).toEqual([expect.stringContaining('outside')]);
    // Inside the window, but in the 10 px side gutter, the 6 px top or the 6 px bottom.
    for (const b of [box(5, 100, 44, 44), box(620, 100, 44, 44), box(100, 3, 44, 44), box(100, 328, 44, 44)]) {
      expect(fitProblems(reading({ targets: [target(b)] }))).toEqual([expect.stringContaining('in the gutters')]);
    }
    // Exactly on the gutter lines is inside.
    expect(fitProblems(reading({ targets: [target(box(10, 6, 44, 44)), target(box(613, 325, 44, 44))] }))).toEqual([]);
  });

  it('simulated notch insets move the gutters', () => {
    const notch = { ...VIEW, width: 932, height: 430, gutterX: 59, gutterBottom: 21, scrollWidth: 932, scrollHeight: 430 };
    expect(fitProblems(reading({ view: notch, targets: [target(box(30, 100, 44, 44))] }))).toEqual([expect.stringContaining('in the gutters x 59')]);
    expect(fitProblems(reading({ view: notch, targets: [target(box(100, 380, 44, 44))] }))).toEqual([expect.stringContaining('bottom 21')]);
    expect(fitProblems(reading({ view: notch, targets: [target(box(59, 365, 44, 44))] }))).toEqual([]);
  });

  it('a primary selector that matches nothing visible is a problem, not a pass', () => {
    expect(fitProblems(reading({ primaryCounts: { '[data-action="play"]': 0, '[data-action="start"]': 1 } }))).toEqual([
      'primary [data-action="play"]: nothing visible matches',
    ]);
  });

  it('a page that scrolls either way is a problem', () => {
    expect(fitProblems(reading({ view: { ...VIEW, scrollWidth: 700 } }))).toEqual([expect.stringContaining('the page scrolls: 700x375')]);
    expect(fitProblems(reading({ view: { ...VIEW, scrollHeight: 376 } }))).toEqual([expect.stringContaining('the page scrolls')]);
  });

  it('text clipped by its own overflow, on the axis it clips, more than a pixel', () => {
    const clip = { name: 'span.btn__label', clipX: true, clipY: false, scrollWidth: 80, clientWidth: 60, scrollHeight: 30, clientHeight: 10 };
    expect(fitProblems(reading({ clips: [clip] }))).toEqual(['span.btn__label: text clipped across (80 > 60)']);
    expect(fitProblems(reading({ clips: [{ ...clip, clipX: false, clipY: true }] }))).toEqual(['span.btn__label: text clipped down (30 > 10)']);
    expect(fitProblems(reading({ clips: [{ ...clip, scrollWidth: 61 }] }))).toEqual([]);
  });
});

describe('bleedProblems', () => {
  const full = box(0, 0, 667, 375);
  const ok: BleedReading = {
    width: 667, height: 375, boxes: { html: full, body: full, canvas: full, ui: full },
    scrollWidth: 667, scrollHeight: 375, scrolled: { scrollX: 0, scrollY: 0 },
  };

  it('all four boxes equal to the viewport, no scroll: nothing to say', () => {
    expect(bleedProblems(ok)).toEqual([]);
  });

  it('a box short of the viewport by a pixel, or missing, is named', () => {
    expect(bleedProblems({ ...ok, boxes: { ...ok.boxes, canvas: box(0, 0, 667, 374) } })).toEqual([
      expect.stringMatching(/^canvas: 667x374 at 0,0, not the 667x375 viewport$/),
    ]);
    expect(bleedProblems({ ...ok, boxes: { ...ok.boxes, ui: null } })).toEqual(['ui: missing']);
    expect(bleedProblems({ ...ok, boxes: { ...ok.boxes, body: box(0, 20, 667, 375) } })).toEqual([expect.stringContaining('body:')]);
  });

  it('a scrollable page, or one a forced scroll or a swipe moved, is named', () => {
    expect(bleedProblems({ ...ok, scrollHeight: 431 })).toEqual([expect.stringContaining('the page scrolls')]);
    expect(bleedProblems({ ...ok, scrolled: { scrollX: 0, scrollY: 56 } })).toEqual(['scrollY moved to 56']);
  });
});

describe('edgeBands', () => {
  const MAGENTA = [255, 0, 255] as const;
  /** A w×h sky picture with `paint(x, y)` pixels in the page background. */
  function pic(w: number, h: number, paint: (x: number, y: number) => boolean) {
    const rgba = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const bg = paint(x, y);
        rgba[i] = bg ? 255 : 94;
        rgba[i + 1] = bg ? 0 : 200;
        rgba[i + 2] = 255;
        rgba[i + 3] = 255;
      }
    }
    return { width: w, height: h, rgba };
  }

  it('a picture covered to every edge has no band', () => {
    expect(edgeBands(pic(40, 20, () => false), MAGENTA)).toEqual([]);
  });

  it('a strip down the right edge (a notch gap) shows in both outer columns', () => {
    const out = edgeBands(pic(40, 20, (x, y) => x >= 38 && y < 12), MAGENTA);
    expect(out).toEqual([
      'right column 39: 12 px of page background (longest run 12)',
      'right column 38: 12 px of page background (longest run 12)',
    ]);
  });

  it('a strip along the bottom (the address bar gap) shows', () => {
    expect(edgeBands(pic(40, 20, (_x, y) => y === 19), MAGENTA)).toEqual([expect.stringMatching(/^bottom row 19: 40 px/)]);
  });

  it('a few scattered resampled pixels are not a band; a deeper line is not looked at', () => {
    expect(edgeBands(pic(40, 20, (x, y) => y === 0 && x % 3 === 0), MAGENTA)).toEqual([]);
    expect(edgeBands(pic(40, 20, (_x, y) => y === 2), MAGENTA)).toEqual([]);
  });
});
