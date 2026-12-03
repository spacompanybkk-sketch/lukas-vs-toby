// @vitest-environment happy-dom
import { Mesh, PerspectiveCamera, Scene } from 'three';
import type { BufferGeometry, Material } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Director, StageLike } from '../../src/app/Stage';
import type { WorldKey } from '../../src/data/worlds';
import { newSave } from '../../src/progress/save';
import type { Save } from '../../src/progress/save';
import { CameraRig } from '../../src/render/CameraRig';
import { Effects } from '../../src/render/fx/Effects';
import { Particles } from '../../src/render/fx/Particles';
import { seededRandom } from '../../src/render/world/boxes';
import { ALL_CARDS } from '../../src/data/units';
import { Lawn } from '../../src/render/world/Lawn';
import { FINALE, HOME_PX, TAP_AFTER_SECONDS, firstFinaleWin, playEnding, setEndingStage, trophyOn } from '../../src/scenes/ending';
import type { LawnConfig } from '../../src/sim/types';
import { setUiSound, setUiSoundStop } from '../../src/ui/uiSound';

function fakeStage(): StageLike & { worlds: string[] } {
  const camera = new PerspectiveCamera(30, 1.4, 2, 200);
  const rig = new CameraRig(camera);
  const particles = new Particles();
  const canvas = document.createElement('canvas');
  const stage = {
    scene: new Scene(), camera, rig, lawn: new Lawn(), particles, fx: new Effects(particles, seededRandom(1)),
    canvas, paused: false, timeScale: 1, director: null as Director | null,
    show(d: Director | null) {
      if (d === stage.director) return;
      const old = stage.director;
      stage.director = null;
      if (old) (old.detach(), rig.reset());
      stage.director = d;
    },
    release(d: Director) {
      if (stage.director !== d) return;
      stage.director = null;
      d.detach();
      rig.reset();
    },
    worlds: [] as string[],
    setWorld(world: WorldKey, lawn: LawnConfig) { stage.worlds.push(world); stage.lawn.setWorld(world, lawn); },
  };
  stage.scene.add(stage.lawn.group, particles.object, stage.fx.group);
  return stage;
}

const meshes = (stage: StageLike): Mesh[] => {
  const out: Mesh[] = [];
  stage.scene.getObjectByName('ending')?.traverse((c) => { if (c instanceof Mesh) out.push(c); });
  return out;
};
const home = (): HTMLButtonElement => document.querySelector<HTMLButtonElement>('[data-action="ending-home"]') as HTMLButtonElement;
const layer = (): HTMLElement | null => document.querySelector<HTMLElement>('.ending');

