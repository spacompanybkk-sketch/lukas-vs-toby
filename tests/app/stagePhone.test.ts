// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera } from 'three';
import { Stage } from '../../src/app/Stage';
import { CameraRig, PHONE_FOV_DEG } from '../../src/render/CameraRig';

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

describe('Stage.fitPhoneHud: the phone lawn shot, on phones only (mobile Task 9)', () => {
  /** The method on a stand-in for a built Stage (no WebGL here): its flag, its camera and its rig. */
  function fakeStage(phone: boolean): { phone: boolean; camera: PerspectiveCamera; rig: CameraRig } {
    const camera = new PerspectiveCamera(30, 1, 2, 200);
    const rig = new CameraRig(camera);
    rig.frameLawn(667 / 375);
    return { phone, camera, rig };
  }
  const hud = { top: 55 / 375, bottom: 102 / 375, left: 82 / 667, right: 10 / 667 };

  it('a phone Stage frames the phone lawn for its camera\'s aspect, and null goes back', () => {
    const s = fakeStage(true);
    const frame = vi.spyOn(s.rig, 'framePhoneLawn');
    Stage.prototype.fitPhoneHud.call(s as unknown as Stage, hud);
    expect(frame).toHaveBeenCalledWith(s.camera.aspect, hud);
    expect(s.camera.fov).toBe(PHONE_FOV_DEG);
    Stage.prototype.fitPhoneHud.call(s as unknown as Stage, null);
    expect(frame).toHaveBeenLastCalledWith(s.camera.aspect, null);
    expect(s.camera.fov).toBe(30);
  });

  it('a Stage without the flag ignores it: the camera does not move', () => {
    const s = fakeStage(false);
    const frame = vi.spyOn(s.rig, 'framePhoneLawn');
    const before = s.camera.matrixWorld.elements.slice();
    Stage.prototype.fitPhoneHud.call(s as unknown as Stage, hud);
    expect(frame).not.toHaveBeenCalled();
    expect(s.camera.matrixWorld.elements).toEqual(before);
  });
});
