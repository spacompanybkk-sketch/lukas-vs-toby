import { describe, expect, it } from 'vitest';
import { CARD_MIN, PHONE_CARD_MIN, SPELL_MIN, lawnFrontY, phoneHudFree, phoneTrayLayout, trayLayout } from '../../src/ui/hud/trayLayout';

// iPad screens, iPad Safari with its bars showing, and two laptops.
const SIZES = [
  [1024, 768, 2], [1024, 704, 2], [1024, 650, 1], [1180, 746, 1], [1194, 760, 1],
  [1366, 950, 1], [1180, 820, 2], [1440, 900, 1],
] as const;
const view = (width: number, height: number) => ({ width, height, gutterX: 12, gutterBottom: 10 });

describe('trayLayout', () => {
  for (const [w, h, rows] of SIZES) {
    it(`${w}x${h}: ${rows} row(s), cards at least 64 px, spells and hero finger-sized`, () => {
      const l = trayLayout(10, view(w, h));
      expect(l.rows).toBe(rows);
      expect(l.cols).toBe(rows === 2 ? 5 : 10);
      expect(l.card).toBeGreaterThanOrEqual(64);
      expect(l.card * 1.27).toBeGreaterThanOrEqual(80);
      expect(l.spell).toBeGreaterThanOrEqual(44);
      expect(l.hero).toBeGreaterThan(l.spell);
    });
  }

  it('never makes cards bigger than the usual size', () => {
    expect(trayLayout(3, view(2560, 1440)).card).toBe(124);
    expect(trayLayout(10, view(1440, 900)).card).toBeCloseTo(93.6, 1);
  });

  it('shrinks cards rather than reach the lawn when the window is short', () => {
    const tall = trayLayout(10, view(1180, 820));
    const short = trayLayout(10, view(1180, 746));
    expect(short.card).toBeLessThanOrEqual(tall.card);
  });

  it('lawnFrontY: the near edge of the lanes as the camera frames them', () => {
    expect(lawnFrontY(1024, 768)).toBeCloseTo(495, -1);
    expect(lawnFrontY(1440, 900)).toBeCloseTo(614, -1);
    expect(lawnFrontY(1024, 650)).toBeLessThan(lawnFrontY(1024, 768));
  });

  it('never goes below 64 px cards and 44 px spells, even on a window smaller than supported (900x600)', () => {
    for (const [w, h] of [[900, 600], [800, 500], [1024, 560]] as const) {
      const l = trayLayout(10, view(w, h));
      expect(l.card, `${w}x${h}`).toBeGreaterThanOrEqual(CARD_MIN);
      expect(l.card * 1.27, `${w}x${h}`).toBeGreaterThanOrEqual(80);
      expect(l.spell, `${w}x${h}`).toBeGreaterThanOrEqual(SPELL_MIN);
      expect(l.hero, `${w}x${h}`).toBeGreaterThanOrEqual(l.spell);
    }
    // At 900 px ten cards of 64 px do not fit across beside the powers, so they fold into two rows.
    expect(trayLayout(10, view(900, 600)).rows).toBe(2);
  });
});

