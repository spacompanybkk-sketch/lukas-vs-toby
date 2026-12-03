import { Color, LinearSRGBColorSpace } from 'three';
import type { BufferGeometry, Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { BOSS_LOOK } from '../../../src/data/bossLooks';
import { POUR_COLORS, STRIKE_TINT } from '../../../src/render/battle/BossFx';
import { SEED_SIZE, makeFrozenMelon, makeNeedle, makeProjectile, makeSeed, makeSporeBomb } from '../../../src/render/models/props';
import { PALETTE } from '../../../src/render/palette';
import { LAVA_COLORS } from '../../../src/render/world/TwistTiles';
import { bossStage } from './stage';

// Step 5 Task 2 (Review Focus 3, as worlds4Looks.test.ts did for the avalanche and the spore cloud): the King's lava pour
// and its splash are told apart, by colour and by shape, from the Citadel's lava tiles; the Sunflower's sunbeam from the
// Backyard's lawn and from the Sun a plant makes; and the seed from the other barrages.

/** CIE L*a*b* of a '#RRGGBB' colour (D65), for a perceptual distance (ΔE76). */
function lab(hex: string): [number, number, number] {
  const lin = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255)) as [number, number, number];
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
const deltaE = (a: string, b: string): number => Math.hypot(...lab(a).map((v, i) => v - (lab(b)[i] as number)));

/** A warning fill that reads against what is already on the lawn: at least this far (ΔE) from each of it. */
const APART = 35;
/**
 * The splash of lava is a lighter, yellower molten colour than the tiles', so it is told apart from them by colour as well
 * as by its shape: at least this far (ΔE) from each of the tile's three colours (it is lava, so it may not be far).
 */
const SPLASH_APART = 15;

const LAVA_TILE: Record<string, string> = { 'lava (deep red)': LAVA_COLORS.deep, 'lava (hot orange)': LAVA_COLORS.hot, 'lava (white-hot)': LAVA_COLORS.white };

describe('the King\'s lava pour is not a lava tile', () => {
  const warning = BOSS_LOOK.zombieKing.fx.strikeWarnings?.burn;

  it('is the burn warning drawn as violet smoke inside a cream outline, the pour landing in hot orange (no other strike variant)', () => {
    expect(warning).toBeDefined();
    expect(warning).toMatchObject({ fill: '#3B1170', frame: '#FFF1C9', dither: true, blow: '#FF8A1F' });
    expect(BOSS_LOOK.zombieKing.fx.strikeWarnings).toEqual({ burn: warning });
    // Violet: blue above red above green.
    const [r, g, b] = [1, 3, 5].map((i) => parseInt((warning as { fill: string }).fill.slice(i, i + 2), 16)) as [number, number, number];
    expect(b).toBeGreaterThan(r);
    expect(r).toBeGreaterThan(g);
  });

  it.each(Object.entries(LAVA_TILE))(`its fill is at least ${APART} apart (ΔE) from %s`, (_name, color) => {
    expect(deltaE(warning!.fill, color)).toBeGreaterThanOrEqual(APART);
  });

  it('is not the shared burn warning\'s orange either (that is King Sunflower\'s sunbeam, and too near the lava\'s own)', () => {
    expect(deltaE(warning!.fill, STRIKE_TINT.burn)).toBeGreaterThanOrEqual(APART);
    expect(deltaE(STRIKE_TINT.burn, LAVA_COLORS.hot)).toBeLessThan(APART);
  });

  it(`the splash\'s colours are at least ${SPLASH_APART} apart (ΔE) from each lava tile colour, in the colours of its pour`, () => {
    for (const [name, color] of Object.entries(LAVA_TILE)) {
      expect(deltaE(POUR_COLORS.splash, color), `splash / ${name}`).toBeGreaterThanOrEqual(SPLASH_APART);
    }
    // It is still lava: warm (red above blue, and orange-yellow).
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(POUR_COLORS.splash.slice(i, i + 2), 16)) as [number, number, number];
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
  });

  it('the splash is a crown of drops standing on its tile, not a tile of lava: a third of a tile high, well inside the tile, with the tile showing between', () => {
    const s = bossStage('zombieKing');
    s.play(1 / 30);
    const fx = s.view.bossFx as unknown as { pourSplashGeometry: BufferGeometry; pourStreamGeometry: BufferGeometry };
    fx.pourSplashGeometry.computeBoundingBox();
    const box = fx.pourSplashGeometry.boundingBox!;
    expect(box.max.y - box.min.y).toBeGreaterThanOrEqual(0.3);
    // The lava tile is 0.88 wide (TwistTiles); the splash leaves a margin on every side.
    expect(box.max.x - box.min.x).toBeLessThanOrEqual(0.8);
    expect(box.max.z - box.min.z).toBeLessThanOrEqual(0.8);
    // Its voxels cover well under half of the tile: count the positions of its quads' faces facing up (a flat pool would cover most).
    const position = fx.pourSplashGeometry.getAttribute('position');
    const normal = fx.pourSplashGeometry.getAttribute('normal');
    let up = 0;
    for (let i = 0; i < position.count; i += 4) if (normal.getY(i) > 0.9) up++;
    expect(up).toBeGreaterThan(8);
    // And the stream is a thin column, not a wall: narrower than the splash and as tall as the pour hangs.
    fx.pourStreamGeometry.computeBoundingBox();
    const stream = fx.pourStreamGeometry.boundingBox!;
    expect(stream.max.x - stream.min.x).toBeLessThan(0.5);
    expect(stream.max.y - stream.min.y).toBeGreaterThan(3);
  });
});