let sounds: string[];
beforeEach(() => {
  sounds = [];
  setUiSound((name) => { sounds.push(name); });
});
afterEach(() => {
  setUiSound(null);
  setEndingStage(null);
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('firstFinaleWin', () => {
  it('is true only for a first win of p5-8 or z5-8', () => {
    expect(firstFinaleWin('p5-8', 0, true)).toBe(true);
    expect(firstFinaleWin('z5-8', 0, true)).toBe(true);
    // a second win does not replay it; a loss never plays it; no other level does
    expect(firstFinaleWin('p5-8', 1, true)).toBe(false);
    expect(firstFinaleWin('z5-8', 3, true)).toBe(false);
    expect(firstFinaleWin('p5-8', 0, false)).toBe(false);
    for (const id of ['p5-7', 'z5-7', 'p4-8', 'z4-8', 'p1-8', 'z1-1', 'p5-1']) expect(firstFinaleWin(id, 0, true), id).toBe(false);
  });
});

describe('trophyOn', () => {
  const base = newSave('p01', 'Mia', 'peashooter', 1);
  const withStars = (side: 'plants' | 'zombies', stars: Save['plants']['stars']): Save => ({ ...base, [side]: { ...base[side], stars } });
  it('reads the finale stars of that side only', () => {
    expect(trophyOn(base, 'plants')).toBe(false);
    expect(trophyOn(base, 'zombies')).toBe(false);
    expect(trophyOn(withStars('plants', { 'p5-8': 1 }), 'plants')).toBe(true);
    expect(trophyOn(withStars('plants', { 'p5-8': 3 }), 'zombies')).toBe(false);
    expect(trophyOn(withStars('zombies', { 'z5-8': 2 }), 'zombies')).toBe(true);
    expect(trophyOn(withStars('zombies', { 'z5-8': 2 }), 'plants')).toBe(false);
    // the level before the finale does not count, and neither does a finale with no stars
    expect(trophyOn(withStars('plants', { 'p5-7': 3, 'p5-8': 0 }), 'plants')).toBe(false);
  });
  it('the finale ids are p5-8 and z5-8', () => {
    expect(FINALE).toEqual({ plants: 'p5-8', zombies: 'z5-8' });
  });
});

describe('the ending, HTML layer only (no stage)', () => {
  it.each(['plants', 'zombies'] as const)('%s: HOME is a house at least 64 px, and no cue is text alone', (side) => {
    const handle = playEnding(side, { onDone: () => {} });
    const b = home();
    expect(HOME_PX).toBeGreaterThanOrEqual(64);
    expect(parseInt(b.style.width, 10)).toBeGreaterThanOrEqual(64);
    expect(parseInt(b.style.height, 10)).toBeGreaterThanOrEqual(64);
    expect(b.querySelector('.ico--home')).not.toBeNull();
    // no word anywhere in the layer: pictures only
    expect((layer() as HTMLElement).textContent).toBe('');
    // the boy's portrait is there as a picture
    expect(layer()?.querySelector('img')).not.toBeNull();
    handle.dispose();
  });

  it('plays the ending tune once and shows the right boy', () => {
    const a = playEnding('plants', { onDone: () => {} });
    expect(sounds).toEqual(['ending']);
    expect(layer()?.querySelector('[data-portrait="lukas"]')).not.toBeNull();
    a.dispose();
    const b = playEnding('zombies', { onDone: () => {} });
    expect(layer()?.querySelector('[data-portrait="toby"]')).not.toBeNull();
    b.dispose();
  });

  it('a tap before 4 s does nothing, a tap after goes on once', () => {
    let at = 1000;
    const done = vi.fn();
    const handle = playEnding('plants', { onDone: done, clock: () => at });
    const root = layer() as HTMLElement;
    root.click();
    at += TAP_AFTER_SECONDS * 1000 - 1;
    root.click();
    expect(done).not.toHaveBeenCalled();
    at += 1;
    root.click();
    root.click();
    expect(done).toHaveBeenCalledTimes(1);
    handle.dispose();
  });

  it('HOME works at once, and only once', () => {
    const done = vi.fn();
    const handle = playEnding('zombies', { onDone: done, clock: () => 0 });
    home().click();
    home().click();
    expect(done).toHaveBeenCalledTimes(1);
    handle.dispose();
  });

  it('starting the ending fades out the battle\'s win sting, so two fanfares never play over each other', () => {
    const stopped: string[] = [];
    setUiSoundStop((n) => { stopped.push(n); });
    for (const side of ['plants', 'zombies'] as const) {
      stopped.length = 0;
      const handle = playEnding(side, { onDone: () => {} });
      expect(stopped, side).toEqual(['win']);
      handle.dispose();
    }
    setUiSoundStop(null);
  });

  it('after 4 s the house pulses (a picture cue to tap on)', () => {
    vi.useFakeTimers();
    const handle = playEnding('plants', { onDone: () => {} });
    expect(layer()?.classList.contains('is-ready')).toBe(false);
    vi.advanceTimersByTime(TAP_AFTER_SECONDS * 1000 + 10);
    expect(layer()?.classList.contains('is-ready')).toBe(true);
    handle.dispose();
  });

  it('dispose stops the tune, adds no listener outside its own layer, and leaves none on anything still attached', () => {
    const stopped: string[] = [];
    setUiSoundStop((n) => { stopped.push(n); });
    const added: { target: EventTarget }[] = [];
    const record = function (this: EventTarget): void { added.push({ target: this }); };
    const add = vi.spyOn(HTMLElement.prototype, 'addEventListener').mockImplementation(record);
    const onWindow = vi.spyOn(window, 'addEventListener').mockImplementation(record);
    const onDocument = vi.spyOn(document, 'addEventListener').mockImplementation(record);
    const handle = playEnding('plants', { onDone: () => {} });
    handle.dispose();
    add.mockRestore();
    onWindow.mockRestore();
    onDocument.mockRestore();
    setUiSoundStop(null);
    expect(added.length).toBeGreaterThan(0); // the layer's own taps were spied on
    for (const { target } of added) {
      expect(target, 'no listener on window or document').not.toBe(window);
      expect(target).not.toBe(document);
      expect(target).not.toBe(document.body);
      expect((target as Node).isConnected, 'its target left the page').toBe(false);
    }
    expect(stopped).toEqual(['win', 'ending']); // the win sting at the start, the tune on dispose
    handle.dispose();
    expect(stopped).toEqual(['win', 'ending']); // once
  });

  it('dispose takes the layer and every timer out, and a dispose twice or after a tap is harmless', () => {
    vi.useFakeTimers();
    const done = vi.fn();
    const handle = playEnding('plants', { onDone: done, clock: () => 0 });
    handle.dispose();
    handle.dispose();
    expect(layer()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    const n = sounds.length;
    vi.advanceTimersByTime(20_000);
    expect(sounds.length).toBe(n);
    expect(done).not.toHaveBeenCalled();
  });
});

/** Runs `seconds` of frames at 60 per second. */
function run(stage: StageLike, seconds: number): void {
  for (let i = 0; i < Math.round(seconds * 60); i++) stage.director?.frame(0.5, 1 / 60, 1 / 60);
}

describe.each([['plants', 'frame', 6.5], ['zombies', 'flag', 14]] as const)('the %s ending on the stage', (side, lastBeat, seconds) => {
  it('builds on the stage, reaches its last beat, and dispose leaves no meshes, geometries, material or listeners', () => {
    const stage = fakeStage();
    setEndingStage(stage);
    const before = stage.scene.children.length;
    const handle = playEnding(side, { onDone: () => {} });
    expect(stage.director).not.toBeNull();
    const root = stage.scene.getObjectByName('ending');
    expect(root).toBeDefined();
    expect(stage.worlds.at(-1)).toBe(side === 'plants' ? 'citadel' : 'backyard');
    const all = meshes(stage);
    expect(all.length).toBeGreaterThan(10);
    // The models' geometry and materials are shared by every instance and stay (see ModelInstance.dispose); the scene's own are freed.
    const isModel = (m: Mesh): boolean => { for (let o = m.parent; o; o = o.parent) if (/@\d/.test(o.name)) return true; return false; };
    const own = all.filter((m) => !isModel(m));
    expect(own.length).toBeGreaterThan(5);
    const geometries = new Set<BufferGeometry>(own.map((m) => m.geometry));
    const materials = new Set<Material>(own.flatMap((m) => ([] as Material[]).concat(m.material)));
    const disposed = new Set<unknown>();
    for (const g of geometries) g.addEventListener('dispose', () => disposed.add(g));
    for (const m of materials) m.addEventListener('dispose', () => disposed.add(m));

    const sceneRoot = layer() as HTMLElement;
    run(stage, seconds);
    expect(sceneRoot.dataset.beat).toBe(lastBeat);
    handle.dispose();
    expect(stage.director).toBeNull();
    expect(stage.scene.getObjectByName('ending')).toBeUndefined();
    expect(stage.scene.children.length).toBe(before);
    for (const g of geometries) expect(disposed.has(g), 'a geometry was freed').toBe(true);
    for (const m of materials) expect(disposed.has(m), 'a material was freed').toBe(true);
    expect(layer()).toBeNull();
    // the stage's loop can still ask the dead director for nothing: no meshes remain anywhere under the scene's root
    expect(meshes(stage)).toHaveLength(0);
  });

  it('draws what shows up later once at no size first, then at its size', () => {
    const stage = fakeStage();
    setEndingStage(stage);
    const handle = playEnding(side, { onDone: () => {} });
    const hidden = meshes(stage).filter((m) => m.name.startsWith('ending-') && m.name !== 'ending-ladder');
    expect(hidden.length).toBeGreaterThan(0);
    stage.director?.frame(0.5, 1 / 60, 1 / 60);
    // frame 1: drawn at no size, in the picture
    for (const m of hidden) {
      expect(m.visible, m.name).toBe(true);
      expect(m.scale.x, m.name).toBeLessThan(0.01);
    }
    for (const m of hidden) expect([m.position.x, m.position.z], m.name).toEqual([5, 2.5]); // in the picture, mid lawn
    run(stage, 0.2);
    // after the warm-up they are put back where the scene wants them: still tiny until their beat ...
    for (const m of hidden) expect(m.scale.x, m.name).toBeLessThan(0.01);
    // ... and at full size once it comes (the crypt's blocks at 2.5 s, the seed growing from 2.4 s)
    run(stage, side === 'plants' ? 2.6 : 2.6);
    const grown = hidden.filter((m) => m.scale.x > 0.5);
    expect(grown.length, 'pieces that showed at their beat').toBeGreaterThan(0);
    if (side === 'plants') expect(grown.every((m) => m.name.startsWith('ending-block-'))).toBe(true);
    else expect(grown.map((m) => m.name)).toContain('ending-seed');
    handle.dispose();
  });

  if (side === 'zombies') {
    // A model that has not been drawn for a while costs the GPU double for its first ~0.3 s back on screen
    // (measured: hiding the walkers, or leaving them off-camera, until their turn put 60 frames of 28 ms into
    // the climb). So the walkers are never left out of the drawing: they wait drawn at no size, mid lawn.
    it('the ten walkers are drawn at no size every frame until their turn, then walk in at their size', () => {
      const stage = fakeStage();
      setEndingStage(stage);
      const handle = playEnding(side, { onDone: () => {} });
      const keys = new Set(ALL_CARDS.zombies.map((k) => `${k}@1`));
      const walkers = (stage.scene.getObjectByName('ending')?.children ?? []).filter((c) => keys.has(c.name));
      expect(walkers).toHaveLength(10);
      for (let i = 0; i < Math.round(2.9 * 60); i++) {
        stage.director?.frame(0.5, 1 / 60, 1 / 60);
        for (const w of walkers) {
          expect(w.visible, `${w.name} frame ${i}`).toBe(true);
          expect(w.scale.x, w.name).toBeLessThan(0.01);
          expect([w.position.x, w.position.z], w.name).toEqual([5, 2.5]);
        }
      }
      run(stage, 0.2); // the first walker is on its way, the rest still wait
      expect(walkers[0]?.scale.x).toBeCloseTo(0.85);
      expect(walkers[0]?.position.x).toBeGreaterThan(10);
      for (const w of walkers.slice(1)) expect(w.scale.x, w.name).toBeLessThan(0.01);
      run(stage, 3);
      for (const w of walkers) expect(w.scale.x, w.name).toBeCloseTo(0.85);
      handle.dispose();
    });
  }

  it('leaving by HOME in the middle frees everything the same way', () => {
    const stage = fakeStage();
    setEndingStage(stage);
    const done = vi.fn();
    const handle = playEnding(side, { onDone: done });
    run(stage, 1.5);
    home().click();
    expect(done).toHaveBeenCalledTimes(1);
    handle.dispose();
    expect(stage.director).toBeNull();
    expect(meshes(stage)).toHaveLength(0);
  });

  it('another director taking the stage frees it too', () => {
    const stage = fakeStage();
    setEndingStage(stage);
    const handle = playEnding(side, { onDone: () => {} });
    run(stage, 0.5);
    stage.show({ step() {}, frame() {}, detach() {} });
    expect(stage.scene.getObjectByName('ending')).toBeUndefined();
    handle.dispose();
  });
});