describe('phoneTrayLayout (mobile Task 8, spec §6.2)', () => {
  const phone = (width: number, height: number, gutterX = 10, gutterBottom = 6, gutterTop = 6) =>
    ({ width, height, gutterX, gutterBottom, gutterTop });
  /** The drawn row: cards, the gaps between them, two gaps before the shovel square, the shovel, the tray's padding (8 + bevel a side). */
  const rowWidth = (count: number, card: number, gap: number, shovel: boolean) =>
    count * card + (count - 1) * gap + (shovel ? 2 * gap + card : 0) + 2 * (8 + 4);
  /** The strip's bottom: gutter-top, the 44 px HUD and its lip. */
  const stripBottom = (v: { gutterTop: number }) => v.gutterTop + 44 + 5;
  const SIZES_P = [
    ['667x375 no insets', phone(667, 375)],
    ['844x390 insets 47/21', phone(844, 390, 47, 21)],
    ['932x430 insets 59/21', phone(932, 430, 59, 21)],
  ] as const;

  it('667x375: hands 1-8 get 64 px cards, hands 9-10 give way to 52..64, and the row plus shovel fits', () => {
    const v = phone(667, 375);
    for (let n = 1; n <= 10; n++) {
      const l = phoneTrayLayout(n, v, { side: 'plants' });
      if (n <= 8) expect(l.card, `${n}`).toBe(64);
      else {
        expect(l.card, `${n}`).toBeGreaterThanOrEqual(PHONE_CARD_MIN);
        expect(l.card, `${n}`).toBeLessThan(64);
      }
      expect(rowWidth(n, l.card, l.gap, true), `${n}`).toBeLessThanOrEqual(v.width - 2 * v.gutterX);
      expect(l.rows).toBe(1);
      expect(l.cols).toBe(n);
    }
    expect(PHONE_CARD_MIN).toBe(52);
  });

  it('844x390 and 932x430 with notch insets: the zombie hand of 10 and every plant hand up to 9 get 64', () => {
    for (const v of [phone(844, 390, 47, 21), phone(932, 430, 59, 21)]) {
      for (let n = 1; n <= 10; n++) {
        expect(phoneTrayLayout(n, v, { side: 'zombies' }).card, `${v.width} zombies ${n}`).toBe(64);
        if (n <= 9) expect(phoneTrayLayout(n, v, { side: 'plants' }).card, `${v.width} plants ${n}`).toBe(64);
      }
    }
    // 932 also takes Lukas's full hand of ten beside the shovel at 64.
    expect(phoneTrayLayout(10, phone(932, 430, 59, 21), { side: 'plants' }).card).toBe(64);
  });

  it('844x390 with 47 px insets: ten plant cards plus the shovel cannot all be 64 (772 > 750), so they give way a little and still fit', () => {
    const v = phone(844, 390, 47, 21);
    const l = phoneTrayLayout(10, v, { side: 'plants' });
    expect(rowWidth(10, 64, 4, true)).toBeGreaterThan(v.width - 2 * v.gutterX);
    expect(l.card).toBeGreaterThanOrEqual(60);
    expect(l.card).toBeLessThan(64);
    expect(rowWidth(10, l.card, l.gap, true)).toBeLessThanOrEqual(v.width - 2 * v.gutterX);
  });

  it('never goes under 52, never two rows, never over 64, and the gap is 4', () => {
    for (const [w, n] of [[480, 10], [560, 10], [2000, 3]] as const) {
      const l = phoneTrayLayout(n, phone(w, 375), { side: 'plants' });
      expect(l.card).toBeGreaterThanOrEqual(52);
      expect(l.card).toBeLessThanOrEqual(64);
      expect(l.rows).toBe(1);
      expect(l.gap).toBe(4);
    }
  });

  for (const [name, v] of SIZES_P) {
    it(`${name}: the hero is 64, spells 48, and the powers column sits between the strip and the tray, on the player's side`, () => {
      for (const side of ['plants', 'zombies'] as const) {
        for (const belt of [false, true]) {
          for (const n of [1, 8, 10]) {
            const l = phoneTrayLayout(n, v, { side, belt });
            const at = `${side} belt=${belt} n=${n}`;
            expect(l.hero, at).toBe(64);
            expect(l.spell, at).toBe(48);
            expect(l.column.side, at).toBe(side === 'plants' ? 'left' : 'right');
            expect(l.column.width, at).toBe(64);
            // Hero, two spells, 8 between, each with its 5 px lip.
            expect(l.column.bottom - l.column.top, at).toBe(64 + 48 + 48 + 2 * 8 + 3 * 5);
            expect(l.column.top, at).toBeGreaterThanOrEqual(stripBottom(v));
            // Never over the tray (nor a raised card's outline above it).
            expect(l.column.bottom, at).toBeLessThanOrEqual(l.bar.top);
            expect(l.bar.top + l.bar.height, at).toBe(v.height - v.gutterBottom - 3);
            // The bar is the tray (padding, card, lip) or the belt (10 px more for the phone rubber, Task 11).
            expect(l.bar.height, at).toBeCloseTo(24 + l.card + 5 + (belt ? 10 : 0), 5);
            // Centred between the strip (and a picked power's 6 px outline under it, Task 11) and the tray (within a pixel of rounding).
            const above = l.column.top - (stripBottom(v) + 6);
            const below = l.bar.top - l.column.bottom;
            expect(Math.abs(above - (below - l.barClear)), at).toBeLessThanOrEqual(2);
          }
        }
      }
    });
  }

  // Task 11 review M1: a picked hero steps sideways with its outline 6 px out (px-line 3 + offset 3,
  // hud.css), so the column's top sits that far under the strip at every hand, side and bar.
  for (const [name, v] of SIZES_P) {
    it(`${name}: a picked hero's outline (6 px) stays under the strip for every hand 1–10, both sides, tray or belt`, () => {
      for (const side of ['plants', 'zombies'] as const) {
        for (const belt of [false, true]) {
          for (let n = 1; n <= 10; n++) {
            const l = phoneTrayLayout(n, v, { side, belt });
            expect(l.column.top - 6, `${side} belt=${belt} n=${n}`).toBeGreaterThanOrEqual(stripBottom(v));
            expect(l.column.bottom, `${side} belt=${belt} n=${n}`).toBeLessThanOrEqual(l.bar.top - l.barClear);
          }
        }
      }
    });
  }

  it('a band too short for the column (a 59 px top inset with the belt) keeps it off the bar, not off the strip', () => {
    const v = phone(932, 430, 59, 21, 59);
    const l = phoneTrayLayout(5, v, { side: 'plants', belt: true });
    expect(l.column.bottom).toBeLessThanOrEqual(l.bar.top - l.barClear);
    // Without the belt the same window still fits it under the strip.
    const t = phoneTrayLayout(10, v, { side: 'zombies' });
    expect(t.column.top).toBeGreaterThanOrEqual(stripBottom(v));
    expect(t.column.bottom).toBeLessThanOrEqual(t.bar.top - t.barClear);
  });

  it('the column clears the tray by at least a raised card and 8 px', () => {
    const l = phoneTrayLayout(8, phone(667, 375), { side: 'plants' });
    expect(l.barClear).toBeGreaterThanOrEqual(8 + Math.max(0, 0.14 * 64 + 7 - 12));
    expect(l.bar.top - l.column.bottom).toBeGreaterThanOrEqual(l.barClear);
  });

  it('a missing gutterTop reads as the phone default 6 px', () => {
    const a = phoneTrayLayout(8, { width: 667, height: 375, gutterX: 10, gutterBottom: 6 });
    const b = phoneTrayLayout(8, phone(667, 375));
    expect(a).toEqual(b);
  });

  it('phoneHudFree: the screen shares the HUD takes on each side, for the camera', () => {
    const v = phone(667, 375);
    const l = phoneTrayLayout(8, v, { side: 'plants' });
    const f = phoneHudFree(v, l);
    expect(f.top).toBeCloseTo(stripBottom(v) / 375, 6);
    expect(f.bottom).toBeCloseTo((375 - l.bar.top) / 375, 6);
    expect(f.left).toBeCloseTo((10 + 64 + 8) / 667, 6);
    expect(f.right).toBeCloseTo(10 / 667, 6);
    expect(phoneHudFree(v, l, 20).top).toBeCloseTo((stripBottom(v) + 20) / 375, 6);
    const z = phoneHudFree(v, phoneTrayLayout(8, v, { side: 'zombies' }));
    expect(z.left).toBeCloseTo(10 / 667, 6);
    expect(z.right).toBeCloseTo((10 + 64 + 8) / 667, 6);
  });

  it('leaves trayLayout as it was: a phone-sized view through trayLayout is not the phone layout', () => {
    const l = trayLayout(10, view(667, 375));
    expect('column' in l).toBe(false);
    expect(l.card).toBeGreaterThanOrEqual(CARD_MIN);
  });
});