describe('King Sunflower\'s sunbeam is not the lawn or a Sun', () => {
  const warning = BOSS_LOOK.kingSunflower.fx.strikeWarnings?.burn;

  it('is the shared burn warning\'s colours with a gold blow (no new blow model, no dither)', () => {
    expect(warning).toBeDefined();
    expect(warning).toMatchObject({ fill: STRIKE_TINT.burn, frame: STRIKE_TINT.burn, blow: '#FFD23D' });
    expect(warning?.dither).toBeUndefined();
    expect(BOSS_LOOK.kingSunflower.fx.strikeWarnings).toEqual({ burn: warning });
    expect(BOSS_LOOK.kingSunflower.fx.strikeBlow).toBeUndefined();
  });

  it.each([['the lawn\'s light grass', PALETTE.grassLight], ['the lawn\'s dark grass', PALETTE.grassDark], ['its leaf', PALETTE.leaf]])(
    `its fill is at least ${APART} apart (ΔE) from %s`,
    (_name, color) => {
      expect(deltaE(warning!.fill, color)).toBeGreaterThanOrEqual(APART);
    },
  );

  it(`its fill is at least ${APART} apart (ΔE) from the Sun a plant makes (the pickup), and the gold blow is the Sun\'s family, not the warning\'s`, () => {
    expect(deltaE(warning!.fill, PALETTE.sun)).toBeGreaterThanOrEqual(APART);
    expect(deltaE(warning!.blow as string, warning!.fill)).toBeGreaterThanOrEqual(APART);
  });

  it('is not the King\'s violet smoke', () => {
    expect(deltaE(warning!.fill, BOSS_LOOK.zombieKing.fx.strikeWarnings!.burn!.fill)).toBeGreaterThanOrEqual(APART);
  });
});

describe('King Sunflower\'s seed is not a pea, an acorn, a needle, a melon or a spore bomb', () => {
  /** The most common painted colour of a mesh's vertices (its body), as '#RRGGBB' (sRGB). */
  function bodyColor(geometry: BufferGeometry): string {
    const colors = geometry.getAttribute('color');
    const count = new Map<string, number>();
    for (let i = 0; i < colors.count; i++) {
      const hex = `#${new Color().setRGB(colors.getX(i), colors.getY(i), colors.getZ(i), LinearSRGBColorSpace).getHexString()}`;
      count.set(hex, (count.get(hex) ?? 0) + 1);
    }
    return [...count.entries()].sort((a, b) => b[1] - a[1])[0]![0];
  }
  const geometryOf = (o: unknown): BufferGeometry => (o as Mesh).geometry;
  const seed = geometryOf(makeSeed());
  const others: Record<string, BufferGeometry> = {
    pea: geometryOf(makeProjectile('pea')),
    acorn: geometryOf(makeProjectile('acorn')),
    'frozen melon': geometryOf(makeFrozenMelon()),
    needle: geometryOf(makeNeedle()),
    'spore bomb': geometryOf(makeSporeBomb()),
  };

  it('is a long teardrop, SEED_SIZE long, longer than it is wide or tall, a mesh of its own', () => {
    seed.computeBoundingBox();
    const box = seed.boundingBox!;
    const [x, y, z] = [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z];
    expect(x).toBeCloseTo(SEED_SIZE, 2);
    expect(x).toBeGreaterThan(1.5 * y);
    expect(x).toBeGreaterThan(1.5 * z);
    for (const [name, geometry] of Object.entries(others)) expect(geometry, name).not.toBe(seed);
  });

  it.each(Object.keys(others))('its body colour is far from the %s\'s', (name) => {
    expect(deltaE(bodyColor(seed), bodyColor(others[name] as BufferGeometry))).toBeGreaterThanOrEqual(APART);
  });

  it('is dark husk with cream stripes (not green, not violet, not glowing)', () => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(bodyColor(seed).slice(i, i + 2), 16)) as [number, number, number];
    expect(Math.max(r, g, b)).toBeLessThan(0x60);
    // A plain painted material, not the glowing one the spore bomb has.
    const material = (makeSeed() as Mesh).material as unknown as { emissive: { getHex(): number } };
    expect(material.emissive.getHex()).toBe(0);
    expect(material).not.toBe((makeSporeBomb() as Mesh).material);
  });
});
