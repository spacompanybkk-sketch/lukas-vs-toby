// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

// The stress scene (src/scenes/stress.ts) builds its Renderer with { phone: true } only on a page
// marked data-device="phone" (plan Task 16, the phone perf proxy: the 0.5 floor, as in the game);
// without the attribute it is built exactly as before. Task 16 review m1. The Renderer is stood in
// for: it records its arguments and stops the scene there, before any WebGL.

const made = vi.hoisted(() => [] as unknown[][]);
vi.mock('../../src/render/Renderer', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/render/Renderer')>();
  class RecordingRenderer {
    constructor(...args: unknown[]) {
      made.push(args);
      throw new Error('stop-at-renderer');
    }
  }
  return { ...real, Renderer: RecordingRenderer };
});

const { mount } = await import('../../src/scenes/stress');

async function rendererArgs(query: string): Promise<unknown[]> {
  made.length = 0;
  await expect(mount(document.createElement('canvas'), new URLSearchParams(query))).rejects.toThrow('stop-at-renderer');
  expect(made).toHaveLength(1);
  return made[0]!;
}

afterEach(() => { delete document.documentElement.dataset.device; });

describe('the stress scene\'s Renderer', () => {
  it('without the phone attribute: the asked quality and no options, as before', async () => {
    const args = await rendererArgs('scene=stress&quality=low');
    expect(args.slice(1)).toStrictEqual(['low', undefined]);
    expect(args).toHaveLength(3);
    expect((await rendererArgs('scene=stress')).slice(1)).toStrictEqual(['high', undefined]);
  });

  it('on a phone page: { phone: true }, so the render scale may go down to 0.5', async () => {
    document.documentElement.dataset.device = 'phone';
    expect((await rendererArgs('scene=stress&quality=low')).slice(1)).toStrictEqual(['low', { phone: true }]);
  });
});
