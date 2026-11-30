import { describe, expect, it } from 'vitest';
import { KID_TAP, TAP_FLOOR, bleedProblems, edgeBands, fitProblems, intersect, rulesFor } from '../../e2e/phone/rules';
import type { BleedReading, Box, FitReader, FitReading, FitTarget } from '../../e2e/phone/rules';

// The phone fit audit's rules (e2e/phone/rules.ts), on made-up boxes and pictures: what the
// browser specs (e2e/phone/*.spec.ts) then hold every screen to.

const VIEW = { width: 667, height: 375, gutterX: 10, gutterTop: 6, gutterBottom: 6, scrollWidth: 667, scrollHeight: 375 };
const box = (left: number, top: number, w: number, h: number): Box => ({ left, top, right: left + w, bottom: top + h });
const target = (b: Box, matched: string[] = [], name = 'button[data-action="x"]', visible: Box | null = b, clippedBy: string | null = null): FitTarget =>
  ({ name, box: b, visible, clippedBy, matched });
/** Nothing clips: the clip rectangle reaches far past the screen every way. */
const OPEN: Box = { left: -1e9, top: -1e9, right: 1e9, bottom: 1e9 };
const reader = (
  b: Box, kind: 'text' | 'picture' = 'text', clip: Box = OPEN, clippedBy: string | null = null, name = 'p.panel__text', text: Box[] = [],
  lineHeight: number | null = null,
): FitReader => ({ name, box: b, text, clip, clippedBy, kind, lineHeight });
const reading = (over: Partial<FitReading> = {}): FitReading => ({
  view: VIEW, targets: [], readers: [], clips: [], scrollers: [], counts: {}, groups: {}, ...over,
});
const PRIMARY = '[data-action="play"]';

