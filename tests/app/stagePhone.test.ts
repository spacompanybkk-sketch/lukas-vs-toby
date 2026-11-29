// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { Stage } from '../../src/app/Stage';

/** The arguments of every RenderScale built, in order (the real class, only watched). */
const scalesMade = vi.hoisted(() => [] as unknown[][]);
vi.mock('../../src/render/RenderScale', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/render/RenderScale')>();
  class WatchedRenderScale extends real.RenderScale {
    constructor(...args: ConstructorParameters<typeof real.RenderScale>) {
      super(...args);
      scalesMade.push(args);
    }
  }
  return { ...real, RenderScale: WatchedRenderScale };
});

describe('Stage forwards the phone flag to its Renderer (mobile Task 7 review, Minor 1)', () => {
  /** Builds a Stage on a canvas with no WebGL2 (the Renderer throws after building its scaler) and returns the scaler's arguments. */
  function scalerArgs(build: (canvas: HTMLCanvasElement) => Stage): unknown[] {
    const canvas = document.createElement('canvas');
    canvas.getContext = (() => null) as typeof canvas.getContext;
    scalesMade.length = 0;
    expect(() => build(canvas)).toThrowError(/^webgl2-unavailable$/);
    expect(scalesMade).toHaveLength(1);
    return scalesMade[0] as unknown[];
  }

  it('a phone Stage keeps the 0.5 render-scale floor', () => {
    expect(scalerArgs((c) => new Stage(c, 'low', { phone: true }))).toEqual([{ minTenths: 5 }]);
  });

  it('a Stage without the flag builds the scaler exactly as today', () => {
    expect(scalerArgs((c) => new Stage(c, 'high'))).toEqual([]);
    expect(scalerArgs((c) => new Stage(c, 'low', { phone: false }))).toEqual([]);
  });
});