describe('fitProblems', () => {
  it('a 44 px button inside the gutters fits; a 64 px primary fits', () => {
    expect(fitProblems(
      reading({ targets: [target(box(10, 6, 44, 44)), target(box(100, 100, 120, 64), [PRIMARY])], counts: { [PRIMARY]: 1 } }),
      { min: { [PRIMARY]: KID_TAP } },
    )).toEqual([]);
  });

  it('the floor is 44 on the short side, 64 for a primary, with half a pixel of rounding', () => {
    expect(TAP_FLOOR).toBe(44);
    expect(KID_TAP).toBe(64);
    expect(fitProblems(reading({ targets: [target(box(100, 100, 200, 43.4))] }))).toEqual([
      expect.stringContaining('short side 43.4 < 44'),
    ]);
    expect(fitProblems(reading({ targets: [target(box(100, 100, 43.6, 200))] }))).toEqual([]);
    expect(fitProblems(
      reading({ targets: [target(box(100, 100, 200, 63), [PRIMARY])], counts: { [PRIMARY]: 1 } }),
      { min: { [PRIMARY]: KID_TAP } },
    )).toEqual([expect.stringContaining('short side 63 < 64 ([data-action="play"])')]);
  });

  it('per-selector minimums: a short side (cards >= 52, PIN keys >= 56) or a width and a height', () => {
    const card = '[data-hud="tray"] .card';
    const key = '[data-key]';
    const rules = { min: { [card]: 52, [key]: { w: 56, h: 60 } } };
    const counts = { [card]: 2, [key]: 1 };
    expect(fitProblems(reading({ targets: [target(box(100, 300, 52, 52), [card]), target(box(200, 100, 56, 60), [key])], counts }), rules)).toEqual([]);
    expect(fitProblems(reading({ targets: [target(box(100, 300, 51, 51), [card])], counts }), rules)).toEqual([
      expect.stringContaining('short side 51 < 52 ([data-hud="tray"] .card)'),
    ]);
    expect(fitProblems(reading({ targets: [target(box(200, 100, 55, 59), [key])], counts }), rules)).toEqual([
      expect.stringContaining('width 55 < 56 ([data-key])'),
      expect.stringContaining('height 59 < 60 ([data-key])'),
    ]);
    // A minimum under the floor never lowers it.
    expect(fitProblems(reading({ targets: [target(box(100, 100, 40, 40), ['.x'])], counts: { '.x': 1 } }), { min: { '.x': 30 } })).toEqual([
      expect.stringContaining('short side 40 < 44'),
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

  it('a tap target cut by a clipping ancestor is named, and its visible part is what is measured (I2)', () => {
    const tray = 'div[data-hud="tray"]';
    // The tenth card half cut by the tray's overflow: its box is 60 wide, 30 of it shows.
    expect(fitProblems(reading({ targets: [target(box(500, 300, 60, 60), [], 'div.card', box(500, 300, 30, 60), tray)] }))).toEqual([
      'div.card: cut off by div[data-hud="tray"] (visible 30x60 at 500,300 of 60x60 at 500,300)',
      expect.stringContaining('short side 30 < 44'),
    ]);
    expect(fitProblems(reading({ targets: [target(box(500, 300, 60, 60), [], 'div.card', null, tray)] }))).toEqual([
      'div.card: hidden by div[data-hud="tray"] (60x60 at 500,300)',
    ]);
    // Cut by less than half a pixel is rounding, not a cut.
    expect(fitProblems(reading({ targets: [target(box(500, 300, 60, 60), [], 'div.card', box(500.3, 300, 59.7, 60), tray)] }))).toEqual([]);
  });

  it('text and pictures that run off the screen or into the gutters are named (I1)', () => {
    // A Level card's line 60 px past the bottom; its visible part (the page clips at the screen) is what is placed.
    expect(fitProblems(reading({ readers: [reader(box(100, 340, 300, 95), 'text', { ...OPEN, bottom: 375 }, 'div.layer')] }))).toEqual([
      expect.stringContaining('p.panel__text: text cut off by div.layer'),
      expect.stringContaining('p.panel__text: text in the gutters'),
    ]);
    expect(fitProblems(reading({ readers: [reader(box(-20, 100, 900, 30))] }))).toEqual([
      'p.panel__text: text outside the 667x375 viewport (900x30 at -20,100)',
    ]);
    expect(fitProblems(reading({ readers: [reader(box(3, 100, 40, 40), 'picture', OPEN, null, 'svg')] }))).toEqual([
      expect.stringMatching(/^svg: picture in the gutters/),
    ]);
    // A picture cropped by its frame is a picture, not cut text.
    expect(fitProblems(reading({ readers: [reader(box(100, 100, 80, 80), 'picture', box(110, 110, 60, 60), 'div.card')] }))).toEqual([]);
    expect(fitProblems(reading({ readers: [reader(box(100, 100, 300, 30))] }))).toEqual([]);
  });

  it('text cut by an ancestor one level up (a span in a clipping button) is named (I3)', () => {
    expect(fitProblems(reading({ readers: [reader(box(100, 100, 140, 20), 'text', box(100, 90, 90, 40), 'button[data-action="x"]', 'span.btn__label')] }))).toEqual([
      'span.btn__label: text cut off by button[data-action="x"] (visible 90x20 at 100,100 of 140x20 at 100,100)',
    ]);
    expect(fitProblems(reading({ readers: [reader(box(100, 100, 140, 20), 'text', box(300, 100, 50, 20), 'div.chip', 'span.chip__label')] }))).toEqual([
      'span.chip__label: text hidden by div.chip (140x20 at 100,100)',
    ]);
    // Up to a pixel is anti-aliasing.
    expect(fitProblems(reading({ readers: [reader(box(100, 100, 140, 20), 'text', box(100, 100, 139.2, 20), 'div.x')] }))).toEqual([]);
  });

  it('text is measured by its own extent, not its holder\'s box: a nowrap label as wide as its clipping card, its text 30 px wider, is cut (I3b)', () => {
    const card = box(100, 300, 64, 64);
    const label = box(100, 340, 64, 18); // display:block, the card's width, overflow visible
    const text = [box(100, 340, 94, 18)]; // the words run 30 px past the card's right edge
    expect(fitProblems(reading({ readers: [reader(label, 'text', card, 'div.card', 'span.card__label', text)] }))).toEqual([
      'span.card__label: text cut off by div.card (visible 64x18 at 100,340 of 94x18 at 100,340)',
    ]);
    // Text that fits inside the card passes, though its box is the card's width.
    expect(fitProblems(reading({ readers: [reader(label, 'text', card, 'div.card', 'span.card__label', [box(110, 340, 44, 18)])] }))).toEqual([]);
    // A third line running out under a fixed-height block: the text rects are joined.
    const lines = [box(100, 100, 200, 18), box(100, 118, 200, 18), box(100, 136, 120, 18)];
    expect(fitProblems(reading({ readers: [reader(box(100, 100, 200, 36), 'text', box(100, 100, 200, 36), 'div.desc', 'p', lines)] }))).toEqual([
      'p: text cut off by div.desc (visible 200x36 at 100,100 of 200x54 at 100,100)',
    ]);
    // The text's extent is also what is placed on the screen (I1): words past the right gutter.
    expect(fitProblems(reading({ readers: [reader(box(500, 100, 150, 18), 'text', OPEN, null, 'p', [box(500, 100, 162, 18)])] }))).toEqual([
      'p: text in the gutters x 10 top 6 bottom 6 (162x18 at 500,100)',
    ]);
  });

  it('a later, wider line counts: the extent is the union of every line, not the first', () => {
    const lines = [box(100, 100, 100, 18), box(100, 118, 200, 18)];
    expect(fitProblems(reading({ readers: [reader(box(100, 100, 150, 36), 'text', box(100, 100, 150, 36), 'div.desc', 'p', lines)] }))).toEqual([
      'p: text cut off by div.desc (visible 150x36 at 100,100 of 200x36 at 100,100)',
    ]);
  });

  it('a line\'s text box taller than its line-height is cut down to the line box (I5): a flush line-height:1 label is not cut', () => {
    // Lilita One at 28 px, line-height 1: the font's box is 1.143 em = 32 px, 2 px over the line box each way.
    const clip = box(100, 100, 40, 28); // an overflow:hidden parent flush with the 28 px line
    const rect = [box(100, 98, 40, 32)];
    expect(fitProblems(reading({ readers: [reader(box(100, 100, 40, 28), 'text', clip, 'div.card__price', 'span', rect, 28)] }))).toEqual([]);
    // Without a numeric line-height (normal) the text box is what is measured.
    expect(fitProblems(reading({ readers: [reader(box(100, 100, 40, 28), 'text', clip, 'div.card__price', 'span', rect, null)] }))).toEqual([
      expect.stringContaining('span: text cut off by div.card__price'),
    ]);
    // Truly cut text is still cut: 20 px of the words past the parent's right edge.
    expect(fitProblems(reading({ readers: [reader(box(100, 100, 40, 28), 'text', clip, 'div.card__price', 'span', [box(100, 98, 60, 32)], 28)] }))).toEqual([
      'span: text cut off by div.card__price (visible 40x28 at 100,100 of 60x28 at 100,100)',
    ]);
    // A line box on the top gutter line (6) is not in the gutter although its font box reaches 4.
    expect(fitProblems(reading({ readers: [reader(box(100, 6, 40, 28), 'text', OPEN, null, 'span', [box(100, 4, 40, 32)], 28)] }))).toEqual([]);
    // A line-height larger than the text box leaves the text box as it is (it is never grown).
    expect(fitProblems(reading({ readers: [reader(box(100, 0, 40, 48), 'text', OPEN, null, 'span', [box(100, 8, 40, 32)], 48)] }))).toEqual([]);
    expect(fitProblems(reading({ readers: [reader(box(100, 0, 40, 48), 'text', OPEN, null, 'span', [box(100, 4, 40, 32)], 48)] }))).toEqual([
      expect.stringContaining('span: text in the gutters'),
    ]);
  });

  it('a panel that scrolls inside is named (I1); one that fits is not', () => {
    const s = { name: 'div.grown__panel', scrollWidth: 300, clientWidth: 300, scrollHeight: 900, clientHeight: 200 };
    expect(fitProblems(reading({ scrollers: [s] }))).toEqual(['div.grown__panel: scrolls inside (300x900 of content in 300x200)']);
    expect(fitProblems(reading({ scrollers: [{ ...s, scrollHeight: 201 }] }))).toEqual([]);
    expect(fitProblems(reading({ scrollers: [{ ...s, scrollHeight: 200, scrollWidth: 340 }] }))).toEqual([expect.stringContaining('scrolls inside')]);
  });

  it('apart: the selected hero must not reach into the top strip', () => {
    const hero = '[data-hero]';
    const strip = '[data-hud="topbar"]';
    const rules = { apart: [[hero, strip]] as [string, string][] };
    const counts = { [hero]: 1, [strip]: 1 };
    const stripBox = { name: 'div[data-hud="topbar"]', box: box(10, 6, 647, 49) };
    expect(fitProblems(reading({ counts, groups: { [hero]: [{ name: 'button[data-hero]', box: box(10, 55, 64, 64) }], [strip]: [stripBox] } }), rules)).toEqual([]);
    expect(fitProblems(reading({ counts, groups: { [hero]: [{ name: 'button[data-hero]', box: box(10, 38, 64, 64) }], [strip]: [stripBox] } }), rules)).toEqual([
      'button[data-hero] overlaps div[data-hud="topbar"] by 64x17 ([data-hero] apart from [data-hud="topbar"])',
    ]);
    expect(fitProblems(reading({ counts: { [hero]: 1 }, groups: {} }), rules)).toEqual([`${strip}: nothing visible matches`]);
  });

  it('intersect: the shared part, or null when two boxes only touch', () => {
    expect(intersect(box(0, 0, 10, 10), box(5, 5, 10, 10))).toEqual(box(5, 5, 5, 5));
    expect(intersect(box(0, 0, 10, 10), box(10, 0, 10, 10))).toBeNull();
  });

  it('a rules selector that matches nothing visible is a problem, not a pass', () => {
    expect(fitProblems(
      reading({ counts: { '[data-action="play"]': 0, '[data-action="start"]': 1 } }),
      { min: { '[data-action="play"]': 64, '[data-action="start"]': 64 } },
    )).toEqual(['[data-action="play"]: nothing visible matches']);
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

describe('rulesFor', () => {
  it('primary is a 64 px minimum; with a min on the same selector the larger wins', () => {
    expect(rulesFor({ primary: ['.a'], min: { '.b': 52 } })).toEqual({ min: { '.a': 64, '.b': 52 }, apart: [] });
    expect(rulesFor({ primary: ['.a'], min: { '.a': 70 } }).min).toEqual({ '.a': 70 });
    expect(rulesFor({ primary: ['.a'], min: { '.a': 52 } }).min).toEqual({ '.a': 64 });
    expect(rulesFor({ primary: ['.a'], min: { '.a': { w: 80 } } }).min).toEqual({ '.a': { w: 80, h: 64 } });
    expect(rulesFor({ apart: [['.h', '.t']] }).apart).toEqual([['.h', '.t']]);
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
